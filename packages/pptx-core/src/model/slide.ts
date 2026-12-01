import type { Deck } from './deck.js';
import { nsView } from './ns.js';
import { notesBodyText, REL_TYPE } from './presentation.js';
import { parseSlideModel } from './shapes.js';
import type { SlideModel } from './shapes.js';
import type { Shape, Slide } from './types.js';

export class SlideImpl implements Slide {
  constructor(
    private readonly deck: Deck,
    readonly index: number,
    readonly sldId: number,
    readonly partName: string,
    readonly layoutPart: string | null,
    readonly masterPart: string | null,
  ) {}

  get hidden(): boolean {
    const doc = this.deck.pkg.getXml(this.partName);
    const show = nsView(doc).attr(doc.root, 'show');
    return show === '0' || show === 'false';
  }

  get shapes(): readonly Shape[] {
    return this.model().shapes;
  }

  /** @internal Parses the shape tree on first access (cached until the deck is invalidated). */
  model(): SlideModel {
    const cache = this.deck.cache.slideModels;
    let m = cache.get(this.index);
    if (!m) {
      m = parseSlideModel(this.deck.pkg, this.index, this.partName, (w) => this.deck.warn(w));
      cache.set(this.index, m);
    }
    return m;
  }

  get notesText(): string | null {
    const cache = this.deck.cache.notes;
    const hit = cache.get(this.index);
    if (hit !== undefined) return hit;
    const pkg = this.deck.pkg;
    const rel = pkg.relationships(this.partName).find((r) => r.type === REL_TYPE.notesSlide);
    const np = rel ? pkg.resolve(this.partName, rel) : null;
    let text: string | null = null;
    if (np === null || !pkg.hasPart(np)) {
      if (rel)
        this.deck.warn({
          code: 'BAD_REFERENCE',
          part: this.partName,
          detail: 'Notes slide part is missing',
        });
    } else text = notesBodyText(pkg, np);
    cache.set(this.index, text);
    return text;
  }
}
