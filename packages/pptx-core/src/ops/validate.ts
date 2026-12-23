import type { Deck } from '../model/deck.js';
import { DRAW_GEOMETRIES } from './types.js';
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

const OPTIONAL = new WeakSet<Check>();
/** A field that may be left out (or be `undefined`). */
const opt = (check: Check): Check => {
  const c: Check = (v, path, errs, deck) => check(v, path, errs, deck);
  OPTIONAL.add(c);
  return c;
};

/** Checks the exact field set of an object: each listed field present and valid, none extra. */
function fields(o: Obj, spec: Record<string, Check>, prefix: string, errs: OpError[], deck?: Deck) {
  for (const [key, check] of Object.entries(spec)) {
    const path = join(prefix, key);
    if (!(key in o) || (o[key] === undefined && OPTIONAL.has(check))) {
      if (!OPTIONAL.has(check)) errs.push({ path, message: 'is required' });
    } else check(o[key], path, errs, deck);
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

const integer =
  (min: number, max: number): Check =>
  (v, path, errs) => {
    if (!Number.isInteger(v) || (v as number) < min || (v as number) > max)
      errs.push({ path, message: `must be an integer ${min} to ${max}` });
  };
/** EMU coordinates: within ±2^31 (slide space is far smaller). */
const COORD = integer(-2147483648, 2147483647);
const EXTENT = integer(0, 2147483647);

const fontSize: Check = (v, path, errs) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 1 || v > 400)
    errs.push({ path, message: 'must be a number of points from 1 to 400' });
};

const bool: Check = (v, path, errs) => {
  if (typeof v !== 'boolean') errs.push({ path, message: 'must be true or false' });
};

const MAX_TEXT = 100000;
/** Text written into `a:t`: XML-safe characters only (tab allowed; line breaks are runs). */
const text: Check = (v, path, errs) => {
  if (typeof v !== 'string') errs.push({ path, message: 'must be a string' });
  else if (v.length > MAX_TEXT)
    errs.push({ path, message: `must be at most ${MAX_TEXT} characters` });
  else if (BAD_CHAR.test(v.replace(/\t/g, ' ')))
    errs.push({ path, message: 'must not contain control or non-XML characters' });
};
/** Text that may hold line feeds (`\n`), which become paragraphs or line breaks. */
const multiline: Check = (v, path, errs) => {
  if (typeof v === 'string') text(v.replace(/\n/g, ' '), path, errs);
  else text(v, path, errs);
};

const percent =
  (min: number, max: number): Check =>
  (v, path, errs) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
      errs.push({ path, message: `must be a percentage from ${min} to ${max}` });
  };

const points =
  (min: number, max: number): Check =>
  (v, path, errs) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
      errs.push({ path, message: `must be a number of points from ${min} to ${max}` });
  };

const textFit: Check = (v, path, errs) => {
  if (!isObj(v)) errs.push({ path, message: 'must be an object or null' });
  else fields(v, { fontScale: percent(1, 100), lnSpcReduction: opt(percent(0, 50)) }, path, errs);
};

const nullable =
  (check: Check): Check =>
  (v, path, errs, deck) => {
    if (v !== null) check(v, path, errs, deck);
  };

/** Scheme colour names `a:schemeClr` may name (not `phClr`). */
export const SCHEME_NAMES = [
  'dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6',
  'hlink', 'folHlink', 'tx1', 'bg1', 'tx2', 'bg2',
]; // prettier-ignore
export const THEME_SLOTS = SCHEME_NAMES.slice(0, 12);
const HEX = /^[0-9A-Fa-f]{6}$/;
const hex: Check = (v, path, errs) => {
  if (typeof v !== 'string' || !HEX.test(v))
    errs.push({ path, message: 'must be a six-digit hex colour (RRGGBB)' });
};

const colourSpec: Check = (v, path, errs) => {
  if (!isObj(v)) errs.push({ path, message: 'must be an object' });
  else if ('scheme' in v) fields(v, { scheme: oneOf(SCHEME_NAMES) }, path, errs);
  else if ('srgb' in v) fields(v, { srgb: hex }, path, errs);
  else errs.push({ path, message: 'must be { scheme } or { srgb }' });
};

