import type { PptxPackage } from '../package.js';
import type { XmlElement } from '../xml/tree.js';
import { NS, nsView } from './ns.js';
import type { NsView } from './ns.js';
import type { Theme, ThemeFonts } from './types.js';

const SCHEME_NAMES = [
  'dk1',
  'lt1',
  'dk2',
  'lt2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'hlink',
  'folHlink',
];

const HEX6 = /^[0-9a-fA-F]{6}$/;

function parseFonts(ns: NsView, el: XmlElement | undefined): ThemeFonts {
  const face = (local: string): string => {
    const c = el ? ns.child(el, NS.A, local) : undefined;
    return (c && ns.attr(c, 'typeface')) || '';
  };
  const scripts = new Map<string, string>();
  if (el)
    for (const f of ns.children(el, NS.A, 'font')) {
      const script = ns.attr(f, 'script');
      const typeface = ns.attr(f, 'typeface');
      if (script !== undefined && typeface !== undefined && !scripts.has(script))
        scripts.set(script, typeface);
    }
  return { latin: face('latin'), eastAsian: face('ea'), complexScript: face('cs'), scripts };
}

/** Parses one theme part. Missing sections yield empty values rather than errors. */
export function parseTheme(pkg: PptxPackage, part: string): Theme {
  const doc = pkg.getXml(part);
  const ns = nsView(doc);
  const elements = ns.child(doc.root, NS.A, 'themeElements');
  const sub = (name: string): XmlElement | undefined =>
    elements ? ns.child(elements, NS.A, name) : undefined;

  const colours = new Map<string, string>();
  const scheme = sub('clrScheme');
  if (scheme)
    for (const name of SCHEME_NAMES) {
      const slot = ns.child(scheme, NS.A, name);
      const c = slot?.children.find((x): x is XmlElement => x.type === 'element');
      if (!c) continue;
      const raw = ns.local(c) === 'sysClr' ? ns.attr(c, 'lastClr') : ns.attr(c, 'val');
      if (raw !== undefined && HEX6.test(raw)) colours.set(name, raw.toUpperCase());
    }

  const fonts = sub('fontScheme');
  const fmt = sub('fmtScheme');
  const list = (name: string): XmlElement[] => {
    const l = fmt ? ns.child(fmt, NS.A, name) : undefined;
    return l ? ns.children(l) : [];
  };
  return {
    part,
    colours,
    major: parseFonts(ns, fonts ? ns.child(fonts, NS.A, 'majorFont') : undefined),
    minor: parseFonts(ns, fonts ? ns.child(fonts, NS.A, 'minorFont') : undefined),
    fillStyles: list('fillStyleLst'),
    lineStyles: list('lnStyleLst'),
    bgFillStyles: list('bgFillStyleLst'),
  };
}
