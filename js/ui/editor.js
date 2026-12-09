// SVG workbench: draws the circuit and turns pointer/keyboard gestures into actions.
// It owns only view state (pan, zoom, pending wire). The circuit lives in main.js.
import { TYPES, pinPosition, formatBit } from '../core/gates.js';
import { pinKey } from '../core/evaluate.js';
import { svg, componentBody } from './symbols.js';

const GRID = 10;
const snap = v => Math.round(v / GRID) * GRID;

function wirePath(a, b) {
  if (b.x < a.x + 20) { // feedback: loop underneath so the wire is not hidden behind parts
    const low = Math.max(a.y, b.y) + 50;
    return `M${a.x} ${a.y}C${a.x + 40} ${a.y} ${a.x + 40} ${low} ${a.x} ${low}L${b.x} ${low}C${b.x - 40} ${low} ${b.x - 40} ${b.y} ${b.x} ${b.y}`;
  }
  const bend = Math.max(30, Math.abs(b.x - a.x) / 2);
  return `M${a.x} ${a.y}C${a.x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`;
}

export class Editor {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions;
    this.view = { x: 0, y: 0, k: 1 };
    this.pending = null; // { id, side, pin } while a wire is being made
    this.drag = null;
    this.pointers = new Map();
    this.model = null;

    this.scene = svg('g');
    this.preview = svg('path', { class: 'preview' });
    root.append(this.scene, this.preview);

