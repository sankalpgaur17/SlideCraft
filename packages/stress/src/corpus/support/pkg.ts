// Corpus support (owned by the CORPUS builder): deterministic pptxgenjs output and raw OOXML edits.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import PptxGenJSModule from 'pptxgenjs';

// pptxgenjs ships CJS typings; under NodeNext the default import is typed as the module namespace.
export type Pres = InstanceType<typeof PptxGenJSModule.default>;
export type Slide = ReturnType<Pres['addSlide']>;
// The default import is the constructor under vitest but the CJS namespace under tsx: accept both.
const presModule = PptxGenJSModule as unknown as { default?: unknown };
const PresCtor = (
  typeof presModule === 'function' ? presModule : presModule.default
) as new () => Pres;

export const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const CT = 'application/vnd.openxmlformats-officedocument';
export const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
export const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
export const NSDECL = `xmlns:a="${NS_A}" xmlns:r="${REL}" xmlns:p="${NS_P}"`;
const RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const FIXED_DATE = '2026-01-01T00:00:00Z';
const ZIP_MTIME = new Date('2026-01-01T00:00:00Z');

/** Deterministic pseudo-random numbers in [0, 1) (xorshift32). */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x1_0000_0000;
  };
}

/** A new pptxgenjs presentation, 16:9 (10 x 5.625 in) unless a layout is given. */
export function newPres(layout = 'LAYOUT_16x9'): Pres {
  const p = new PresCtor();
  p.layout = layout;
  p.author = 'SlideDeck stress corpus';
  p.company = 'Example Co';
  p.title = 'Corpus deck';
  return p;
}

/** Escapes text for XML content and attributes. */
export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** An unzipped package whose parts can be edited as text, re-zipped deterministically. */
export class Pkg {
  readonly files: Map<string, Uint8Array>;
  private relSeq = 0;

  constructor(bytes: Uint8Array) {
    this.files = new Map(
      Object.entries(unzipSync(bytes)).filter(([k, v]) => !(k.endsWith('/') && v.length === 0)),
    );
  }

  has(name: string): boolean {
    return this.files.has(name);
  }

  text(name: string): string {
    const f = this.files.get(name);
    if (!f) throw new Error(`corpus: no part ${name}`);
    return strFromU8(f);
  }

  set(name: string, content: string | Uint8Array): this {
    this.files.set(name, typeof content === 'string' ? strToU8(content) : content);
    return this;
  }

  /** Rewrites a part's text; throws when the edit changes nothing (a silent no-op hides a broken generator). */
  edit(name: string, fn: (xml: string) => string): this {
    const t = this.text(name);
    const next = fn(t);
    if (next === t) throw new Error(`corpus: edit of ${name} changed nothing`);
    return this.set(name, next);
  }

  /** Replace the first match (throws when missing). */
  replace(name: string, from: string | RegExp, to: string): this {
    return this.edit(name, (t) => t.replace(from, to));
  }

  remove(name: string): this {
    this.files.delete(name);
    return this;
  }

  /** Adds a part with an Override content type. */
  add(name: string, content: string | Uint8Array, contentType?: string): this {
    this.set(name, content);
    if (contentType !== undefined) this.override(name, contentType);
    return this;
  }

  override(name: string, contentType: string): this {
    const tag = `<Override PartName="/${name}" ContentType="${contentType}"/>`;
    const ct = this.text('[Content_Types].xml');
    const re = new RegExp(
      `<Override PartName="/${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>`,
    );
    return this.set(
      '[Content_Types].xml',
      re.test(ct) ? ct.replace(re, tag) : ct.replace('</Types>', `${tag}</Types>`),
    );
  }

  defaultType(ext: string, contentType: string): this {
    const ct = this.text('[Content_Types].xml');
    if (new RegExp(`Extension="${ext}"`, 'i').test(ct)) return this;
    return this.replace(
      '[Content_Types].xml',
      '</Types>',
      `<Default Extension="${ext}" ContentType="${contentType}"/></Types>`,
    );
  }

  static relsName(source: string): string {
    const slash = source.lastIndexOf('/');
    return `${source.slice(0, slash + 1)}_rels/${source.slice(slash + 1)}.rels`;
  }

