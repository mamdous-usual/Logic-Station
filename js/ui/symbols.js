import { TYPES, formatBit } from '../core/gates.js';

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

// Distinctive-shape gate bodies, drawn in an 80 x 60 box.
const AND_BODY = 'M16 6H38a24 24 0 0 1 0 48H16Z';
const OR_BODY = 'M14 6Q50 6 66 30Q50 54 14 54Q28 30 14 6Z';
const NOT_BODY = 'M18 8L60 30L18 52Z';
const SHAPES = {
  AND: [AND_BODY, 62], NAND: [AND_BODY, 62, true], OR: [OR_BODY, 66], NOR: [OR_BODY, 66, true],
  XOR: [OR_BODY, 66, false, true], XNOR: [OR_BODY, 66, true, true], NOT: [NOT_BODY, 60, true],
};

/** The gate drawing, including the short leads to its pins. */
export function gateShape(type) {
  const [path, tip, bubble, extraArc] = SHAPES[type];
  const g = svg('g', { class: 'symbol' });
  const inY = type === 'NOT' ? [30] : [15, 45];
  const curved = path === OR_BODY;
  for (const y of inY) g.append(svg('path', { class: 'lead', d: `M0 ${y}H${curved ? (extraArc ? 15 : 22) : 18}` }));
  g.append(svg('path', { class: 'lead', d: `M${tip + (bubble ? 9 : 0)} 30H80` }));
  g.append(svg('path', { class: 'body', d: path }));
  if (extraArc) g.append(svg('path', { class: 'arc', d: 'M7 6Q21 30 7 54' }));
  if (bubble) g.append(svg('circle', { class: 'body', cx: tip + 4.5, cy: 30, r: 4.5 }));
  return g;
}

export function text(x, y, content, cls, anchor = 'middle') {
  const el = svg('text', { x, y, class: cls, 'text-anchor': anchor });
  el.textContent = content;
  return el;
}

/** Body of any component, in local coordinates. */
export function componentBody(c, value) {
  const t = TYPES[c.type];
  const g = svg('g');
  if (t.kind === 'gate') {
    g.append(gateShape(c.type), text(c.type === 'NOT' ? 32 : 37, 33.5, c.type, 'gate-name'));
  } else if (t.kind === 'source') {
    g.append(svg('rect', { class: 'body', width: 70, height: 40, rx: 8 }));
    const toggle = svg('g', { class: `toggle v${value}`, 'data-toggle': c.id });
    toggle.append(svg('rect', { x: 6, y: 8, width: 40, height: 24, rx: 12 }),
      svg('circle', { cx: value ? 34 : 18, cy: 20, r: 9 }));
    g.append(toggle, text(58, 25, String(value), 'bit'));
    g.append(text(35, -7, c.label, 'label'));
  } else if (t.kind === 'sink') {
    g.append(svg('rect', { class: 'body', width: 60, height: 40, rx: 8 }),
      svg('circle', { class: `lamp v${formatBit(value)}`, cx: 22, cy: 20, r: 12 }),
      text(47, 25, formatBit(value), 'bit'), text(30, -7, c.label, 'label'));
  } else {
    g.append(svg('rect', { class: 'body', width: 80, height: 80, rx: 6 }));
    t.inputs.forEach((name, i) => g.append(text(9, i ? 64 : 24, name, 'pin-name', 'start')));
    t.outputs.forEach((name, i) => g.append(text(71, i ? 64 : 24, name, 'pin-name', 'end')));
    g.append(text(40, 44, c.type === 'DFF' ? 'D-FF' : 'SR', 'gate-name'), text(40, -7, c.label, 'label'));
  }
  return g;
}
