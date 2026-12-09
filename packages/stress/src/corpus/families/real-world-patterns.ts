// Realistic decks: pitch, quarterly review, training course, academic poster, school lesson,
// government report, brand marketing with gradients, and 10 hackathon/contest decks in the style of
// the user's real deck (tight rounded cards with small headings, numbered circles, chevron process,
// mock UI screenshots, slide numbers, 16:9, Calibri) at different font sizes and box tightness.
import { caseMaker, sentence, sentences, title } from '../support/content.js';
import { pngUri } from '../support/images.js';
import { newPres, pkgOf, rng, type Pres, type Slide } from '../support/pkg.js';
import type { Family } from '../types.js';

const make = caseMaker('real-world-patterns');

const out = async (pres: Pres, edit?: Parameters<typeof finishWith>[1]): Promise<Uint8Array> =>
  finishWith(pres, edit);

async function finishWith(
  pres: Pres,
  edit?: (xml: string, slide: number) => string,
): Promise<Uint8Array> {
  const pkg = await pkgOf(pres);
  if (edit) pkg.slides().forEach((s, i) => pkg.set(s, edit(pkg.text(s), i)));
  return pkg.bytes();
}

const H = (s: Slide, t: string, o: { font?: string; size?: number; color?: string } = {}): void => {
  s.addText(t, {
    x: 0.5,
    y: 0.25,
    w: 9,
    h: 0.75,
    fontSize: o.size ?? 28,
    bold: true,
    fontFace: o.font ?? 'Calibri',
    color: o.color ?? '1F2937',
  });
};

async function pitch(): Promise<Uint8Array> {
  const pres = newPres();
  const blue = '2563EB';
  const s1 = pres.addSlide();
  s1.background = { color: '0F172A' };
  s1.addText('Acme Health', {
    x: 0.6,
    y: 1.6,
    w: 8.8,
    h: 1,
    fontSize: 48,
    bold: true,
    color: 'FFFFFF',
    fontFace: 'Calibri',
  });
  s1.addText('Seed round | March 2026 | founders@acme.example', {
    x: 0.6,
    y: 2.7,
    w: 8.8,
    h: 0.5,
    fontSize: 16,
    color: '94A3B8',
  });
  const s2 = pres.addSlide();
  H(s2, 'The problem');
  s2.addText('62% of clinics still book appointments by phone.', {
    x: 0.5,
    y: 1.4,
    w: 9,
    h: 1,
    fontSize: 32,
    color: blue,
    bold: true,
  });
  s2.addText(
    sentences(2, 3).map((t) => ({ text: t, options: { bullet: true, breakLine: true } })),
    { x: 0.5, y: 2.6, w: 9, h: 2.4, fontSize: 18 },
  );
  const s3 = pres.addSlide();
  H(s3, 'Market size');
  [
    ['TAM', '$48B'],
    ['SAM', '$6.2B'],
    ['SOM', '$310M'],
  ].forEach(([k, v], i) => {
    s3.addShape(pres.ShapeType.ellipse, {
      x: 0.8 + i * 3,
      y: 1.5,
      w: 2.4,
      h: 2.4,
      fill: { color: ['DBEAFE', 'BFDBFE', '93C5FD'][i]! },
    });
    s3.addText(
      [
        { text: v!, options: { fontSize: 30, bold: true, breakLine: true } },
        { text: k!, options: { fontSize: 14 } },
      ],
      { x: 0.8 + i * 3, y: 1.5, w: 2.4, h: 2.4, align: 'center', valign: 'middle' },
    );
  });
  const s4 = pres.addSlide();
  H(s4, 'Traction');
  s4.addChart(
    pres.ChartType.line,
    [
      {
        name: 'MRR ($k)',
        labels: ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'],
        values: [12, 18, 27, 41, 58, 83],
      },
    ],
    { x: 0.5, y: 1.2, w: 9, h: 4, showValue: true, chartColors: [blue] },
  );
  const s5 = pres.addSlide();
  H(s5, 'Team');
  ['Priya Sharma, CEO', 'John Okafor, CTO', 'Mei Lin, Design'].forEach((n, i) => {
    s5.addImage({
      data: pngUri(120, 120, { seed: 50 + i, noise: 30 }),
      x: 1 + i * 3,
      y: 1.4,
      w: 1.8,
      h: 1.8,
      rounding: true,
    });
    s5.addText(n, { x: 0.6 + i * 3, y: 3.4, w: 2.6, h: 0.5, fontSize: 14, align: 'center' });
  });
  const s6 = pres.addSlide();
  H(s6, 'The ask');
  s6.addText('Raising $1.5M to reach 500 clinics by Q4 2027', {
    x: 0.5,
    y: 1.6,
    w: 9,
    h: 1,
    fontSize: 30,
    bold: true,
    color: blue,
  });
  s6.addTable(
    [
      [
        { text: 'Use of funds', options: { bold: true } },
        { text: 'Share', options: { bold: true } },
      ],
      [{ text: 'Engineering' }, { text: '45%' }],
      [{ text: 'Sales' }, { text: '35%' }],
      [{ text: 'Operations' }, { text: '20%' }],
    ],
    { x: 2.5, y: 2.8, w: 5, fontSize: 16, border: { type: 'solid', pt: 0.5, color: 'CBD5E1' } },
  );
  return out(pres);
}

