/**
 * Rules that check every AI proposal before it reaches the deck (shared by the AI writing
 * tools). Each check returns null when the proposal is fine, else a rejection with a reason code
 * and one plain sentence (also sent back to the AI as a repair hint).
 */

export interface Rejection {
  reason: RejectReason;
  detail: string;
}

export type RejectReason =
  | 'missing'
  | 'timeUp'
  | 'duplicate'
  | 'empty'
  | 'tooLong'
  | 'tooShort'
  | 'numbersChanged'
  | 'markup'
  | 'linkLost'
  | 'keepLost'
  | 'notTranslated'
  | 'wrongScript'
  | 'genericAltText'
  | 'notAllowed'
  | 'invalidOutput'
  | 'aiUnavailable'
  | 'noQuery'
  | 'badQuery'
  | 'badPlacement'
  | 'badAlt';

const reject = (reason: RejectReason, detail: string): Rejection => ({ reason, detail });

// ── protected tokens ─────────────────────────────────────────────────────────

const MONTH =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const D = '\\p{Nd}';
const ORD = '(?:st|nd|rd|th)?';
const CURRENCY_SYMBOLS = '$€£¥₹₩₽₺₪฿';
const CODES = '(?:USD|EUR|INR|GBP|JPY|CNY|AED|SAR|AUD|CAD|CHF|SGD|Rs\\.?)';
const MAGNITUDE = '(?:k|K|m|M|bn|mn|B|cr|crore|crores|lakh|lakhs|million|billion|trillion)';

const URL_RE =
  /(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]'"]|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|in|org|net|io|co|ai|gov|edu|uk|de|fr|es|it|jp|cn|app|dev|info|biz)\b(?:\/[^\s<>"]*[^\s<>".,;:!?)\]'"])?/giu;

const DATE_RE = new RegExp(
  [
    `${D}{1,2}${ORD}\\s+${MONTH}\\.?,?\\s+${D}{4}`,
    `${MONTH}\\.?\\s+${D}{1,2}${ORD},?\\s+${D}{4}`,
    `${MONTH}\\.?\\s+${D}{4}`,
    `${D}{1,2}${ORD}\\s+${MONTH}\\b`,
    `${MONTH}\\.?\\s+${D}{1,2}${ORD}\\b`,
  ].join('|'),
  'gu',
);

const PHONE_RE = new RegExp(
  `(?:\\+|\\()${D}[${D} ().-]{6,}${D}|${D}{3,5}[ .-]${D}{3,5}[ .-]${D}{3,5}`,
  'gu',
);

/** A minus sign: hyphen, U+2212 or an en dash, when it is not joined to a word or number before it. */
const SIGN = `(?<![\\p{N}\\p{Script=Latin}])[-\\u2212\\u2013]`;
const MONEY = `(?:${CODES}\\s?|[${CURRENCY_SYMBOLS}]\\s?)`;

/**
 * A negative written in parentheses, as in accounts: `(1,234)`, `($5m)`, `(12.5)`. A bare
 * integer such as `(2024)` or `(3)` is not taken as one.
 */
const PAREN_NEGATIVE = `\\((?:${MONEY}${D}+(?:[.,]${D}+)*|${D}+(?:[.,]${D}+)+)(?:\\s?${MAGNITUDE})?\\)`;

const NUMBER_RE = new RegExp(
  `${PAREN_NEGATIVE}|(?:${SIGN})?${MONEY}?(?:${SIGN})?${D}+(?:[.,:/\\u2013-]${D}+)*(?:\\s?%|\\s?${MAGNITUDE}\\b|\\s?${CODES}\\b)?`,
  'gu',
);

/** Minus signs in front of numbers, and parentheses negatives (Translate counts them). */
const NEGATIVE_RE = new RegExp(
  `${SIGN}${MONEY}?(?=${D})|${MONEY}${SIGN}(?=${D})|${PAREN_NEGATIVE}`,
  'gu',
);

