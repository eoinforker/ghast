// What can be taken back. Deleting and moving are quick and unasked, so
// each one leaves a way to put things as they were: a line to say what
// happened and whatever the caller needs to reverse it.

import { Entry } from './types';

export interface Done<T> { label: string; undo: T }

/** The last few things done, newest last. Old ones fall off the far end. */
export class UndoStack<T> {
  private list: Done<T>[] = [];
  constructor(readonly limit = 30) {}
  /** Remembers something done. Returns what fell off the end, if anything, so it can be let go for good. */
  push(label: string, undo: T): Done<T>[] {
    this.list.push({ label, undo });
    return this.list.length > this.limit ? this.list.splice(0, this.list.length - this.limit) : [];
  }
  pop(): Done<T> | null { return this.list.pop() ?? null; }
  peek(): Done<T> | null { return this.list[this.list.length - 1] ?? null; }
  get size() { return this.list.length; }
  clear(): Done<T>[] { return this.list.splice(0); }
}

/** One thing done: what to say about it, how to take it back, and how to do it again. */
export interface Step<T> { label: string; undo: T; redo?: T }

/**
 * What was done, and what was taken back and can be done again. Doing
 * something new forgets what could have been done again, as it does
 * everywhere; doing one of those again does not.
 */
export class History<T> {
  private done: Step<T>[] = [];
  private undone: Step<T>[] = [];
  constructor(readonly limit = 30) {}
  /** Remembers something done. `again` when it is a step being redone, so the rest that can be redone is kept. */
  did(label: string, undo: T, redo?: T, again = false) {
    this.done.push({ label, undo, redo });
    if (this.done.length > this.limit) this.done.splice(0, this.done.length - this.limit);
    if (!again) this.undone = [];
  }
  /** The last thing done, to be taken back by the caller. It can be done again if it said how; if it didn't, nothing older can be either. */
  back(): Step<T> | null {
    const s = this.done.pop() ?? null;
    if (s?.redo) this.undone.push(s); else if (s) this.undone = [];
    return s;
  }
  /** The last thing taken back, to be done again by the caller (who then says so with `did(…, true)`). */
  forward(): Step<T> | null { return this.undone.pop() ?? null; }
  get canUndo() { return this.done.length > 0; }
  get canRedo() { return this.undone.length > 0; }
}

/** Where each block is now, so a move can be taken back even when the blocks came from several projects. */
export function placesOf(entries: Entry[], ids: string[]): { id: string; project: string }[] {
  const want = new Set(ids);
  return entries.filter(e => want.has(e.id)).map(e => ({ id: e.id, project: e.project }));
}

/** Of these blocks, the ones a move to `project` would actually move. */
export const movable = (entries: Entry[], ids: string[], project: string): string[] => placesOf(entries, ids).filter(p => p.project !== project).map(p => p.id);

const n = (count: number) => count === 1 ? '1 reference' : `${count} references`;
/** The line said after something is done. Plain, in the third person. */
export const said = {
  deleted: (count: number) => `${n(count)} deleted`,
  moved: (count: number, to: string) => `${n(count)} moved to ${to}`,
  connected: (count: number, room: string) => `${n(count)} added to ${room}`,
  removed: (count: number, room: string) => `${n(count)} taken out of ${room}`,
  reordered: (room: string) => `${room} rearranged`,
};