async function quarterly(): Promise<Uint8Array> {
  const pres = newPres();
  const labels = ['North', 'South', 'East', 'West'];
  for (let q = 1; q <= 4; q++) {
    const s = pres.addSlide();
    H(s, `Q${q} 2026 results`);
    s.addChart(
      pres.ChartType.bar,
      [
        { name: 'Revenue', labels, values: labels.map((_l, k) => 100 + q * 10 + k * 7) },
        { name: 'Target', labels, values: labels.map((_l, k) => 110 + q * 8 + k * 5) },
      ],
      {
        x: 0.4,
        y: 1.1,
        w: 5.4,
        h: 3.8,
        barGrouping: 'clustered',
        showLegend: true,
        legendPos: 'b',
      },
    );
    s.addTable(
      [
        ['Metric', 'Value', 'vs plan'],
        ['Revenue', `$${(4 + q * 0.3).toFixed(1)}M`, `+${q}%`],
        ['EBITDA', `$${(0.8 + q * 0.1).toFixed(1)}M`, `-${q / 2}%`],
        ['Headcount', `${120 + q * 6}`, '+2'],
      ].map((row, ri) =>
        row.map((t) => ({
          text: t,
          options: { bold: ri === 0, fill: { color: ri === 0 ? 'E5E7EB' : 'FFFFFF' } },
        })),
      ),
      { x: 6, y: 1.2, w: 3.6, fontSize: 12, border: { type: 'solid', pt: 0.5, color: 'D1D5DB' } },
    );
    s.addNotes(`Q${q}: ${sentence(q)}`);
  }
  const pie = pres.addSlide();
  H(pie, 'Revenue mix');
  pie.addChart(
    pres.ChartType.doughnut,
    [{ name: 'Mix', labels: ['Product', 'Services', 'Support'], values: [62, 23, 15] }],
    { x: 2, y: 1.1, w: 6, h: 4, showPercent: true },
  );
  return out(pres);
}

async function training(): Promise<Uint8Array> {
  const pres = newPres();
  const s0 = pres.addSlide();
  H(s0, 'Data protection training: module 3', { size: 34 });
  s0.addText('Agenda', { x: 0.5, y: 1.3, w: 9, h: 0.5, fontSize: 20, bold: true });
  s0.addText(
    ['Why it matters', 'Personal data', 'Lawful bases', 'Breaches', 'Quiz'].map((t) => ({
      text: t,
      options: { bullet: { type: 'number' }, breakLine: true },
    })),
    { x: 0.5, y: 1.8, w: 9, h: 3, fontSize: 18 },
  );
  for (let k = 0; k < 6; k++) {
    const s = pres.addSlide();
    H(
      s,
      `${k + 1}. ${['Why it matters', 'Personal data', 'Lawful bases', 'Rights', 'Breaches', 'Retention'][k]}`,
    );
    s.addText(
      sentences(k, 6).map((t, j) => ({
        text: t,
        options: { bullet: true, indentLevel: j % 3 === 2 ? 1 : 0, breakLine: true },
      })),
      { x: 0.5, y: 1.1, w: 6, h: 4.2, fontSize: 15 },
    );
    s.addShape(pres.ShapeType.roundRect, {
      x: 6.8,
      y: 1.3,
      w: 2.8,
      h: 2.2,
      fill: { color: 'FEF3C7' },
      line: { color: 'F59E0B', width: 1 },
      rectRadius: 0.15,
    });
    s.addText(
      [{ text: 'Remember', options: { bold: true, breakLine: true } }, { text: sentence(k + 4) }],
      { x: 6.9, y: 1.4, w: 2.6, h: 2, fontSize: 12, valign: 'top' },
    );
    s.addNotes(sentences(k, 5).join(' '));
  }
  const quiz = pres.addSlide();
  H(quiz, 'Quiz');
  ['A) Within 72 hours', 'B) Within 30 days', 'C) Never', 'D) Only if asked'].forEach((t, i) => {
    quiz.addShape(pres.ShapeType.roundRect, {
      x: 0.8 + (i % 2) * 4.4,
      y: 1.6 + Math.floor(i / 2) * 1.6,
      w: 4,
      h: 1.2,
      fill: { color: 'E0F2FE' },
      rectRadius: 0.1,
    });
    quiz.addText(t, {
      x: 0.8 + (i % 2) * 4.4,
      y: 1.6 + Math.floor(i / 2) * 1.6,
      w: 4,
      h: 1.2,
      fontSize: 18,
      align: 'center',
      valign: 'middle',
    });
  });
  return out(pres);
}

