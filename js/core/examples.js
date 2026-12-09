import { emptyCircuit, addComponent, connect } from './circuit.js';

// parts: [key, type, x, y, label]; links: "from[.outPin] > to[.inPin]"
function build(parts, links) {
  let circuit = emptyCircuit();
  const ids = {};
  for (const [key, type, x, y, label] of parts) {
    const added = addComponent(circuit, type, x, y, label);
    circuit = added.circuit;
    ids[key] = added.id;
  }
  for (const link of links) {
    const [a, b] = link.split('>').map(s => s.trim().split('.'));
    circuit = connect(circuit, ids[a[0]], Number(a[1] || 0), ids[b[0]], Number(b[1] || 0)).circuit;
  }
  return circuit;
}

export const EXAMPLES = [
  { id: 'basics', name: 'AND, OR and NOT', note: 'Flip A and B and compare the three lamps.',
    build: () => build([
      ['a', 'INPUT', 40, 70, 'A'], ['b', 'INPUT', 40, 190, 'B'],
      ['and', 'AND', 220, 40], ['or', 'OR', 220, 140], ['not', 'NOT', 220, 240],
      ['x', 'OUTPUT', 400, 50, 'A AND B'], ['y', 'OUTPUT', 400, 150, 'A OR B'], ['z', 'OUTPUT', 400, 250, 'NOT A'],
    ], ['a > and.0', 'b > and.1', 'a > or.0', 'b > or.1', 'a > not', 'and > x', 'or > y', 'not > z']) },
  { id: 'xor', name: 'XOR from NAND gates', note: 'Four NAND gates behave exactly like one XOR. Check the truth table.',
    build: () => build([
      ['a', 'INPUT', 30, 60, 'A'], ['b', 'INPUT', 30, 200, 'B'],
      ['n1', 'NAND', 160, 130], ['n2', 'NAND', 300, 70], ['n3', 'NAND', 300, 190], ['n4', 'NAND', 440, 130],
      ['x', 'XOR', 440, 270], ['y', 'OUTPUT', 580, 140, 'NANDs'], ['z', 'OUTPUT', 580, 280, 'XOR'],
    ], ['a > n1.0', 'b > n1.1', 'a > n2.0', 'n1 > n2.1', 'n1 > n3.0', 'b > n3.1', 'n2 > n4.0', 'n3 > n4.1', 'n4 > y', 'a > x.0', 'b > x.1', 'x > z']) },
  { id: 'half', name: 'Half adder', note: 'Adds two bits. SUM is XOR, CARRY is AND.',
    build: () => build([
      ['a', 'INPUT', 60, 70, 'A'], ['b', 'INPUT', 60, 190, 'B'],
      ['x', 'XOR', 260, 70], ['g', 'AND', 260, 180],
      ['s', 'OUTPUT', 460, 80, 'SUM'], ['c', 'OUTPUT', 460, 190, 'CARRY'],
    ], ['a > x.0', 'b > x.1', 'a > g.0', 'b > g.1', 'x > s', 'g > c']) },
  { id: 'full', name: 'Full adder', note: 'Two half adders and an OR add three bits, including a carry in.',
    build: () => build([
      ['a', 'INPUT', 30, 50, 'A'], ['b', 'INPUT', 30, 130, 'B'], ['ci', 'INPUT', 30, 250, 'C in'],
      ['x1', 'XOR', 180, 70], ['x2', 'XOR', 360, 90], ['g1', 'AND', 360, 200], ['g2', 'AND', 180, 300], ['or', 'OR', 500, 260],
      ['s', 'OUTPUT', 640, 100, 'SUM'], ['co', 'OUTPUT', 640, 270, 'C out'],
    ], ['a > x1.0', 'b > x1.1', 'x1 > x2.0', 'ci > x2.1', 'x1 > g1.0', 'ci > g1.1', 'a > g2.0', 'b > g2.1', 'g1 > or.0', 'g2 > or.1', 'x2 > s', 'or > co']) },
  { id: 'mux', name: '2-to-1 selector', note: 'SEL chooses which data switch reaches the lamp.',
    build: () => build([
      ['d0', 'INPUT', 40, 50, 'D0'], ['d1', 'INPUT', 40, 230, 'D1'], ['s', 'INPUT', 40, 140, 'SEL'],
      ['n', 'NOT', 170, 130], ['g0', 'AND', 300, 60], ['g1', 'AND', 300, 210], ['or', 'OR', 440, 130],
      ['y', 'OUTPUT', 580, 140, 'Y'],
    ], ['s > n', 'd0 > g0.0', 'n > g0.1', 's > g1.0', 'd1 > g1.1', 'g0 > or.0', 'g1 > or.1', 'or > y']) },
  { id: 'sr', name: 'SR latch memory', note: 'Turn SET on and off: Q stays 1. Then pulse RESET. Try both together.',
    build: () => build([
      ['s', 'INPUT', 60, 80, 'SET'], ['r', 'INPUT', 60, 200, 'RESET'], ['m', 'SRLATCH', 260, 120, 'Latch'],
      ['q', 'OUTPUT', 450, 100, 'Q'], ['nq', 'OUTPUT', 450, 180, 'Q̄'],
    ], ['s > m.0', 'r > m.1', 'm.0 > q', 'm.1 > nq']) },
  { id: 'counter', name: '2-bit counter', note: 'Press Tick or Run. Two flip-flops count 00, 01, 10, 11.',
    build: () => build([
      ['clk', 'CLOCK', 30, 130, 'CLK'], ['f0', 'DFF', 190, 90, 'FF0'], ['f1', 'DFF', 390, 90, 'FF1'],
      ['q0', 'OUTPUT', 330, 230, 'Bit 0'], ['q1', 'OUTPUT', 530, 230, 'Bit 1'],
    ], ['clk > f0.1', 'f0.1 > f0.0', 'f0.1 > f1.1', 'f1.1 > f1.0', 'f0.0 > q0', 'f1.0 > q1']) },
];
