import {
  beginEdit,
  insertSlideCopy,
  loadDeck,
  openPackage,
  PptxError,
  unionBounds,
  verifyEdit,
  writePackage,
} from '@slidecraft/pptx-core';
import type {
  Bounds,
  Deck,
  DrawShape,
  EditExpectations,
  InsertedSlide,
  Operation,
} from '@slidecraft/pptx-core';
import { checkTokens } from '../ai-tools/validate.js';
import { ToolError, ToolErrorCode } from '../errors.js';
import { clip, partSet, relsPartOf } from '../fixers/common.js';
import type { FixItem, FixResult } from '../fixers/common.js';
import { estimateFit } from '../fit/estimate.js';
import { frameFor, readSlideContent } from './content.js';
import type { SlideContent } from './content.js';
import { drawInfographic, MAX_LEVEL, MIN_LEVEL } from './layouts.js';
import { LAYOUT_IDS, LAYOUTS } from './types.js';
import type { Frame, InfoPlan, InfoStyle } from './types.js';

export interface BuildOptions {
  /** `add` (default): a new slide right after the original; `replace`: on the slide itself. */
  mode?: 'add' | 'replace';
  /** `shades` (default): one accent in shades; `accents`: the theme's accents in turn. */
  palette?: 'shades' | 'accents';
}

export interface InfographicResult extends FixResult {
  /** 1-based slide of the output that holds the infographic. */
  slide: number;
  /** Label text size used (pt). */
  level: number;
}

/** Name of the group the infographic is drawn in. */
export const GROUP_NAME = 'Infographic';

const fail = (message: string, detail?: Record<string, unknown>): never => {
  throw new ToolError(ToolErrorCode.INVALID_OPTION, message, detail);
};

/** The drawing style of a slide: its theme fonts and colours, its direction and language. */
export function styleFor(
  deck: Deck,
  content: SlideContent,
  palette: 'shades' | 'accents' = 'shades',
): InfoStyle {
  const master = deck.slides[content.slide - 1]!.masterPart;
  const fonts = master ? deck.themeFonts(master) : null;
  return {
    palette,
    rtl: content.rtl,
    fonts: { major: fonts?.major.latin ?? undefined, minor: fonts?.minor.latin ?? undefined },
    colours: deck.themeColours({ slide: content.slide }),
    lang: content.lang,
  };
}

/**
 * Plain-word problems of a plan against the slide's text: numbers, dates, amounts and web
 * addresses of each item's paragraphs must all be shown, and no new ones may appear (items the
 * user edited by hand are not held to this). When replacing, every paragraph must be shown.
 */
export function planProblems(
  content: SlideContent,
  plan: InfoPlan,
  mode: 'add' | 'replace',
): string[] {
  const out: string[] = [];
  const byId = new Map(content.paragraphs.map((p) => [p.id, p]));
  const all = [content.title, ...content.paragraphs.map((p) => p.text)].join('\n');
  const def = LAYOUTS[plan.layout];
  for (const [i, it] of plan.items.entries()) {
    const shown = [it.value, it.label, it.detail].filter(Boolean).join('\n');
    if (!shown.trim()) {
      out.push(`Item ${i + 1} has no text.`);
      continue;
    }
    if (it.edited) continue;
    const missing = it.source.filter((id) => !byId.has(id));
    if (missing.length) {
      out.push(`Item ${i + 1} refers to text that is not on the slide.`);
      continue;
    }
    const src = it.source.map((id) => byId.get(id)!.text).join('\n');
    const bad = checkTokens(src, shown, all);
    if (bad) out.push(`Item ${i + 1} ("${clip(shown, 40)}"): ${bad.detail}.`);
  }
  for (const t of [
    ...(def.uses.groups ? plan.groupTitles : []),
    ...(def.uses.centre ? [plan.centre] : []),
  ]) {
    const bad = t ? checkTokens('', t, all) : null;
    if (bad) out.push(`"${clip(t, 40)}": ${bad.detail}.`);
  }
  if (mode === 'replace') {
    const used = new Set(plan.items.flatMap((it) => it.source));
    const shownTitles = new Set([...plan.groupTitles, plan.centre].filter(Boolean));
    const dropped = content.paragraphs.filter((p) => !used.has(p.id) && !shownTitles.has(p.text));
    if (dropped.length)
      out.push(
        `Replacing the slide would drop text ("${clip(dropped[0]!.text, 40)}"${dropped.length > 1 ? ` and ${dropped.length - 1} more` : ''}). Add it as a new slide instead, or show more items.`,
      );
  }
  return out;
}

