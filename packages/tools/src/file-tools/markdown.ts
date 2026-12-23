import { loadDeck, openPackage, readChartData, zipFiles } from '@slidecraft/pptx-core';
import type { Deck, PptxPackage, Shape, Slide, XmlDocument } from '@slidecraft/pptx-core';
import { baseName, flag, pad } from './common.js';
import { isTitle, orderedShapes } from './extract-text.js';
import type { ExtractedFile } from './extract.js';

export interface MarkdownOptions {
  fileName?: string;
  /** "Slide 3: Title" headings (default true); false: just the title. */
  slideNumbers?: boolean;
  /** Speaker notes as a quote under the slide (default true). */
  notes?: boolean;
  /** Hidden slides (default false: skipped). */
  hiddenSlides?: boolean;
  /** Pictures saved next to the file, linked with alt text (default true). */
  images?: boolean;
}

export interface MarkdownReport {
  slideCount: number;
  slidesWritten: number;
  /** Hidden slides left out (1-based). */
  hiddenSkipped: number[];
  /** Slides without any text, table or picture. */
  emptySlides: number[];
  tables: number;
  /** Tables with merged cells: the text is shown once, the other cells stay empty. */
  mergedTables: Array<{ slide: number; table: number }>;
  /** Pictures saved (a picture used on several slides counts once). */
  images: number;
  picturesWithoutAlt: number;
  charts: number;
  smartArt: number;
  /** Things left out or only noted, in plain words. */
  notRepresented: string[];
  /** Speaker notes written. */
  notes: number;
}

export interface MarkdownResult {
  files: ExtractedFile[];
  /** A ZIP of the .md and its images folder (only when pictures were saved). */
  zip?: Uint8Array;
  zipName?: string;
  report: MarkdownReport;
}

// ---- escaping ------------------------------------------------------------------------------

/** Escapes characters that would be read as Markdown inside a line. */
export function escapeInline(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/[`*_[\]<>~|]/g, '\\$&')
    .replace(/&(?=#?\w+;)/g, '\\&');
}

/** Escapes what would start a heading, quote, list or rule at the beginning of a line. */
export function escapeLineStart(line: string): string {
  return line
    .replace(/^(\s*)(#{1,6})(?=\s|$)/, '$1\\$2')
    .replace(/^(\s*)([-+=])(?=\s|$|[-=+]{2})/, '$1\\$2')
    .replace(/^(\s*)(\d+)([.)])(?=\s|$)/, '$1$2\\$3')
    .replace(/^(\s*)(:?-{3,}:?)(?=\s*$)/, '$1\\$2');
}

const oneLine = (s: string): string => s.replace(/\s*[\r\n]+\s*/g, ' ').trim();

/** Link target safe inside `(...)`; null for targets that are not web or mail links. */
export function linkTarget(url: string): string | null {
  const u = url.trim();
  if (!/^(https?:\/\/|mailto:|tel:)/i.test(u)) return null;
  return u
    .replace(/\s/g, '%20')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E');
}

// ---- inline text ---------------------------------------------------------------------------

interface Span {
  text: string;
  bold: boolean;
  italic: boolean;
  link: string | null;
}

function wrap(span: Span): string {
  // markers hug the words: spaces at the edges stay outside
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(span.text)!;
  const [, lead, core, trail] = m as unknown as [string, string, string, string];
  if (core === '') return span.text;
  let t = escapeInline(core);
  const mark = (span.bold ? '**' : '') + (span.italic ? '*' : '');
  const close = (span.italic ? '*' : '') + (span.bold ? '**' : '');
  t = `${mark}${t}${close}`;
  const url = span.link ? linkTarget(span.link) : null;
  if (url) t = `[${t}](${url})`;
  return lead + t + trail;
}

/** Inline Markdown of a paragraph's runs (bold, italic, links kept; line breaks as hard breaks). */
function inline(
  deck: Deck,
  runs: readonly { id: string; kind: string; text: string }[],
  breakWith: string,
): string {
  const spans: Span[] = [];
  let out = '';
  const flush = (): void => {
    out += spans.map(wrap).join('');
    spans.length = 0;
  };
  for (const r of runs) {
    if (r.kind === 'break') {
      flush();
      out += breakWith;
      continue;
    }
    if (r.text === '') continue;
    let bold = false;
    let italic = false;
    let link: string | null = null;
    try {
      const x = deck.resolveRun(r.id);
      bold = x.bold.value === true;
      italic = x.italic.value === true;
      link = x.hyperlink;
    } catch {
      // unreadable run properties: plain text
    }
    const last = spans[spans.length - 1];
    if (last && last.bold === bold && last.italic === italic && last.link === link)
      last.text += r.text;
    else spans.push({ text: r.text, bold, italic, link });
  }
  flush();
  return out.trim();
}

// ---- tables --------------------------------------------------------------------------------

function mdCell(text: string): string {
  return escapeInline(text)
    .replace(/\s*\n\s*/g, '<br>')
    .replace(/[\r\t]/g, ' ');
}

function tableLines(rows: string[][]): string[] {
  const width = Math.max(1, ...rows.map((r) => r.length));
  const pad2 = (r: string[]): string[] => [
    ...r,
    ...Array.from({ length: width - r.length }, () => ''),
  ];
  const line = (r: string[]): string => `| ${pad2(r).map(mdCell).join(' | ')} |`;
  const [head, ...rest] = rows;
  return [
    line(head ?? []),
    `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
    ...rest.map(line),
  ];
}

