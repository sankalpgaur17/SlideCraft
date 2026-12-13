/**
 * Automatic quality checks of AI output (rules, not an AI judge). Independent of the tools' own
 * validators on purpose: they check what ended up in the deck, so a validator gap shows here.
 */

export type Severity = 'fail' | 'warn';

export interface CheckResult {
  name: string;
  ok: boolean;
  severity: Severity;
  detail?: string;
}

const pass = (name: string, severity: Severity = 'fail'): CheckResult => ({
  name,
  ok: true,
  severity,
});
const fail = (name: string, detail: string, severity: Severity = 'fail'): CheckResult => ({
  name,
  ok: false,
  severity,
  detail,
});

const REFUSAL_RE =
  /\b(?:I'?m sorry|I am sorry|I cannot|I can'?t|I am unable|I'm unable|as an AI|language model|cannot assist|can'?t help with|I apologi[sz]e|unable to (?:translate|rewrite|describe|process))\b/i;

/** The model refused or chatted instead of answering ("I'm sorry, I cannot ..."). */
export function checkNoRefusal(after: string): CheckResult {
  const m = REFUSAL_RE.exec(after);
  return m ? fail('noRefusal', `refusal or chat text: "${m[0]}"`) : pass('noRefusal');
}

export function checkNotEmpty(after: string): CheckResult {
  return after.trim() === '' ? fail('notEmpty', 'empty text') : pass('notEmpty');
}

const MARKUP_RE = /\*\*[^*]+\*\*|^#{1,6}\s|^```|^\s*(?:Here is|Here's|Sure[,!]|Certainly[,!])/im;

/** Markdown, code fences or a chatty lead-in that the source did not have. */
export function checkNoMarkup(before: string, after: string): CheckResult {
  const m = MARKUP_RE.exec(after);
  if (m && !MARKUP_RE.test(before)) return fail('noMarkup', `markup or lead-in: "${m[0].trim()}"`);
  return pass('noMarkup');
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

const trimPunct = (s: string): string => s.replace(/[.,;:!?)\]]+$/, '');

/** Web addresses and e-mails, verbatim. */
export function addressesOf(text: string): string[] {
  return [...(text.match(URL_RE) ?? []), ...(text.match(EMAIL_RE) ?? [])].map(trimPunct);
}

/** Code points of the digit zero in the scripts the tools write (Western, Arabic, Devanagari ...). */
const ZEROS = [0x30, 0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xff10];

/**
 * Numbers as their digits only, so grouping and decimal marks may change with the language
 * (`4,50,000` and `450,000` are both 450000; German `4,2` and `4.2` are both 42); any script's
 * digits read as 0-9.
 */
export function digitRunsOf(text: string): string[] {
  const western = text.replace(/\p{Nd}/gu, (d) => {
    const cp = d.codePointAt(0)!;
    const zero = ZEROS.find((z) => cp >= z && cp <= z + 9);
    return zero === undefined ? d : String(cp - zero);
  });
  return (western.match(/\d[\d,.\u066b\u066c\u2009\u202f]*\d|\d/g) ?? []).map((r) =>
    r.replace(/\D/g, ''),
  );
}

function multisetMissing(need: readonly string[], have: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const h of have) left.set(h, (left.get(h) ?? 0) + 1);
  const missing: string[] = [];
  for (const n of need) {
    const c = left.get(n) ?? 0;
    if (c > 0) left.set(n, c - 1);
    else missing.push(n);
  }
  return missing;
}

/**
 * Every number and every web or e-mail address of the source is still there (digits compared as
 * digit runs, so `4.2` in German `4,2` passes); with `noNew`, the output adds no number that is
 * not in the source or in `context` (the slide's text, which a title may quote).
 */
export function checkFactsKept(
  before: string,
  after: string,
  noNew = true,
  context = '',
): CheckResult[] {
  const out: CheckResult[] = [];
  const lostAddr = addressesOf(before).filter((a) => !after.includes(a));
  out.push(
    lostAddr.length ? fail('addressesKept', `lost: ${lostAddr.join(', ')}`) : pass('addressesKept'),
  );
  const b = digitRunsOf(before.replace(URL_RE, ' ').replace(EMAIL_RE, ' '));
  const a = digitRunsOf(after.replace(URL_RE, ' ').replace(EMAIL_RE, ' '));
  const lost = multisetMissing(b, a);
  out.push(lost.length ? fail('numbersKept', `lost: ${lost.join(', ')}`) : pass('numbersKept'));
  if (noNew) {
    const allowed = new Set([...b, ...digitRunsOf(context)]);
    const added = [...new Set(a.filter((x) => !allowed.has(x)))];
    out.push(
      added.length ? fail('noNewNumbers', `added: ${added.join(', ')}`) : pass('noNewNumbers'),
    );
  }
  return out;
}

/**
 * Proper names (capitalised Latin words that do not start a sentence, e.g. Pune, Acme, Meera)
 * are still there. A warning: a rewrite may drop a name on purpose.
 */
