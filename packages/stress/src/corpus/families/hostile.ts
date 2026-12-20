// Broken and malicious packages, and hostile-but-valid ones. Cases a tool should refuse carry
// `expectRefusal: true` and a `refuse:<CODE>` tag naming the pptx-core error expected; cases where a
// clean refusal and a successful run are both acceptable carry `refusal-optional` as well.
import { strFromU8, strToU8 } from 'fflate';
import { caseMaker, sentence, title } from '../support/content.js';
import { blank, emu, rng, type Pkg } from '../support/pkg.js';
import { cfb, entriesOf, rawZip, type RawEntry } from '../support/rawzip.js';
import { grp, p, r, solid, sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('hostile');
const refuse = (code: string, ...more: string[]): string[] => [
  'hostile',
  `refuse:${code}`,
  ...more,
];

/** A small valid deck (2 slides, text) as an editable package. */
async function base(): Promise<Pkg> {
  const pkg = await blank(2);
  pkg
    .slides()
    .forEach((s, i) =>
      pkg.appendShapes(
        s,
        sp(
          2,
          { x: emu(0.5), y: emu(0.3), cx: emu(9), cy: emu(0.8) },
          { txBox: true, text: txBody(p(r(title(i), ' sz="2800"'))) },
        ) +
          sp(
            3,
            { x: emu(0.5), y: emu(1.3), cx: emu(9), cy: emu(2) },
            { txBox: true, text: txBody(p(r(sentence(i), ' sz="1800"'))) },
          ),
      ),
    );
  return pkg;
}

const valid = async (): Promise<Uint8Array> => (await base()).bytes();
const firstSlide = 'ppt/slides/slide1.xml';

async function truncated(): Promise<Uint8Array> {
  const b = await valid();
  return b.slice(0, Math.floor(b.length / 2));
}

async function bomb(): Promise<Uint8Array> {
  const pkg = await base();
  // 8 MB of zeros deflates to ~8 KB: ratio ~1000, above the 200 limit.
  pkg.set('ppt/media/padding.bin', new Uint8Array(8 * 1024 * 1024));
  pkg.defaultType('bin', 'application/octet-stream');
  return pkg.bytes();
}

async function without(name: string): Promise<Uint8Array> {
  const pkg = await base();
  pkg.remove(name);
  return pkg.bytes();
}

async function edited(fn: (pkg: Pkg) => void): Promise<Uint8Array> {
  const pkg = await base();
  fn(pkg);
  return pkg.bytes();
}

async function raw(fn: (entries: RawEntry[]) => RawEntry[]): Promise<Uint8Array> {
  const pkg = await base();
  return rawZip(fn(entriesOf(pkg.files)));
}

async function strict(): Promise<Uint8Array> {
  const pkg = await base();
  pkg.replace(
    '_rels/.rels',
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
    'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument',
  );
  pkg.edit('ppt/presentation.xml', (x) =>
    x
      .replace(
        'http://schemas.openxmlformats.org/presentationml/2006/main',
        'http://purl.oclc.org/ooxml/presentationml/main',
      )
      .replace(
        'http://schemas.openxmlformats.org/drawingml/2006/main',
        'http://purl.oclc.org/ooxml/drawingml/main',
      )
      .replace(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'http://purl.oclc.org/ooxml/officeDocument/relationships',
      ),
  );
  return pkg.bytes();
}

/** A real (minimal) .docx package: wrong file type with a .pptx name. */
async function docx(): Promise<Uint8Array> {
  return rawZip([
    {
      name: '[Content_Types].xml',
      data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: '_rels/.rels',
      data: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    },
    {
      name: 'word/document.xml',
      data: '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>',
    },
  ]);
}

/** Pseudo-random letters (a repeated character would trip the ZIP ratio limit instead). */
function noise(n: number, seed: number): string {
  const next = rng(seed);
  let out = '';
  while (out.length < n)
    out += String.fromCharCode(97 + Math.floor(next() * 26)).repeat(1 + Math.floor(next() * 3));
  return out.slice(0, n);
}

/** Deeply nested groups (depth 200) with a text shape at the bottom. */
function deepGroups(depth: number): string {
  let inner = sp(
    2 + depth,
    { x: emu(1), y: emu(1), cx: emu(3), cy: emu(1) },
    { fill: solid('4472C4'), text: txBody(p(r('Bottom of a deep group', ' sz="1400"'))) },
  );
  for (let d = depth - 1; d >= 0; d--)
    inner = grp(2 + d, { x: emu(1), y: emu(1), cx: emu(3), cy: emu(1) }, inner);
  return inner;
}

const UNICODE = [
  'Family 👨‍👩‍👧‍👦 and flags 🇮🇳🇺🇸 and skin tones 👍🏽',
  'Combining: é ä ñ Z̷̵̡̢a̶͛l̴͘g̵o̷',
  'RTL marks: ‏مرحبا‎ then LTR ‫embedded‬ and isolate ⁧عربي⁩',
  'Zero-width: a​b‌c‍d﻿e word⁠joiner',
  'Supercalifragilisticexpialidocious'.repeat(40),
  'https://example.com/' + 'a'.repeat(600) + '?q=' + '1'.repeat(200),
  'Tabs\tand non-breaking thin narrow spaces',
  'Ligatures ﬁ ﬂ, fullwidth ＡＢＣ１２３, math 𝐀𝐁𝐂 𝟙𝟚𝟛',
];

export const family: Family = {
  name: 'hostile',
  cases: [
    make(
      'truncated-zip',
      'First half of a valid package (central directory missing)',
      refuse('NOT_ZIP', 'truncated'),
      truncated,
      true,
    ),
    make(
      'zip-bomb-ratio',
      '8 MB of zeros in one entry, compression ratio about 1000:1',
      refuse('ZIP_RATIO_EXCEEDED', 'zip-bomb'),
      bomb,
      true,
    ),
    make(
      'missing-content-types',
      '[Content_Types].xml removed',
      refuse('MISSING_CONTENT_TYPES'),
      () => without('[Content_Types].xml'),
      true,
    ),
    make(
      'missing-root-rels',
      '_rels/.rels removed (no officeDocument relationship)',
      refuse('MISSING_MAIN_PART'),
      () => without('_rels/.rels'),
      true,
    ),
    make(
      'missing-presentation',
      'ppt/presentation.xml removed',
      refuse('MISSING_MAIN_PART'),
      () => without('ppt/presentation.xml'),
      true,
    ),
    make(
      'missing-slide-rels',
      'Slide 1 relationships part removed (slide has no layout)',
      refuse('ANY', 'refusal-optional', 'missing-rels'),
      () => without('ppt/slides/_rels/slide1.xml.rels'),
      true,
    ),
    make(
      'missing-layout-part',
      'Slide 1 points to slideLayout9.xml, which does not exist',
      refuse('ANY', 'refusal-optional', 'missing-layout'),
      () =>
        edited((pk) =>
          pk.replace(
            'ppt/slides/_rels/slide1.xml.rels',
            /slideLayouts\/slideLayout1.xml/,
            'slideLayouts/slideLayout9.xml',
          ),
        ),
      true,
    ),
    make(
      'missing-slide-part',
      'presentation.xml lists a slide whose part is missing',
      refuse('ANY', 'refusal-optional'),
      () => without('ppt/slides/slide2.xml'),
      true,
    ),
    make(
      'dangling-sldid',
      'sldIdLst references a relationship id that does not exist',
      refuse('ANY', 'refusal-optional'),
      () =>
        edited((pk) =>
          pk.replace(
            'ppt/presentation.xml',
            /<\/p:sldIdLst>/,
            '<p:sldId id="999" r:id="rIdNope"/></p:sldIdLst>',
          ),
        ),
      true,
    ),
    make(
      'invalid-xml-slide',
      'Slide 1 is not well-formed XML (unclosed element)',
      refuse('XML_MALFORMED'),
      () => edited((pk) => pk.replace(firstSlide, '</p:spTree>', '<p:sp><p:nvSpPr></p:spTree>')),
      true,
    ),
    make(
      'doctype-entities',
      'Slide with a DOCTYPE and a small billion-laughs entity chain',
      refuse('XML_DOCTYPE_FORBIDDEN', 'xxe'),
      () =>
        edited((pk) =>
          pk.replace(
            firstSlide,
            /^<\?xml[^>]*\?>\s*/,
            '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE p:sld [<!ENTITY a "lol"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">]>\n',
          ),
        ),
      true,
    ),
    make(
      'external-entity',
      'Slide with a DOCTYPE declaring an external (file://) entity',
      refuse('XML_DOCTYPE_FORBIDDEN', 'xxe'),
      () =>
        edited((pk) =>
          pk.replace(
            firstSlide,
            /^<\?xml[^>]*\?>\s*/,
            '<?xml version="1.0"?>\n<!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>\n',
          ),
        ),
      true,
    ),
    make(
      'wrong-type-docx',
      'A Word .docx package given a .pptx name',
      refuse('UNSUPPORTED_FORMAT', 'wrong-extension'),
      docx,
      true,
    ),
    make(
      'wrong-type-png',
      'A PNG picture given a .pptx name',
      refuse('NOT_ZIP', 'wrong-extension'),
      () =>
        new Uint8Array([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
        ]),
      true,
    ),
    make(
      'wrong-type-pdf',
      'A PDF given a .pptx name',
      refuse('NOT_ZIP', 'wrong-extension'),
      () =>
        strToU8(
          '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
        ),
      true,
    ),
    make('empty-file', 'Zero bytes', refuse('NOT_ZIP'), () => new Uint8Array(0), true),
    make(
      'password-protected',
      'Compound File container with an EncryptionInfo stream (encrypted OOXML)',
      refuse('ENCRYPTED'),
      () => cfb('EncryptionInfo'),
      true,
    ),
    make(
      'legacy-ppt',
      'Compound File container with a "PowerPoint Document" stream (binary .ppt)',
      refuse('LEGACY_PPT'),
      () => cfb('PowerPoint Document'),
      true,
    ),
    make(
      'strict-ooxml',
      'Strict OOXML namespaces and officeDocument relationship',
      refuse('STRICT_OOXML'),
      strict,
      true,
    ),
    make(
      'path-traversal',
      'Extra ZIP entry named ../../evil.xml',
      refuse('ZIP_UNSAFE_PATH', 'path-traversal'),
      () => raw((es) => [...es, { name: '../../evil.xml', data: '<x/>' }]),
      true,
    ),
    make(
      'absolute-path',
      'Extra ZIP entry named /etc/evil.xml',
      refuse('ZIP_UNSAFE_PATH', 'path-traversal'),
      () => raw((es) => [...es, { name: '/etc/evil.xml', data: '<x/>' }]),
      true,
    ),
    make(
      'duplicate-entry',
      'The same slide part stored twice with different contents',
      refuse('ZIP_DUPLICATE_ENTRY'),
      () =>
        raw((es) => [
          ...es,
          {
            name: firstSlide,
            data: strFromU8(es.find((e) => e.name === firstSlide)!.data as Uint8Array).replace(
              'Executive',
              'Shadow',
            ),
          },
        ]),
      true,
    ),
    make(
      'case-duplicate',
      'Slide part duplicated under a different letter case',
      refuse('ZIP_DUPLICATE_ENTRY'),
      () =>
        raw((es) => [
          ...es,
          { name: 'PPT/Slides/Slide1.xml', data: es.find((e) => e.name === firstSlide)!.data },
        ]),
      true,
    ),
    make(
      'encrypted-entry-flag',
      'One ZIP entry with the encryption flag set',
      refuse('ZIP_ENCRYPTED_ENTRY'),
      () => raw((es) => es.map((e) => (e.name === firstSlide ? { ...e, flags: 1 } : e))),
      true,
    ),
    make(
      'unsupported-method',
      'One ZIP entry using compression method 12 (bzip2)',
      refuse('ZIP_UNSUPPORTED_METHOD'),
      () => raw((es) => es.map((e) => (e.name === firstSlide ? { ...e, method: 12 } : e))),
      true,
    ),
    make(
      'crc-mismatch',
      'Slide entry with a wrong CRC-32',
      refuse('CRC_MISMATCH', 'refusal-optional'),
      () => raw((es) => es.map((e) => (e.name === firstSlide ? { ...e, crc: 0x12345678 } : e))),
      true,
    ),
    make(
      'lone-surrogate-charref',
      'Text with &#xD800; (a lone surrogate, not a legal XML character)',
      refuse('XML_MALFORMED', 'refusal-optional', 'unicode'),
      () => edited((pk) => pk.replace(firstSlide, 'Executive summary', 'Bad &#xD800; char')),
      true,
    ),
    make(
      'invalid-utf8',
      'Slide bytes contain an encoded lone surrogate (ED A0 80), invalid UTF-8',
      refuse('ANY', 'refusal-optional', 'unicode'),
      () =>
        edited((pk) => {
          const t = pk.text(firstSlide);
          const at = t.indexOf('Executive');
          const enc = strToU8(t);
          const pre = strToU8(t.slice(0, at));
          const out = new Uint8Array(enc.length + 3);
          out.set(pre);
          out.set([0xed, 0xa0, 0x80], pre.length);
          out.set(enc.subarray(pre.length), pre.length + 3);
          pk.set(firstSlide, out);
        }),
      true,
    ),
    make(
      'nan-numbers',
      'Attributes holding NaN, Infinity, 1e999, empty and hex values (sz, off, ext)',
      refuse('ANY', 'refusal-optional', 'bad-numbers'),
      () =>
        edited((pk) =>
          pk.edit(firstSlide, (x) =>
            x
              .replace(/sz="2800"/, 'sz="NaN"')
              .replace(/<a:off x="\d+" y="\d+"\/>/, '<a:off x="Infinity" y="1e999"/>')
              .replace(/<a:ext cx="\d+" cy="\d+"\/>/, '<a:ext cx="" cy="0x10"/>'),
          ),
        ),
      true,
    ),
    // Hostile but valid: tools must cope.
    make(
      'duplicate-shape-ids',
      'Every shape on slide 1 shares id 2',
      ['hostile', 'duplicate-ids'],
      () =>
        edited((pk) =>
          pk.edit(firstSlide, (x) => x.replace(/<p:cNvPr id="3"/g, '<p:cNvPr id="2"')),
        ),
    ),
    make(
      'huge-attributes',
      'Shape name of 1 MB and descr of 500 KB',
      ['hostile', 'huge-attributes'],
      () =>
        edited((pk) =>
          pk.replace(
            firstSlide,
            /<p:cNvPr id="2" name="[^"]*"\/>/,
            `<p:cNvPr id="2" name="${noise(1024 * 1024, 1)}" descr="${noise(500 * 1024, 2)}"/>`,
          ),
        ),
    ),
    make(
      'repetitive-xml',
      'Slide XML of ~2 MB made of 4,000 near-identical shapes: a legitimate part with a very high compression ratio',
      ['hostile', 'ratio-probe', 'many-shapes'],
      () =>
        edited((pk) =>
          pk.appendShapes(
            'ppt/slides/slide2.xml',
            Array.from({ length: 4000 }, (_v, k) =>
              sp(
                100 + k,
                { x: emu(0.1), y: emu(4.5), cx: emu(0.2), cy: emu(0.2) },
                { fill: solid('D9D9D9'), text: txBody(p(r('Repeated label', ' sz="400"'))) },
              ),
            ).join(''),
          ),
        ),
    ),
    make(
      'negative-sizes',
      'Negative extents and offsets far off the slide',
      ['hostile', 'negative-sizes', 'off-slide'],
      () =>
        edited((pk) =>
          pk.edit(firstSlide, (x) =>
            x
              .replace(/<a:ext cx="\d+" cy="\d+"\/>/, '<a:ext cx="-914400" cy="-457200"/>')
              .replace(
                /(<p:cNvPr id="3"[\s\S]*?)<a:off x="\d+" y="\d+"\/>/,
                '$1<a:off x="-99999999" y="88888888"/>',
              ),
          ),
        ),
    ),
    make(
      'deep-groups',
      'Groups nested 200 levels deep with one text shape at the bottom',
      ['hostile', 'deep-nesting', 'groups'],
      () =>
        edited((pk) =>
          pk.appendShapes(
            'ppt/slides/slide2.xml',
            deepGroups(200).replace(/id="(\d+)"/g, (_m, n: string) => `id="${Number(n) + 100}"`),
          ),
        ),
    ),
    make(
      'unicode-edge',
      'Emoji ZWJ sequences, flags, zalgo combining marks, RTL/LTR marks and isolates, zero-width chars, 1,400-char word, 800-char URL',
      ['hostile', 'unicode', 'long-word'],
      () =>
        edited((pk) =>
          pk.appendShapes(
            firstSlide,
            sp(
              40,
              { x: emu(0.5), y: emu(3.4), cx: emu(9), cy: emu(2) },
              { txBox: true, text: txBody(UNICODE.map((t) => p(r(t, ' sz="1200"'))).join('')) },
            ),
          ),
        ),
    ),
    make(
      'unknown-parts',
      'Unknown part types (customXml, a stray .bin, an unreferenced slide-like part) and an Override for a part that is missing',
      ['hostile', 'unknown-parts'],
      () =>
        edited((pk) => {
          pk.add(
            'customXml/item1.xml',
            '<?xml version="1.0"?><root xmlns="urn:example:custom"><value>42</value></root>',
            'application/xml',
          );
          pk.add('ppt/stray/blob.bin', new Uint8Array([1, 2, 3, 4]));
          pk.defaultType('bin', 'application/octet-stream');
          pk.add(
            'ppt/slides/slide99.xml',
            pk.text(firstSlide),
            'application/vnd.openxmlformats-officedocument.presentationml.slide+xml',
          );
          pk.override(
            'ppt/slides/slide100.xml',
            'application/vnd.openxmlformats-officedocument.presentationml.slide+xml',
          );
        }),
    ),
    make(
      'dangling-image-rel',
      'A picture whose r:embed id has no relationship',
      ['hostile', 'dangling-reference'],
      () =>
        edited((pk) =>
          pk.appendShapes(
            firstSlide,
            `<p:pic><p:nvPicPr><p:cNvPr id="50" name="Ghost picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdGhost"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${emu(6)}" y="${emu(3)}"/><a:ext cx="${emu(2)}" cy="${emu(1.5)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
          ),
        ),
    ),
    make(
      'macro-enabled',
      'A .pptm (macroEnabled main content type) with a vbaProject.bin part',
      ['hostile', 'pptm', 'macros'],
      () =>
        edited((pk) => {
          pk.override(
            'ppt/presentation.xml',
            'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml',
          );
          pk.add('ppt/vbaProject.bin', cfb('VBA'), 'application/vnd.ms-office.vbaProject');
          pk.rel(
            'ppt/presentation.xml',
            'http://schemas.microsoft.com/office/2006/relationships/vbaProject',
            'vbaProject.bin',
          );
        }),
    ),
    make('template-potx', 'A PowerPoint template (.potx main content type)', ['hostile', 'potx'], () =>
      edited((pk) =>
        pk.override(
          'ppt/presentation.xml',
          'application/vnd.openxmlformats-officedocument.presentationml.template.main+xml',
        ),
      ),
    ),
    make('slideshow-ppsx', 'A PowerPoint show (.ppsx main content type)', ['hostile', 'ppsx'], () =>
      edited((pk) =>
        pk.override(
          'ppt/presentation.xml',
          'application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml',
        ),
      ),
    ),
    make(
      'word-document',
      'A Word document (.docx) handed in as a deck',
      refuse('UNSUPPORTED_FORMAT'),
      () =>
        rawZip([
          {
            name: '[Content_Types].xml',
            data: strToU8(
              '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
            ),
          },
          {
            name: '_rels/.rels',
            data: strToU8(
              '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
            ),
          },
          { name: 'word/document.xml', data: strToU8('<?xml version="1.0"?><w:document xmlns:w="urn:w"/>') },
        ]),
      true,
    ),
  ],
};