// ---- smart art -----------------------------------------------------------------------------

type El = XmlDocument['root'];
const local = (name: string): string => name.slice(name.indexOf(':') + 1);

/** Text of a SmartArt data part, in the order of its points (shape text only). */
function smartArtText(pkg: PptxPackage, part: string): string[] {
  let doc: XmlDocument;
  try {
    doc = pkg.getXml(part);
  } catch {
    return [];
  }
  const out: string[] = [];
  const walk = (el: El): void => {
    if (local(el.name) === 'pt') {
      const type = el.attrs.find(([k]) => k === 'type')?.[1];
      if (type === undefined || type === 'node') {
        const parts: string[] = [];
        const texts = (e: El): void => {
          for (const c of e.children) {
            if (c.type !== 'element') continue;
            if (local(c.name) === 't' && !c.children.some((x) => x.type === 'element')) {
              parts.push(
                c.children
                  .map((x) => (x.type === 'text' || x.type === 'cdata' ? x.value : ''))
                  .join(''),
              );
            } else texts(c);
          }
        };
        texts(el);
        const t = parts.join('').trim();
        if (t) out.push(t);
      }
      return;
    }
    for (const c of el.children) if (c.type === 'element') walk(c);
  };
  walk(doc.root);
  return out;
}

const DGM_DATA = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData';

// ---- the converter -------------------------------------------------------------------------

const SKIPPED_PLACEHOLDERS = new Set(['sldNum', 'dt', 'ftr', 'hdr']);
const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/svg+xml': 'svg',
  'image/x-emf': 'emf',
  'image/x-wmf': 'wmf',
};

/**
 * Turns a deck into Markdown: a heading per slide, text in reading order, bullets nested by list
 * level, numbered lists, bold, italic and links, tables as Markdown tables, speaker notes as a
 * quote, charts and SmartArt as text where it can be read, pictures saved beside the file with
 * relative links and alt text. The deck itself is not changed.
 */
