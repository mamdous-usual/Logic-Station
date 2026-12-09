// Undo/redo over immutable circuit snapshots. Switch positions are live controls,
// not edits, so undo and redo keep the current position of surviving switches.
export class History {
  constructor(initial, limit = 100) {
    this.present = initial;
    this.past = [];
    this.future = [];
    this.limit = limit;
  }
  commit(next, before = this.present) {
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.present = next;
  }
  /** Change without creating an undo step (switch toggles, drag previews). */
  replace(next) { this.present = next; }
  undo() { return this.#move(this.past, this.future); }
  redo() { return this.#move(this.future, this.past); }
  #move(source, target) {
    if (!source.length) return false;
    const live = new Map(this.present.components.filter(c => 'value' in c).map(c => [c.id, c]));
    target.push(this.present);
    const snapshot = source.pop();
    this.present = { ...snapshot, components: snapshot.components.map(c => {
      const now = live.get(c.id);
      return now && now.type === c.type ? { ...c, value: now.value } : c;
    }) };
    return true;
  }
}