const colourTarget: Check = (v, path, errs) => {
  if (!isObj(v)) {
    errs.push({ path, message: 'must be an object' });
    return;
  }
  if (v.kind === 'runText' || v.kind === 'shapeFill' || v.kind === 'shapeLine')
    fields(v, { kind: () => {}, id: nonEmpty }, path, errs);
  else
    errs.push({
      path: join(path, 'kind'),
      message: 'must be "runText", "shapeFill" or "shapeLine"',
    });
};

const themeColours: Check = (v, path, errs) => {
  if (!isObj(v) || Object.keys(v).length === 0) {
    errs.push({ path, message: 'must be an object with at least one colour' });
    return;
  }
  for (const [k, c] of Object.entries(v)) {
    if (!THEME_SLOTS.includes(k))
      errs.push({ path: join(path, k), message: `must be one of ${THEME_SLOTS.join(', ')}` });
    else hex(c, join(path, k), errs);
  }
};

const bounds: Check = (v, path, errs) => {
  if (!isObj(v)) errs.push({ path, message: 'must be an object' });
  else fields(v, { x: COORD, y: COORD, cx: EXTENT, cy: EXTENT }, path, errs);
};

const PCT = integer(-1000000, 1000000);
const srcRect: Check = (v, path, errs) => {
  if (v === null) return;
  if (!isObj(v)) {
    errs.push({ path, message: 'must be an object or null' });
    return;
  }
  const before = errs.length;
  fields(v, { l: PCT, t: PCT, r: PCT, b: PCT }, path, errs);
  if (errs.length > before) return;
  const n = v as Record<string, number>;
  if (n.l! + n.r! >= 100000 || n.t! + n.b! >= 100000)
    errs.push({ path, message: 'must leave part of the image visible (l + r and t + b < 100000)' });
};

const slideList: Check = (v, path, errs, deck) => {
  if (!Array.isArray(v) || v.length === 0) {
    errs.push({ path, message: 'must be a non-empty array of slide numbers' });
    return;
  }
  const max = deck ? deck.slides.length : Infinity;
  v.forEach((n, i) => {
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > max)
      errs.push({
        path: `${path}[${i}]`,
        message: deck ? `must be a slide number from 1 to ${max}` : 'must be a positive integer',
      });
  });
};

/** Slide sizes PowerPoint accepts: 1 in to 56 in. */
const SLIDE_EXTENT = integer(914400, 51206400);

const LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;
const lang: Check = (v, path, errs) => {
  if (typeof v !== 'string' || v.length > 35 || !LANG.test(v))
    errs.push({ path, message: 'must be a language tag such as en-US' });
};

const MAX_MERGE = 200;
const shapeIds: Check = (v, path, errs) => {
  if (!Array.isArray(v) || v.length < 2 || v.length > MAX_MERGE) {
    errs.push({ path, message: `must be an array of 2 to ${MAX_MERGE} shape ids` });
    return;
  }
  v.forEach((id, i) => nonEmpty(id, `${path}[${i}]`, errs));
  if (new Set(v).size !== v.length) errs.push({ path, message: 'must not repeat a shape id' });
};

export const PLACEHOLDER_BINDINGS = ['title', 'ctrTitle', 'subTitle', 'body'];

const MAX_LABEL = 255;
const MAX_CATEGORIES = 1000;
const MAX_SERIES = 255;
/** Single-line text of at most `max` characters. */
const shortText =
  (max: number): Check =>
  (v, path, errs) => {
    if (typeof v === 'string' && v.length > max)
      errs.push({ path, message: `must be at most ${max} characters` });
    else text(v, path, errs);
  };
