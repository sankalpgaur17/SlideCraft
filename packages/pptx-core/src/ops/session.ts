import { ErrorCode, PptxError } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { allRunIds, pathOf } from '../model/font-origin.js';
import type { ResolvedRun } from '../model/types.js';
import { serializeElement } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { writePackage } from '../write.js';
import { anchorOf, applyOperation, commit, undoStep } from './apply.js';
import type { UndoStep } from './apply.js';
import type { ChangeRecord, Operation } from './types.js';
import { validateOperation } from './validate.js';

/** Applies operations to a deck with all-or-nothing calls and per-change undo. */
export interface EditSession {
  /** Validates every operation, then applies all of them; any failure applies nothing. */
  apply(ops: unknown[]): ChangeRecord[];
  /** Undoes a change and every later change that touched the same element, an ancestor or a descendant; returns the ids undone, latest first. */
  undo(changeId: string): string[];
  /** Undoes every change, latest first. */
  undoAll(): void;
  /** Changes in effect, in application order. */
  changes(): readonly ChangeRecord[];
  /** The edited package as new bytes (the original input bytes are never modified). */
  write(): Uint8Array;
}

interface Entry {
  /** Set once built; an entry without a record is rolled back but never stored. */
  record?: ChangeRecord;
  id: string;
  part: string;
  doc: XmlDocument;
  /** The edited element, or the inserted child for an insertion (for dependency checks). */
  el: XmlElement;
  undo: UndoStep;
}

function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null) {
    for (const x of Object.values(v)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
}

/** Records are shared with callers; freezing keeps the session's copy intact. */
const freezeRecord = (r: ChangeRecord): ChangeRecord =>
  deepFreeze({ ...r, op: JSON.parse(JSON.stringify(r.op)) as typeof r.op });

function contains(outer: XmlElement, inner: XmlElement): boolean {
  for (const c of outer.children)
    if (c.type === 'element' && (c === inner || contains(c, inner))) return true;
  return false;
}

const related = (a: XmlElement, b: XmlElement): boolean =>
  a === b || contains(a, b) || contains(b, a);

const SLOT_KEY = {
  latin: 'latin',
  eastAsian: 'eastAsian',
  complexScript: 'complexScript',
} as const;

/** Run ids each operation affects, computed against the deck as it is before the call. */
function targetsOf(deck: Deck, ops: readonly Operation[]): string[][] {
  let runs: Array<{ id: string; r: ResolvedRun }> | undefined;
  const resolved = (): Array<{ id: string; r: ResolvedRun }> =>
    (runs ??= allRunIds(deck).map((id) => ({ id, r: deck.resolveRun(id) })));
  return ops.map((op) => {
    if (op.op === 'setFontRef')
      return op.target.kind === 'run' ? [op.target.id] : deck.fontInheritors(op.target, op.slot);
    if (op.op === 'setThemeFont')
      return resolved()
        .filter(({ r }) => {
          const f = r.fonts[SLOT_KEY[op.slot]];
          return f.source === 'theme' && f.part === op.theme;
        })
        .map(({ id }) => id);
    return resolved()
      .filter(
        ({ r }) =>
          r.script === op.script &&
          r.effectiveFont.source === 'theme' &&
          r.effectiveFont.part === op.theme,
      )
      .map(({ id }) => id);
  });
}

class Session implements EditSession {
  private entries: Entry[] = [];
  private seq = 0;

  constructor(private readonly deck: Deck) {}

  apply(ops: unknown[]): ChangeRecord[] {
    if (!Array.isArray(ops))
      throw new PptxError(ErrorCode.OP_INVALID, 'Operations must be an array', { path: '' });
    const valid = ops.map((raw, index) => {
      const r = validateOperation(raw, this.deck);
      if (r.ok) return r.op;
      const first = r.errors[0]!;
      const at = `[${index}]${first.path ? `.${first.path}` : ''}`;
      throw new PptxError(ErrorCode.OP_INVALID, `Invalid operation ${at}: ${first.message}`, {
        index,
        path: first.path,
        errors: r.errors,
      });
    });
    const targets = targetsOf(this.deck, valid);
    const done: Entry[] = [];
    try {
      valid.forEach((op, opIndex) => {
        const a = applyOperation(this.deck, op);
        const entry: Entry = {
          id: `c${++this.seq}`,
          part: a.part,
          doc: a.doc,
          el: anchorOf(a.undo),
          undo: a.undo,
        };
        done.push(entry);
        const record: ChangeRecord = {
          id: entry.id,
          opIndex,
          op,
          part: a.part,
          path: pathOf(a.doc, a.el)!,
          before: serializeElement(a.before),
          after: serializeElement(a.el),
          summary: a.summary,
          targets: targets[opIndex]!,
        };
        entry.record = freezeRecord(record);
      });
    } catch (e) {
      for (const entry of done.reverse()) this.restore(entry);
      throw e;
    }
    this.entries.push(...done);
    return done.map((d) => d.record!);
  }

  undo(changeId: string): string[] {
    const start = this.entries.findIndex((e) => e.id === changeId);
    if (start < 0)
      throw new PptxError(ErrorCode.OP_TARGET_NOT_FOUND, `No change with id "${changeId}"`, {
        id: changeId,
      });
    const group = [this.entries[start]!];
    for (const later of this.entries.slice(start + 1))
      if (group.some((g) => related(g.el, later.el))) group.push(later);
    group.reverse().forEach((e) => this.restore(e));
    this.entries = this.entries.filter((e) => !group.includes(e));
    return group.map((e) => e.id);
  }

  undoAll(): void {
    for (const e of [...this.entries].reverse()) this.restore(e);
    this.entries = [];
  }

  changes(): readonly ChangeRecord[] {
    return this.entries.map((e) => e.record!);
  }

  write(): Uint8Array {
    return writePackage(this.deck.pkg);
  }

  private restore(e: Entry): void {
    undoStep(e.doc, e.undo, { id: e.id, part: e.part });
    commit(this.deck, e.part, e.doc);
  }
}

/** Starts an edit session on a loaded deck; edits go to the deck's package in memory. */
export function beginEdit(deck: Deck): EditSession {
  return new Session(deck);
}
