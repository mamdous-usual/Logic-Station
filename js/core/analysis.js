import { TYPES, formatBit } from './gates.js';
import { dependencyOrder, evaluate, pinKey } from './evaluate.js';

export const MAX_TABLE_INPUTS = 6;

const combinations = n => Array.from({ length: 2 ** n }, (_, row) =>
  Array.from({ length: n }, (_, bit) => (row >> (n - 1 - bit)) & 1));

export function gateTable(type) {
  const t = TYPES[type];
  return {
    headers: [...t.inputs, 'Y'],
    inputCount: t.inputs.length,
    rows: combinations(t.inputs.length).map(bits => [...bits, t.fn(...bits)]),
  };
}

/** Truth table of the whole circuit, or { error } when one would be misleading. */
export function circuitTable(circuit) {
  const switches = circuit.components.filter(c => c.type === 'INPUT');
  const lamps = circuit.components.filter(c => c.type === 'OUTPUT');
  if (circuit.components.some(c => TYPES[c.type].kind === 'memory' || c.type === 'CLOCK'))
    return { error: 'This circuit has a clock or memory, so its output depends on history. A truth table cannot describe it.' };
  if (dependencyOrder(circuit).some(g => g.loop)) return { error: 'No truth table: the circuit contains a feedback loop.' };
  if (!switches.length || !lamps.length) return { error: 'Add at least one switch and one lamp to get a truth table.' };
  if (switches.length > MAX_TABLE_INPUTS) return { error: `Truth tables are limited to ${MAX_TABLE_INPUTS} switches.` };

  const rows = combinations(switches.length).map(bits => {
    const values = new Map(switches.map((c, i) => [c.id, bits[i]]));
    const trial = { ...circuit, components: circuit.components.map(c => (values.has(c.id) ? { ...c, value: values.get(c.id) } : c)) };
    const result = evaluate(trial);
    return [...bits, ...lamps.map(l => result.inputs.get(pinKey(l.id, 0)))];
  });
  return { headers: [...switches, ...lamps].map(c => c.label), inputCount: switches.length, rows,
    current: switches.reduce((n, c) => n * 2 + (c.value ? 1 : 0), 0) };
}

/** Boolean expression for the signal leaving a component. */
export function expressionFor(circuit, id, seen = new Set(), depth = 0) {
  const c = circuit.components.find(x => x.id === id);
  const t = TYPES[c.type];
  if (t.kind === 'source') return c.label;
  if (t.kind === 'memory') return `${c.label}.Q`;
  if (seen.has(id)) return '(loop)';
  if (depth > 6) return '…';
  const path = new Set(seen).add(id);
  const args = t.inputs.map((_, i) => {
    const wire = circuit.wires.find(w => w.to === id && w.toPin === i);
    if (!wire) return '?';
    const source = circuit.components.find(x => x.id === wire.from);
    if (TYPES[source.type].kind === 'memory') return `${source.label}.${TYPES[source.type].outputs[wire.fromPin]}`;
    const text = expressionFor(circuit, wire.from, path, depth + 1);
    return c.type !== 'OUTPUT' && TYPES[source.type].kind === 'gate' && source.type !== 'NOT' && !text.startsWith('¬') ? `(${text})` : text;
  });
  return c.type === 'OUTPUT' ? args[0] : t.expression(...args);
}

/** Everything upstream and downstream of a component or wire, for path highlighting. */
export function tracePath(circuit, selectedId) {
  const ids = new Set();
  const wire = circuit.wires.find(w => w.id === selectedId);
  const walk = (start, fromKey, toKey) => {
    const queue = [start], seen = new Set(queue);
    while (queue.length) {
      const id = queue.shift();
      ids.add(id);
      for (const w of circuit.wires) {
        if (w[fromKey] !== id) continue;
        ids.add(w.id);
        if (!seen.has(w[toKey])) { seen.add(w[toKey]); queue.push(w[toKey]); }
      }
    }
  };
  if (wire) { ids.add(wire.id); walk(wire.from, 'to', 'from'); walk(wire.to, 'from', 'to'); }
  else if (circuit.components.some(c => c.id === selectedId)) { walk(selectedId, 'to', 'from'); walk(selectedId, 'from', 'to'); }
  return ids;
}

export const tableToText = table =>
  [table.headers, ...table.rows.map(r => r.map(formatBit))].map(r => r.join('\t')).join('\n');
