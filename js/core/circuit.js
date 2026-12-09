// The circuit is a plain, serialisable graph:
//   components: [{ id, type, x, y, label, value? }]
//   wires:      [{ id, from: componentId, fromPin, to: componentId, toPin }]
// Every operation returns a new circuit, which keeps undo/redo trivial.
import { TYPES } from './gates.js';

export const MAX_COMPONENTS = 200;
export const emptyCircuit = () => ({ components: [], wires: [] });

function nextId(list, prefix) {
  let max = 0;
  for (const item of list) max = Math.max(max, Number(item.id.slice(prefix.length)) || 0);
  return `${prefix}${max + 1}`;
}

function defaultLabel(circuit, type) {
  const used = new Set(circuit.components.map(c => c.label));
  if (type === 'INPUT') {
    for (const letter of 'ABCDEFGHIJKLMNOP') if (!used.has(letter)) return letter;
  }
  const base = type === 'INPUT' ? 'IN' : type === 'OUTPUT' ? 'OUT' : type === 'CLOCK' ? 'CLK' : TYPES[type].name;
  let n = 1;
  while (used.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function addComponent(circuit, type, x, y, label) {
  if (!Object.hasOwn(TYPES, type)) throw new Error(`Unknown component type: ${type}`);
  if (circuit.components.length >= MAX_COMPONENTS) throw new Error(`Limit of ${MAX_COMPONENTS} components reached.`);
  const component = { id: nextId(circuit.components, 'c'), type, x, y, label: label || defaultLabel(circuit, type) };
  if (TYPES[type].kind === 'source') component.value = 0;
  return { circuit: { ...circuit, components: [...circuit.components, component] }, id: component.id };
}

/** Returns a human-readable reason when a connection is not allowed, else null. */
export function connectionError(circuit, from, fromPin, to, toPin) {
  const a = circuit.components.find(c => c.id === from);
  const b = circuit.components.find(c => c.id === to);
  if (!a || !b) return 'That component no longer exists.';
  if (!Number.isInteger(fromPin) || fromPin < 0 || fromPin >= TYPES[a.type].outputs.length) return 'A wire must start at an output pin.';
  if (!Number.isInteger(toPin) || toPin < 0 || toPin >= TYPES[b.type].inputs.length) return 'A wire must end at an input pin.';
  if (circuit.wires.some(w => w.to === to && w.toPin === toPin)) return 'That input already has a wire. Delete it first: an input takes one driver.';
  return null;
}

export function connect(circuit, from, fromPin, to, toPin) {
  const error = connectionError(circuit, from, fromPin, to, toPin);
  if (error) throw new Error(error);
  const wire = { id: nextId(circuit.wires, 'w'), from, fromPin, to, toPin };
  return { circuit: { ...circuit, wires: [...circuit.wires, wire] }, id: wire.id };
}

export function updateComponent(circuit, id, patch) {
  return { ...circuit, components: circuit.components.map(c => (c.id === id ? { ...c, ...patch } : c)) };
}

/** Delete a component (with its wires) or a single wire. */
export function remove(circuit, id) {
  return {
    components: circuit.components.filter(c => c.id !== id),
    wires: circuit.wires.filter(w => w.id !== id && w.from !== id && w.to !== id),
  };
}

export const resetInputs = circuit =>
  ({ ...circuit, components: circuit.components.map(c => ('value' in c ? { ...c, value: 0 } : c)) });

export const serialize = circuit => JSON.stringify({ format: 'logic-station', version: 1, ...circuit }, null, 2);

/** Parse an untrusted project file, rebuilding it through the same checks as the editor. */
export function deserialize(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (data?.format !== 'logic-station' || data.version !== 1) throw new Error('This is not a Logic Station version 1 file.');
  if (!Array.isArray(data.components) || !Array.isArray(data.wires)) throw new Error('The file is missing its components or wires.');
  if (data.components.length > MAX_COMPONENTS) throw new Error(`The file has more than ${MAX_COMPONENTS} components.`);

  let circuit = emptyCircuit();
  const ids = new Set();
  for (const c of data.components) {
    const valid = c && typeof c.id === 'string' && /^c\d{1,9}$/.test(c.id) && !ids.has(c.id)
      && Object.hasOwn(TYPES, c.type) && Number.isFinite(c.x) && Number.isFinite(c.y);
    if (!valid) throw new Error('The file contains an invalid component.');
    ids.add(c.id);
    const clean = { id: c.id, type: c.type, x: c.x, y: c.y, label: String(c.label ?? TYPES[c.type].name).slice(0, 16) };
    if (TYPES[c.type].kind === 'source') clean.value = c.value === 1 ? 1 : 0;
    circuit.components.push(clean);
  }
  for (const w of data.wires) {
    if (!w) throw new Error('The file contains an invalid wire.');
    const error = connectionError(circuit, w.from, w.fromPin, w.to, w.toPin);
    if (error) throw new Error(`The file contains an invalid wire. ${error}`);
    circuit = connect(circuit, w.from, w.fromPin, w.to, w.toPin).circuit;
  }
  return circuit;
}
