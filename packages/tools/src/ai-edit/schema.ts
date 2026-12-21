import type { JsonSchema } from '../ai/provider.js';
import type { SlideDescription } from './describe.js';

// The operations the `slideEdit` model may propose. Every value is in points on the slide; shapes
// are named by the short ids of the slide's brief, paragraphs by their index in the shape.

export type Align = 'left' | 'centre' | 'right' | 'justify';
export type Edge = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';

interface Base {
  /** One short sentence for the report. */
  reason: string;
}

/** One proposed edit (a fixed, safe list; nothing here adds shapes or rewrites text). */
export type EditOp = Base &
  (
    | { op: 'setBounds'; id: string; x?: number; y?: number; w?: number; h?: number }
    | { op: 'setFontSize'; id: string; para?: number; size: number }
    | { op: 'setFont'; id: string; para?: number; font: string }
    | { op: 'setAlignment'; id: string; para?: number; align: Align }
    | {
        op: 'setParagraphSpacing';
        id: string;
        para?: number;
        /** Points. */
        before?: number;
        after?: number;
        /** Multiple of single spacing (1 = single). */
        line?: number;
      }
    | { op: 'setIndent'; id: string; para?: number; left: number; hanging: number }
    | { op: 'snapToMargin'; id: string; edge: 'left' | 'right' | 'top' | 'bottom' }
    | { op: 'alignShapes'; ids: string[]; edge: Edge }
    | { op: 'distribute'; ids: string[]; axis: 'horizontal' | 'vertical' }
    | { op: 'setTextFit'; id: string; fit: 'shrink' | 'none' }
    | { op: 'fixTypo'; id: string; para: number; old: string; new: string }
    | { op: 'setPictureFit'; id: string }
    | { op: 'deleteEmptyShape'; id: string }
  );

export type EditOpName = EditOp['op'];

export const EDIT_OPS = [
  'setBounds',
  'setFontSize',
  'setFont',
  'setAlignment',
  'setParagraphSpacing',
  'setIndent',
  'snapToMargin',
  'alignShapes',
  'distribute',
  'setTextFit',
  'fixTypo',
  'setPictureFit',
  'deleteEmptyShape',
] as const satisfies readonly EditOpName[];

/** Fields each operation takes: required, then optional (besides `op` and `reason`). */
const FIELDS: Record<EditOpName, { req: string[]; opt: string[] }> = {
  setBounds: { req: ['id'], opt: ['x', 'y', 'w', 'h'] },
  setFontSize: { req: ['id', 'size'], opt: ['para'] },
  setFont: { req: ['id', 'font'], opt: ['para'] },
  setAlignment: { req: ['id', 'align'], opt: ['para'] },
  setParagraphSpacing: { req: ['id'], opt: ['para', 'before', 'after', 'line'] },
  setIndent: { req: ['id', 'left', 'hanging'], opt: ['para'] },
  snapToMargin: { req: ['id', 'edge'], opt: [] },
  alignShapes: { req: ['ids', 'edge'], opt: [] },
  distribute: { req: ['ids', 'axis'], opt: [] },
  setTextFit: { req: ['id', 'fit'], opt: [] },
  fixTypo: { req: ['id', 'para', 'old', 'new'], opt: [] },
  setPictureFit: { req: ['id'], opt: [] },
  deleteEmptyShape: { req: ['id'], opt: [] },
};

const num = { type: 'number' };
/** JSON Schema of one operation (one flat object: the strict check below enforces the rest). */
export const EDIT_OP_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: [...EDIT_OPS] },
    id: { type: 'string', maxLength: 12 },
    ids: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 12 } },
    para: { type: 'integer' },
    x: num,
    y: num,
    w: num,
    h: num,
    size: num,
    font: { type: 'string', maxLength: 64 },
    align: { type: 'string', enum: ['left', 'centre', 'right', 'justify'] },
    before: num,
    after: num,
    line: num,
    left: num,
    hanging: num,
    edge: { type: 'string', enum: ['left', 'centre', 'right', 'top', 'middle', 'bottom'] },
    axis: { type: 'string', enum: ['horizontal', 'vertical'] },
    fit: { type: 'string', enum: ['shrink', 'none'] },
    old: { type: 'string', maxLength: 40 },
    new: { type: 'string', maxLength: 40 },
    reason: { type: 'string', maxLength: 160 },
  },
  required: ['op', 'reason'],
  additionalProperties: false,
};