export type TokenKind = 'url' | 'date' | 'phone' | 'number';

export interface Token {
  kind: TokenKind;
  text: string;
}

const squash = (s: string): string => s.replace(/[\s\u00A0\u202F]+/g, ' ');

/**
 * Text that must never change: web addresses and e-mails, dates with month names, phone numbers,
 * and numbers with their currency, percent sign or magnitude (`$1.2m`, `12%`, `₹ 500`,
 * `2024-25`, `10:30`). Found left to right, without overlaps, whitespace squashed.
 */
export function protectedTokens(text: string): Token[] {
  const taken: Array<[number, number]> = [];
  const found: Array<{ at: number; token: Token }> = [];
  const free = (s: number, e: number): boolean => taken.every(([a, b]) => e <= a || s >= b);
  for (const [re, kind] of [
    [URL_RE, 'url'],
    [DATE_RE, 'date'],
    [PHONE_RE, 'phone'],
    [NUMBER_RE, 'number'],
  ] as const) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const s = m.index;
      const e = s + m[0].length;
      if (kind === 'phone' && (m[0].match(/\p{Nd}/gu)?.length ?? 0) < 8) continue;
      if (!free(s, e)) continue;
      taken.push([s, e]);
      found.push({ at: s, token: { kind, text: squash(m[0]) } });
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.token);
}

/** Comparison key of a token: case and the kind of minus or dash do not matter. */
const tokenKey = (t: Token): string => t.text.toLowerCase().replace(/[\u2212\u2013]/g, '-');

const tokenKeys = (text: string): string[] => protectedTokens(text).map(tokenKey);

/** Items of `a` not matched one for one in `b` (multiset difference). */
function without(a: readonly string[], b: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  const out: string[] = [];
  for (const x of a) {
    const n = left.get(x) ?? 0;
    if (n > 0) left.set(x, n - 1);
    else out.push(x);
  }
  return out;
}

/**
 * Tighten, Tone: the protected tokens of `output` must be exactly those of `source`, as many
 * times and in the same order.
 * Better titles, Speaker notes, chart alt text: `mustKeep` (default `source`) tokens must all
 * stay (as many times), and new ones are allowed only when they appear in `context`; the order
 * may change.
 */
export function checkTokens(
  source: string,
  output: string,
  context?: string,
  mustKeepSource = true,
): Rejection | null {
  const a = tokenKeys(source);
  const b = tokenKeys(output);
  const ctx = context === undefined ? null : new Set(tokenKeys(context));
  const lost = mustKeepSource ? without(a, b) : [];
  const added = without(b, a).filter((t) => !(ctx?.has(t) ?? false));
  if (!lost.length && !added.length) {
    if (ctx === null && mustKeepSource && a.join('\u0000') !== b.join('\u0000'))
      return reject(
        'numbersChanged',
        `Numbers, dates, amounts and web addresses must stay in their original order: ${a.map((t) => `"${t}"`).join(', ')}`,
      );
    return null;
  }
  const parts = [
    ...(lost.length ? [`dropped or changed ${lost.map((t) => `"${t}"`).join(', ')}`] : []),
    ...(added.length ? [`added ${added.map((t) => `"${t}"`).join(', ')}`] : []),
  ];
  return reject(
    'numbersChanged',
    `Numbers, dates, amounts and web addresses must stay exactly as written: ${parts.join('; ')}`,
  );
}

// ── digits (Translate) ───────────────────────────────────────────────────────

/** Zero code points of the decimal digit sets a translation may use. */
const ZEROS = [
  0x30, 0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xff10,
];

function asciiDigit(ch: string): string | null {
  const cp = ch.codePointAt(0)!;
  for (const z of ZEROS) if (cp >= z && cp <= z + 9) return String(cp - z);
  return null;
}

/**
 * Digit sequences of a text (separators split them, so `1,200.5`, `1.200,5` and `1 200,5` all
 * give 1, 200, 5), sorted. With `localise`, digits of other scripts count as their ASCII value;
 * without, only ASCII digits match ASCII digits.
 */
