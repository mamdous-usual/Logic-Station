// Evaluation is a pure function of (circuit, memory) -> (signals, issues, new memory).
import { TYPES } from './gates.js';

const MAX_EDGE_ROUNDS = 64;
export const pinKey = (id, pin) => `${id}:${pin}`;

/**
 * Dependency order using Tarjan's strongly connected components algorithm.
 * A D flip-flop's outputs come from stored state, so wires INTO it are not
 * combinational dependencies: feedback through a flip-flop is legal.
 * Returns groups in evaluation order; `loop` marks unsupported feedback.
 */
export function dependencyOrder(circuit) {
  const types = new Map(circuit.components.map(c => [c.id, c.type]));
  const next = new Map(circuit.components.map(c => [c.id, []]));
  for (const w of circuit.wires) if (types.get(w.to) !== 'DFF') next.get(w.from).push(w.to);

  const index = new Map(), low = new Map(), stack = [], onStack = new Set(), groups = [];
  function visit(id) {
    index.set(id, index.size);
    low.set(id, index.get(id));
    stack.push(id);
    onStack.add(id);
    for (const n of next.get(id)) {
      if (!index.has(n)) { visit(n); low.set(id, Math.min(low.get(id), low.get(n))); }
      else if (onStack.has(n)) low.set(id, Math.min(low.get(id), index.get(n)));
    }
    if (low.get(id) === index.get(id)) {
      const ids = [];
      let popped;
      do { popped = stack.pop(); onStack.delete(popped); ids.push(popped); } while (popped !== id);
      groups.push({ ids, loop: ids.length > 1 || next.get(id).includes(id) });
    }
  }
  for (const c of circuit.components) if (!index.has(c.id)) visit(c.id);
  return groups.reverse();
}

export function evaluate(circuit, memory = {}) {
  const byId = new Map(circuit.components.map(c => [c.id, c]));
  const drivers = new Map(circuit.wires.map(w => [pinKey(w.to, w.toPin), pinKey(w.from, w.fromPin)]));
  const order = dependencyOrder(circuit);
  const looped = new Set(order.filter(g => g.loop).flatMap(g => g.ids));

  // Copy only the memory that still belongs to a memory component.
  const state = {};
  for (const c of circuit.components) {
    if (TYPES[c.type].kind === 'memory') state[c.id] = { q: 0, clk: null, ...memory[c.id] };
  }

  let outputs;
  const read = (id, pin) => outputs.get(drivers.get(pinKey(id, pin))) ?? null;
  const forbidden = new Set();

  function settle() {
    outputs = new Map();
    forbidden.clear();
    const set = (id, ...values) => values.forEach((v, i) => outputs.set(pinKey(id, i), v));
    const pair = q => [q, q === null ? null : 1 - q];
    // Flip-flop outputs are known up front, whatever order they appear in.
    for (const c of circuit.components) if (c.type === 'DFF' && !looped.has(c.id)) set(c.id, ...pair(state[c.id].q));

    for (const group of order) {
      for (const id of group.ids) {
        const c = byId.get(id);
        const t = TYPES[c.type];
        if (group.loop) { t.outputs.forEach((_, i) => outputs.set(pinKey(id, i), null)); continue; }
        if (t.kind === 'source') set(id, c.value ? 1 : 0);
        else if (t.kind === 'gate') set(id, t.fn(...t.inputs.map((_, i) => read(id, i))));
        else if (c.type === 'SRLATCH') {
          const s = read(id, 0), r = read(id, 1);
          if (s === null || r === null) set(id, null, null); // stored bit is left alone
          else if (s && r) { state[id].q = null; forbidden.add(id); set(id, 0, 0); }
          else {
            if (s) state[id].q = 1;
            if (r) state[id].q = 0;
            set(id, ...pair(state[id].q));
          }
        }
      }
    }
  }

  // Settle, find rising clock edges, update all those flip-flops at once, repeat.
  let unstable = false;
  for (let round = 0; ; round++) {
    settle();
    const updates = [];
    for (const c of circuit.components) {
      if (c.type !== 'DFF' || looped.has(c.id)) continue;
      const clk = read(c.id, 1);
      if (state[c.id].clk === 0 && clk === 1) updates.push([c.id, read(c.id, 0)]);
      state[c.id].clk = clk;
    }
    if (!updates.length) break;
    if (round >= MAX_EDGE_ROUNDS) { unstable = true; break; }
    for (const [id, d] of updates) state[id].q = d;
  }

  const inputs = new Map();
  const issues = [];
  for (const c of circuit.components) {
    const t = TYPES[c.type];
    const open = [];
    t.inputs.forEach((name, i) => {
      inputs.set(pinKey(c.id, i), read(c.id, i));
      if (!drivers.has(pinKey(c.id, i))) open.push(name);
    });
    if (open.length) issues.push({ kind: 'open', ids: [c.id], message: `${c.label}: input ${open.join(' and ')} is not connected.` });
    if (forbidden.has(c.id)) issues.push({ kind: 'forbidden', ids: [c.id], message: `${c.label}: S and R are both 1, which is a forbidden state.` });
  }
  for (const group of order.filter(g => g.loop)) {
    const names = group.ids.map(id => byId.get(id).label).join(', ');
    issues.unshift({ kind: 'loop', ids: group.ids,
      message: `Unsupported feedback loop through ${names}. Its signals are shown as unknown. Use an SR latch or D flip-flop block for memory.` });
  }
  if (unstable) issues.unshift({ kind: 'unstable', ids: [], message: 'The flip-flops did not settle. This circuit keeps clocking itself.' });

  return { outputs, inputs, issues, looped, memory: state };
}