/** A few clear choices the model offers when it is unsure (the user picks; nothing is applied). */
export interface ProposedChoice {
  question: string;
  options: Array<{ label: string; ops: EditOp[] }>;
  /** Index of the option the model recommends. */
  recommended: number;
}

/** The model's answer for one slide. */
export interface SlideAnswer {
  slide: number;
  ops: EditOp[];
  /** Nothing more to do on this slide. */
  done: boolean;
  needsYourCall?: ProposedChoice[];
}

export interface SlideEditAnswer {
  slides: SlideAnswer[];
}

/** JSON Schema of a `slideEdit` answer. */
export const SLIDE_EDIT_ANSWER_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    slides: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        properties: {
          slide: { type: 'integer' },
          ops: { type: 'array', maxItems: 30, items: EDIT_OP_SCHEMA },
          done: { type: 'boolean' },
          needsYourCall: {
            type: 'array',
            maxItems: 2,
            items: {
              type: 'object',
              properties: {
                question: { type: 'string', maxLength: 200 },
                options: {
                  type: 'array',
                  maxItems: 3,
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string', maxLength: 80 },
                      ops: { type: 'array', maxItems: 10, items: EDIT_OP_SCHEMA },
                    },
                    required: ['label', 'ops'],
                    additionalProperties: false,
                  },
                },
                recommended: { type: 'integer' },
              },
              required: ['question', 'options', 'recommended'],
              additionalProperties: false,
            },
          },
        },
        required: ['slide', 'ops', 'done'],
        additionalProperties: false,
      },
    },
  },
  required: ['slides'],
  additionalProperties: false,
};

