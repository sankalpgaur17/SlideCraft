import type { XmlDocument, XmlElement } from '../xml/tree.js';

export const NS = {
  P: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  A: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  R: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  MC: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  P14: 'http://schemas.microsoft.com/office/powerpoint/2010/main',
  P15: 'http://schemas.microsoft.com/office/powerpoint/2012/main',
  A14: 'http://schemas.microsoft.com/office/drawing/2010/main',
  A16: 'http://schemas.microsoft.com/office/drawing/2014/main',
  DGM: 'http://schemas.openxmlformats.org/drawingml/2006/diagram',
  CHART: 'http://schemas.openxmlformats.org/drawingml/2006/chart',
  TABLE: 'http://schemas.openxmlformats.org/drawingml/2006/table',
  OLE: 'http://schemas.openxmlformats.org/presentationml/2006/ole',
} as const;

interface Scope {
  parent: Scope | null;
  /** prefix ('' = default namespace) to URI; an empty URI means "unbound". */
  bindings: Map<string, string> | null;
}

function lookup(scope: Scope | null, prefix: string): string | null {
  for (let s = scope; s; s = s.parent) {
    const uri = s.bindings?.get(prefix);
    if (uri !== undefined) return uri === '' ? null : uri;
  }
  return null;
}

function splitName(name: string): { prefix: string; local: string } {
  const i = name.indexOf(':');
  return i < 0
    ? { prefix: '', local: name }
    : { prefix: name.slice(0, i), local: name.slice(i + 1) };
}

/** Namespace-aware, read-only view over one parsed XML document. */
export class NsView {
  private readonly scopes = new Map<XmlElement, Scope>();
  private readonly parents = new Map<XmlElement, XmlElement>();

  constructor(doc: XmlDocument) {
    const stack: Array<{ el: XmlElement; parentScope: Scope | null }> = [
      { el: doc.root, parentScope: null },
    ];
    while (stack.length > 0) {
      const { el, parentScope } = stack.pop()!;
      let bindings: Map<string, string> | null = null;
      for (const [k, v] of el.attrs) {
        if (k === 'xmlns' || k.startsWith('xmlns:')) {
          bindings ??= new Map();
          bindings.set(k === 'xmlns' ? '' : k.slice(6), v);
        }
      }
      const scope: Scope = bindings
        ? { parent: parentScope, bindings }
        : (parentScope ?? { parent: null, bindings: null });
      this.scopes.set(el, scope);
      for (const c of el.children) {
        if (c.type === 'element') {
          this.parents.set(c, el);
          stack.push({ el: c, parentScope: scope });
        }
      }
    }
  }

  /**
   * Re-reads the subtree under `el` after an edit inside it (new or replaced descendants).
   * False when `el` itself is unknown to the view.
   */
  refresh(el: XmlElement): boolean {
    const scope = this.scopes.get(el);
    if (!scope) return false;
    const stack: Array<{ el: XmlElement; parentScope: Scope }> = [];
    for (const c of el.children)
      if (c.type === 'element') {
        this.parents.set(c, el);
        stack.push({ el: c, parentScope: scope });
      }
    while (stack.length > 0) {
      const { el: e, parentScope } = stack.pop()!;
      let bindings: Map<string, string> | null = null;
      for (const [k, v] of e.attrs) {
        if (k === 'xmlns' || k.startsWith('xmlns:')) {
          bindings ??= new Map();
          bindings.set(k === 'xmlns' ? '' : k.slice(6), v);
        }
      }
      const s: Scope = bindings ? { parent: parentScope, bindings } : parentScope;
      this.scopes.set(e, s);
      for (const c of e.children)
        if (c.type === 'element') {
          this.parents.set(c, e);
          stack.push({ el: c, parentScope: s });
        }
    }
    return true;
  }

  /**
   * Child indexes from the root down to `el`, climbing the recorded parents (each step checked
   * against the parent's children). Null when the climb fails: `el` is not in the tree, or the
   * view has not seen where it is now (callers then search the tree).
   */
  pathTo(root: XmlElement, el: XmlElement): number[] | null {
    const path: number[] = [];
    let cur = el;
    while (cur !== root) {
      const p = this.parents.get(cur);
      if (!p) return null;
      const i = p.children.indexOf(cur);
      if (i < 0) return null;
      path.push(i);
      cur = p;
    }
    return path.reverse();
  }

  /** The element's namespace URI, or null when unbound. */
  uri(el: XmlElement): string | null {
    const { prefix } = splitName(el.name);
    return lookup(this.scopes.get(el) ?? null, prefix);
  }

  local(el: XmlElement): string {
    return splitName(el.name).local;
  }

  is(el: XmlElement, ns: string, local: string): boolean {
    return this.local(el) === local && this.uri(el) === ns;
  }

  child(el: XmlElement, ns: string, local: string): XmlElement | undefined {
    for (const c of el.children) if (c.type === 'element' && this.is(c, ns, local)) return c;
    return undefined;
  }

  children(el: XmlElement, ns?: string, local?: string): XmlElement[] {
    const out: XmlElement[] = [];
    for (const c of el.children) {
      if (c.type !== 'element') continue;
      if (ns !== undefined && this.uri(c) !== ns) continue;
      if (local !== undefined && this.local(c) !== local) continue;
      out.push(c);
    }
    return out;
  }

  /** Unprefixed attributes have no namespace; with `ns` the attribute is matched by its prefix's URI. */
  attr(el: XmlElement, local: string, ns?: string | null): string | undefined {
    const scope = this.scopes.get(el) ?? null;
    for (const [k, v] of el.attrs) {
      if (k === 'xmlns' || k.startsWith('xmlns:')) continue;
      const n = splitName(k);
      if (n.local !== local) continue;
      if (ns === undefined || ns === null) {
        if (n.prefix === '') return v;
      } else if (n.prefix !== '' && lookup(scope, n.prefix) === ns) return v;
    }
    return undefined;
  }

  prefixUri(el: XmlElement, prefix: string): string | null {
    return lookup(this.scopes.get(el) ?? null, prefix);
  }

  parent(el: XmlElement): XmlElement | undefined {
    return this.parents.get(el);
  }

  /** Concatenated text of all descendant text and CDATA nodes. */
  text(el: XmlElement): string {
    let out = '';
    const stack: XmlElement['children'] = [...el.children].reverse();
    while (stack.length > 0) {
      const n = stack.pop()!;
      if (n.type === 'text' || n.type === 'cdata') out += n.value;
      else if (n.type === 'element')
        for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
    }
    return out;
  }
}

const cache = new WeakMap<XmlDocument, NsView>();

export function nsView(doc: XmlDocument): NsView {
  let v = cache.get(doc);
  if (!v) {
    v = new NsView(doc);
    cache.set(doc, v);
  }
  return v;
}

/** Drops the namespace view of a document; call after its tree was edited in place. */
/** After an edit inside `el`: false when the document's view must be rebuilt instead. */
export function refreshNsView(doc: XmlDocument, el: XmlElement): boolean {
  const v = cache.get(doc);
  return !v || v.refresh(el);
}

export function forgetNsView(doc: XmlDocument): void {
  cache.delete(doc);
}
