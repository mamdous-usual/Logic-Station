// Side panels: inspector, input/output list, truth table and diagnostics.
import { TYPES, GATE_TYPES, formatBit } from '../core/gates.js';
import { pinKey } from '../core/evaluate.js';
import { gateTable, circuitTable, expressionFor } from '../core/analysis.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.filter(c => c != null && c !== false));
  return el;
}

const bit = v => h('span', { class: `chip v${formatBit(v)}` }, formatBit(v));

function table(data, currentRow) {
  return h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, ...data.headers.map((n, i) => h('th', { class: i === data.inputCount ? 'split' : '' }, n)))),
    h('tbody', {}, ...data.rows.map((row, r) => h('tr', { class: r === currentRow ? 'current' : '' },
      ...row.map((v, i) => h('td', { class: `${i === data.inputCount ? 'split ' : ''}v${formatBit(v)}` }, formatBit(v))))))));
}

export function renderInspector(root, { circuit, result, selected }, actions) {
  const focused = root.contains(document.activeElement) ? document.activeElement.id : null;
  const c = circuit.components.find(x => x.id === selected);
  const w = circuit.wires.find(x => x.id === selected);
  const nameOf = id => circuit.components.find(x => x.id === id).label;
  const del = () => h('button', { class: 'danger', id: 'inspector-delete', onclick: () => actions.remove(selected) }, 'Delete');
  const nodes = [h('h2', {}, 'Selection')];

  if (w) {
    nodes.push(h('p', {}, `Wire: ${nameOf(w.from)} → ${nameOf(w.to)} `, bit(result.outputs.get(pinKey(w.from, w.fromPin)) ?? null)), del());
  } else if (!c) {
    nodes.push(h('p', { class: 'muted' }, 'Select a part to see its truth table and Boolean expression, rename it, or wire it without dragging.'));
  } else {
    const t = TYPES[c.type];
    nodes.push(
      h('p', { class: 'kind' }, t.name), h('p', {}, t.about),
      h('label', { for: 'rename' }, 'Name'),
      h('input', { id: 'rename', value: c.label, maxlength: 16, onchange: e => actions.rename(c.id, e.target.value) }));

    t.inputs.forEach((pinName, i) => {
      const wire = circuit.wires.find(x => x.to === c.id && x.toPin === i);
      const select = h('select', { id: `source-${i}`, onchange: e => actions.rewire(c.id, i, e.target.value) },
        h('option', { value: '' }, 'Not connected'),
        ...circuit.components.flatMap(src => TYPES[src.type].outputs.map((out, o) => h('option', {
          value: `${src.id}:${o}`, selected: wire?.from === src.id && wire.fromPin === o,
        }, TYPES[src.type].outputs.length > 1 ? `${src.label} ${out}` : src.label))));
      nodes.push(h('label', { for: `source-${i}` }, `Input ${pinName} comes from`), select);
    });

    if (t.kind !== 'source') {
      nodes.push(h('h3', {}, 'Expression'),
        h('p', { class: 'expression' }, t.kind === 'memory'
          ? (c.type === 'DFF' ? 'On a rising CLK edge: Q ← D' : 'Q ← S + (¬R · Q), with S · R = 0')
          : `${c.label} = ${expressionFor(circuit, c.id)}`));
    }
    if (GATE_TYPES.includes(c.type)) {
      const inputs = t.inputs.map((_, i) => result.inputs.get(pinKey(c.id, i)));
      const row = inputs.some(v => v === null) ? -1 : inputs.reduce((n, v) => n * 2 + v, 0);
      nodes.push(h('h3', {}, `${c.type} truth table`), table(gateTable(c.type), row));
    }
    nodes.push(del());
  }
  root.replaceChildren(...nodes);
  if (focused) root.querySelector(`#${focused}`)?.focus();
}

export function renderIO(root, { circuit, result }, actions) {
  const focused = root.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const switches = circuit.components.filter(c => TYPES[c.type].kind === 'source');
  const lamps = circuit.components.filter(c => c.type === 'OUTPUT');
  root.replaceChildren(
    h('h2', {}, 'Inputs'),
    switches.length ? h('div', { class: 'io' }, ...switches.map(c => h('button', {
      class: `switch v${c.value}`, 'data-id': c.id, 'aria-pressed': String(!!c.value), onclick: () => actions.toggle(c.id),
    }, h('span', {}, c.label), h('strong', {}, String(c.value))))) : h('p', { class: 'muted' }, 'No switches yet. Add one from the parts bar.'),
    h('h2', {}, 'Outputs'),
    lamps.length ? h('div', { class: 'io' }, ...lamps.map(c => {
      const v = result.inputs.get(pinKey(c.id, 0));
      return h('div', { class: `readout v${formatBit(v)}` }, h('span', {}, c.label), h('strong', {}, formatBit(v)));
    })) : h('p', { class: 'muted' }, 'No lamps yet.'));
  if (focused) root.querySelector(`[data-id="${focused}"]`)?.focus();
}

export function renderTable(root, { circuit }, actions) {
  const data = circuitTable(circuit);
  root.replaceChildren(h('h2', {}, 'Circuit truth table'),
    data.error ? h('p', { class: 'muted' }, data.error) : table(data, data.current),
    data.error ? '' : h('button', { onclick: () => actions.copyTable(data) }, 'Copy table'));
}

export function renderIssues(root, { result }, actions) {
  const list = result.issues;
  root.replaceChildren(h('h2', {}, 'Circuit check'),
    list.length ? h('ul', { class: 'issues' }, ...list.map(issue => h('li', { class: issue.kind },
      issue.ids.length ? h('button', { onclick: () => actions.select(issue.ids[0]) }, issue.message) : issue.message)))
      : h('p', { class: 'ok' }, 'No problems found.'));
}