/** Words a typo fix may touch: letters, apostrophes and hyphens only (never numbers). */
const WORD = /^[\p{L}\p{M}'\u2019-]{1,40}$/u;

/** Edit distance with adjacent swaps (optimal string alignment). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]!;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const MOVABLE = new Set(['text', 'shape', 'picture', 'group', 'chart']);
const TEXTUAL = new Set(['text']);

/**
 * Strict check of one proposed operation against the slide's brief: a known operation with
 * exactly its fields, shape ids and paragraph indexes that exist, values in range, an operation
 * that suits the shape. Returns the problems (empty: valid).
 */
export function checkEditOp(raw: unknown, desc: SlideDescription): string[] {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return ['not an object'];
  const o = raw as Record<string, unknown>;
  const name = o.op as EditOpName;
  if (typeof o.op !== 'string' || !Object.hasOwn(FIELDS, o.op))
    return [`unknown op "${String(o.op).slice(0, 30)}"`];
  const f = FIELDS[name];
  const errs: string[] = [];
  for (const k of f.req) if (o[k] === undefined) errs.push(`${name}: ${k} is required`);
  for (const k of Object.keys(o))
    if (k !== 'op' && k !== 'reason' && !f.req.includes(k) && !f.opt.includes(k))
      errs.push(`${name}: ${k} is not allowed`);
  if (typeof o.reason !== 'string' || !o.reason.trim()) errs.push(`${name}: reason is required`);
  if (errs.length) return errs;
  const { size } = desc.structure;
  const [W, H] = size;
  const shape = (id: unknown): boolean => {
    if (typeof id !== 'string' || !desc.ids.has(id)) {
      errs.push(`${name}: unknown shape id "${String(id).slice(0, 20)}"`);
      return false;
    }
    return true;
  };
  const kind = (id: string) => desc.kinds.get(id)!;
  const facts = (id: string) => desc.structure.shapes.find((s) => s.id === id);
  const range = (k: string, min: number, max: number) => {
    if (o[k] === undefined) return;
    if (!isNum(o[k]) || (o[k] as number) < min || (o[k] as number) > max)
      errs.push(`${name}: ${k} must be a number from ${min} to ${max}`);
  };
  const para = (id: string, required: boolean) => {
    if (o.para === undefined && !required) return;
    const n = desc.paragraphs.get(id)?.length ?? 0;
    if (!Number.isInteger(o.para) || (o.para as number) < 0 || (o.para as number) >= n)
      errs.push(`${name}: paragraph ${String(o.para)} does not exist in ${id}`);
  };
  const needs = (id: string, kinds: Set<string>, what: string) => {
    if (!kinds.has(kind(id))) errs.push(`${name}: ${id} is not ${what}`);
  };
  const movable = (id: string) => {
    needs(id, MOVABLE, 'a shape that can move');
    if (facts(id)?.locked) errs.push(`${name}: ${id} is locked`);
  };
  switch (name) {
    case 'setBounds': {
      if (!shape(o.id)) break;
      movable(o.id as string);
      range('x', 0, W);
      range('y', 0, H);
      range('w', 4, W);
      range('h', 4, H);
      if (['x', 'y', 'w', 'h'].every((k) => o[k] === undefined))
        errs.push('setBounds: set x, y, w or h');
      break;
    }
    case 'setFontSize':
      if (!shape(o.id)) break;
      needs(o.id as string, TEXTUAL, 'text');
      para(o.id as string, false);
      range('size', 6, 120);
      break;
    case 'setFont':
      if (!shape(o.id)) break;
      needs(o.id as string, TEXTUAL, 'text');
      para(o.id as string, false);
      if (typeof o.font !== 'string' || !desc.structure.fonts.includes(o.font))
        errs.push(`setFont: font must be one of ${desc.structure.fonts.join(', ')}`);
      break;
    case 'setAlignment':
    case 'setParagraphSpacing':
    case 'setIndent':
      if (!shape(o.id)) break;
      needs(o.id as string, TEXTUAL, 'text');
      para(o.id as string, false);
      range('before', 0, 72);
      range('after', 0, 72);
      range('line', 0.8, 2.5);
      range('left', 0, 200);
      range('hanging', 0, 72);
      if (
        name === 'setParagraphSpacing' &&
        ['before', 'after', 'line'].every((k) => o[k] === undefined)
      )
        errs.push('setParagraphSpacing: set before, after or line');
      break;
    case 'snapToMargin':
      if (shape(o.id)) movable(o.id as string);
      if (!['left', 'right', 'top', 'bottom'].includes(o.edge as string))
        errs.push('snapToMargin: edge must be left, right, top or bottom');
      break;
    case 'alignShapes':
    case 'distribute': {
      const list = o.ids;
      const min = name === 'distribute' ? 3 : 2;
      if (!Array.isArray(list) || list.length < min || new Set(list).size !== list.length) {
        errs.push(`${name}: ids must list at least ${min} different shapes`);
        break;
      }
      for (const id of list) if (shape(id)) movable(id as string);
      break;
    }
    case 'setTextFit':
      if (shape(o.id)) needs(o.id as string, TEXTUAL, 'text');
      break;
    case 'fixTypo': {
      if (!shape(o.id)) break;
      needs(o.id as string, TEXTUAL, 'text');
      para(o.id as string, true);
      const a = o.old as string;
      const b = o.new as string;
      if (typeof a !== 'string' || typeof b !== 'string' || !WORD.test(a) || !WORD.test(b))
        errs.push('fixTypo: old and new must be single words of letters (no numbers)');
      else if (a === b) errs.push('fixTypo: new is the same as old');
      else {
        const dist = editDistance(a.toLowerCase(), b.toLowerCase());
        if (dist === 0 || dist > Math.max(1, Math.min(2, Math.floor(a.length / 3))))
          errs.push(`fixTypo: "${b}" is not a spelling fix of "${a}"`);
      }
      break;
    }
    case 'setPictureFit':
      if (shape(o.id)) needs(o.id as string, new Set(['picture']), 'a picture');
      break;
    case 'deleteEmptyShape':
      if (shape(o.id) && !facts(o.id as string)?.empty)
        errs.push(`deleteEmptyShape: ${String(o.id)} is not empty`);
      break;
  }
  return errs;
}

/** An operation the strict check refused, with why. */
export interface RejectedOp {
  slide: number;
  op: unknown;
  problems: string[];
}

/** Splits a slide answer's operations into valid ones and refused ones. */
export function checkEditOps(
  slide: number,
  ops: readonly unknown[],
  desc: SlideDescription,
): { valid: EditOp[]; rejected: RejectedOp[] } {
  const valid: EditOp[] = [];
  const rejected: RejectedOp[] = [];
  for (const op of ops) {
    const problems = checkEditOp(op, desc);
    if (problems.length) rejected.push({ slide, op, problems });
    else valid.push(JSON.parse(JSON.stringify(op)) as EditOp);
  }
  return { valid, rejected };
}
