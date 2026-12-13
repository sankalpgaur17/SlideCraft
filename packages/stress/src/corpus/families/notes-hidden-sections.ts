// Heavy speaker notes, hidden slides, sections, legacy and modern comments, custom shows,
// slide-number and date fields, header/footer placeholders in odd places.
import { caseMaker, sentence, sentences, title } from '../support/content.js';
import { emu, esc, newPres, pkgOf, type Pkg, REL, XML_DECL } from '../support/pkg.js';
import { p, r, sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('notes-hidden-sections');

async function basic(
  n: number,
  o: { notes?: (i: number) => string; sections?: Array<[string, number]> } = {},
): Promise<Pkg> {
  const pres = newPres();
  let sec = 0;
  for (let i = 0; i < n; i++) {
    const s0 = o.sections?.[sec];
    if (s0 && s0[1] === i) {
      pres.addSection({ title: s0[0] });
      sec++;
      // Empty section: a second header at the same slide index.
      while (o.sections?.[sec]?.[1] === i) {
        pres.addSection({ title: o.sections[sec]![0] });
        sec++;
      }
    }
    const slide = pres.addSlide(o.sections ? { sectionTitle: o.sections[sec - 1]![0] } : undefined);
    slide.addText(title(i), { x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 28, bold: true });
    slide.addText(
      sentences(i, 3).map((t) => ({ text: t, options: { bullet: true, breakLine: true } })),
      { x: 0.5, y: 1.3, w: 9, h: 3.5, fontSize: 18 },
    );
    if (o.notes) slide.addNotes(o.notes(i));
  }
  return pkgOf(pres);
}

/** Replaces each notes body with several paragraphs. */
function multiParagraphNotes(pkg: Pkg, paras: (i: number) => string[]): void {
  for (const name of [...pkg.files.keys()].filter((k) =>
    /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(k),
  )) {
    const i = Number(/(\d+)\.xml$/.exec(name)![1]) - 1;
    pkg.replace(
      name,
      /(<p:ph type="body" idx="1"\/>[\s\S]*?<a:lstStyle\/>)[\s\S]*?(<\/p:txBody>)/,
      `$1${paras(i)
        .map((t, k) =>
          p(
            r(t, k === 0 ? ' b="1"' : ''),
            k > 1
              ? '<a:pPr marL="171450" indent="-171450"><a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>'
              : '',
          ),
        )
        .join('')}$2`,
    );
  }
}

async function heavyNotes(): Promise<Uint8Array> {
  const pkg = await basic(10, { notes: (i) => `Notes ${i}` });
  multiParagraphNotes(pkg, (i) => [
    `Key message for slide ${i + 1}`,
    ...sentences(i, 4 + (i % 4) * 6),
    `Mention the call with Priya Sharma on ${10 + i} March 2026 and the ${12 + i}% target.`,
    'Backup: https://example.com/appendix and data-team@example.com',
  ]);
  return pkg.bytes();
}

async function hidden(): Promise<Uint8Array> {
  const pkg = await basic(6, { notes: (i) => `Hidden-slide deck notes ${i}: ${sentence(i)}` });
  const slides = pkg.slides();
  for (const k of [1, 4, 5]) pkg.replace(slides[k]!, '<p:sld ', '<p:sld show="0" ');
  return pkg.bytes();
}

const sectioned = async (): Promise<Uint8Array> =>
  (
    await basic(7, {
      sections: [
        ['Introduction', 0],
        ['Results', 2],
        ['Empty section', 5],
        ['Appendix', 5],
      ],
    })
  ).bytes();

async function legacyComments(): Promise<Uint8Array> {
  const pkg = await basic(3);
  pkg.add(
    'ppt/commentAuthors.xml',
    `${XML_DECL}<p:cmAuthorLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cmAuthor id="1" name="Priya Sharma" initials="PS" lastIdx="3" clrIdx="0"/><p:cmAuthor id="2" name="John Okafor" initials="JO" lastIdx="1" clrIdx="1"/></p:cmAuthorLst>`,
    'application/vnd.openxmlformats-officedocument.presentationml.commentAuthors+xml',
  );
  pkg.rel('ppt/presentation.xml', `${REL}/commentAuthors`, 'commentAuthors.xml');
  pkg
    .slides()
    .slice(0, 2)
    .forEach((s, i) => {
      const name = `ppt/comments/comment${i + 1}.xml`;
      pkg.add(
        name,
        `${XML_DECL}<p:cmLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
          `<p:cm authorId="1" dt="2026-03-0${i + 1}T10:00:00.000" idx="${i * 2 + 1}"><p:pos x="10" y="10"/><p:text>${esc(`Check the ${12 + i}% figure against the Q${i + 1} report.`)}</p:text></p:cm>` +
          `<p:cm authorId="2" dt="2026-03-0${i + 2}T11:30:00.000" idx="${i + 1}"><p:pos x="400" y="200"/><p:text>Agreed, updated. See https://example.com/q${i + 1}</p:text></p:cm></p:cmLst>`,
        'application/vnd.openxmlformats-officedocument.presentationml.comments+xml',
      );
      pkg.rel(s, `${REL}/comments`, `../comments/comment${i + 1}.xml`);
    });
  return pkg.bytes();
}

async function modernComments(): Promise<Uint8Array> {
  const pkg = await basic(3);
  const P188 = 'http://schemas.microsoft.com/office/powerpoint/2018/8/main';
  pkg.add(
    'ppt/authors.xml',
    `${XML_DECL}<p188:authorLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" xmlns:p188="${P188}"><p188:author id="{A0000000-0000-4000-8000-000000000001}" name="Mei Lin" initials="ML" userId="Mei Lin" providerId="None"/></p188:authorLst>`,
    'application/vnd.ms-powerpoint.authors+xml',
  );
  pkg.rel(
    'ppt/presentation.xml',
    'http://schemas.microsoft.com/office/2018/10/relationships/authors',
    'authors.xml',
  );
  const slides = pkg.slides();
  slides.slice(0, 2).forEach((s, i) => {
    const sldId = 256 + i;
    const name = `ppt/comments/modernComment_${100 + i}_${(0xabc0 + i).toString(16).toUpperCase()}.xml`;
    pkg.add(
      name,
      `${XML_DECL}<p188:cmLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}" xmlns:p188="${P188}"><p188:cm id="{C0000000-0000-4000-8000-00000000000${i + 1}}" authorId="{A0000000-0000-4000-8000-000000000001}" created="2026-03-10T09:00:00.000">` +
        `<pc:sldMkLst xmlns:pc="http://schemas.microsoft.com/office/powerpoint/2013/main/command"><pc:docMk/><pc:sldMk cId="0" sldId="${sldId}"/></pc:sldMkLst>` +
        `<p188:replyLst><p188:reply id="{D0000000-0000-4000-8000-00000000000${i + 1}}" authorId="{A0000000-0000-4000-8000-000000000001}" created="2026-03-11T09:00:00.000"><p188:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Done.</a:t></a:r></a:p></p188:txBody></p188:reply></p188:replyLst>` +
        `<p188:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${esc(`Can we show the ₹12,34,567 budget here? (slide ${i + 1})`)}</a:t></a:r></a:p></p188:txBody></p188:cm></p188:cmLst>`,
      'application/vnd.ms-powerpoint.comments+xml',
    );
    pkg.rel(
      s,
      'http://schemas.microsoft.com/office/2018/10/relationships/comments',
      `../comments/${name.slice('ppt/comments/'.length)}`,
    );
  });
  return pkg.bytes();
}

async function customShows(): Promise<Uint8Array> {
  const pkg = await basic(6);
  const rels = pkg.text('ppt/_rels/presentation.xml.rels');
  const ridOf = (k: number): string =>
    new RegExp(`Id="([^"]+)" Type="[^"]*/slide" Target="slides/slide${k}.xml"`).exec(rels)![1]!;
  const show = (name: string, id: number, ks: number[]): string =>
    `<p:custShow name="${name}" id="${id}"><p:sldLst>${ks.map((k) => `<p:sld r:id="${ridOf(k)}"/>`).join('')}</p:sldLst></p:custShow>`;
  pkg.replace(
    'ppt/presentation.xml',
    /(<p:notesSz [^>]*\/>)/,
    `$1<p:custShowLst>${show('Executive cut', 0, [1, 3, 6])}${show('Reverse order', 1, [6, 5, 4])}${show('Repeats', 2, [2, 2, 2])}</p:custShowLst>`,
  );
  pkg.replace(
    'ppt/presProps.xml',
    /<p:presentationPr ([^>]*)>/,
    '<p:presentationPr $1><p:showPr showNarration="1"><p:custShow id="0"/><p:sldAll/></p:showPr>',
  );
  return pkg.bytes();
}

const fld = (type: string, text: string, k: number): string =>
  `<a:fld id="{F1E1D000-0000-4000-8000-${String(k).padStart(12, '0')}}" type="${type}"><a:rPr lang="en-US" sz="1400"/><a:t>${text}</a:t></a:fld>`;

async function fields(): Promise<Uint8Array> {
  const pkg = await basic(4);
  pkg.slides().forEach((s, i) => {
    const id = pkg.nextId(s);
    pkg.appendShapes(
      s,
      sp(
        id,
        { x: emu(0.5), y: emu(4.9), cx: emu(9), cy: emu(0.4) },
        {
          txBox: true,
          text: txBody(
            `<a:p><a:r><a:rPr lang="en-US" sz="1400"/><a:t>Page </a:t></a:r>${fld('slidenum', String(i + 1), i * 3)}<a:r><a:rPr lang="en-US" sz="1400"/><a:t> | updated </a:t></a:r>${fld('datetime1', '12/9/2026', i * 3 + 1)}<a:r><a:rPr lang="en-US" sz="1400"/><a:t> | </a:t></a:r>${fld('datetime4', 'December 9, 2026', i * 3 + 2)}</a:p>`,
          ),
        },
      ),
    );
  });
  return pkg.bytes();
}

/** Slide-level sldNum/ftr/dt placeholders at odd positions (top-left, rotated, mid-slide), with master hf flags on. */
async function oddFooters(): Promise<Uint8Array> {
  const pkg = await basic(4);
  pkg.replace('ppt/slideMasters/slideMaster1.xml', /<p:hf [^>]*\/>/, '<p:hf hdr="0"/>');
  pkg.slides().forEach((s, i) => {
    let id = pkg.nextId(s);
    const ph = (
      type: string,
      idx: number,
      x: number,
      y: number,
      w: number,
      h: number,
      body: string,
      rot = 0,
    ): string =>
      `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${type} Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}" sz="quarter" idx="${idx}"/></p:nvPr></p:nvSpPr>` +
      `<p:spPr><a:xfrm${rot ? ` rot="${rot}"` : ''}><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p>${body}</a:p></p:txBody></p:sp>`;
    pkg.appendShapes(
      s,
      ph('sldNum', 12, 0.1, 0.05, 0.6, 0.3, fld('slidenum', String(i + 1), 50 + i)) +
        ph('ftr', 11, 9.1, 1.5, 2.5, 0.35, r('Example Co | Confidential', ' sz="900"'), 5400000) +
        ph('dt', 10, 4, 2.6, 2, 0.4, fld('datetime1', '12/9/2026', 60 + i)) +
        (i === 2 ? ph('sldNum', 12, 9.2, 5.2, 0.6, 0.3, fld('slidenum', String(i + 1), 70)) : ''),
    );
  });
  return pkg.bytes();
}

async function everything(): Promise<Uint8Array> {
  const pkg = await basic(8, {
    notes: (i) => sentences(i, 8).join(' '),
    sections: [
      ['Opening', 0],
      ['Body', 2],
      ['Close', 6],
    ],
  });
  const slides = pkg.slides();
  pkg.replace(slides[3]!, '<p:sld ', '<p:sld show="0" ');
  pkg.replace(slides[7]!, '<p:sld ', '<p:sld show="0" ');
  return pkg.bytes();
}

export const family: Family = {
  name: 'notes-hidden-sections',
  cases: [
    make(
      'heavy-notes',
      '10 slides with multi-paragraph notes up to ~2,500 chars, bold lead line, bullets, names, dates, URLs',
      ['notes'],
      heavyNotes,
    ),
    make(
      'hidden-slides',
      '6 slides, slides 2, 5 and 6 hidden (show="0"), all with notes',
      ['hidden-slides', 'notes'],
      hidden,
    ),
    make('sections', '7 slides in 4 sections, one of them empty', ['sections'], sectioned),
    make(
      'comments-legacy',
      'Legacy comments (commentAuthors + cmLst) from two authors on two slides',
      ['comments', 'names'],
      legacyComments,
    ),
    make(
      'comments-modern',
      'Modern threaded comments (p188 authors + cmLst with replies)',
      ['comments'],
      modernComments,
    ),
    make(
      'custom-shows',
      'Three custom shows incl. reverse order and a repeated slide; showPr starts a custom show',
      ['custom-shows'],
      customShows,
    ),
    make('fields', 'Text boxes with slidenum, datetime1 and datetime4 fields', ['fields'], fields),
    make(
      'odd-footers',
      'Slide number top-left, rotated footer off the right edge, date mid-slide, a duplicate slide number',
      ['footers', 'placeholders', 'off-slide'],
      oddFooters,
    ),
    make(
      'combined',
      'Sections + hidden slides + notes on every slide',
      ['sections', 'hidden-slides', 'notes'],
      everything,
    ),
  ],
};
