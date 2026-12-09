// Slide transitions, entrance/exit/emphasis animations (build by paragraph), embedded audio/video,
// online video, hyperlinks (web, email, slide jumps) and action buttons.
import { caseMaker, sentence, sentences, title } from '../support/content.js';
import { base64, png } from '../support/images.js';
import { blank, emu, newPres, pkgOf, type Pkg } from '../support/pkg.js';
import { p, r, solid, sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('animations-media');

const TRANSITIONS = [
  '<p:transition spd="med"><p:fade/></p:transition>',
  '<p:transition spd="slow" advClick="0" advTm="3000"><p:push dir="u"/></p:transition>',
  '<p:transition spd="fast"><p:wipe dir="r"/></p:transition>',
  // Office 2010 transition with a fallback, as PowerPoint writes it.
  '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="slow" p14:dur="2000"><p14:vortex dir="r"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>',
];

type Kind = 'entr' | 'exit' | 'emph';
interface Anim {
  spid: number;
  kind: Kind;
  /** Paragraph indexes to build one by one; omitted = whole shape. */
  paras?: number[];
  /** Trigger: click (default), with previous or after previous. */
  trigger?: 'click' | 'with' | 'after';
}

/** A PowerPoint-shaped p:timing tree for the given effects (one click group per effect). */
export function timing(anims: Anim[]): string {
  let id = 3;
  const bld: string[] = [];
  const tgt = (a: Anim, para?: number): string =>
    `<p:tgtEl><p:spTgt spid="${a.spid}">${para !== undefined ? `<p:txEl><p:pRg st="${para}" end="${para}"/></p:txEl>` : ''}</p:spTgt></p:tgtEl>`;
  const effect = (a: Anim, para: number | undefined, nodeType: string): string => {
    const head = (preset: number, cls: Kind): string =>
      `<p:cTn id="${id++}" presetID="${preset}" presetClass="${cls}" presetSubtype="0" fill="hold" grpId="0" nodeType="${nodeType}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>`;
    const vis = (val: string, delay: number): string =>
      `<p:set><p:cBhvr><p:cTn id="${id++}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst></p:cTn>${tgt(a, para)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${val}"/></p:to></p:set>`;
    let body: string;
    if (a.kind === 'entr')
      body =
        head(10, 'entr') +
        vis('visible', 0) +
        `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${id++}" dur="500"/>${tgt(a, para)}</p:cBhvr></p:animEffect>`;
    else if (a.kind === 'exit')
      body =
        head(10, 'exit') +
        `<p:animEffect transition="out" filter="fade"><p:cBhvr><p:cTn id="${id++}" dur="500"/>${tgt(a, para)}</p:cBhvr></p:animEffect>` +
        vis('hidden', 499);
    else
      body =
        head(6, 'emph') +
        `<p:animScale><p:cBhvr><p:cTn id="${id++}" dur="2000" fill="hold"/>${tgt(a, para)}</p:cBhvr><p:by x="150000" y="150000"/></p:animScale>`;
    return `<p:par>${body}</p:childTnLst></p:cTn></p:par>`;
  };
  const groups: string[] = [];
  for (const a of anims) {
    const steps = a.paras ?? [undefined];
    for (const para of steps) {
      const nodeType =
        a.trigger === 'with' ? 'withEffect' : a.trigger === 'after' ? 'afterEffect' : 'clickEffect';
      const outerId = id++;
      const innerId = id++;
      groups.push(
        `<p:par><p:cTn id="${outerId}" fill="hold"><p:stCondLst><p:cond delay="${a.trigger && a.trigger !== 'click' ? 0 : 'indefinite'}"/></p:stCondLst><p:childTnLst>` +
          `<p:par><p:cTn id="${innerId}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>` +
          effect(a, para, nodeType) +
          '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>',
      );
    }
    bld.push(`<p:bldP spid="${a.spid}" grpId="0"${a.paras ? ' build="p"' : ' animBg="1"'}/>`);
  }
  return (
    '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>' +
    '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' +
    groups.join('') +
    '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>' +
    '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>' +
    `</p:childTnLst></p:cTn></p:par></p:tnLst><p:bldLst>${[...new Set(bld)].join('')}</p:bldLst></p:timing>`
  );
}

/** Puts transition/timing markup after the slide's clrMapOvr (schema order). */
function afterClrMap(pkg: Pkg, slide: string, xml: string): void {
  pkg.replace(slide, /<\/p:clrMapOvr>/, `</p:clrMapOvr>${xml}`);
}

/** Title box (id 2) + bullet box (id 3) + picture-like rect (id 4) on each blank slide. */
function content(pkg: Pkg, slide: string, i: number, paras: number): void {
  pkg.appendShapes(
    slide,
    sp(
      2,
      { x: emu(0.5), y: emu(0.3), cx: emu(9), cy: emu(0.8) },
      {
        name: 'Title',
        txBox: true,
        text: txBody(p(r(title(i), ' sz="3200" b="1"'))),
      },
    ) +
      sp(
        3,
        { x: emu(0.5), y: emu(1.3), cx: emu(5.5), cy: emu(3.5) },
        {
          name: 'Bullets',
          txBox: true,
          text: txBody(
            sentences(i, paras)
              .map((t) =>
                p(
                  r(t, ' sz="1600"'),
                  '<a:pPr marL="285750" indent="-285750"><a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>',
                ),
              )
              .join(''),
          ),
        },
      ) +
      sp(
        4,
        { x: emu(6.4), y: emu(1.5), cx: emu(3), cy: emu(2.5) },
        { geom: 'roundRect', fill: solid('2E75B6'), name: 'Accent' },
      ),
  );
}

async function animated(
  seed: number,
  n: number,
  withTransitions: boolean,
  anims: (i: number) => Anim[],
): Promise<Uint8Array> {
  const pkg = await blank(n);
  pkg.slides().forEach((s, i) => {
    content(pkg, s, seed + i, 4);
    const t = withTransitions ? TRANSITIONS[(seed + i) % TRANSITIONS.length]! : '';
    const a = anims(i);
    afterClrMap(pkg, s, t + (a.length ? timing(a) : ''));
  });
  // The AlternateContent transition needs mc/p14 declared and ignorable at the root.
  for (const s of pkg.slides())
    if (pkg.text(s).includes('mc:AlternateContent'))
      pkg.replace(
        s,
        '<p:sld ',
        '<p:sld xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" mc:Ignorable="p14" ',
      );
  return pkg.bytes();
}

/** A short mono 8 kHz WAV (sine), generated. */
function wav(ms: number): Uint8Array {
  const n = Math.floor((8000 * ms) / 1000);
  const out = new Uint8Array(44 + n);
  const dv = new DataView(out.buffer);
  const str = (o: number, s: string): void =>
    [...s].forEach((c, k) => (out[o + k] = c.charCodeAt(0)));
  str(0, 'RIFF');
  dv.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, 8000, true);
  dv.setUint32(28, 8000, true);
  dv.setUint16(32, 1, true);
  dv.setUint16(34, 8, true);
  str(36, 'data');
  dv.setUint32(40, n, true);
  for (let k = 0; k < n; k++)
    out[44 + k] = 128 + Math.round(60 * Math.sin((k * 2 * Math.PI * 440) / 8000));
  return out;
}

