import type { Deck } from '../model/deck.js';
import type { Operation } from './types.js';

export interface OpError {
  /** Dotted field path, e.g. `target.path[1]`; `''` for the operation itself. */
  path: string;
  message: string;
}

export type ValidationResult = { ok: true; op: Operation } | { ok: false; errors: OpError[] };

export const THEME_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.theme+xml';
const SLOTS = ['latin', 'eastAsian', 'complexScript'];
const COLLECTIONS = ['major', 'minor'];
const OWNERS = [
  'shapeListStyle',
  'layout',
  'master',
  'masterTextStyle',
  'presentationDefault',
  'shapeStyle',
  'tableStyle',
];
const MAX_TYPEFACE = 128;
// C0/C1 controls, DEL, non-characters U+FFFE/FFFF and lone surrogates
const BAD_CHAR =
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is rejected
  /[\u0000-\u001f\u007f-\u009f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

type Check = (v: unknown, path: string, errs: OpError[], deck?: Deck) => void;
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const oneOf =
  (allowed: readonly string[]): Check =>
  (v, path, errs) => {
    if (typeof v !== 'string' || !allowed.includes(v))
      errs.push({ path, message: `must be one of ${allowed.join(', ')}` });
  };

const nonEmpty: Check = (v, path, errs) => {
  if (typeof v !== 'string' || v === '') errs.push({ path, message: 'must be a non-empty string' });
};

const typeface: Check = (v, path, errs) => {
  if (typeof v !== 'string') errs.push({ path, message: 'must be a string' });
  else if (v === '') errs.push({ path, message: 'must not be empty' });
  else if (v.length > MAX_TYPEFACE)
    errs.push({ path, message: `must be at most ${MAX_TYPEFACE} characters` });
  else if (BAD_CHAR.test(v))
    errs.push({ path, message: 'must not contain control or non-XML characters' });
};

const partName: Check = (v, path, errs) => {
  if (typeof v !== 'string' || !v.startsWith('/') || v.length < 2)
    errs.push({ path, message: 'must be a part name starting with "/"' });
};

const theme: Check = (v, path, errs, deck) => {
  const before = errs.length;
  partName(v, path, errs);
  if (errs.length > before || !deck) return;
  const name = v as string;
  if (!deck.pkg.hasPart(name) || deck.pkg.contentType(name) !== THEME_CONTENT_TYPE)
    errs.push({ path, message: `${name} is not a theme part of this deck` });
};

const indexPath: Check = (v, path, errs) => {
  if (!Array.isArray(v)) {
    errs.push({ path, message: 'must be an array of child indexes' });
    return;
  }
  v.forEach((n, i) => {
    if (!Number.isInteger(n) || (n as number) < 0)
      errs.push({ path: `${path}[${i}]`, message: 'must be a non-negative integer' });
  });
};

const listLevel: Check = (v, path, errs) => {
  if (v !== null && (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 8))
    errs.push({ path, message: 'must be null or an integer 0-8' });
};

const join = (prefix: string, key: string): string => (prefix ? `${prefix}.${key}` : key);

/** Checks the exact field set of an object: each listed field present and valid, none extra. */
function fields(o: Obj, spec: Record<string, Check>, prefix: string, errs: OpError[], deck?: Deck) {
  for (const [key, check] of Object.entries(spec)) {
    const path = join(prefix, key);
    if (!(key in o)) errs.push({ path, message: 'is required' });
    else check(o[key], path, errs, deck);
  }
  for (const key of Object.keys(o))
    if (!(key in spec)) errs.push({ path: join(prefix, key), message: 'is not allowed' });
}

const target: Check = (v, path, errs) => {
  if (!isObj(v)) {
    errs.push({ path, message: 'must be an object' });
    return;
  }
  if (v.kind === 'run') fields(v, { kind: () => {}, id: nonEmpty }, path, errs);
  else if (v.kind === 'level')
    fields(
      v,
      { kind: () => {}, part: partName, path: indexPath, owner: oneOf(OWNERS), level: listLevel },
      path,
      errs,
    );
  else errs.push({ path: join(path, 'kind'), message: 'must be "run" or "level"' });
};

const SPECS: Record<Operation['op'], Record<string, Check>> = {
  setFontRef: { op: () => {}, target, slot: oneOf(SLOTS), typeface },
  setThemeFont: {
    op: () => {},
    theme,
    collection: oneOf(COLLECTIONS),
    slot: oneOf(SLOTS),
    typeface,
  },
  setThemeScriptFont: {
    op: () => {},
    theme,
    collection: oneOf(COLLECTIONS),
    script: (v, path, errs) => {
      if (typeof v !== 'string' || !/^[A-Za-z]{4}$/.test(v))
        errs.push({ path, message: 'must be a four-letter ISO 15924 script code' });
    },
    typeface,
  },
};

/**
 * Validates an operation's shape (hand-written schema). With `deck`, theme part names must name
 * a theme part of that deck. Returns a deep copy of a valid operation.
 */
export function validateOperation(op: unknown, deck?: Deck): ValidationResult {
  if (!isObj(op)) return { ok: false, errors: [{ path: '', message: 'must be an object' }] };
  const spec =
    typeof op.op === 'string' && Object.hasOwn(SPECS, op.op)
      ? SPECS[op.op as Operation['op']]
      : undefined;
  if (!spec)
    return {
      ok: false,
      errors: [{ path: 'op', message: `must be one of ${Object.keys(SPECS).join(', ')}` }],
    };
  const errors: OpError[] = [];
  fields(op, spec, '', errors, deck);
  if (errors.length) return { ok: false, errors };
  return { ok: true, op: JSON.parse(JSON.stringify(op)) as Operation };
}