const cnvId = (shapeId: string): number => Number(shapeId.slice(shapeId.indexOf('-') + 1));

const altTextOf = (plan: InfoPlan): string => {
  const def = LAYOUTS[plan.layout];
  const parts = plan.items.map((it) =>
    [it.value, it.label || clip(it.detail, 40)].filter(Boolean).join(' '),
  );
  return clip(`${def.name} infographic: ${parts.join('; ')}`, 400);
};

const inside = (b: Bounds, size: { cx: number; cy: number }): boolean =>
  b.x >= 0 && b.y >= 0 && b.x + b.cx <= size.cx && b.y + b.cy <= size.cy;

const meets = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.cx && b.x < a.x + a.cx && a.y < b.y + b.cy && b.y < a.y + a.cy;

/** Text boxes of the drawing whose text the fit estimate says does not fit. */
function overflowing(deck: Deck, slide: number): string[] {
  const s = deck.slides[slide - 1]!;
  const group = [...s.shapes].reverse().find((x) => x.name === GROUP_NAME && x.kind === 'group');
  if (!group) return ['the drawing'];
  return group.children
    .filter((c) => c.paragraphs.some((p) => p.runs.some((r) => r.text.trim())))
    .filter((c) => !(estimateFit(deck, c.id)?.fits ?? true))
    .map((c) => c.name);
}

/**
 * Builds the infographic of `plan` as native shapes (a group named "Infographic" of theme-coloured
 * shapes and text boxes): on a new slide right after the original (default; title, footers, layout
 * and speaker notes copied) or in place of the slide's text. Text is sized to fit its boxes, the
 * drawing stays inside the free area of the slide, and the output is verified against the input.
 * Throws a `ToolError` with a plain message (the input is never changed) when the plan breaks a
 * number, drops text it must not, or does not fit.
 */
