import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, GATE_TYPES } from '../js/core/gates.js';
import { emptyCircuit, addComponent, connect, connectionError, remove, updateComponent, serialize, deserialize } from '../js/core/circuit.js';
import { evaluate, pinKey } from '../js/core/evaluate.js';
import { gateTable, circuitTable, expressionFor, tracePath } from '../js/core/analysis.js';
import { History } from '../js/core/history.js';
import { EXAMPLES } from '../js/core/examples.js';

const example = id => EXAMPLES.find(e => e.id === id).build();
const find = (c, label) => c.components.find(x => x.label === label);
const set = (c, label, value) => updateComponent(c, find(c, label).id, { value });
const lamp = (c, r, label) => r.inputs.get(pinKey(find(c, label).id, 0));

const TRUTH = { AND: [0, 0, 0, 1], OR: [0, 1, 1, 1], NOT: [1, 0], XOR: [0, 1, 1, 0],
  NAND: [1, 1, 1, 0], NOR: [1, 0, 0, 0], XNOR: [1, 0, 0, 1] };

for (const type of GATE_TYPES) {
  test(`${type} truth table`, () => assert.deepEqual(gateTable(type).rows.map(r => r.at(-1)), TRUTH[type]));
}

test('unknown inputs only resolve when the output is already decided', () => {
  assert.equal(TYPES.AND.fn(0, null), 0);
  assert.equal(TYPES.AND.fn(1, null), null);
  assert.equal(TYPES.OR.fn(1, null), 1);
  assert.equal(TYPES.XOR.fn(1, null), null);
  assert.equal(TYPES.NOT.fn(null), null);
});

test('half and full adders add correctly', () => {
  for (const [a, b] of circuitTable(example('half')).rows.map(r => r.slice(0, 2))) {
    const row = circuitTable(example('half')).rows[a * 2 + b];
    assert.deepEqual(row.slice(2), [(a + b) & 1, (a + b) >> 1]);
  }
  for (const [a, b, c, sum, carry] of circuitTable(example('full')).rows) assert.equal(carry * 2 + sum, a + b + c);
});

test('NAND construction matches XOR; selector selects', () => {
  for (const row of circuitTable(example('xor')).rows) assert.equal(row[2], row[3]);
  const table = circuitTable(example('mux'));
  for (const row of table.rows) {
    const v = Object.fromEntries(table.headers.map((h, i) => [h, row[i]]));
    assert.equal(v.Y, v.SEL ? v.D1 : v.D0);
  }
});

test('evaluation does not depend on the order components were added', () => {
  const c = example('full');
  const reversed = { components: [...c.components].reverse(), wires: [...c.wires].reverse() };
  assert.deepEqual(circuitTable(reversed).rows.length, 8);
  const lit = set(set(reversed, 'A', 1), 'B', 1);
  assert.equal(lamp(lit, evaluate(lit), 'C out'), 1);
});

test('feedback loops are reported and read as unknown', () => {
  let c = emptyCircuit();
  c = addComponent(c, 'NOT', 0, 0).circuit;
  c = addComponent(c, 'OUTPUT', 100, 0).circuit;
  c = connect(c, 'c1', 0, 'c1', 0).circuit;
  c = connect(c, 'c1', 0, 'c2', 0).circuit;
  const r = evaluate(c);
  assert.equal(r.issues[0].kind, 'loop');
  assert.equal(r.inputs.get('c2:0'), null);
  assert.match(circuitTable(c).error, /feedback/);
});

test('disconnected inputs are reported', () => {
  const c = addComponent(emptyCircuit(), 'AND', 0, 0).circuit;
  assert.equal(evaluate(c).issues[0].kind, 'open');
});

test('invalid connections are refused', () => {
  const c = example('half');
  const [a, gate] = [find(c, 'A').id, find(c, 'XOR 1').id];
  assert.match(connectionError(c, a, 0, gate, 0), /already/);
  assert.match(connectionError(c, a, 1, gate, 0), /output pin/);
  assert.match(connectionError(c, gate, 0, a, 0), /input pin/);
});

test('SR latch sets, holds, resets and flags S=R=1', () => {
  let c = example('sr'), memory = {};
  const step = (s, r) => {
    c = set(set(c, 'SET', s), 'RESET', r);
    const result = evaluate(c, memory);
    memory = result.memory;
    return [lamp(c, result, 'Q'), lamp(c, result, 'Q̄'), result.issues.map(i => i.kind)];
  };
  assert.deepEqual(step(1, 0), [1, 0, []]);
  assert.deepEqual(step(0, 0), [1, 0, []]);
  assert.deepEqual(step(0, 1), [0, 1, []]);
  assert.deepEqual(step(0, 0), [0, 1, []]);
  assert.deepEqual(step(1, 1), [0, 0, ['forbidden']]);
  assert.deepEqual(step(0, 0), [null, null, []]);
  assert.match(circuitTable(c).error, /memory/);
});

test('counter advances on rising edges only', () => {
  let c = example('counter'), memory = evaluate(c).memory;
  const seen = [];
  for (let i = 0; i < 10; i++) {
    c = set(c, 'CLK', (i + 1) % 2);
    const r = evaluate(c, memory);
    memory = r.memory;
    seen.push(lamp(c, r, 'Bit 1') * 2 + lamp(c, r, 'Bit 0'));
    assert.equal(r.issues.length, 0);
  }
  assert.deepEqual(seen, [1, 1, 2, 2, 3, 3, 0, 0, 1, 1]);
});

test('every example loads without issues', () => {
  for (const e of EXAMPLES) assert.deepEqual(evaluate(e.build()).issues, [], e.id);
});

test('serialisation round-trips and rejects bad files', () => {
  const c = example('full');
  assert.deepEqual(deserialize(serialize(c)), c);
  assert.throws(() => deserialize('{'), /JSON/);
  assert.throws(() => deserialize('{}'), /not a Logic Station/);
  const file = parts => JSON.stringify({ format: 'logic-station', version: 1, components: parts, wires: [] });
  assert.throws(() => deserialize(file([{ id: 'c1', type: 'toString', x: 0, y: 0 }])), /invalid component/);
  assert.throws(() => deserialize(file([null])), /invalid component/);
});

test('delete removes attached wires; undo keeps live switch positions', () => {
  const start = example('half');
  const history = new History(start);
  history.commit(remove(start, find(start, 'SUM').id));
  assert.equal(history.present.wires.length, start.wires.length - 1);
  history.replace(set(history.present, 'A', 1));
  history.undo();
  assert.equal(history.present.wires.length, start.wires.length);
  assert.equal(find(history.present, 'A').value, 1);
  history.redo();
  assert.equal(find(history.present, 'SUM'), undefined);
});

test('expressions and signal paths', () => {
  const c = example('full');
  assert.equal(expressionFor(c, find(c, 'SUM').id), '(A ⊕ B) ⊕ C in');
  const path = tracePath(c, find(c, 'SUM').id);
  assert.ok(path.has(find(c, 'A').id));
  assert.ok(!path.has(find(c, 'C out').id));
});
