// The draft plan and its history. `edit` snapshots the plan, then runs a
// change on it. Edits that share a `coalesce` key, such as the steps of one
// drag, make one undo step: each step starts again from the plan as it was
// before the first.

import { normalisePlan } from "./validate.js";

const EMPTY = { schema: 1, revision: 0, floors: [] };

export class PlanStore {
  constructor(plan = EMPTY, revision = 0, limit = 100) {
    this.limit = limit;
    this.listeners = new Set();
    this.version = 0;
    this.reset(plan, revision);
  }

  // Replaces the draft with a stored plan and clears the history.

  reset(plan, revision = plan?.revision ?? 0) {
    this.plan = normalisePlan(JSON.parse(JSON.stringify(plan)));
    this.revision = revision;
    this.saved = JSON.stringify(this.plan);
    this.undoStack = [];
    this.redoStack = [];
    this.key = null;
    this.emit();
  }

  // True when the draft differs from the stored plan. The answer is worked
  // out once per change.

  get dirty() {
    if (this.dirtyAt !== this.version) {
      this.dirtyAt = this.version;
      this.isDirty = JSON.stringify(this.plan) !== this.saved;
    }
    return this.isDirty;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Tells the listeners that the draft changed.

  emit() {
    this.version += 1;
    for (const listener of this.listeners) listener(this);
  }

  // Runs `change(plan)` and returns what it returns.

  edit(change, { coalesce = null } = {}) {
    if (coalesce !== null && coalesce === this.key && this.undoStack.length) {
      this.plan = JSON.parse(this.undoStack[this.undoStack.length - 1]);
    } else {
      this.undoStack.push(JSON.stringify(this.plan));
      if (this.undoStack.length > this.limit) this.undoStack.shift();
    }
    this.key = coalesce;
    this.redoStack = [];
    const out = change(this.plan);
    this.emit();
    return out;
  }

  // Swaps the whole draft for another plan, as one undo step. The revision
  // the draft is based on stays.

  replace(plan) {
    return this.edit(() => {
      this.plan = normalisePlan(JSON.parse(JSON.stringify(plan)));
      this.plan.revision = this.revision;
    });
  }

  // Ends a run of coalesced edits. A run that changed nothing leaves no undo step.

  commit() {
    const top = this.undoStack.length - 1;
    if (this.key !== null && top >= 0 && this.undoStack[top] === JSON.stringify(this.plan)) this.undoStack.pop();
    this.key = null;
    this.emit();
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(JSON.stringify(this.plan));
    this.plan = JSON.parse(this.undoStack.pop());
    this.key = null;
    this.emit();
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(JSON.stringify(this.plan));
    this.plan = JSON.parse(this.redoStack.pop());
    this.key = null;
    this.emit();
    return true;
  }

  // The draft is now what the backend holds.

  markSaved(revision) {
    this.revision = revision;
    this.plan.revision = revision;
    this.saved = JSON.stringify(this.plan);
    this.key = null;
    this.emit();
  }
}