export function digitRuns(text: string, localise: boolean): string[] {
  const runs: string[] = [];
  for (const m of text.matchAll(/\p{Nd}+/gu)) {
    const ascii = [...m[0]].map((ch) => (localise ? (asciiDigit(ch) ?? ch) : ch)).join('');
    runs.push(ascii);
  }
  return runs.sort();
}

const urlsOf = (text: string): string[] =>
  protectedTokens(text)
    .filter((t) => t.kind === 'url')
    .map((t) => t.text);

const currencyCount = (text: string): Map<string, number> => {
  const out = new Map<string, number>();
  for (const ch of text) if (CURRENCY_SYMBOLS.includes(ch)) out.set(ch, (out.get(ch) ?? 0) + 1);
  return out;
};

/** Month names in the Latin-script languages (a month may become a number, as in 3月, or back). */
const MONTH_NAMES = new RegExp(
  `\\b(?:${MONTH}|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|Januar|Februar|März|Juni|Juli|Oktober|Dezember|janeiro|fevereiro|março|maio|junho|julho|setembro|outubro|novembro|dezembro|gennaio|febbraio|aprile|maggio|giugno|luglio|settembre|ottobre|dicembre)\\b`,
  'giu',
);

const monthNames = (text: string): number => (text.match(MONTH_NAMES) ?? []).length;

/**
 * The same digit runs, except that up to `namesA` month numbers (1-12) may be added (a month
 * name written as a number) and up to `namesB` may go (a number written as a month name).
 */
function sameRuns(a: string[], b: string[], namesA: number, namesB: number): boolean {
  const left = new Map<string, number>();
  for (const x of a) left.set(x, (left.get(x) ?? 0) + 1);
  const extra: string[] = [];
  for (const x of b) {
    const n = left.get(x) ?? 0;
    if (n > 0) left.set(x, n - 1);
    else extra.push(x);
  }
  const missing = [...left].flatMap(([x, n]) => Array<string>(n).fill(x));
  const isMonth = (x: string): boolean => /^(?:0?[1-9]|1[0-2])$/.test(x);
  return (
    extra.length <= namesA &&
    extra.every(isMonth) &&
    missing.length <= namesB &&
    missing.every(isMonth)
  );
}

/**
 * Translate: every number keeps its digits (in any order; separators may follow the target
 * language) and its minus sign (`-`, U+2212, an en dash or parentheses), web addresses and
 * e-mails stay verbatim, currency symbols stay.
 */
export function checkTranslatedTokens(
  source: string,
  output: string,
  localiseDigits: boolean,
): Rejection | null {
  const a = digitRuns(source, true);
  const b = digitRuns(output, localiseDigits);
  if (!sameRuns(a, b, monthNames(source), monthNames(output)))
    return reject(
      'numbersChanged',
      `Every number must keep its digits: source has [${a.join(', ')}], the translation [${b.join(', ')}]`,
    );
  const lostUrl = urlsOf(source).filter((u) => !output.includes(u));
  if (lostUrl.length)
    return reject(
      'numbersChanged',
      `Web addresses and e-mails must stay verbatim: ${lostUrl.map((u) => `"${u}"`).join(', ')}`,
    );
  const na = (source.match(NEGATIVE_RE) ?? []).length;
  const nb = (output.match(NEGATIVE_RE) ?? []).length;
  if (na !== nb)
    return reject(
      'numbersChanged',
      `Negative numbers must keep their minus sign: the source has ${na} minus signs, the translation ${nb}`,
    );
  const ca = currencyCount(source);
  const cb = currencyCount(output);
  for (const [sym, n] of ca)
    if ((cb.get(sym) ?? 0) < n)
      return reject('numbersChanged', `The currency symbol "${sym}" must stay`);
  return null;
}

// ── shape of the text ────────────────────────────────────────────────────────