async function poster(): Promise<Uint8Array> {
  const pres = newPres();
  pres.defineLayout({ name: 'POSTER_A1', width: 23.4, height: 33.1 });
  pres.layout = 'POSTER_A1';
  const s = pres.addSlide();
  s.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: 23.4, h: 3.2, fill: { color: '7F1D1D' } });
  s.addText('Effects of Sleep Duration on Working Memory in Undergraduates', {
    x: 0.8,
    y: 0.4,
    w: 21.8,
    h: 1.6,
    fontSize: 66,
    bold: true,
    color: 'FFFFFF',
    fontFace: 'Georgia',
  });
  s.addText('M. Lin, A. Souza, O. Haddad | Department of Psychology | m.lin@uni.example', {
    x: 0.8,
    y: 2.1,
    w: 21.8,
    h: 0.8,
    fontSize: 30,
    color: 'FECACA',
  });
  const cols = ['Introduction', 'Methods', 'Results', 'Discussion'];
  cols.forEach((c, k) => {
    const x = 0.8 + (k % 2) * 11.2;
    const y = 3.8 + Math.floor(k / 2) * 14.2;
    s.addText(c, {
      x,
      y,
      w: 10.6,
      h: 1,
      fontSize: 40,
      bold: true,
      color: '7F1D1D',
      fontFace: 'Georgia',
    });
    s.addText(sentences(k * 3, 14).join(' '), {
      x,
      y: y + 1.1,
      w: 10.6,
      h: 7,
      fontSize: 22,
      fontFace: 'Georgia',
      valign: 'top',
      paraSpaceAfter: 6,
    });
    if (k === 2)
      s.addChart(
        pres.ChartType.scatter,
        [
          { name: 'Hours', values: [5, 6, 6.5, 7, 7.5, 8, 9] },
          { name: 'Score', values: [61, 66, 70, 74, 79, 81, 80] },
        ],
        { x, y: y + 8.3, w: 10.6, h: 5.5 },
      );
    else
      s.addImage({
        data: pngUri(300, 180, { seed: 90 + k, noise: 25 }),
        x,
        y: y + 8.3,
        w: 10.6,
        h: 5.5,
      });
  });
  s.addText(
    'References: [1] Walker 2017. [2] Diekelmann & Born 2010. [3] https://doi.org/10.1000/xyz123',
    { x: 0.8, y: 32, w: 21.8, h: 0.7, fontSize: 16, color: '6B7280' },
  );
  return out(pres);
}

