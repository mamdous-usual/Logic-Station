import { TYPES, GATE_TYPES } from './core/gates.js';
import { emptyCircuit, addComponent, connect, updateComponent, remove, resetInputs, serialize, deserialize } from './core/circuit.js';
import { evaluate } from './core/evaluate.js';
import { tracePath, tableToText } from './core/analysis.js';
import { History } from './core/history.js';
import { EXAMPLES } from './core/examples.js';
import { Editor } from './ui/editor.js';
import { h, renderInspector, renderIO, renderTable, renderIssues } from './ui/panels.js';
import { svg, gateShape } from './ui/symbols.js';

const STORE = 'logic-station.circuit';
const $ = id => document.getElementById(id);

function load() {
  try {
    const saved = localStorage.getItem(STORE);
    if (saved) return deserialize(saved);
  } catch { /* storage unavailable or damaged: start from an example */ }
  return EXAMPLES.find(e => e.id === 'half').build();
}

const history = new History(load());
let memory = {};
let result;
let selected = null;
let tracing = false;
let clockTimer = null;

function message(text) { $('status').textContent = text; }

/** Re-evaluate, redraw everything and save. */
function refresh({ save = true } = {}) {
  const circuit = history.present;
  result = evaluate(circuit, memory);
  memory = result.memory;
  if (selected && ![...circuit.components, ...circuit.wires].some(x => x.id === selected)) selected = null;
  const model = { circuit, result, selected, trace: tracing && selected ? tracePath(circuit, selected) : null };

  editor.render(model);
  renderIO($('io'), model, actions);
  renderInspector($('inspector'), model, actions);
  renderTable($('table'), model, actions);
  renderIssues($('issues'), model, actions);

  $('undo').disabled = !history.past.length;
  $('redo').disabled = !history.future.length;
  $('delete').disabled = !selected;
  $('empty').hidden = circuit.components.length > 0;
  const hasClock = circuit.components.some(c => c.type === 'CLOCK');
  $('clock-controls').hidden = !hasClock;
  if (!hasClock) stopClock();

  if (save) {
    try { localStorage.setItem(STORE, serialize(circuit)); } catch { /* not persisted */ }
  }
}

function edit(change) {
  try {
    history.commit(change(history.present));
    message('');
  } catch (error) {
    message(error.message);
  }
  refresh();
}

function toggle(id) {
  const c = history.present.components.find(x => x.id === id);
  history.replace(updateComponent(history.present, id, { value: c.value ? 0 : 1 }));
  refresh();
}

function tick() {
  for (const c of history.present.components.filter(x => x.type === 'CLOCK')) toggle(c.id);
}
function stopClock() {
  clearInterval(clockTimer);
  clockTimer = null;
  $('run').textContent = 'Run';
  $('run').setAttribute('aria-pressed', 'false');
}

/** Replace the whole circuit (example, import, clear). Undoable. */
function open(circuit, note) {
  stopClock();
  editor.cancelWire();
  memory = {};
  selected = null;
  history.commit(circuit);
  refresh();
  editor.fit();
  message(note);
}

const actions = {
  message,
  toggle,
  remove(id) { selected = null; editor.cancelWire(); edit(c => remove(c, id)); },
  select(id) { if (selected !== id) { selected = id; refresh({ save: false }); } },
  connect(from, fromPin, to, toPin) { edit(c => connect(c, from, fromPin, to, toPin).circuit); },
  rewire(to, toPin, source) {
    edit(c => {
      const old = c.wires.find(w => w.to === to && w.toPin === toPin);
      const next = old ? remove(c, old.id) : c;
      if (!source) return next;
      const [from, fromPin] = source.split(':');
      return connect(next, from, Number(fromPin), to, toPin).circuit;
    });
  },
  rename(id, label) { if (label.trim()) edit(c => updateComponent(c, id, { label: label.trim() })); },
  move(id, x, y) { history.replace(updateComponent(history.present, id, { x, y })); refresh({ save: false }); },
  endMove(before) {
    const moved = history.present.components.some(c => {
      const old = before.components.find(o => o.id === c.id);
      return old && (old.x !== c.x || old.y !== c.y);
    });
    if (moved) history.commit(history.present, before);
    refresh();
  },
  async copyTable(data) {
    try { await navigator.clipboard.writeText(tableToText(data)); message('Truth table copied.'); }
    catch { message('The browser blocked clipboard access.'); }
  },
};