const MARKUP: Array<[RegExp, string]> = [
  [/\*\*|__|`/, 'markdown emphasis or code marks'],
  [/^\s{0,3}#{1,6}\s/m, 'a markdown heading'],
  [/^\s*(?:[-*•▪◦]|\d+[.)])\s+/m, 'a list marker'],
  [/\[[^\]]+\]\([^)]+\)/, 'a markdown link'],
  [
    /^\s*(?:title|text|answer|output|result|rewritten|rewrite|translation|translated|alt text|description|notes?|speaker notes|here is|here's|sure)\b[^:\n]{0,24}:/i,
    'a label',
  ],
  [/<\/?[a-z][\w:-]*(?:\s[^>]*)?>/i, 'markup tags'],
];

const QUOTE_PAIRS: Array<[string, string]> = [
  ['"', '"'],
  ["'", "'"],
  ['“', '”'],
  ['‘', '’'],
  ['«', '»'],
  ['「', '」'],
  ['『', '』'],
];

const wrapped = (s: string): boolean => {
  const t = s.trim();
  return t.length > 1 && QUOTE_PAIRS.some(([o, c]) => t.startsWith(o) && t.endsWith(c));
};

/** Markdown, labels, tags or wrapping quotes that the source did not have. */
export function checkMarkup(source: string, output: string): Rejection | null {
  for (const [re, what] of MARKUP)
    if (re.test(output) && !re.test(source))
      return reject('markup', `Plain text only: the answer added ${what}`);
  if (wrapped(output) && !wrapped(source))
    return reject('markup', 'Plain text only: the answer is wrapped in quotes');
  return null;
}

/** Control characters other than tab and line feed. */
const hasControl = (s: string): boolean =>
  [...s].some((ch) => {
    const c = ch.charCodeAt(0);
    return (c < 32 && c !== 9 && c !== 10) || c === 127;
  });

export interface ShapeLimits {
  /** Longest allowed answer (characters). */
  max: number;
  /** Shortest allowed answer (characters); default 1. */
  min?: number;
  /** Most line breaks allowed; default: as many as the source has. */
  maxBreaks?: number;
}

/** Empty, too long, too short, extra line breaks or control characters. */
export function checkShape(source: string, output: string, limits: ShapeLimits): Rejection | null {
  const t = output.trim();
  if (t === '') return reject('empty', 'The answer is empty');
  if (hasControl(output)) return reject('markup', 'The answer contains control characters');
  if ([...t].length > limits.max)
    return reject('tooLong', `The answer must be at most ${limits.max} characters`);
  if ([...t].length < (limits.min ?? 1))
    return reject('tooShort', `The answer must be at least ${limits.min} characters`);
  const breaks = (s: string) => (s.match(/\n/g) ?? []).length;
  const maxBreaks = limits.maxBreaks ?? breaks(source);
  if (breaks(t) > maxBreaks)
    return reject(
      'markup',
      maxBreaks === 0
        ? 'The answer must stay on one line'
        : `The answer may have at most ${maxBreaks} line breaks`,
    );
  return null;
}

/** Link and field texts must still be there, verbatim and in order. */
export function checkKept(output: string, keep: readonly string[]): Rejection | null {
  let pos = 0;
  for (const k of keep) {
    if (k === '') continue;
    const at = output.indexOf(k, pos);
    if (at < 0)
      return reject('linkLost', `The linked or automatic text "${k}" must stay verbatim, in order`);
    pos = at + k.length;
  }
  return null;
}

// ── languages and scripts ────────────────────────────────────────────────────

/** Languages the AI tools write (Translate targets; alt text and notes languages). */
export const AI_LANGUAGES = [
  'en',
  'hi',
  'ar',
  'zh-Hans',
  'ja',
  'fr',
  'es',
  'de',
  'pt',
  'it',
] as const;
export type AiLanguage = (typeof AI_LANGUAGES)[number];

export const LANGUAGE_NAMES: Record<AiLanguage, string> = {
  en: 'English',
  hi: 'Hindi',
  ar: 'Arabic',
  'zh-Hans': 'Chinese (Simplified)',
  ja: 'Japanese',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  pt: 'Portuguese',
  it: 'Italian',
};

/** Default BCP 47 tag written on text in each language. */
export const LANGUAGE_TAGS: Record<AiLanguage, string> = {
  en: 'en-US',
  hi: 'hi-IN',
  ar: 'ar-SA',
  'zh-Hans': 'zh-CN',
  ja: 'ja-JP',
  fr: 'fr-FR',
  es: 'es-ES',
  de: 'de-DE',
  pt: 'pt-BR',
  it: 'it-IT',
};

type ScriptName = 'latin' | 'devanagari' | 'arabic' | 'han' | 'kana' | 'other';

function scriptOf(ch: string): ScriptName | null {
  if (!/\p{L}/u.test(ch)) return null;
  if (/\p{Script=Latin}/u.test(ch)) return 'latin';
  if (/\p{Script=Devanagari}/u.test(ch)) return 'devanagari';
  if (/\p{Script=Arabic}/u.test(ch)) return 'arabic';
  if (/\p{Script=Han}/u.test(ch)) return 'han';
  if (/\p{Script=Hiragana}|\p{Script=Katakana}/u.test(ch)) return 'kana';
  return 'other';
}

const EXPECTED: Record<AiLanguage, ScriptName[]> = {
  en: ['latin'],
  fr: ['latin'],
  es: ['latin'],
  de: ['latin'],
  pt: ['latin'],
  it: ['latin'],
  hi: ['devanagari'],
  ar: ['arabic'],
  'zh-Hans': ['han'],
  ja: ['han', 'kana'],
};

/** `text` with the kept names and web addresses removed (they may stay in any script). */
function withoutKept(text: string, keep: readonly string[]): string {
  let t = text;
  for (const k of [...keep].sort((a, b) => b.length - a.length)) if (k) t = t.split(k).join(' ');
  for (const u of urlsOf(t)) t = t.split(u).join(' ');
  return t;
}

/** Share of the letters (kept names and addresses aside) written in the language's script. */
export function scriptShare(text: string, lang: AiLanguage, keep: readonly string[] = []): number {
  let total = 0;
  let hit = 0;
  const want = EXPECTED[lang];
  for (const ch of withoutKept(text, keep)) {
    const s = scriptOf(ch);
    if (!s) continue;
    total++;
    if (want.includes(s)) hit++;
  }
  return total === 0 ? 1 : hit / total;
}

/** Text in a language must mostly use its script (Hindi in Devanagari, Arabic in Arabic …). */
export function checkScript(
  output: string,
  lang: AiLanguage,
  keep: readonly string[] = [],
): Rejection | null {
  const letters = [...withoutKept(output, keep)].filter((ch) => scriptOf(ch)).length;
  if (letters < 2) return null;
  if (scriptShare(output, lang, keep) >= 0.5) return null;
  return reject('wrongScript', `The text must be written in ${LANGUAGE_NAMES[lang]}`);
}

const STOPWORDS: Partial<Record<AiLanguage, string[]>> = {
  en: [
    'the',
    'and',
    'of',
    'to',
    'is',
    'with',
    'for',
    'our',
    'this',
    'that',
    'are',
    'from',
    'will',
    'by',
    'we',
  ],
  fr: [
    'le',
    'la',
    'les',
    'des',
    'et',
    'est',
    'pour',
    'avec',
    'une',
    'dans',
    'nous',
    'sur',
    'du',
    'au',
  ],
  es: ['el', 'los', 'las', 'y', 'es', 'para', 'con', 'una', 'del', 'por', 'que', 'nuestro', 'muy'],
  de: [
    'der',
    'die',
    'das',
    'und',
    'ist',
    'mit',
    'für',
    'ein',
    'eine',
    'wir',
    'von',
    'zu',
    'auf',
    'den',
  ],
  pt: ['os', 'e', 'é', 'para', 'com', 'uma', 'do', 'da', 'dos', 'não', 'em', 'nosso', 'são'],
  it: ['il', 'gli', 'e', 'è', 'per', 'con', 'una', 'della', 'del', 'che', 'nel', 'di', 'sono'],
};

/** The Latin-script language whose common words the text uses most, or null when unclear. */
export function guessLatinLanguage(text: string): AiLanguage | null {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const scores = (Object.keys(STOPWORDS) as AiLanguage[]).map((lang) => {
    const set = new Set(STOPWORDS[lang]);
    return { lang, n: words.filter((w) => set.has(w)).length };
  });
  scores.sort((a, b) => b.n - a.n);
  const [first, second] = scores;
  if (!first || first.n < 2 || first.n - (second?.n ?? 0) < 2) return null;
  return first.lang;
}

const letterKey = (s: string): string => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');

/**
 * Translate: the answer must be in the target language. Identical text is allowed only when its
 * letters are all kept names; a Latin-script answer whose common words are clearly another
 * language's is refused.
 */
export function checkTranslated(
  source: string,
  output: string,
  to: AiLanguage,
  keep: readonly string[],
): Rejection | null {
  const script = checkScript(output, to, keep);
  if (script) return reject('notTranslated', `${script.detail}, not left in the source language`);
  const rest = withoutKept(source, keep);
  const restLetters = [...rest].filter((ch) => scriptOf(ch)).length;
  if (letterKey(source) === letterKey(output) && restLetters >= 3)
    return reject('notTranslated', `The text was not translated into ${LANGUAGE_NAMES[to]}`);
  if (EXPECTED[to].includes('latin')) {
    const guess = guessLatinLanguage(withoutKept(output, keep));
    if (guess && guess !== to)
      return reject(
        'notTranslated',
        `The answer reads like ${LANGUAGE_NAMES[guess]}, not ${LANGUAGE_NAMES[to]}`,
      );
  }
  return null;
}

// ── alt text ─────────────────────────────────────────────────────────────────

const FILE_NAME_ALT =
  /\.(png|jpe?g|gif|bmp|svg|emf|wmf|tiff?|webp)$|^(picture|image|graphic|chart|photo)\s*\d*$/i;

/**
 * Alt text that is only a file name or a default name ("preencoded.png", "Picture 3"), as some
 * exporters write it: Accessibility reports it, and Alt text treats it as missing.
 */
export const isFileNameAlt = (alt: string): boolean => FILE_NAME_ALT.test(alt.trim());

export const MAX_ALT_TEXT = 125;

const GENERIC_ALT = [
  /^(?:an?\s+|the\s+)?(?:image|picture|photo|photograph|graphic|logo|icon|chart|diagram|img|figure|illustration|screenshot|shape)\.?$/i,
  /^(?:an?\s+|the\s+)?(?:image|picture|photo(?:graph)?|graphic|illustration|screenshot|img)\s+(?:of|showing|shows|depicting)\b/i,
  /\.(?:png|jpe?g|gif|bmp|svg|webp|tiff?|emf|wmf|heic)\b/i,
  /^(?:img|dsc|pxl|image|screenshot|photo)[\s_-]?\d/i,
];

/** Alt text must describe: not empty, not generic, no file names, not the shape's name, short. */
export function checkAltText(text: string, shapeName: string): Rejection | null {
  const t = text.trim();
  if (t === '') return reject('empty', 'The alt text is empty (mark it decorative instead)');
  if ([...t].length > MAX_ALT_TEXT)
    return reject('tooLong', `Alt text must be at most ${MAX_ALT_TEXT} characters`);
  if (GENERIC_ALT.some((re) => re.test(t)) || letterKey(t) === letterKey(shapeName))
    return reject(
      'genericAltText',
      'Alt text must say what the picture shows (no "image of", file names or generic words)',
    );
  return checkMarkup('', t) ?? checkShape('', t, { max: MAX_ALT_TEXT, maxBreaks: 0 });
}