async function lesson(): Promise<Uint8Array> {
  const pres = newPres();
  const topics = ['The water cycle', 'Evaporation', 'Condensation', 'Precipitation', 'Collection'];
  topics.forEach((t, k) => {
    const s = pres.addSlide();
    s.addImage({
      data: pngUri(480, 270, { seed: 200 + k, noise: 40, base: [30, 110 + k * 20, 200] }),
      x: 0,
      y: 0,
      w: 10,
      h: 5.625,
    });
    s.addShape(pres.ShapeType.roundRect, {
      x: 0.4,
      y: 3.6,
      w: 9.2,
      h: 1.7,
      fill: { color: 'FFFFFF', transparency: 15 },
      rectRadius: 0.2,
    });
    s.addText(t, {
      x: 0.6,
      y: 3.7,
      w: 8.8,
      h: 0.8,
      fontSize: 40,
      bold: true,
      color: '0C4A6E',
      fontFace: 'Comic Sans MS',
    });
    s.addText(k ? `Step ${k}: ${sentence(k)}` : 'Year 5 Science | Ms Okafor', {
      x: 0.6,
      y: 4.45,
      w: 8.8,
      h: 0.7,
      fontSize: 20,
      color: '0369A1',
      fontFace: 'Comic Sans MS',
    });
  });
  const q = pres.addSlide();
  q.background = { color: 'FEF9C3' };
  q.addText('Can you label the diagram?', {
    x: 0.5,
    y: 0.3,
    w: 9,
    h: 1,
    fontSize: 40,
    bold: true,
    color: 'A16207',
  });
  ['Sun', 'Cloud', 'Rain', 'Sea'].forEach((t, i) =>
    q.addText(t, {
      x: 0.7 + i * 2.3,
      y: 2.2,
      w: 2,
      h: 1,
      fontSize: 28,
      align: 'center',
      shape: pres.ShapeType.ellipse,
      fill: { color: ['FDE047', 'E5E7EB', '93C5FD', '1D4ED8'][i]! },
      color: i === 3 ? 'FFFFFF' : '111827',
    }),
  );
  return out(pres);
}

async function govReport(): Promise<Uint8Array> {
  const pres = newPres();
  const rnd = rng(31);
  const districts = [
    'Agra',
    'Bhopal',
    'Chennai',
    'Dehradun',
    'Erode',
    'Faridabad',
    'Guntur',
    'Hisar',
    'Indore',
    'Jaipur',
  ];
  for (let k = 0; k < 4; k++) {
    const s = pres.addSlide();
    H(s, `Table ${k + 1}: District indicators, 2025-26`, { font: 'Arial', size: 20 });
    const rows = [
      [
        'District',
        'Population',
        'Literacy %',
        'Schools',
        'Budget (₹ lakh)',
        'Spent %',
        'Clinics',
        'Change',
      ],
    ].concat(
      districts.map((d) => [
        d,
        `${Math.floor(rnd() * 90 + 10)},${String(Math.floor(rnd() * 99)).padStart(2, '0')},${String(Math.floor(rnd() * 999)).padStart(3, '0')}`,
        (60 + rnd() * 35).toFixed(1),
        String(Math.floor(rnd() * 900 + 100)),
        `${Math.floor(rnd() * 9 + 1)},${String(Math.floor(rnd() * 999)).padStart(3, '0')}.${Math.floor(rnd() * 99)}`,
        `${(70 + rnd() * 30).toFixed(1)}%`,
        String(Math.floor(rnd() * 90)),
        `${rnd() > 0.5 ? '+' : '-'}${(rnd() * 5).toFixed(2)}`,
      ]),
    );
    s.addTable(
      rows.map((r, ri) =>
        r.map((t) => ({
          text: t,
          options: {
            bold: ri === 0,
            fill: { color: ri === 0 ? 'D9E2F3' : ri % 2 ? 'FFFFFF' : 'F2F2F2' },
          },
        })),
      ),
      {
        x: 0.3,
        y: 0.95,
        w: 9.4,
        fontSize: 8,
        fontFace: 'Arial',
        rowH: 0.3,
        border: { type: 'solid', pt: 0.5, color: '8EAADB' },
      },
    );
    s.addText(
      'Source: State Statistical Abstract 2026, Table 4.2. Figures provisional. * Revised estimate.',
      { x: 0.3, y: 5.2, w: 9.4, h: 0.3, fontSize: 7, fontFace: 'Arial', color: '595959' },
    );
  }
  return out(pres);
}

