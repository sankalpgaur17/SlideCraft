import type { SlideText } from './extract-text.js';

export type TextFormat = 'markdown' | 'text' | 'csv' | 'json';

export const FORMAT = {
  markdown: { ext: 'md', type: 'text/markdown' },
  text: { ext: 'txt', type: 'text/plain' },
  csv: { ext: 'csv', type: 'text/csv' },
  json: { ext: 'json', type: 'application/json' },
} as const;

interface Parts {
  text: boolean;
  notes: boolean;
}

const oneLine = (s: string): string => s.replace(/\s*\n\s*/g, ' ');
const heading = (s: SlideText, sep: string): string =>
  `Slide ${s.index}${s.title !== null ? `${sep}${oneLine(s.title)}` : ''}${s.hidden ? ' (hidden)' : ''}`;
/** Escapes characters that would start Markdown structure at the beginning of a line. */
const mdLine = (s: string): string => oneLine(s).replace(/^([#>+*|-]|\d+[.)])/, '\\$1');
const mdCell = (s: string): string => oneLine(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

function markdown(title: string, slides: SlideText[], parts: Parts): string {
  const out: string[] = [`# ${oneLine(title)}`, ''];
  for (const s of slides) {
    out.push(`## ${heading(s, ' - ')}`, '');
    if (parts.text) {
      const body = s.blocks.filter((b) => b.kind !== 'title');
      if (body.length === 0) out.push('_No text on this slide._', '');
      for (const b of body) {
        if (b.rows) {
          const [head, ...rest] = b.rows;
          out.push(
            `| ${head!.map(mdCell).join(' | ')} |`,
            `| ${head!.map(() => '---').join(' | ')} |`,
          );
          for (const r of rest) out.push(`| ${r.map(mdCell).join(' | ')} |`);
          out.push('');
          continue;
        }
        let inList = false;
        for (const p of b.paragraphs) {
          if (p.bullet) {
            out.push(`${'  '.repeat(p.level)}- ${mdLine(p.text)}`);
            inList = true;
          } else {
            if (inList) out.push('');
            out.push(mdLine(p.text), '');
            inList = false;
          }
        }
        if (inList) out.push('');
      }
    }
    if (parts.notes) {
      if (parts.text) out.push('### Notes', '');
      if (s.notes === null) out.push('_No notes._', '');
      else
        for (const line of s.notes.split('\n')) if (line.trim() !== '') out.push(mdLine(line), '');
    }
  }
  return out.join('\n');
}

function plain(title: string, slides: SlideText[], parts: Parts): string {
  const out: string[] = [oneLine(title), ''];
  for (const s of slides) {
    out.push(heading(s, ' - '), '');
    if (parts.text) {
      for (const b of s.blocks.filter((x) => x.kind !== 'title')) {
        if (b.rows) for (const r of b.rows) out.push(r.map(oneLine).join('\t'));
        else for (const p of b.paragraphs) out.push(`${'  '.repeat(p.level)}${oneLine(p.text)}`);
        out.push('');
      }
    }
    if (parts.notes) {
      out.push(
        parts.text ? 'Notes:' : '',
        ...(s.notes === null ? ['(no notes)'] : s.notes.split('\n')),
        '',
      );
    }
  }
  return out.join('\n');
}

const csvField = (v: string | number): string => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function csv(slides: SlideText[], parts: Parts): string {
  const rows: Array<Array<string | number>> = [['slide', 'shape', 'kind', 'level', 'text']];
  for (const s of slides) {
    if (parts.text)
      for (const b of s.blocks) {
        if (b.rows) b.rows.forEach((r, i) => rows.push([s.index, b.id, 'table', i, r.join(' | ')]));
        else for (const p of b.paragraphs) rows.push([s.index, b.id, b.kind, p.level, p.text]);
      }
    if (parts.notes && s.notes !== null)
      for (const line of s.notes.split('\n'))
        if (line.trim() !== '') rows.push([s.index, '', 'notes', 0, line]);
  }
  // BOM so spreadsheet apps read the file as UTF-8
  return (
    String.fromCharCode(0xfeff) + rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n'
  );
}

function json(slides: SlideText[], parts: Parts): string {
  return JSON.stringify(
    slides.map((s) => ({
      index: s.index,
      title: s.title,
      hidden: s.hidden,
      shapes: parts.text
        ? s.blocks.map((b) => ({
            id: b.id,
            kind: b.kind,
            paragraphs: b.paragraphs.map((p) => ({ level: p.level, text: p.text })),
            ...(b.rows ? { rows: b.rows } : {}),
          }))
        : [],
      ...(parts.notes ? { notes: s.notes } : {}),
    })),
    null,
    2,
  );
}

export function formatText(
  format: TextFormat,
  title: string,
  slides: SlideText[],
  parts: Parts,
): string {
  switch (format) {
    case 'markdown':
      return markdown(title, slides, parts);
    case 'text':
      return plain(title, slides, parts);
    case 'csv':
      return csv(slides, parts);
    case 'json':
      return json(slides, parts);
  }
}