/** Bytes with an MP4 'ftyp' box header (not playable; enough for packaging tests). */
function fakeMp4(): Uint8Array {
  const out = new Uint8Array(2048);
  const head = [0, 0, 0, 0x18, ...'ftypisom'].map((c) =>
    typeof c === 'string' ? c.charCodeAt(0) : c,
  );
  out.set(head);
  for (let k = 32; k < out.length; k++) out[k] = (k * 31) & 0xff;
  return out;
}

async function media(): Promise<Uint8Array> {
  const pres = newPres();
  const s1 = pres.addSlide();
  s1.addText('Embedded audio and video', {
    x: 0.5,
    y: 0.3,
    w: 9,
    h: 0.8,
    fontSize: 28,
    bold: true,
  });
  const cover = `data:image/png;base64,${base64(png(64, 36, { seed: 3, noise: 0 }))}`;
  s1.addMedia({
    type: 'audio',
    data: `audio/wav;base64,${base64(wav(300))}`,
    extn: 'wav',
    x: 0.5,
    y: 1.5,
    w: 1,
    h: 1,
    cover,
  } as never);
  s1.addMedia({
    type: 'video',
    data: `video/mp4;base64,${base64(fakeMp4())}`,
    extn: 'mp4',
    x: 2,
    y: 1.5,
    w: 4,
    h: 2.25,
    cover,
  } as never);
  const s2 = pres.addSlide();
  s2.addText('Online video', { x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 28, bold: true });
  s2.addMedia({
    type: 'online',
    link: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    x: 1,
    y: 1.3,
    w: 8,
    h: 3.8,
  });
  s2.addNotes(sentence(4));
  return (await pkgOf(pres)).bytes();
}