/** Chart values: finite numbers (written exactly as given). */
const chartValues: Check = (v, path, errs) => {
  if (!Array.isArray(v) || v.length === 0) {
    errs.push({ path, message: 'must be a non-empty array of numbers' });
    return;
  }
  v.forEach((n, i) => {
    if (typeof n !== 'number' || !Number.isFinite(n))
      errs.push({ path: `${path}[${i}]`, message: 'must be a finite number' });
  });
};

const pct100: Check = (v, path, errs) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100)
    errs.push({ path, message: 'must be a number from 0 to 100' });
};
const drawColour: Check = (v, path, errs) => {
  if (!isObj(v)) errs.push({ path, message: 'must be an object' });
  else
    fields(
      v,
      { scheme: oneOf(SCHEME_NAMES), lumMod: opt(pct100), lumOff: opt(pct100), alpha: opt(pct100) },
      path,
      errs,
    );
};
const MAX_DRAW_SHAPES = 400;
const MAX_PICTURE_BYTES = 50 * 1024 * 1024;
const masterIndex: Check = (v, path, errs, deck) => {
  const max = deck ? deck.masterParts.length : 1000;
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max)
    errs.push({ path, message: `must be a slide master number from 1 to ${max}` });
};
const MAX_DRAW_PARAGRAPHS = 50;
const drawParagraph: Check = (v, path, errs) => {
  if (!isObj(v)) errs.push({ path, message: 'must be an object' });
  else
    fields(
      v,
      {
        text: (t, at, e) => {
          if (typeof t === 'string') text(t.replace(/\n/g, ' '), at, e);
          else text(t, at, e);
        },
        size: fontSize,
        bold: opt(bool),
        colour: drawColour,
        align: opt(oneOf(['l', 'ctr', 'r'])),
        font: opt(oneOf(['major', 'minor'])),
        rtl: opt(bool),
        spaceAfter: opt(integer(0, 400)),
      },
      path,
      errs,
    );
};
const INSET = integer(0, 2147483647);
const drawText: Check = (v, path, errs) => {
  if (!isObj(v)) {
    errs.push({ path, message: 'must be an object' });
    return;
  }
  fields(
    v,
    {
      paragraphs: (ps, at, e) => {
        if (!Array.isArray(ps) || ps.length === 0 || ps.length > MAX_DRAW_PARAGRAPHS)
          e.push({
            path: at,
            message: `must be an array of 1 to ${MAX_DRAW_PARAGRAPHS} paragraphs`,
          });
        else ps.forEach((x, i) => drawParagraph(x, `${at}[${i}]`, e));
      },
      anchor: opt(oneOf(['t', 'ctr', 'b'])),
      insets: opt((x, at, e) => {
        if (!isObj(x)) e.push({ path: at, message: 'must be an object' });
        else fields(x, { l: INSET, t: INSET, r: INSET, b: INSET }, at, e);
      }),
      lang: opt((x, at, e) => {
        if (typeof x !== 'string' || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(x))
          e.push({ path: at, message: 'must be a BCP 47 language tag' });
      }),
    },
    path,
    errs,
  );
};
const drawShape: Check = (v, path, errs) => {
  if (!isObj(v)) {
    errs.push({ path, message: 'must be an object' });
    return;
  }
  fields(
    v,
    {
      name: shortText(MAX_LABEL),
      geometry: oneOf(DRAW_GEOMETRIES),
      bounds,
      rotation: opt((x, at, e) => {
        if (typeof x !== 'number' || !Number.isFinite(x) || x < -360 || x > 360)
          e.push({ path: at, message: 'must be degrees from -360 to 360' });
      }),
      flipH: opt(bool),
      flipV: opt(bool),
      adjust: opt((x, at, e) => {
        if (!isObj(x)) e.push({ path: at, message: 'must be an object' });
        else
          for (const [k, n] of Object.entries(x)) {
            if (!/^adj\d?$/.test(k))
              e.push({ path: join(at, k), message: 'must be adj, adj1 ... adj9' });
            else integer(-1000000, 1000000)(n, join(at, k), e);
          }
      }),
      fill: opt(nullable(drawColour)),
      line: opt(
        nullable((x, at, e) => {
          if (!isObj(x)) e.push({ path: at, message: 'must be an object' });
          else
            fields(
              x,
              {
                colour: drawColour,
                width: integer(1, 1270000),
                dash: opt(oneOf(['solid', 'dash', 'sysDot'])),
                tailEnd: opt(oneOf(['none', 'triangle', 'oval'])),
              },
              at,
              e,
            );
        }),
      ),
      text: opt(drawText),
    },
    path,
    errs,
  );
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
  setFontSize: { op: () => {}, target, size: fontSize },
  setColour: {
    op: () => {},
    target: colourTarget,
    colour: colourSpec,
    keepTransforms: opt(bool),
  },
  setThemeColours: { op: () => {}, theme, colours: themeColours },
  setShapeBounds: {
    op: () => {},
    id: nonEmpty,
    x: opt(COORD),
    y: opt(COORD),
    cx: opt(EXTENT),
    cy: opt(EXTENT),
  },
  setPictureFit: { op: () => {}, id: nonEmpty, bounds, srcRect: opt(srcRect) },
  replaceText: {
    op: () => {},
    runId: nonEmpty,
    from: integer(0, MAX_TEXT * 10),
    to: integer(0, MAX_TEXT * 10),
    text,
  },
  replaceInParagraph: {
    op: () => {},
    paragraphId: nonEmpty,
    start: integer(0, MAX_TEXT * 10),
    end: integer(0, MAX_TEXT * 10),
    text,
  },
  replaceInPartParagraph: {
    op: () => {},
    part: nonEmpty,
    path: (v, path, errs) => {
      if (
        !Array.isArray(v) ||
        v.length === 0 ||
        v.length > 64 ||
        !v.every((n) => Number.isInteger(n) && (n as number) >= 0)
      )
        errs.push({ path, message: 'must be a non-empty array of child indexes' });
    },
    start: integer(0, MAX_TEXT * 10),
    end: integer(0, MAX_TEXT * 10),
    text,
  },
  setAltText: { op: () => {}, id: nonEmpty, text: nullable(text), decorative: opt(bool) },
  setNotes: {
    op: () => {},
    slide: (v, path, errs, deck) => {
      const max = deck ? deck.slides.length : 100000;
      if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max)
        errs.push({ path, message: `must be a slide number from 1 to ${max}` });
    },
    text: multiline,
    lang: opt(lang),
  },
  replaceParagraphText: {
    op: () => {},
    paragraphId: nonEmpty,
    text: (v, path, errs) => {
      if (v === '') errs.push({ path, message: 'must not be empty' });
      else multiline(v, path, errs);
    },
  },
  setTextFit: { op: () => {}, id: nonEmpty, fit: nullable(textFit) },
  setParagraphRtl: { op: () => {}, paragraphId: nonEmpty, rtl: bool },
  setParagraphProps: {
    op: () => {},
    paragraphId: nonEmpty,
    alignment: opt((v, path, errs) => {
      if (!['l', 'ctr', 'r', 'just'].includes(v as string))
        errs.push({ path, message: 'must be l, ctr, r or just' });
    }),
    marginLeft: opt(integer(0, 51206400)),
    indent: opt(integer(-51206400, 51206400)),
    spaceBeforePt: opt(integer(0, 1584)),
    spaceAfterPt: opt(integer(0, 1584)),
  },
  setParagraphFormat: {
    op: () => {},
    paragraphId: nonEmpty,
    alignment: opt(oneOf(['l', 'ctr', 'r', 'just'])),
    marginLeft: opt(integer(0, 51206400)),
    indent: opt(integer(-51206400, 51206400)),
    lineSpacing: opt(percent(50, 300)),
    spaceBefore: opt(points(0, 200)),
    spaceAfter: opt(points(0, 200)),
  },
  deleteShape: { op: () => {}, id: nonEmpty },
  setFooterElements: {
    op: () => {},
    slides: slideList,
    slideNumber: opt(bool),
    footerText: opt(nullable(text)),
    date: opt(bool),
    skipTitleSlides: opt(bool),
  },
  setSlideSize: { op: () => {}, cx: SLIDE_EXTENT, cy: SLIDE_EXTENT },
  setPlaceholder: { op: () => {}, id: nonEmpty, type: oneOf(PLACEHOLDER_BINDINGS) },
  mergeTextBoxes: { op: () => {}, ids: shapeIds },
  setLang: { op: () => {}, runId: nonEmpty, lang },
  setRunStyle: { op: () => {}, runId: nonEmpty, bold: opt(bool), italic: opt(bool) },
  setTableHeader: { op: () => {}, id: nonEmpty, firstRow: bool },
  addPicture: {
    op: () => {},
    slide: (v, path, errs, deck) => {
      const max = deck ? deck.slides.length : 100000;
      if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max)
        errs.push({ path, message: `must be a slide number from 1 to ${max}` });
    },
    master: opt(masterIndex),
    name: shortText(MAX_LABEL),
    altText: shortText(MAX_LABEL),
    bounds,
    image: (v, path, errs) => {
      if (!isObj(v)) {
        errs.push({ path, message: 'must be an object' });
        return;
      }
      fields(
        v,
        {
          bytes: (b, at, e) => {
            if (!(b instanceof Uint8Array) || b.length === 0 || b.length > MAX_PICTURE_BYTES)
              e.push({ path: at, message: 'must be image bytes (up to 50 MB)' });
          },
          contentType: oneOf(['image/png', 'image/jpeg']),
        },
        path,
        errs,
      );
    },
    opacity: opt(percent(1, 100)),
  },
  addShapes: {
    op: () => {},
    master: opt(masterIndex),
    slide: (v, path, errs, deck) => {
      const max = deck ? deck.slides.length : 100000;
      if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max)
        errs.push({ path, message: `must be a slide number from 1 to ${max}` });
    },
    group: (v, path, errs) => {
      if (v === null) return;
      if (!isObj(v)) errs.push({ path, message: 'must be an object or null' });
      else fields(v, { name: shortText(MAX_LABEL), altText: opt(text) }, path, errs);
    },
    shapes: (v, path, errs) => {
      if (!Array.isArray(v) || v.length === 0 || v.length > MAX_DRAW_SHAPES) {
        errs.push({ path, message: `must be an array of 1 to ${MAX_DRAW_SHAPES} shapes` });
        return;
      }
      v.forEach((s, i) => drawShape(s, `${path}[${i}]`, errs));
    },
  },
  createChart: {
    op: () => {},
    slide: (v, path, errs, deck) => {
      const max = deck ? deck.slides.length : 100000;
      if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max)
        errs.push({ path, message: `must be a slide number from 1 to ${max}` });
    },
    bounds,
    chartType: oneOf(['bar', 'column', 'line', 'pie']),
    grouping: opt(oneOf(['clustered', 'stacked'])),
    title: opt(nullable(shortText(MAX_LABEL))),
    categories: (v, path, errs) => {
      if (!Array.isArray(v) || v.length === 0 || v.length > MAX_CATEGORIES) {
        errs.push({ path, message: `must be an array of 1 to ${MAX_CATEGORIES} labels` });
        return;
      }
      v.forEach((c, i) => shortText(MAX_LABEL)(c, `${path}[${i}]`, errs));
    },
    series: (v, path, errs) => {
      if (!Array.isArray(v) || v.length === 0 || v.length > MAX_SERIES) {
        errs.push({ path, message: `must be an array of 1 to ${MAX_SERIES} series` });
        return;
      }
      v.forEach((s, i) => {
        const at = `${path}[${i}]`;
        if (!isObj(s)) errs.push({ path: at, message: 'must be an object' });
        else fields(s, { name: shortText(MAX_LABEL), values: chartValues }, at, errs);
      });
    },
    numberFormat: opt((v, path, errs) => {
      shortText(64)(v, path, errs);
      if (v === '') errs.push({ path, message: 'must not be empty' });
    }),
    altText: opt(text),
  },
};