export function pptToMarkdown(bytes: Uint8Array, options: MarkdownOptions = {}): MarkdownResult {
  const slideNumbers = flag(options, 'slideNumbers', true);
  const wantNotes = flag(options, 'notes', true);
  const wantHidden = flag(options, 'hiddenSlides', false);
  const wantImages = flag(options, 'images', true);
  const pkg = openPackage(bytes);
  const deck = loadDeck(pkg);
  const base = baseName(options.fileName);
  const report: MarkdownReport = {
    slideCount: deck.slides.length,
    slidesWritten: 0,
    hiddenSkipped: [],
    emptySlides: [],
    tables: 0,
    mergedTables: [],
    images: 0,
    picturesWithoutAlt: 0,
    charts: 0,
    smartArt: 0,
    notRepresented: [],
    notes: 0,
  };
  const imageFiles: ExtractedFile[] = [];
  const imageByPart = new Map<string, string>();
  const note = (s: string): void => {
    if (report.notRepresented.length < 200) report.notRepresented.push(s);
  };

  const out: string[] = [`# ${escapeInline(oneLine(base))}`, ''];
  for (const slide of deck.slides as readonly Slide[]) {
    if (slide.hidden && !wantHidden) {
      report.hiddenSkipped.push(slide.index);
      continue;
    }
    report.slidesWritten++;
    const smartRels = pkg
      .relationships(slide.partName)
      .filter((r) => r.type === DGM_DATA)
      .map((r) => pkg.resolve(slide.partName, r));
    let smartIndex = 0;
    let tableIndex = 0;
    let imageIndex = 0;
    const body: string[] = [];
    let title: string | null = null;
    const shapes = orderedShapes(
      deck,
      slide,
      (s) =>
        (!s.placeholder || !SKIPPED_PLACEHOLDERS.has(s.placeholder.type)) &&
        (s.paragraphs.length > 0 ||
          !!s.table ||
          s.kind === 'picture' ||
          s.kind === 'chart' ||
          s.kind === 'smartart' ||
          s.kind === 'media' ||
          s.kind === 'ole'),
    );
    let wrote = false;
    for (const s of shapes) {
      if (s.table) {
        tableIndex++;
        const t = s.table;
        const rows = Array.from({ length: t.rows }, () => Array.from({ length: t.cols }, () => ''));
        let merged = false;
        for (const c of t.cells) {
          if (c.hMerge || c.vMerge) {
            merged = true;
            continue;
          }
          if (c.gridSpan > 1 || c.rowSpan > 1) merged = true;
          if (rows[c.row])
            rows[c.row]![c.col] = c.paragraphs
              .map((p) =>
                p.runs
                  .map((r) => (r.kind === 'break' ? ' ' : r.text))
                  .join('')
                  .trim(),
              )
              .filter((x) => x !== '')
              .join('\n');
        }
        if (!rows.some((r) => r.some((c) => c !== ''))) continue;
        report.tables++;
        if (merged) report.mergedTables.push({ slide: slide.index, table: tableIndex });
        body.push(...tableLines(rows), '');
        wrote = true;
        continue;
      }
      if (s.kind === 'picture') {
        const part = deck.pictureInfo(s.id)?.imagePart ?? null;
        if (!wantImages) continue;
        if (!part) {
          note(`Slide ${slide.index}: a picture is linked or missing, so it is not included`);
          continue;
        }
        let name = imageByPart.get(part);
        if (!name) {
          const ct = pkg.contentType(part) ?? '';
          const dot = part.lastIndexOf('.');
          const ext =
            (dot > part.lastIndexOf('/') ? part.slice(dot + 1).toLowerCase() : '') ||
            EXT[ct] ||
            'bin';
          name = `slide-${pad(slide.index)}-image-${++imageIndex}.${ext}`;
          imageByPart.set(part, name);
          imageFiles.push({ name: `images/${name}`, bytes: pkg.getBytes(part), contentType: ct });
          report.images++;
          if (ext === 'emf' || ext === 'wmf')
            note(
              `Slide ${slide.index}: ${name} is a Windows metafile that many Markdown viewers cannot show`,
            );
        }
        const alt = (s.altText ?? '').trim();
        if (!alt && !s.decorative) report.picturesWithoutAlt++;
        const label = alt || (s.decorative ? '' : `Slide ${slide.index} picture`);
        body.push(`![${escapeInline(oneLine(label))}](images/${name})`, '');
        wrote = true;
        continue;
      }
      if (s.kind === 'chart') {
        report.charts++;
        const lines = chartLines(deck, pkg, s, slide.index, note);
        body.push(...lines, '');
        wrote = true;
        continue;
      }
      if (s.kind === 'smartart') {
        report.smartArt++;
        const part = smartRels[smartIndex++] ?? null;
        const items = part ? smartArtText(pkg, part) : [];
        if (items.length) {
          body.push(
            `[SmartArt: ${escapeInline(oneLine(s.name))}]`,
            '',
            ...items.map((t) => `- ${escapeLineStart(escapeInline(oneLine(t)))}`),
            '',
          );
          note(
            `Slide ${slide.index}: SmartArt "${s.name}" is listed as plain text, its layout is not kept`,
          );
        } else {
          body.push(`[SmartArt: ${escapeInline(oneLine(s.name))}]`, '');
          note(`Slide ${slide.index}: the text of SmartArt "${s.name}" could not be read`);
        }
        wrote = true;
        continue;
      }
      if (s.kind === 'media' || s.kind === 'ole') {
        note(
          `Slide ${slide.index}: ${s.kind === 'media' ? 'a video or audio clip' : 'an embedded object'} ("${s.name}") is not included`,
        );
        continue;
      }
      // text shape
      if (isTitle(s) && s.placeholder?.type !== 'subTitle' && title === null) {
        const t = oneLine(
          s.paragraphs
            .map((p) => p.runs.map((r) => (r.kind === 'break' ? ' ' : r.text)).join(''))
            .join(' '),
        );
        if (t) {
          title = t;
          continue;
        }
      }
      const lines = textLines(deck, s);
      if (lines.length) {
        body.push(...lines);
        wrote = true;
      }
    }
    const label = `Slide ${slide.index}`;
    const heading =
      slideNumbers || title === null
        ? title === null
          ? label
          : `${label}: ${escapeInline(title)}`
        : escapeInline(title);
    out.push(`## ${heading}${slide.hidden ? ' (hidden)' : ''}`, '');
    out.push(...body);
    if (!wrote && title === null) report.emptySlides.push(slide.index);
    if (wantNotes) {
      const text = slide.notesText?.trim();
      if (text) {
        report.notes++;
        const paras = text
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        out.push(
          ...paras.flatMap((l, i) => [
            ...(i === 0
              ? [`> **Speaker notes:** ${escapeLineStart(escapeInline(l))}`]
              : ['>', `> ${escapeLineStart(escapeInline(l))}`]),
          ]),
          '',
        );
      }
    }
  }
  const md = `${out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()}\n`;
  const mdName = `${base}.md`;
  const mdFile: ExtractedFile = {
    name: mdName,
    bytes: new TextEncoder().encode(md),
    contentType: 'text/markdown',
  };
  const result: MarkdownResult = { files: [mdFile, ...imageFiles], report };
  if (imageFiles.length > 0) {
    result.zip = zipFiles(result.files);
    result.zipName = `${base}-markdown.zip`;
  }
  return result;
}