async function marketing(): Promise<Uint8Array> {
  const pres = newPres();
  const brand = ['6D28D9', 'DB2777', 'F59E0B'];
  for (let k = 0; k < 5; k++) {
    const s = pres.addSlide();
    s.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 5.625,
      fill: { color: brand[0]! },
      objectName: 'GradientBg',
    });
    s.addText(title(k + 3).toUpperCase(), {
      x: 0.6,
      y: 0.5,
      w: 8.8,
      h: 1,
      fontSize: 36,
      bold: true,
      color: 'FFFFFF',
      fontFace: 'Montserrat',
      charSpacing: 4,
    });
    s.addText(sentence(k), {
      x: 0.6,
      y: 1.6,
      w: 5.5,
      h: 1.5,
      fontSize: 20,
      color: 'F5F3FF',
      fontFace: 'Montserrat',
    });
    s.addShape(pres.ShapeType.roundRect, {
      x: 6.6,
      y: 1.5,
      w: 2.8,
      h: 2.8,
      fill: { color: brand[1]! },
      rectRadius: 0.3,
      shadow: { type: 'outer', blur: 8, offset: 4, angle: 45, color: '000000', opacity: 0.35 },
      objectName: 'GradientCard',
    });
    s.addText(`${30 + k * 7}%`, {
      x: 6.6,
      y: 1.9,
      w: 2.8,
      h: 1.2,
      fontSize: 48,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
    });
    s.addText('more engagement', {
      x: 6.6,
      y: 3.1,
      w: 2.8,
      h: 0.6,
      fontSize: 16,
      color: 'FFFFFF',
      align: 'center',
    });
    s.addText('Book a demo at https://brand.example/demo', {
      x: 0.6,
      y: 4.7,
      w: 6,
      h: 0.5,
      fontSize: 14,
      color: brand[2]!,
      bold: true,
    });
  }
  const grad = (a: string, b: string, ang: number): string =>
    `<a:gradFill flip="none" rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${a}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${b}"/></a:gs></a:gsLst><a:lin ang="${ang}" scaled="1"/></a:gradFill>`;
  return out(pres, (xml) =>
    xml
      .replace(
        /(name="GradientBg"[\s\S]*?<\/a:prstGeom>)<a:solidFill>[\s\S]*?<\/a:solidFill>/,
        `$1${grad(brand[0]!, brand[1]!, 2700000)}`,
      )
      .replace(
        /(name="GradientCard"[\s\S]*?<\/a:prstGeom>)<a:solidFill>[\s\S]*?<\/a:solidFill>/,
        `$1${grad(brand[1]!, brand[2]!, 5400000)}`,
      ),
  );
}

interface Contest {
  seed: number;
  /** Body font size in pt; headings are body + 2..4. */
  pt: number;
  /** 0 = generous padding, 1 = text fills its box edge to edge. */
  tight: number;
  cards: number;
  shadow?: boolean;
}