  /** Adds a relationship from `source` ('' = the package) and returns its id. */
  rel(source: string, type: string, target: string, external = false, id?: string): string {
    const rid = id ?? `rIdC${++this.relSeq}`;
    const relsName = source === '' ? '_rels/.rels' : Pkg.relsName(source);
    const item = `<Relationship Id="${rid}" Type="${type}" Target="${esc(target)}"${external ? ' TargetMode="External"' : ''}/>`;
    if (!this.files.has(relsName))
      this.set(relsName, `${XML_DECL}<Relationships xmlns="${RELS_NS}">${item}</Relationships>`);
    else this.replace(relsName, '</Relationships>', `${item}</Relationships>`);
    return rid;
  }

  private mediaSeq = 0;

  /** Stores a picture under ppt/media and relates it from `source`; returns the relationship id. */
  addImage(source: string, bytes: Uint8Array, ext = 'png'): string {
    const types: Record<string, string> = {
      png: 'image/png',
      jpeg: 'image/jpeg',
      jpg: 'image/jpeg',
      gif: 'image/gif',
      svg: 'image/svg+xml',
      emf: 'image/x-emf',
    };
    this.defaultType(ext, types[ext] ?? 'application/octet-stream');
    let name: string;
    do name = `ppt/media/corpus${++this.mediaSeq}.${ext}`;
    while (this.files.has(name));
    this.set(name, bytes);
    return this.rel(source, `${REL}/image`, `../media/${name.slice('ppt/media/'.length)}`);
  }

  /** Slide part names in presentation order (ppt/slides/slideN.xml). */
  slides(): string[] {
    const pres = this.text('ppt/presentation.xml');
    const rels = this.text('ppt/_rels/presentation.xml.rels');
    const target = (rid: string): string => {
      const m = new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*>`).exec(rels)?.[0] ?? '';
      return `ppt/${/Target="([^"]+)"/.exec(m)?.[1] ?? ''}`;
    };
    const lst = /<p:sldIdLst>([\s\S]*?)<\/p:sldIdLst>/.exec(pres)?.[1] ?? '';
    return [...lst.matchAll(/r:id="([^"]+)"/g)].map((m) => target(m[1]!));
  }

  /** Appends raw shape XML at the end of a slide's spTree. */
  appendShapes(slide: string, xml: string): this {
    return this.replace(slide, /<\/p:spTree>/, `${xml}</p:spTree>`);
  }

  /** Next free shape id on a part. */
  nextId(part: string): number {
    const ids = [...this.text(part).matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => Number(m[1]));
    return Math.max(1, ...ids) + 1;
  }

  /** Deterministic ZIP: [Content_Types].xml first, fixed timestamps. */
  /** `store` keeps every entry uncompressed; `storeMedia` stores only already-compressed media. */
  bytes(opts: { store?: boolean; storeMedia?: boolean } = {}): Uint8Array {
    const ordered: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
    const ct = this.files.get('[Content_Types].xml');
    if (ct) ordered['[Content_Types].xml'] = ct;
    for (const [k, v] of this.files) {
      if (k === '[Content_Types].xml') continue;
      const keep = opts.store || (opts.storeMedia && /\.(png|jpe?g|gif|mp4|wav|xlsx)$/i.test(k));
      ordered[k] = keep ? [v, { level: 0 }] : v;
    }
    return zipSync(ordered, { mtime: ZIP_MTIME, level: 6 });
  }
}

/** pptxgenjs output with every time- or random-dependent bit normalised. */
export async function finish(pres: Pres, edit?: (pkg: Pkg) => void): Promise<Uint8Array> {
  const raw = (await pres.write({ outputType: 'uint8array' })) as Uint8Array;
  const pkg = new Pkg(raw);
  normalise(pkg);
  edit?.(pkg);
  return pkg.bytes();
}

/** Same as finish but returns the editable package (for multi-step raw edits). */
export async function pkgOf(pres: Pres): Promise<Pkg> {
  const raw = (await pres.write({ outputType: 'uint8array' })) as Uint8Array;
  const pkg = new Pkg(raw);
  normalise(pkg);
  return pkg;
}

