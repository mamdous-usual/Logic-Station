// Signal values are 0, 1 or null (unknown). Gates use three-valued (Kleene) logic:
// an output is known only when the known inputs already decide it.
const not = a => (a === null ? null : a ? 0 : 1);
const and = (a, b) => (a === 0 || b === 0 ? 0 : a === 1 && b === 1 ? 1 : null);
const or = (a, b) => (a === 1 || b === 1 ? 1 : a === 0 && b === 0 ? 0 : null);
const xor = (a, b) => (a === null || b === null ? null : a ^ b);

const gate = (name, inputs, fn, expression, about) =>
  ({ kind: 'gate', name, inputs, outputs: ['Y'], w: 80, h: 60, fn, expression, about });

export const TYPES = {
  INPUT: { kind: 'source', name: 'Switch', inputs: [], outputs: ['Y'], w: 70, h: 40,
    about: 'A one-bit input that you set by hand.' },
  CLOCK: { kind: 'source', name: 'Clock', inputs: [], outputs: ['Y'], w: 70, h: 40,
    about: 'A one-bit source that alternates when you tick or run it.' },
  OUTPUT: { kind: 'sink', name: 'Lamp', inputs: ['A'], outputs: [], w: 60, h: 40,
    about: 'Shows the value on the wire connected to it.' },
  AND: gate('AND', ['A', 'B'], (a, b) => and(a, b), (a, b) => `${a} · ${b}`, '1 only when both inputs are 1.'),
  OR: gate('OR', ['A', 'B'], (a, b) => or(a, b), (a, b) => `${a} + ${b}`, '1 when at least one input is 1.'),
  NOT: gate('NOT', ['A'], a => not(a), a => `¬${a}`, 'Inverts its single input.'),
  XOR: gate('XOR', ['A', 'B'], (a, b) => xor(a, b), (a, b) => `${a} ⊕ ${b}`, '1 when the inputs differ.'),
  NAND: gate('NAND', ['A', 'B'], (a, b) => not(and(a, b)), (a, b) => `¬(${a} · ${b})`, '0 only when both inputs are 1. Any logic can be built from NAND alone.'),
  NOR: gate('NOR', ['A', 'B'], (a, b) => not(or(a, b)), (a, b) => `¬(${a} + ${b})`, '1 only when both inputs are 0.'),
  XNOR: gate('XNOR', ['A', 'B'], (a, b) => not(xor(a, b)), (a, b) => `¬(${a} ⊕ ${b})`, '1 when the inputs are equal.'),
  SRLATCH: { kind: 'memory', name: 'SR latch', inputs: ['S', 'R'], outputs: ['Q', 'Q̄'], w: 80, h: 80,
    about: 'Remembers one bit. S=1 sets, R=1 resets, both 0 holds. S=R=1 is forbidden: both outputs read 0 and the stored bit becomes unknown.' },
  DFF: { kind: 'memory', name: 'D flip-flop', inputs: ['D', 'CLK'], outputs: ['Q', 'Q̄'], w: 80, h: 80,
    about: 'Copies D into Q only at the instant CLK rises from 0 to 1.' },
};

export const GATE_TYPES = ['AND', 'OR', 'NOT', 'XOR', 'NAND', 'NOR', 'XNOR'];

export function pinPosition(component, side, index) {
  const t = TYPES[component.type];
  const count = side === 'in' ? t.inputs.length : t.outputs.length;
  const y = count === 1 ? t.h / 2 : index === 0 ? t.h / 4 : (t.h * 3) / 4;
  return { x: component.x + (side === 'in' ? 0 : t.w), y: component.y + y };
}

export const formatBit = v => (v === null ? '?' : String(v));