/** A hackathon/contest deck: the style of the user's real deck. */
async function contest(c: Contest): Promise<Uint8Array> {
  const pres = newPres();
  const r = rng(c.seed);
  const font = 'Calibri';
  const navy = '1E3A8A';
  const accent = ['2563EB', '059669', 'D97706', 'DC2626', '7C3AED'];
  const pad = 0.15 * (1 - c.tight) + 0.01;
  const headH = ((c.pt + 3) / 72) * 1.25 + 2 * pad * 0.5;
  const sn = { x: 9.2, y: 5.2, w: 0.6, h: 0.3, fontFace: font, fontSize: 10, color: '6B7280' };
  const slide = (heading: string): Slide => {
    const s = pres.addSlide();
    s.addText(heading, {
      x: 0.4,
      y: 0.2,
      w: 9.2,
      h: 0.6,
      fontSize: c.pt + 12,
      bold: true,
      fontFace: font,
      color: navy,
    });
    s.addShape(pres.ShapeType.rect, {
      x: 0.4,
      y: 0.82,
      w: 1.2,
      h: 0.05,
      fill: { color: accent[0]! },
    });
    s.slideNumber = sn;
    return s;
  };
  // 1 title
  const t = pres.addSlide();
  t.background = { color: 'EFF6FF' };
  t.addText(
    `Team ${['Nova', 'Orbit', 'Quanta', 'Zephyr'][c.seed % 4]} | Smart India Hackathon 2026`,
    { x: 0.6, y: 1.5, w: 8.8, h: 1, fontSize: c.pt + 20, bold: true, fontFace: font, color: navy },
  );
  t.addText(
    `Problem statement SIH${1500 + c.seed}: AI-assisted crop disease detection for small farms`,
    { x: 0.6, y: 2.6, w: 8.8, h: 0.9, fontSize: c.pt + 4, fontFace: font, color: '374151' },
  );
  t.addText('Theme: Agriculture & FoodTech | Category: Software | Team ID 26-0042', {
    x: 0.6,
    y: 3.6,
    w: 8.8,
    h: 0.4,
    fontSize: c.pt,
    fontFace: font,
    color: '6B7280',
  });
  // 2 cards with small headings in tight rounded boxes + numbered circles
  const s2 = slide('Problem and proposed solution');
  const cw = (9.2 - 0.2 * (c.cards - 1)) / c.cards;
  for (let k = 0; k < c.cards; k++) {
    const x = 0.4 + k * (cw + 0.2);
    s2.addShape(pres.ShapeType.roundRect, {
      x,
      y: 1.1,
      w: cw,
      h: 3.9,
      fill: { color: 'FFFFFF' },
      line: { color: 'CBD5E1', width: 1 },
      rectRadius: 0.12,
      ...(c.shadow
        ? {
            shadow: { type: 'outer', blur: 4, offset: 2, angle: 90, color: '000000', opacity: 0.2 },
          }
        : {}),
    });
    s2.addText(['Problem', 'Root cause', 'Our idea', 'Impact', 'Feasibility'][k]!, {
      x: x + pad,
      y: 1.1 + pad,
      w: cw - 2 * pad - 0.45,
      h: headH,
      fontSize: c.pt + 2,
      bold: true,
      fontFace: font,
      color: accent[k % 5]!,
      margin: pad * 72 * 0.3,
      shape: pres.ShapeType.roundRect,
      fill: { color: 'F1F5F9' },
      rectRadius: 0.06,
    });
    s2.addText(String(k + 1), {
      x: x + cw - 0.45,
      y: 1.1 + pad,
      w: 0.36,
      h: 0.36,
      fontSize: c.pt,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      shape: pres.ShapeType.ellipse,
      fill: { color: accent[k % 5]! },
      fontFace: font,
    });
    s2.addText(
      sentences(c.seed + k, 2 + Math.floor(r() * 2)).map((x2) => ({
        text: x2,
        options: { bullet: true, breakLine: true },
      })),
      {
        x: x + pad,
        y: 1.1 + pad + headH + 0.08,
        w: cw - 2 * pad,
        h: 3.9 - headH - 2 * pad - 0.1,
        fontSize: c.pt,
        fontFace: font,
        color: '1F2937',
        valign: 'top',
        margin: (1 - c.tight) * 4,
      },
    );
  }
  // 3 chevron process
  const s3 = slide('How it works');
  const steps = [
    'Capture leaf photo',
    'On-device model',
    'Disease + severity',
    'Advice in Hindi/English',
    'Track outcomes',
  ];
  const n = 3 + (c.seed % 3);
  const chw = 9.2 / n;
  steps.slice(0, n).forEach((st, k) => {
    s3.addText(st, {
      x: 0.4 + k * chw,
      y: 1.4,
      w: chw + 0.1,
      h: 1.1 - c.tight * 0.3,
      fontSize: c.pt,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      shape: k ? pres.ShapeType.chevron : pres.ShapeType.homePlate,
      fill: { color: accent[k % 5]! },
      fontFace: font,
      margin: (1 - c.tight) * 6,
    });
    s3.addText(sentence(k + c.seed), {
      x: 0.4 + k * chw + 0.05,
      y: 2.7,
      w: chw - 0.1,
      h: 2.2,
      fontSize: c.pt - 2,
      fontFace: font,
      color: '374151',
      valign: 'top',
      margin: (1 - c.tight) * 3,
    });
  });
  // 4 mock UI screenshots
  const s4 = slide('Prototype screens');
  for (let k = 0; k < 3; k++) {
    s4.addImage({
      data: pngUri(180, 360, { seed: c.seed * 10 + k, noise: 6, ui: true, base: [245, 247, 250] }),
      x: 0.8 + k * 3,
      y: 1.05,
      w: 1.9,
      h: 3.8,
      sizing: undefined,
    });
    s4.addText(`Screen ${k + 1}: ${['Scan', 'Result', 'History'][k]}`, {
      x: 0.5 + k * 3,
      y: 4.9,
      w: 2.5,
      h: 0.35,
      fontSize: c.pt - 1,
      align: 'center',
      fontFace: font,
      color: '4B5563',
    });
  }
  // 5 architecture: boxes + arrows
  const s5 = slide('Technical architecture');
  const nodes = [
    'Mobile app (Flutter)',
    'TFLite model',
    'API (FastAPI)',
    'PostgreSQL',
    'Admin dashboard',
  ];
  nodes.forEach((nd, k) => {
    const x = 0.5 + (k % 3) * 3.1;
    const y = 1.2 + Math.floor(k / 3) * 2;
    s5.addText(nd, {
      x,
      y,
      w: 2.6,
      h: 0.8 - c.tight * 0.25,
      fontSize: c.pt,
      fontFace: font,
      align: 'center',
      valign: 'middle',
      shape: pres.ShapeType.roundRect,
      fill: { color: 'EEF2FF' },
      line: { color: navy, width: 1 },
      rectRadius: 0.1,
      margin: (1 - c.tight) * 4,
    });
    if (k % 3 < 2 && k < 4)
      s5.addShape(pres.ShapeType.line, {
        x: x + 2.6,
        y: y + 0.4,
        w: 0.5,
        h: 0,
        line: { color: navy, width: 1.5, endArrowType: 'triangle' },
      });
  });
  // 6 KPI cards
  const s6 = slide('Expected impact');
  [
    ['40%', 'less crop loss'],
    ['₹12,000', 'saved per acre'],
    ['2.5 lakh', 'farmers in year 1'],
    ['< 3 s', 'diagnosis time'],
  ].forEach(([big, small], k) => {
    const x = 0.4 + k * 2.35;
    s6.addShape(pres.ShapeType.roundRect, {
      x,
      y: 1.3,
      w: 2.15,
      h: 1.9 - c.tight * 0.4,
      fill: { color: 'F8FAFC' },
      line: { color: accent[k]!, width: 1.5 },
      rectRadius: 0.1,
    });
    s6.addText(big!, {
      x,
      y: 1.4,
      w: 2.15,
      h: 0.8,
      fontSize: c.pt + 14,
      bold: true,
      color: accent[k]!,
      align: 'center',
      fontFace: font,
    });
    s6.addText(small!, {
      x: x + 0.05,
      y: 2.2,
      w: 2.05,
      h: 0.6 - c.tight * 0.2,
      fontSize: c.pt,
      align: 'center',
      fontFace: font,
      color: '374151',
    });
  });
  s6.addText(sentence(c.seed + 6), {
    x: 0.4,
    y: 3.8,
    w: 9.2,
    h: 1.1,
    fontSize: c.pt,
    fontFace: font,
    color: '374151',
  });
  // 7 team
  const s7 = slide('Team');
  ['Aarav Mehta', 'Diya Nair', 'Kabir Singh', 'Ananya Rao', 'Rohan Das', 'Ishita Bose'].forEach(
    (nm, k) => {
      const x = 0.6 + (k % 3) * 3.1;
      const y = 1.1 + Math.floor(k / 3) * 2.1;
      s7.addText(
        nm
          .split(' ')
          .map((w) => w[0])
          .join(''),
        {
          x,
          y,
          w: 0.9,
          h: 0.9,
          fontSize: c.pt + 6,
          bold: true,
          color: 'FFFFFF',
          align: 'center',
          valign: 'middle',
          shape: pres.ShapeType.ellipse,
          fill: { color: accent[k % 5]! },
          fontFace: font,
        },
      );
      s7.addText(
        [
          { text: nm, options: { bold: true, breakLine: true } },
          {
            text: ['ML lead', 'Android dev', 'Backend', 'UX research', 'Data', 'Domain expert'][k]!,
          },
        ],
        {
          x: x + 1,
          y,
          w: 1.9,
          h: 0.9,
          fontSize: c.pt,
          fontFace: font,
          color: '1F2937',
          valign: 'middle',
          margin: (1 - c.tight) * 3,
        },
      );
    },
  );
  // 8 roadmap timeline
  const s8 = slide('Roadmap');
  s8.addShape(pres.ShapeType.line, {
    x: 0.6,
    y: 2.4,
    w: 8.8,
    h: 0,
    line: { color: '94A3B8', width: 2 },
  });
  [
    'Dec 2026: pilot (50 farms)',
    'Mar 2027: Hindi voice',
    'Jun 2027: 5 states',
    'Dec 2027: 2.5 lakh users',
  ].forEach((m, k) => {
    const x = 0.6 + k * 2.9;
    s8.addShape(pres.ShapeType.ellipse, {
      x: x - 0.12,
      y: 2.28,
      w: 0.24,
      h: 0.24,
      fill: { color: accent[k]! },
    });
    s8.addText(m, {
      x: x - 0.6,
      y: k % 2 ? 2.7 : 1.4,
      w: 2.2,
      h: 0.8 - c.tight * 0.2,
      fontSize: c.pt,
      fontFace: font,
      align: 'center',
      shape: pres.ShapeType.roundRect,
      fill: { color: 'FFFFFF' },
      line: { color: accent[k]!, width: 1 },
      rectRadius: 0.08,
      margin: (1 - c.tight) * 3,
    });
  });
  return out(pres);
}

