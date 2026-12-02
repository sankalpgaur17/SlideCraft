import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Edits a built package's files as text: add parts, relationships and content types. */
export class OpcPatch {
  readonly files: Map<string, Uint8Array>;

  constructor(bytes: Uint8Array) {
    this.files = new Map(Object.entries(unzipSync(bytes)));
  }

  text(name: string): string {
    const f = this.files.get(name);
    if (!f) throw new Error(`no file ${name}`);
    return strFromU8(f);
  }

  setText(name: string, xml: string): this {
    this.files.set(name, strToU8(xml));
    return this;
  }

  /** Replace text inside a file (first occurrence; throws when missing). */
  replace(name: string, from: string | RegExp, to: string): this {
    const t = this.text(name);
    const next = t.replace(from, to);
    if (next === t) throw new Error(`pattern not found in ${name}: ${String(from)}`);
    return this.setText(name, next);
  }

  /** Add a part (no leading slash) with an Override content type. */
  add(name: string, content: string | Uint8Array, contentType?: string): this {
    this.files.set(name, typeof content === 'string' ? strToU8(content) : content);
    if (contentType !== undefined) this.override(name, contentType);
    return this;
  }

  override(name: string, contentType: string): this {
    const ct = this.text('[Content_Types].xml');
    const tag = `<Override PartName="/${name}" ContentType="${contentType}"/>`;
    const re = new RegExp(
      `<Override PartName="/${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>`,
    );
    return this.setText(
      '[Content_Types].xml',
      re.test(ct) ? ct.replace(re, tag) : ct.replace('</Types>', `${tag}</Types>`),
    );
  }

  defaultType(ext: string, contentType: string): this {
    return this.replace(
      '[Content_Types].xml',
      '</Types>',
      `<Default Extension="${ext}" ContentType="${contentType}"/></Types>`,
    );
  }

  /** Add a relationship from `source` (no leading slash; '' = the package). */
  rel(source: string, id: string, type: string, target: string, external = false): this {
    const slash = source.lastIndexOf('/');
    const relsName = `${source.slice(0, slash + 1)}_rels/${source.slice(slash + 1)}.rels`;
    const item = `<Relationship Id="${id}" Type="${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`;
    if (!this.files.has(relsName))
      return this.setText(
        relsName,
        `${XML_DECL}<Relationships xmlns="${RELS_NS}">${item}</Relationships>`,
      );
    return this.replace(relsName, '</Relationships>', `${item}</Relationships>`);
  }

  remove(name: string): this {
    this.files.delete(name);
    return this;
  }

  bytes(): Uint8Array {
    const ordered: Record<string, Uint8Array> = {};
    ordered['[Content_Types].xml'] = this.files.get('[Content_Types].xml')!;
    for (const [k, v] of this.files) if (k !== '[Content_Types].xml') ordered[k] = v;
    return zipSync(ordered);
  }
}

export const patch = (bytes: Uint8Array): OpcPatch => new OpcPatch(bytes);