export function buildInfographic(
  input: Uint8Array,
  plan: InfoPlan,
  options: BuildOptions = {},
): InfographicResult {
  const mode = options.mode ?? 'add';
  if (mode !== 'add' && mode !== 'replace') fail('Mode must be add or replace', { mode });
  if (!(LAYOUT_IDS as readonly string[]).includes(plan.layout))
    fail('That infographic style does not exist', { layout: plan.layout });
  const deck = loadDeck(openPackage(input));
  if (!Number.isInteger(plan.slide) || plan.slide < 1 || plan.slide > deck.slides.length)
    fail(`There is no slide ${plan.slide}`, { slide: plan.slide });
  const content = readSlideContent(deck, plan.slide);
  const def = LAYOUTS[plan.layout];
  const n = plan.items.length;
  if (n < (def.uses.groups ? 2 : def.min) || n > def.max)
    fail(`${def.name} needs ${def.min} to ${def.max} items (this plan has ${n})`, { items: n });
  if (
    def.uses.groups &&
    !(plan.items.some((i) => i.group === 0) && plan.items.some((i) => i.group === 1))
  )
    fail('A comparison needs points in two columns. Pick another style for this slide.');
  const problems = planProblems(content, plan, mode);
  if (problems.length) fail(problems.join(' '), { problems });

  const frame: Frame | null = frameFor(deck, content, mode);
  if (!frame)
    fail(
      mode === 'replace'
        ? 'There is no free space on this slide for the infographic (pictures or charts are in the way). Add it as a new slide instead.'
        : 'This slide has no free space under its title for an infographic.',
    );
  const style = styleFor(deck, content, options.palette ?? 'shades');
  const size = deck.slideSize;

  // the slide the drawing goes on
  let base = input;
  let target = plan.slide;
  const inserted: InsertedSlide[] = [];
  if (mode === 'add') {
    const pkg = openPackage(input);
    const r = insertSlideCopy(pkg, plan.slide, new Set(content.keepShapes.map(cnvId)));
    base = writePackage(pkg);
    target = r.index;
    inserted.push({ at: r.index, from: plan.slide, keep: new Set(content.keepShapes) });
  }

  for (let maxLevel = MAX_LEVEL; maxLevel >= MIN_LEVEL; maxLevel--) {
    const drawn = drawInfographic({
      layout: plan.layout,
      items: plan.items,
      groupTitles: plan.groupTitles,
      centre: plan.centre,
      frame: frame!,
      style,
      maxLevel,
    });
    if (!drawn) break;
    const shapes: DrawShape[] = drawn.shapes;
    const box = unionBounds(shapes);
    if (!inside(box, size)) fail('The infographic does not fit inside the slide.');
    const group = { name: GROUP_NAME, altText: altTextOf(plan) };
    const work = loadDeck(openPackage(base));
    const keep = new Set(mode === 'add' ? work.slides[target - 1]!.shapes.map((s) => s.id) : []);
    const blocking = work.slides[target - 1]!.shapes.filter(
      (s) =>
        !s.hidden &&
        !(mode === 'replace' && content.sourceShapes.includes(s.id)) &&
        (() => {
          const b = work.resolveShape(s.id).bounds.value;
          return b ? meets(b, box) : false;
        })(),
    );
    if (blocking.length && mode === 'replace')
      fail('The infographic would cover other things on the slide. Add it as a new slide instead.');
    if (blocking.length && keep.size)
      fail('The infographic would cover the title or footer of the new slide.');
    const ops: Operation[] = [];
    if (mode === 'replace')
      for (const id of content.sourceShapes) ops.push({ op: 'deleteShape', id });
    ops.push({ op: 'addShapes', slide: target, group, shapes });
    const edit = beginEdit(work);
    try {
      edit.apply(ops);
    } catch (e) {
      if (e instanceof PptxError) fail(`The infographic could not be drawn (${e.message}).`);
      throw e;
    }
    const bytes = edit.write();
    const out = loadDeck(openPackage(bytes));
    if (overflowing(out, target).length) continue; // a size smaller
    const slidePart = deck.slides[plan.slide - 1]!.partName;
    const expectations: EditExpectations = {
      allowedParts: mode === 'replace' ? partSet([slidePart, relsPartOf(slidePart)]) : () => false,
      expectedAddedShapes: new Map([[target, [{ group, shapes }]]]),
      ...(inserted.length ? { insertedSlides: inserted } : {}),
      ...(mode === 'replace' ? { deletedShapes: new Set(content.sourceShapes) } : {}),
    };
    const verify = verifyEdit(input, bytes, expectations);
    if (!verify.ok) {
      const d = verify.differences[0]!;
      fail(`The check after drawing failed, so nothing was changed (${d.where}: ${d.detail}).`, {
        differences: verify.differences.slice(0, 5),
      });
    }
    const fixed: FixItem = {
      id: `slide:${target}`,
      slide: target,
      text: clip(content.title || def.name),
      reason: 'infographic',
      detail:
        mode === 'add'
          ? `${def.name} with ${n} items added as slide ${target}, after the original`
          : `Slide ${target}: its text was replaced by a ${def.name.toLowerCase()} with ${n} items`,
    };
    const notes: string[] = [];
    const editedCount = plan.items.filter((it) => it.edited).length;
    if (editedCount)
      notes.push(
        `${editedCount} item${editedCount === 1 ? ' was' : 's were'} edited by hand and shown as written.`,
      );
    if (drawn.level < 14)
      notes.push(`The text is small (${drawn.level} pt) to fit; fewer items read better.`);
    return {
      bytes,
      changes: [...edit.changes()],
      report: { fixed: [fixed], kept: [], unsure: [], notes },
      verify,
      expectations,
      slide: target,
      level: drawn.level,
    };
  }
  return fail(
    `The text is too long for a ${def.name.toLowerCase()} on this slide. Shorten it, show fewer items or pick another style.`,
  );
}