async function links(): Promise<Uint8Array> {
  const pres = newPres();
  const s1 = pres.addSlide();
  const s2 = pres.addSlide();
  const s3 = pres.addSlide();
  s1.addText('Contents', { x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 28, bold: true });
  s1.addText(
    [
      {
        text: 'Pricing page',
        options: {
          hyperlink: { url: 'https://example.com/pricing', tooltip: 'Pricing' },
          breakLine: true,
        },
      },
      {
        text: 'Write to sales@example.com',
        options: { hyperlink: { url: 'mailto:sales@example.com' }, breakLine: true },
      },
      { text: 'Jump to results', options: { hyperlink: { slide: 3 }, breakLine: true } },
      { text: 'Plain text with https://example.org/docs inline', options: { breakLine: true } },
    ],
    { x: 0.5, y: 1.3, w: 9, h: 2.5, fontSize: 20 },
  );
  s2.addText('Details', {
    x: 0.5,
    y: 0.3,
    w: 9,
    h: 0.8,
    fontSize: 28,
    bold: true,
    hyperlink: { url: 'https://example.com/details' },
  });
  s3.addText('Results', { x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 28, bold: true });
  const pkg = await pkgOf(pres);
  // Action buttons: next / previous / first slide / end show.
  const actions = [
    ['actionButtonForwardNext', 'ppaction://hlinkshowjump?jump=nextslide'],
    ['actionButtonBackPrevious', 'ppaction://hlinkshowjump?jump=previousslide'],
    ['actionButtonHome', 'ppaction://hlinkshowjump?jump=firstslide'],
    ['actionButtonEnd', 'ppaction://hlinkshowjump?jump=endshow'],
  ] as const;
  for (const s of pkg.slides()) {
    let id = pkg.nextId(s);
    pkg.appendShapes(
      s,
      actions
        .map(([geom, action], k) =>
          sp(
            id++,
            { x: emu(6.6 + k * 0.8), y: emu(4.7), cx: emu(0.6), cy: emu(0.6) },
            {
              geom,
              name: `Action Button ${k + 1}`,
              fill: solid('A5A5A5'),
              cNvPrKids: `<a:hlinkClick r:id="" action="${action}" highlightClick="1"/>`,
            },
          ),
        )
        .join(''),
    );
  }
  return pkg.bytes();
}

export const family: Family = {
  name: 'animations-media',
  cases: [
    make(
      'transitions',
      'Four slides with fade / push / wipe / p14 vortex (mc:AlternateContent) transitions',
      ['transitions'],
      () => animated(1, 4, true, () => []),
    ),
    make(
      'entrance-by-paragraph',
      'Fade-in entrance built by paragraph on the bullet box, title with previous',
      ['animations', 'build-by-paragraph'],
      () =>
        animated(2, 3, false, () => [
          { spid: 2, kind: 'entr', trigger: 'with' },
          { spid: 3, kind: 'entr', paras: [0, 1, 2, 3] },
        ]),
    ),
    make(
      'exit-emphasis',
      'Emphasis grow on the accent shape, exit fade on the bullets, after previous',
      ['animations'],
      () =>
        animated(3, 3, true, () => [
          { spid: 4, kind: 'emph' },
          { spid: 3, kind: 'exit', trigger: 'after' },
        ]),
    ),
    make(
      'mixed-anims-transitions',
      'Every slide: transition + entrance per paragraph + emphasis + exit',
      ['animations', 'transitions'],
      () =>
        animated(4, 5, true, (i) => [
          { spid: 2, kind: 'entr' },
          { spid: 3, kind: 'entr', paras: [0, 1, 2, 3].slice(0, 2 + (i % 3)) },
          { spid: 4, kind: 'emph', trigger: 'with' },
          { spid: 4, kind: 'exit' },
        ]),
    ),
    make(
      'media-embedded',
      'Embedded WAV audio and MP4 video (with poster images), online YouTube video, notes',
      ['media', 'audio', 'video'],
      media,
    ),
    make(
      'hyperlinks-actions',
      'Web, mailto and slide-jump hyperlinks plus four action buttons per slide',
      ['hyperlinks', 'action-buttons'],
      links,
    ),
  ],
};