/** Cross-field rules checked once every field is valid. */
function crossCheck(op: Operation, errs: OpError[]): void {
  if (op.op === 'setShapeBounds' && [op.x, op.y, op.cx, op.cy].every((v) => v === undefined))
    errs.push({ path: '', message: 'must set at least one of x, y, cx, cy' });
  if (op.op === 'replaceText' && op.from > op.to)
    errs.push({ path: 'to', message: 'must not be less than from' });
  if ((op.op === 'replaceInParagraph' || op.op === 'replaceInPartParagraph') && op.start > op.end)
    errs.push({ path: 'end', message: 'must not be less than start' });
  if (
    op.op === 'setFooterElements' &&
    op.slideNumber === undefined &&
    op.footerText === undefined &&
    op.date === undefined
  )
    errs.push({ path: '', message: 'must set at least one of slideNumber, footerText, date' });
  if (
    op.op === 'setParagraphFormat' &&
    [op.alignment, op.marginLeft, op.indent, op.lineSpacing, op.spaceBefore, op.spaceAfter].every(
      (v) => v === undefined,
    )
  )
    errs.push({ path: '', message: 'must set at least one paragraph property' });
  if (op.op === 'setRunStyle' && op.bold === undefined && op.italic === undefined)
    errs.push({ path: '', message: 'must set at least one of bold, italic' });
  if (op.op === 'setAltText' && op.decorative === true && op.text !== null)
    errs.push({ path: 'text', message: 'must be null when the shape is marked decorative' });
  if (op.op === 'setFontSize' && Math.round(op.size * 100) < 100)
    errs.push({ path: 'size', message: 'must be at least 1 point' });
  if (op.op === 'createChart') chartCheck(op, errs);
  if (op.op === 'addPicture' && (op.bounds.cx === 0 || op.bounds.cy === 0))
    errs.push({ path: 'bounds', message: 'must have a width and a height' });
  if (op.op === 'addShapes')
    op.shapes.forEach((sh, i) => {
      if (sh.geometry === 'line' && !sh.line)
        errs.push({ path: `shapes[${i}].line`, message: 'a line needs a line style' });
      if (sh.geometry === 'line' && sh.text)
        errs.push({ path: `shapes[${i}].text`, message: 'a line cannot hold text' });
    });
}