    root.addEventListener('pointerdown', e => this.#down(e));
    root.addEventListener('pointermove', e => this.#move(e));
    root.addEventListener('pointerup', e => this.#up(e));
    root.addEventListener('pointercancel', e => this.#up(e, true));
    root.addEventListener('keydown', e => this.#key(e));
    root.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * 0.0015), this.#local(e));
    }, { passive: false });
  }

  #local(e) {
    const r = this.root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  #world(p) { return { x: (p.x - this.view.x) / this.view.k, y: (p.y - this.view.y) / this.view.k }; }

  centre() {
    const r = this.root.getBoundingClientRect();
    return this.#world({ x: r.width / 2, y: r.height / 2 });
  }

  zoom(factor, at) {
    const r = this.root.getBoundingClientRect();
    const p = at || { x: r.width / 2, y: r.height / 2 };
    const k = Math.min(2.5, Math.max(0.25, this.view.k * factor));
    const w = this.#world(p);
    this.view = { k, x: p.x - w.x * k, y: p.y - w.y * k };
    this.#applyView();
  }

  fit() {
    const cs = this.model?.circuit.components || [];
    const r = this.root.getBoundingClientRect();
    if (!cs.length) { this.view = { x: 0, y: 0, k: 1 }; return this.#applyView(); }
    const x0 = Math.min(...cs.map(c => c.x)) - 30, y0 = Math.min(...cs.map(c => c.y)) - 40;
    const x1 = Math.max(...cs.map(c => c.x + TYPES[c.type].w)) + 30, y1 = Math.max(...cs.map(c => c.y + TYPES[c.type].h)) + 30;
    const k = Math.max(0.25, Math.min(1.4, r.width / (x1 - x0), r.height / (y1 - y0)));
    this.view = { k, x: (r.width - (x0 + x1) * k) / 2, y: (r.height - (y0 + y1) * k) / 2 };
    this.#applyView();
  }

  #applyView() {
    const { x, y, k } = this.view;
    const transform = `translate(${x} ${y}) scale(${k})`;
    this.scene.setAttribute('transform', transform);
    this.preview.setAttribute('transform', transform);
    this.root.style.backgroundPosition = `${x}px ${y}px`;
    this.root.style.backgroundSize = `${20 * k}px ${20 * k}px`;
  }

  cancelWire() {
    if (!this.pending) return false;
    this.pending = null;
    this.preview.removeAttribute('d');
    this.render(this.model);
    return true;
  }

  render(model) {
    this.model = model;
    const { circuit, result, selected, trace } = model;
    const focused = document.activeElement?.closest?.('#board [data-focus]')?.dataset.focus;
    const byId = new Map(circuit.components.map(c => [c.id, c]));
    const dim = id => (trace && !trace.has(id) ? ' dim' : '');
    this.scene.replaceChildren();

    for (const w of circuit.wires) {
      const from = byId.get(w.from), to = byId.get(w.to);
      const value = formatBit(result.outputs.get(pinKey(w.from, w.fromPin)) ?? null);
      const d = wirePath(pinPosition(from, 'out', w.fromPin), pinPosition(to, 'in', w.toPin));
      const g = svg('g', {
        class: `wire v${value}${selected === w.id ? ' selected' : ''}${trace?.has(w.id) ? ' traced' : ''}${dim(w.id)}`,
        'data-wire': w.id, 'data-focus': w.id, tabindex: 0, role: 'button',
        'aria-label': `Wire from ${from.label} to ${to.label}, value ${value}`,
      }, svg('path', { class: 'hit', d }), svg('path', { class: 'line', d }));
      this.scene.append(g);
    }

    for (const c of circuit.components) {
      const t = TYPES[c.type];
      const value = t.kind === 'sink' ? result.inputs.get(pinKey(c.id, 0)) ?? null
        : result.outputs.get(pinKey(c.id, 0)) ?? null;
      const g = svg('g', {
        class: `part ${t.kind}${selected === c.id ? ' selected' : ''}${result.looped.has(c.id) ? ' looped' : ''}${dim(c.id)}`,
        transform: `translate(${c.x} ${c.y})`, 'data-part': c.id, 'data-focus': c.id, tabindex: 0, role: 'button',
        'aria-label': `${t.name} ${c.label}, ${t.kind === 'sink' ? 'reads' : 'output'} ${formatBit(value)}`,
      });
      g.append(svg('rect', { class: 'halo', x: -6, y: -6, width: t.w + 12, height: t.h + 12, rx: 10 }),
        componentBody(c, t.kind === 'source' ? c.value : value));
      for (const side of ['in', 'out']) {
        (side === 'in' ? t.inputs : t.outputs).forEach((name, i) => {
          const p = pinPosition(c, side, i);
          const v = side === 'in' ? result.inputs.get(pinKey(c.id, i)) : result.outputs.get(pinKey(c.id, i));
          const active = this.pending && this.pending.id === c.id && this.pending.side === side && this.pending.pin === i;
          const pin = svg('g', { class: `pin v${formatBit(v ?? null)}${active ? ' active' : ''}`, 'data-pin': `${c.id},${side},${i}` });
          pin.append(svg('circle', { class: 'hit', cx: p.x - c.x, cy: p.y - c.y, r: 13 }),
            svg('circle', { class: 'dot', cx: p.x - c.x, cy: p.y - c.y, r: 5 }));
          g.append(pin);
        });
      }
      this.scene.append(g);
    }
    this.#applyView();
    if (focused) this.scene.querySelector(`[data-focus="${focused}"]`)?.focus({ preventScroll: true });
  }

  #pinAt(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pin]');
    if (!el) return null;
    const [id, side, pin] = el.dataset.pin.split(',');
    return { id, side, pin: Number(pin) };
  }

