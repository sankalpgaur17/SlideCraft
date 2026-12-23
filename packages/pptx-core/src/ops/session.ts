import { ErrorCode, PptxError } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { allRunIds, pathOf } from '../model/font-origin.js';
import type { ResolvedRun } from '../model/types.js';
import { serializeElement } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { writePackage } from '../write.js';
import { openPackage } from '../open.js';
import { pruneUnreachable, referencedIds, removeRels, STRUCT_REL } from '../structure/common.js';
import { anchorsOf, applyOperation, commit, commitLocal, undoStep } from './apply.js';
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
  /**
   * The edited package as new bytes (the original input bytes are never modified). Relationships
   * only removed shapes used (pictures, media, charts, links) and parts left unreachable by
   * them are dropped from the output; the session itself keeps them for undo.
   */
  write(): Uint8Array;
}

interface Entry {
  /** Set once built; an entry without a record is rolled back but never stored. */
  record?: ChangeRecord;
  id: string;
  part: string;
  doc: XmlDocument;
  /** Edited elements, inserted or removed children (for dependency checks). */
  els: XmlElement[];
  undo: UndoStep;
  /** Entries made by one operation share a batch and are undone together. */
  batch: number;
  /** Relationship ids of `part` the change stopped referencing. */
  droppedRels: string[];
  /** The change stayed inside this element (see `Applied.local`); undoing it does too. */
  local?: XmlElement;
  runsOf?: string;
}

/** Relationship types whose only references are inside shapes (safe to drop when unused). */
const SHAPE_REL_TYPES = new Set<string>([
  STRUCT_REL.image,
  STRUCT_REL.hyperlink,
  STRUCT_REL.oleObject,
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/video',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/audio',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/package',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramLayout',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramQuickStyle',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramColors',
  'http://schemas.microsoft.com/office/2007/relationships/diagramDrawing',
  'http://schemas.microsoft.com/office/2007/relationships/media',
  'http://schemas.microsoft.com/office/2007/relationships/hdphoto',
]);

function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null) {
    for (const x of Object.values(v)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
}

/** Records are shared with callers; freezing keeps the session's copy intact. */
const freezeRecord = (r: ChangeRecord): ChangeRecord =>
  deepFreeze({
    ...r,
    // picture bytes are not copied into the record (only their length is kept)
    op: JSON.parse(
      JSON.stringify(r.op, (_k, v: unknown) =>
        v instanceof Uint8Array ? { byteLength: v.length } : v,
      ),
    ) as typeof r.op,
  });

function contains(outer: XmlElement, inner: XmlElement): boolean {
  for (const c of outer.children)
    if (c.type === 'element' && (c === inner || contains(c, inner))) return true;
  return false;
}

const related = (a: XmlElement, b: XmlElement): boolean =>
  a === b || contains(a, b) || contains(b, a);
const anyRelated = (xs: readonly XmlElement[], ys: readonly XmlElement[]): boolean =>
  xs.some((x) => ys.some((y) => related(x, y)));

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
    if (op.op === 'setFontSize')
      return op.target.kind === 'run' ? [op.target.id] : deck.sizeInheritors(op.target);
    if (op.op === 'setColour') return [op.target.id];
    if (op.op === 'setLang' || op.op === 'setRunStyle') return [op.runId];
    if (op.op !== 'setThemeFont' && op.op !== 'setThemeScriptFont') return [];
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
  private batches = 0;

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
        const batch = ++this.batches;
        for (const a of applyOperation(this.deck, op)) {
          const entry: Entry = {
            id: `c${++this.seq}`,
            part: a.part,
            doc: a.doc,
            els: anchorsOf(a.undo),
            undo: a.undo,
            batch,
            droppedRels: a.droppedRels ?? [],
            ...(a.local ? { local: a.local } : {}),
            ...(a.runsOf !== undefined ? { runsOf: a.runsOf } : {}),
          };
          done.push(entry);
          const record: ChangeRecord = {
            id: entry.id,
            opIndex,
            op,
            part: a.part,
            path: a.path ?? pathOf(a.doc, a.el)!,
            before: a.beforeXml ?? serializeElement(a.before),
            after: a.afterXml ?? serializeElement(a.el),
            summary: a.summary,
            targets: a.targets ?? targets[opIndex]!,
            notes: a.notes ?? [],
          };
          entry.record = freezeRecord(record);
        }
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
    const batch = this.entries[start]!.batch;
    const from = this.entries.findIndex((e) => e.batch === batch);
    const group: Entry[] = [];
    const batches = new Set<number>([batch]);
    for (const e of this.entries.slice(from))
      if (batches.has(e.batch) || group.some((g) => anyRelated(g.els, e.els))) {
        group.push(e);
        batches.add(e.batch);
      }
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
    const bytes = writePackage(this.deck.pkg);
    const dropped = new Map<string, Set<string>>();
    for (const e of this.entries)
      for (const id of e.droppedRels) {
        const set = dropped.get(e.part) ?? new Set<string>();
        set.add(id);
        dropped.set(e.part, set);
      }
    if (dropped.size === 0) return bytes;
    const pkg = openPackage(bytes);
    let changed = false;
    for (const [part, ids] of dropped) {
      if (!pkg.hasPart(part)) continue;
      const used = referencedIds(pkg.getXml(part));
      const unused = pkg
        .relationships(part)
        .filter((r) => ids.has(r.id) && !used.has(r.id) && SHAPE_REL_TYPES.has(r.type))
        .map((r) => r.id);
      if (unused.length) {
        removeRels(pkg, part, unused);
        changed = true;
      }
    }
    if (!changed) return bytes;
    pruneUnreachable(pkg);
    return writePackage(pkg);
  }

  private restore(e: Entry): void {
    undoStep(e.doc, e.undo, { id: e.id, part: e.part });
    if (e.local) commitLocal(this.deck, e.part, e.doc, e.local, e.runsOf);
    else commit(this.deck, e.part, e.doc);
  }
}

/** Starts an edit session on a loaded deck; edits go to the deck's package in memory. */
export function beginEdit(deck: Deck): EditSession {
  return new Session(deck);
}