function chartCheck(op: Extract<Operation, { op: 'createChart' }>, errs: OpError[]): void {
  if (op.bounds.cx === 0 || op.bounds.cy === 0)
    errs.push({ path: 'bounds', message: 'must have a width and a height' });
  op.series.forEach((s, i) => {
    if (s.values.length !== op.categories.length)
      errs.push({
        path: `series[${i}].values`,
        message: `must have one value per category (${op.categories.length})`,
      });
  });
  if (op.grouping !== undefined && op.chartType !== 'bar' && op.chartType !== 'column')
    errs.push({ path: 'grouping', message: 'applies to bar and column charts only' });
  if (op.chartType === 'pie') {
    if (op.series.length !== 1)
      errs.push({ path: 'series', message: 'a pie chart takes exactly one series' });
    else if (op.series[0]!.values.some((n) => n < 0) || op.series[0]!.values.every((n) => n === 0))
      errs.push({
        path: 'series[0].values',
        message: 'a pie chart needs values of zero or more, not all zero',
      });
  }
}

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
  if (!errors.length) crossCheck(op as unknown as Operation, errors);
  if (errors.length) return { ok: false, errors };
  // a deep copy; picture bytes are copied as bytes (JSON would turn them into an object)
  const bytes = op.op === 'addPicture' && isObj(op.image) ? (op.image.bytes as Uint8Array) : null;
  const copy = JSON.parse(
    JSON.stringify(op, (_k, v: unknown) => (v instanceof Uint8Array ? null : v)),
  ) as Operation;
  if (bytes && copy.op === 'addPicture') copy.image.bytes = bytes.slice();
  return { ok: true, op: copy };
}