/** Markdown lines of one text shape (paragraphs and nested or numbered lists), ending blank. */
function textLines(deck: Deck, s: Shape): string[] {
  const lines: string[] = [];
  const stack: number[] = [];
  const counters: Array<number | undefined> = [];
  let inList = false;
  let lastKind: 'bullet' | 'number' | null = null;
  for (const p of s.paragraphs) {
    const text = p.runs
      .map((r) => (r.kind === 'break' ? '' : r.text))
      .join('')
      .trim();
    if (text === '') continue;
    let kind: 'none' | 'bullet' | 'number' = 'none';
    let start = 1;
    if (!isTitle(s)) {
      try {
        const b = deck.resolveParagraph(p.id).bullet.value;
        if (b?.type === 'autoNumber') {
          kind = 'number';
          start = b.startAt;
        } else if (b && b.type !== 'none') kind = 'bullet';
      } catch {
        kind = 'none';
      }
    }
    if (kind === 'none') {
      if (inList) lines.push('');
      inList = false;
      lastKind = null;
      stack.length = 0;
      counters.length = 0;
      lines.push(escapeLineStart(inline(deck, p.runs, '  \n')), '');
      continue;
    }
    while (stack.length && stack[stack.length - 1]! > p.level) {
      stack.pop();
      counters.length = stack.length;
    }
    if (!stack.length || stack[stack.length - 1]! < p.level) stack.push(p.level);
    const depth = stack.length - 1;
    // a numbered list after a bulleted one (or the other way round) starts after a blank line
    if (depth === 0 && lastKind !== null && lastKind !== kind && lines.at(-1) !== '')
      lines.push('');
    if (depth === 0) lastKind = kind;
    counters.length = depth + 1;
    let marker = '- ';
    if (kind === 'number') {
      const n = counters[depth] === undefined ? start : counters[depth]! + 1;
      counters[depth] = n;
      marker = `${n}. `;
    } else counters[depth] = undefined;
    const indent = ' '.repeat(depth * 4);
    const cont = `${indent}${' '.repeat(marker.length)}`;
    const body = inline(deck, p.runs, `  \n${cont}`);
    lines.push(`${indent}${marker}${marker === '- ' ? escapeLineStart(body) : body}`);
    inList = true;
  }
  if (inList) lines.push('');
  return lines;
}

function chartLines(
  deck: Deck,
  pkg: PptxPackage,
  s: Shape,
  slide: number,
  note: (m: string) => void,
): string[] {
  let title = '';
  if (s.chartPart) {
    try {
      title = oneLine(deck.chartTitleParagraphs(s.chartPart)[0]?.text ?? '');
    } catch {
      title = '';
    }
  }
  const head = title ? `[chart: ${escapeInline(title)}]` : '[chart]';
  let data = null;
  try {
    data = s.chartPart ? readChartData(pkg.getXml(s.chartPart)) : null;
  } catch {
    data = null;
  }
  if (
    !data ||
    data.series.length === 0 ||
    data.categories.length === 0 ||
    data.categories.length > 200
  ) {
    note(`Slide ${slide}: the data of a chart could not be written out, only its place is marked`);
    return [head];
  }
  const rows = [
    ['', ...data.series.map((x) => x.name)],
    ...data.categories.map((cat, i) => [
      cat,
      ...data!.series.map((x) =>
        x.values[i] === null || x.values[i] === undefined ? '' : String(x.values[i]),
      ),
    ]),
  ];
  return [head, '', ...tableLines(rows)];
}