  /** Try to join two pins, in either order. */
  #join(a, b) {
    if (a.side === b.side) return this.actions.message(`Connect an output to an input, not two ${a.side === 'in' ? 'inputs' : 'outputs'}.`);
    const [out, into] = a.side === 'out' ? [a, b] : [b, a];
    this.actions.connect(out.id, out.pin, into.id, into.pin);
  }

  #down(e) {
    if (e.button > 0) return;
    e.preventDefault();
    this.root.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.#local(e));
    if (this.pointers.size === 2) { // start pinch
      if (this.drag?.moved && this.drag.type === 'part') this.actions.endMove(this.drag.before);
      const [a, b] = [...this.pointers.values()];
      this.drag = { type: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y) };
      return;
    }
    const start = this.#local(e);
    const pin = e.target.closest('[data-pin]');
    const toggle = e.target.closest('[data-toggle]');
    const part = e.target.closest('[data-part]');
    const wire = e.target.closest('[data-wire]');
    if (pin) {
      const [id, side, index] = pin.dataset.pin.split(',');
      this.drag = { type: 'wire', from: { id, side, pin: Number(index) }, start };
    } else if (toggle) {
      this.drag = null;
      this.actions.toggle(toggle.dataset.toggle);
    } else if (part) {
      const id = part.dataset.part;
      const c = this.model.circuit.components.find(x => x.id === id);
      this.drag = { type: 'part', id, start, origin: { x: c.x, y: c.y }, before: this.model.circuit, moved: false };
      this.actions.select(id);
      this.scene.querySelector(`[data-focus="${id}"]`)?.focus({ preventScroll: true });
    } else if (wire) {
      this.drag = null;
      this.actions.select(wire.dataset.wire);
      this.scene.querySelector(`[data-focus="${wire.dataset.wire}"]`)?.focus({ preventScroll: true });
    } else {
      this.drag = { type: 'pan', start, origin: { ...this.view }, moved: false };
    }
  }

  #drawPreview(p) {
    const c = this.model.circuit.components.find(x => x.id === this.pending.id);
    const a = pinPosition(c, this.pending.side, this.pending.pin);
    const b = this.#world(p);
    this.preview.setAttribute('d', this.pending.side === 'out' ? wirePath(a, b) : wirePath(b, a));
  }

  #move(e) {
    const p = this.#local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    const d = this.drag;
    if (d?.type === 'pinch' && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      this.zoom(distance / d.distance, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      d.distance = distance;
      return;
    }
    const far = d?.start && Math.hypot(p.x - d.start.x, p.y - d.start.y) > 4;
    if (d?.type === 'wire' && far) { this.pending = d.from; d.moved = true; }
    if (this.pending) this.#drawPreview(p);
    if (!d || (!far && !d.moved)) return;
    d.moved = true;
    if (d.type === 'pan') {
      this.view.x = d.origin.x + p.x - d.start.x;
      this.view.y = d.origin.y + p.y - d.start.y;
      this.#applyView();
    } else if (d.type === 'part') {
      this.actions.move(d.id, snap(d.origin.x + (p.x - d.start.x) / this.view.k), snap(d.origin.y + (p.y - d.start.y) / this.view.k));
    }
  }

  #up(e, cancelled = false) {
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.type === 'part' && d.moved) this.actions.endMove(d.before);
    if (d.type === 'pan' && !d.moved && !cancelled) { this.cancelWire(); this.actions.select(null); }
    if (d.type !== 'wire') return;

    const target = cancelled ? null : this.#pinAt(e);
    if (d.moved) { // drag from pin to pin
      this.pending = null;
      this.preview.removeAttribute('d');
      if (target) this.#join(d.from, target);
      else this.render(this.model);
    } else if (!cancelled) this.pickPin(d.from); // tap pin, then tap pin
  }

  pickPin(pin) {
    const first = this.pending;
    if (!first) {
      this.pending = pin;
      this.actions.message('Now click a pin to finish the wire. Press Esc to cancel.');
      this.render(this.model);
      return;
    }
    this.pending = null;
    this.preview.removeAttribute('d');
    if (first.id === pin.id && first.side === pin.side && first.pin === pin.pin) this.render(this.model);
    else this.#join(first, pin);
    this.render(this.model);
  }

  #key(e) {
    const part = e.target.closest('[data-part]');
    const wire = e.target.closest('[data-wire]');
    const id = part?.dataset.part || wire?.dataset.wire;
    if (!id) return;
    const step = e.shiftKey ? 50 : GRID;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const c = this.model.circuit.components.find(x => x.id === id);
      if (c && TYPES[c.type].kind === 'source' && this.model.selected === id) this.actions.toggle(id);
      else this.actions.select(id);
    } else if (delta && part) {
      e.preventDefault();
      const c = this.model.circuit.components.find(x => x.id === id);
      const before = this.model.circuit;
      this.actions.select(id);
      this.actions.move(id, c.x + delta[0], c.y + delta[1]);
      this.actions.endMove(before);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.actions.remove(id);
    }
  }
}