export function namesOf(text: string): string[] {
  const names = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?:])\s+|\n/)) {
    const words = sentence.match(/[\p{L}][\p{L}'-]*/gu) ?? [];
    words.slice(1).forEach((w) => {
      if (/^\p{Lu}\p{Ll}+$/u.test(w) && w.length > 2) names.add(w);
      else if (/^\p{Lu}{2,}$/u.test(w)) names.add(w);
    });
  }
  return [...names];
}

export function checkNamesKept(before: string, after: string): CheckResult {
  const lost = namesOf(before).filter((n) => !after.includes(n));
  return lost.length
    ? fail('namesKept', `missing: ${lost.join(', ')}`, 'warn')
    : pass('namesKept', 'warn');
}

export type Script = 'latin' | 'devanagari' | 'arabic' | 'han' | 'kana' | 'other';

const SCRIPT_TESTS: Array<[Script, RegExp]> = [
  ['latin', /\p{Script=Latin}/u],
  ['devanagari', /\p{Script=Devanagari}/u],
  ['arabic', /\p{Script=Arabic}/u],
  ['han', /\p{Script=Han}/u],
  ['kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
];

/** Share of letters per script (addresses removed). */
export function scriptShares(text: string): Partial<Record<Script, number>> {
  const counts: Partial<Record<Script, number>> = {};
  let total = 0;
  for (const ch of text.replace(URL_RE, ' ').replace(EMAIL_RE, ' ')) {
    if (!/\p{L}/u.test(ch)) continue;
    total++;
    const s = SCRIPT_TESTS.find(([, re]) => re.test(ch))?.[0] ?? 'other';
    counts[s] = (counts[s] ?? 0) + 1;
  }
  if (!total) return {};
  for (const k of Object.keys(counts) as Script[]) counts[k] = counts[k]! / total;
  return counts;
}

/** Scripts a target language is written in. */
export const LANGUAGE_SCRIPTS: Record<string, Script[]> = {
  en: ['latin'],
  fr: ['latin'],
  es: ['latin'],
  de: ['latin'],
  pt: ['latin'],
  it: ['latin'],
  hi: ['devanagari'],
  ar: ['arabic'],
  zh: ['han'],
  ja: ['han', 'kana'],
};

/** The text is mostly (at least `min`) in the language's script. */
export function checkScriptOf(after: string, lang: string, min = 0.6): CheckResult {
  const want = LANGUAGE_SCRIPTS[lang] ?? ['latin'];
  const shares = scriptShares(after);
  const letters = Object.keys(shares).length;
  if (!letters) return pass('script');
  const share = want.reduce((n, s) => n + (shares[s] ?? 0), 0);
  return share >= min
    ? pass('script')
    : fail('script', `only ${Math.round(share * 100)}% of letters in the ${lang} script`);
}

/** A rewrite keeps the source's main script (a Hindi paragraph stays Hindi). */
export function checkSameScript(before: string, after: string): CheckResult {
  const main = (t: string): Script | null => {
    const s = scriptShares(t);
    const top = (Object.entries(s) as Array<[Script, number]>).sort((x, y) => y[1] - x[1])[0];
    return top ? top[0] : null;
  };
  const b = main(before);
  const a = main(after);
  return b && a && a !== b
    ? fail('sameScript', `source mainly ${b}, output mainly ${a}`)
    : pass('sameScript');
}

const letterKey = (s: string): string => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');

export type RewriteTool = 'tighten' | 'tone' | 'titles';

export interface RewriteCheckOptions {
  /** Tighten with `keepLength`: up to 10% longer is fine. */
  keepLength?: boolean;
  /** Text the output may take numbers from (Better titles: the slide's text). */
  context?: string;
}

/** Checks of one rewritten paragraph (Tighten text, Tone, Better titles). */
export function checkRewrite(
  tool: RewriteTool,
  before: string,
  after: string,
  opts: RewriteCheckOptions = {},
): CheckResult[] {
  const out: CheckResult[] = [
    checkNotEmpty(after),
    checkNoRefusal(after),
    checkNoMarkup(before, after),
    ...checkFactsKept(before, after, true, opts.context ?? ''),
    checkNamesKept(before, after),
    checkSameScript(before, after),
  ];
  const ratio = [...after].length / Math.max(1, [...before].length);
  if (tool === 'tighten') {
    const max = opts.keepLength ? 1.1 : 1;
    out.push(
      ratio < max || (opts.keepLength && ratio <= max)
        ? pass('shorter')
        : fail('shorter', `${Math.round(ratio * 100)}% of the source length`),
    );
    out.push(
      ratio >= 0.25
        ? pass('notGutted', 'warn')
        : fail('notGutted', `only ${Math.round(ratio * 100)}% of the source length`, 'warn'),
    );
  }
  if (tool === 'tone')
    out.push(
      ratio >= 0.5 && ratio <= 1.7
        ? pass('lengthSimilar', 'warn')
        : fail('lengthSimilar', `${Math.round(ratio * 100)}% of the source length`, 'warn'),
    );
  if (tool === 'titles') {
    const words = after.trim().split(/\s+/).length;
    out.push(
      words <= 12 ? pass('titleShort', 'warn') : fail('titleShort', `${words} words`, 'warn'),
    );
    out.push(
      /[.]$/.test(after.trim())
        ? fail('noTitlePeriod', 'ends with a full stop', 'warn')
        : pass('noTitlePeriod', 'warn'),
    );
    out.push(
      after.includes('\n')
        ? fail('oneLine', 'title has a line break', 'warn')
        : pass('oneLine', 'warn'),
    );
  }
  return out;
}

/** Checks of one translated text (paragraph, notes or alt text). */
export function checkTranslation(before: string, after: string, to: string): CheckResult[] {
  const out: CheckResult[] = [
    checkNotEmpty(after),
    checkNoRefusal(after),
    checkNoMarkup(before, after),
    ...checkFactsKept(before, after, false),
    checkScriptOf(after, to),
  ];
  const letters = (before.match(/\p{L}/gu) ?? []).length;
  out.push(
    letters >= 6 && letterKey(before) === letterKey(after)
      ? fail('changed', 'output equals the source')
      : pass('changed'),
  );
  const ratio = [...after].length / Math.max(1, [...before].length);
  out.push(
    ratio >= 0.3 && ratio <= 3
      ? pass('lengthPlausible', 'warn')
      : fail('lengthPlausible', `${Math.round(ratio * 100)}% of the source length`, 'warn'),
  );
  return out;
}

const FILE_NAME_RE =
  /\.(?:png|jpe?g|gif|bmp|svg|webp|tiff?|emf|wmf)\b|^(?:img|dsc|image|picture|photo)[\s_-]?\d+$/i;
const GENERIC_START_RE =
  /^(?:an?\s+|the\s+)?(?:image|picture|photo|graphic|screenshot)\s+(?:of|showing)\b/i;

/** Checks of one alt text: 5 to 125 characters, not the file or shape name, a description. */
export function checkAltText(
  after: string | null,
  shapeName: string,
  language = 'en',
): CheckResult[] {
  if (after === null) return [pass('altPresent')];
  const t = after.trim();
  const n = [...t].length;
  const out: CheckResult[] = [
    checkNoRefusal(t),
    n >= 5 && n <= 125 ? pass('altLength') : fail('altLength', `${n} characters`),
    FILE_NAME_RE.test(t) || letterKey(t) === letterKey(shapeName)
      ? fail('altNotFileName', `"${t}" is a file or shape name`)
      : pass('altNotFileName'),
    GENERIC_START_RE.test(t)
      ? fail('altNotGeneric', 'starts with "image of" or similar', 'warn')
      : pass('altNotGeneric', 'warn'),
    checkScriptOf(t, language),
  ];
  return out;
}

/** Checks of generated speaker notes; `chars` is the tool's [min, max] characters. */
export function checkNotes(after: string, chars: [number, number], language = 'en'): CheckResult[] {
  const n = [...after.trim()].length;
  return [
    checkNotEmpty(after),
    checkNoRefusal(after),
    checkNoMarkup('', after),
    checkScriptOf(after, language),
    n >= chars[0] * 0.5 && n <= chars[1] * 1.1
      ? pass('notesLength', 'warn')
      : fail('notesLength', `${n} characters, expected ${chars[0]}-${chars[1]}`, 'warn'),
  ];
}

export interface ChartLike {
  categories: string[];
  series: Array<{ name: string; values: number[] }>;
}

/**
 * A chart made from a table shows only the table's numbers and labels, one value per category
 * and series.
 */
export function checkChart(
  spec: ChartLike,
  numbers: readonly number[],
  labels: readonly string[],
): CheckResult[] {
  const values = spec.series.flatMap((s) => s.values);
  const foreign = values.filter((v) => !numbers.some((n) => Math.abs(n - v) < 1e-9));
  const shapeOk = spec.series.every((s) => s.values.length === spec.categories.length);
  const names = [...spec.categories, ...spec.series.map((s) => s.name)];
  const unknown = names.filter(
    (n) => !labels.some((l) => l === n || l.includes(n) || n.includes(l)),
  );
  return [
    values.length > 0 ? pass('chartHasData') : fail('chartHasData', 'no values'),
    foreign.length
      ? fail('chartNumbersFromTable', `not in the table: ${foreign.join(', ')}`)
      : pass('chartNumbersFromTable'),
    shapeOk ? pass('chartShape') : fail('chartShape', 'a series has the wrong number of values'),
    unknown.length
      ? fail('chartLabelsFromTable', `labels not in the table: ${unknown.join(', ')}`, 'warn')
      : pass('chartLabelsFromTable', 'warn'),
  ];
}

export const failures = (list: readonly CheckResult[], severity?: Severity): CheckResult[] =>
  list.filter((c) => !c.ok && (severity === undefined || c.severity === severity));