const CONTESTS: Array<[string, Contest, string]> = [
  [
    'contest-base',
    { seed: 1, pt: 12, tight: 0.5, cards: 3 },
    '12 pt body, medium padding, 3 cards',
  ],
  [
    'contest-tight-12',
    { seed: 2, pt: 12, tight: 1, cards: 3 },
    '12 pt body, text fills tight boxes edge to edge',
  ],
  [
    'contest-tight-14',
    { seed: 3, pt: 14, tight: 0.9, cards: 3 },
    '14 pt body in tight boxes (near overflow)',
  ],
  ['contest-small-10', { seed: 4, pt: 10, tight: 0.7, cards: 4 }, '10 pt body, 4 cards per row'],
  [
    'contest-big-16',
    { seed: 5, pt: 16, tight: 0.6, cards: 3 },
    '16 pt body, boxes too small for it',
  ],
  ['contest-5-cards', { seed: 6, pt: 11, tight: 0.8, cards: 5 }, '11 pt body, 5 narrow cards'],
  [
    'contest-roomy',
    { seed: 7, pt: 12, tight: 0, cards: 2 },
    '12 pt body, generous padding, 2 wide cards',
  ],
  [
    'contest-shadow',
    { seed: 8, pt: 13, tight: 0.75, cards: 4, shadow: true },
    '13 pt body, 4 shadowed cards',
  ],
  ['contest-tiny-9', { seed: 9, pt: 9, tight: 1, cards: 4 }, '9 pt body, tightest boxes'],
  [
    'contest-mixed-18',
    { seed: 10, pt: 18, tight: 0.95, cards: 3 },
    '18 pt body: overflowing cards and chevrons',
  ],
];