/** A deck of `n` empty slides (pptxgenjs), ready for raw shapes; `setup` may add pptxgenjs content. */
export async function blank(
  n: number,
  layout = 'LAYOUT_16x9',
  setup?: (pres: Pres, slides: Slide[]) => void,
): Promise<Pkg> {
  const pres = newPres(layout);
  const slides = Array.from({ length: n }, () => pres.addSlide());
  setup?.(pres, slides);
  return pkgOf(pres);
}

function normalise(pkg: Pkg): void {
  // pptxgenjs writes an Override for slideMasterN per slide although only one master exists.
  pkg.set(
    '[Content_Types].xml',
    pkg
      .text('[Content_Types].xml')
      .replace(/<Override PartName="\/([^"]+)"[^>]*\/>/g, (m, name: string) =>
        pkg.has(name) ? m : '',
      ),
  );
  if (pkg.has('docProps/core.xml'))
    pkg.set(
      'docProps/core.xml',
      pkg
        .text('docProps/core.xml')
        .replace(/(<dcterms:(?:created|modified)[^>]*>)[^<]*(<\/dcterms:)/g, `$1${FIXED_DATE}$2`),
    );
  renumber(pkg, /^ppt\/charts\/chart(\d+)\.xml$/, 'chart', '.xml');
  renumber(
    pkg,
    /^ppt\/embeddings\/Microsoft_Excel_Worksheet(\d+)\.xlsx$/,
    'Microsoft_Excel_Worksheet',
    '.xlsx',
  );
  for (const name of [...pkg.files.keys()])
    if (name.endsWith('.xlsx')) {
      // Embedded workbooks carry JSZip timestamps: re-zip them with fixed ones.
      const inner = unzipSync(pkg.files.get(name)!);
      for (const k of Object.keys(inner)) {
        if (k.endsWith('/') && inner[k]!.length === 0) delete inner[k];
        else if (k === 'docProps/core.xml')
          inner[k] = strToU8(
            strFromU8(inner[k]!).replace(
              /(<dcterms:(?:created|modified)[^>]*>)[^<]*(<\/dcterms:)/g,
              `$1${FIXED_DATE}$2`,
            ),
          );
      }
      pkg.set(name, zipSync(inner, { mtime: ZIP_MTIME }));
    }
  let n = 0;
  for (const name of pkg.files.keys()) {
    if (!name.endsWith('.xml')) continue;
    const t = pkg.text(name);
    if (!t.includes('p14:section')) continue;
    pkg.set(
      name,
      t.replace(
        /(<p14:section [^>]*id=")\{[0-9a-fA-F-]+\}/g,
        (_m, a: string) => `${a}{${guid(++n)}}`,
      ),
    );
  }
}

/**
 * pptxgenjs numbers charts and their workbooks with a process-wide counter: rename them to 1..n
 * (by their current number) and rewrite every reference, so a deck's bytes do not depend on what
 * was built before it.
 */
function renumber(pkg: Pkg, re: RegExp, stem: string, ext: string): void {
  const nums = [...pkg.files.keys()]
    .map((k) => re.exec(k)?.[1])
    .filter((x): x is string => x !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
  if (nums.length === 0 || nums.every((v, i) => v === i + 1)) return;
  const map = new Map(nums.map((v, i) => [v, i + 1]));
  const ref = new RegExp(`${stem}(\\d+)${ext.replace('.', '\\.')}`, 'g');
  const fix = (s: string): string =>
    s.replace(ref, (m, d: string) =>
      map.has(Number(d)) ? `${stem}${map.get(Number(d))}${ext}` : m,
    );
  const next = new Map<string, Uint8Array>();
  for (const [k, v] of pkg.files) {
    const name = fix(k);
    next.set(name, /\.(xml|rels)$/.test(k) ? strToU8(fix(strFromU8(v))) : v);
  }
  pkg.files.clear();
  for (const [k, v] of next) pkg.files.set(k, v);
}

/** A deterministic GUID body from a counter. */
export function guid(n: number): string {
  const h = (n >>> 0).toString(16).padStart(12, '0');
  return `5D1DEC0D-0000-4000-8000-${h}`.toUpperCase();
}

/** Inches to EMU. */
export const emu = (inches: number): number => Math.round(inches * 914400);