const editor = new Editor($('board'), actions);

// ---- Parts bar ----
function addPart(type) {
  const centre = editor.centre();
  const t = TYPES[type];
  let x = Math.round((centre.x - t.w / 2) / 10) * 10;
  let y = Math.round((centre.y - t.h / 2) / 10) * 10;
  // Step down (leaving room for labels) until the new part covers nothing.
  const overlaps = c => x < c.x + TYPES[c.type].w + 20 && c.x < x + t.w + 20
    && y < c.y + TYPES[c.type].h + 30 && c.y < y + t.h + 30;
  while (history.present.components.some(overlaps)) y += 20;
  try {
    const added = addComponent(history.present, type, x, y);
    selected = added.id;
    history.commit(added.circuit);
    message(`${t.name} added. Drag it into place, then click two pins to wire them.`);
  } catch (error) { message(error.message); }
  refresh();
}

for (const type of ['INPUT', 'CLOCK', 'OUTPUT', ...GATE_TYPES, 'SRLATCH', 'DFF']) {
  const t = TYPES[type];
  const icon = t.kind === 'gate' ? svg('svg', { viewBox: '0 0 80 60', 'aria-hidden': 'true' }, gateShape(type))
    : h('span', { class: `glyph ${type}`, 'aria-hidden': 'true' }, { INPUT: '⏻', CLOCK: '⎍', OUTPUT: '◉', SRLATCH: 'SR', DFF: 'D' }[type]);
  $('parts').append(h('button', { class: 'part-button', title: t.about, onclick: () => addPart(type) },
    icon, h('span', {}, t.kind === 'gate' ? type : t.name)));
}

// ---- Toolbar ----
for (const example of EXAMPLES) $('examples').append(h('option', { value: example.id }, example.name));
$('examples').addEventListener('change', e => {
  const example = EXAMPLES.find(x => x.id === e.target.value);
  if (example) open(example.build(), `${example.note} (Undo brings back your previous circuit.)`);
  e.target.value = '';
});

function undoRedo(direction) {
  editor.cancelWire();
  if (history[direction]()) { memory = {}; refresh(); }
}
$('undo').onclick = () => undoRedo('undo');
$('redo').onclick = () => undoRedo('redo');
$('delete').onclick = () => selected && actions.remove(selected);
$('reset').onclick = () => {
  stopClock();
  memory = {};
  history.replace(resetInputs(history.present));
  refresh();
  message('Inputs set to 0 and memory cleared.');
};
$('clear').onclick = () => open(emptyCircuit(), 'Circuit cleared. Undo brings it back.');
$('trace').onclick = () => {
  tracing = !tracing;
  $('trace').setAttribute('aria-pressed', String(tracing));
  message(tracing ? 'Signal path on: select a part or wire to see what feeds it and what it feeds.' : '');
  refresh({ save: false });
};
$('tick').onclick = tick;
$('run').onclick = () => {
  if (clockTimer) return stopClock();
  clockTimer = setInterval(tick, 700);
  $('run').textContent = 'Stop';
  $('run').setAttribute('aria-pressed', 'true');
};

$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([serialize(history.present)], { type: 'application/json' }));
  h('a', { href: url, download: 'circuit.logic.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  message('Circuit exported.');
};
$('import').onclick = () => $('file').click();
$('file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 500_000) throw new Error('This file is too large to be a circuit.');
    open(deserialize(await file.text()), `Imported ${file.name}.`);
  } catch (error) { message(error.message); }
});

$('zoom-in').onclick = () => editor.zoom(1.25);
$('zoom-out').onclick = () => editor.zoom(0.8);
$('zoom-fit').onclick = () => editor.fit();

document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) {
    e.preventDefault();
    undoRedo(key === 'y' || e.shiftKey ? 'redo' : 'undo');
  } else if (key === 'escape') {
    if (!editor.cancelWire()) actions.select(null);
    message('');
  }
});

refresh({ save: false });
editor.fit();
new ResizeObserver(() => editor.fit()).observe($('board'));