export const family: Family = {
  name: 'real-world-patterns',
  cases: [
    make(
      'pitch-deck',
      'Seed pitch: dark title, big claim, TAM circles, MRR line chart, team photos, use-of-funds table',
      ['real-world', 'pitch', 'chart', 'table', 'names'],
      pitch,
    ),
    make(
      'quarterly-review',
      'Four quarters: clustered bar chart + KPI table per slide, doughnut mix, notes',
      ['real-world', 'chart', 'table', 'numbers'],
      quarterly,
    ),
    make(
      'training-course',
      'Training module: numbered agenda, multi-level bullets, callout boxes, quiz tiles, notes',
      ['real-world', 'bullets', 'notes'],
      training,
    ),
    make(
      'academic-poster',
      'A1 portrait poster (23.4 x 33.1 in) on one slide: header band, 4 columns, scatter chart, pictures',
      ['real-world', 'custom-size', 'poster', 'chart'],
      poster,
    ),
    make(
      'school-lesson',
      'Full-bleed pictures with translucent caption boxes, Comic Sans, a labelling activity',
      ['real-world', 'images', 'odd-font'],
      lesson,
    ),
    make(
      'government-report',
      'Dense 11 x 8 tables at 8 pt with Indian-grouped numbers and ₹, 7 pt footnotes',
      ['real-world', 'table', 'dense', 'numbers', 'small-text'],
      govReport,
    ),
    make(
      'marketing-gradients',
      'Brand purple/pink/amber, gradient-filled background and cards, shadows, letter spacing',
      ['real-world', 'gradients', 'brand'],
      marketing,
    ),
    ...CONTESTS.map(([id, c, d]) =>
      make(
        id,
        `Hackathon deck like the user's real deck (cards, numbered circles, chevrons, mock UI, slide numbers, Calibri): ${d}`,
        ['real-world', 'contest', 'cards', 'tight-boxes', `pt-${c.pt}`],
        () => contest(c),
      ),
    ),
  ],
};
