import { describe, expect, it } from 'vitest';
import { SLIDEY_TOOLS } from '@slidecraft/tools';
import type { SlideyAnswer, SlideyTurn } from '@slidecraft/tools';
import {
  addUser,
  EXAMPLES,
  GREETING,
  historyOf,
  keepRecent,
  PRIVACY,
  reply,
} from '@/components/slidey/chat';
import type { ChatMessage } from '@/components/slidey/chat';
import { pupilOffset } from '@/components/slidey/face';
import { FEATURES, HOME_FAQ, STEPS } from '@/components/home/content';
import { PRICING_FAQ } from '@/components/pricing/content';
import {
  answerSlidey,
  cleanMessage,
  MAX_INPUT,
  MAX_TURNS,
  RESTING,
  rulesAnswer,
  trimHistory,
} from '@/lib/slidey-client';
import { faqJsonLd } from '@/lib/seo';
import { LIVE_TOOLS, TOOL_GROUPS, TOOLS } from '@/lib/tools';

const LONG_DASH = /[–—]/;
const live = new Set(LIVE_TOOLS.map((t) => t.slug));

const aiAnswer = (reply: string): SlideyAnswer => ({
  reply,
  tools: [{ slug: 'translate', name: 'Translate', plan: 'max', why: 'For other languages' }],
  source: 'ai',
});

describe('slidey client', () => {
  it('keeps the last six turns, without empty ones', () => {
    const turns: SlideyTurn[] = Array.from({ length: 9 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      text: `m${i}`,
    }));
    expect(MAX_TURNS).toBe(6);
    expect(trimHistory(turns).map((t) => t.text)).toEqual(['m3', 'm4', 'm5', 'm6', 'm7', 'm8']);
    expect(trimHistory([{ role: 'user', text: '  ' }, ...turns.slice(0, 2)])).toHaveLength(2);
  });

  it('cleans a message: spaces, control characters, length', () => {
    expect(cleanMessage('  make\n\tit   nice\u0007 ')).toBe('make it nice');
    expect(cleanMessage('x'.repeat(MAX_INPUT + 50))).toHaveLength(MAX_INPUT);
    expect(cleanMessage('   ')).toBe('');
  });

  it('answers from the rules without a gateway: resting line and up to 3 live tools', async () => {
    const a = await answerSlidey([{ role: 'user', text: 'my fonts are all different' }], null);
    expect(a.source).toBe('rules');
    expect(a.reply).toBe(RESTING);
    expect(a.tools.length).toBeGreaterThan(0);
    expect(a.tools.length).toBeLessThanOrEqual(3);
    for (const t of a.tools) expect(live.has(t.slug)).toBe(true);
  });

  it('uses the AI answer and sends only the trimmed conversation', async () => {
    const seen: SlideyTurn[][] = [];
    const history: SlideyTurn[] = Array.from({ length: 8 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      text: `turn ${i}`,
    }));
    history.push({ role: 'user', text: 'translate to Hindi' });
    const a = await answerSlidey(history, async (h) => {
      seen.push(h);
      return aiAnswer('Translate does that.');
    });
    expect(a).toEqual(aiAnswer('Translate does that.'));
    expect(seen[0]).toHaveLength(6);
    expect(seen[0]!.at(-1)).toEqual({ role: 'user', text: 'translate to Hindi' });
  });

  it('falls back to the rules on any AI error (429, network, empty answer)', async () => {
    for (const ask of [
      async () => {
        throw Object.assign(new Error('busy'), { status: 429 });
      },
      async () => {
        throw new TypeError('Failed to fetch');
      },
    ]) {
      const a = await answerSlidey([{ role: 'user', text: 'compress my deck' }], ask);
      expect(a.source).toBe('rules');
      expect(a.reply).toBe(RESTING);
      expect(a.tools.length).toBeGreaterThan(0);
    }
  });

  it('never shows more than three tools, even if the AI sends more', async () => {
    const many: SlideyAnswer = {
      reply: 'ok',
      source: 'ai',
      tools: ['merge', 'split', 'compress', 'clean-file'].map((slug) => ({
        slug,
        name: slug,
        plan: 'free',
      })),
    };
    const a = await answerSlidey([{ role: 'user', text: 'files' }], async () => many);
    expect(a.tools).toHaveLength(3);
  });

  it('rules answers only name live tools', () => {
    for (const text of ['', 'fonts', 'translate', 'compress', 'pdf', 'charts', 'nonsense words'])
      for (const t of rulesAnswer(text).tools) expect(live.has(t.slug)).toBe(true);
  });

  it('knows the same live tools as the site, with the same names and plans', () => {
    for (const t of SLIDEY_TOOLS.filter((x) => !x.comingSoon)) {
      const site = TOOLS.find((x) => x.slug === t.slug);
      expect(site, t.slug).toBeDefined();
      expect([t.name, t.plan]).toEqual([site!.name, site!.plan]);
    }
  });
});

describe('slidey chat', () => {
  it('adds the visitor message, asks with a fake client and adds the answer', async () => {
    const added = addUser([], '  Translate my deck  ')!;
    expect(added.text).toBe('Translate my deck');
    let asked: SlideyTurn[] = [];
    const next = await reply(added.messages, async (h) => {
      asked = h;
      return aiAnswer('Use Translate.');
    });
    expect(asked).toEqual([{ role: 'user', text: 'Translate my deck' }]);
    expect(next.map((m) => [m.role, m.text, m.source])).toEqual([
      ['user', 'Translate my deck', undefined],
      ['assistant', 'Use Translate.', 'ai'],
    ]);
    expect(next[1]!.tools?.[0]?.slug).toBe('translate');
  });

  it('ignores an empty message', () => {
    expect(addUser([], '   ')).toBeNull();
  });

  it('falls back to the rules with the resting line when the client fails', async () => {
    const added = addUser([], 'My file is too big to email')!;
    const next = await reply(added.messages, async () => {
      throw new Error('offline');
    });
    expect(next.at(-1)).toMatchObject({ role: 'assistant', text: RESTING, source: 'rules' });
  });

  it('keeps only the last six messages and sends only those', async () => {
    let messages: ChatMessage[] = [];
    for (let i = 0; i < 5; i++) {
      messages = addUser(messages, `question ${i}`)!.messages;
      messages = await reply(messages, async () => aiAnswer(`answer ${i}`));
    }
    expect(messages).toHaveLength(6);
    expect(messages[0]!.text).toBe('question 2');
    expect(historyOf(messages)).toHaveLength(6);
    expect(keepRecent(messages.concat(messages))).toHaveLength(6);
    expect(new Set(messages.map((m) => m.id)).size).toBe(6);
  });

  it('greets, promises privacy and offers three examples, in plain words', () => {
    expect(GREETING).toBe(
      'Hi, I am Slidey, the AI helper of SlideDeck. Tell me what you want to change in your slides and I will point you to the right tool.',
    );
    expect(PRIVACY).toBe('Slidey sees only what you type here, never your slides.');
    expect(EXAMPLES).toHaveLength(3);
    expect([GREETING, PRIVACY, RESTING, ...EXAMPLES].join(' ')).not.toMatch(LONG_DASH);
  });
});

describe('slidey face', () => {
  it('moves the pupils a little towards the pointer, never far', () => {
    expect(pupilOffset({ x: 0, y: 0 }, { x: 0, y: 0 })).toEqual({ dx: 0, dy: 0 });
    expect(pupilOffset({ x: 0, y: 0 }, { x: 1000, y: 0 })).toEqual({ dx: 1.4, dy: 0 });
    const near = pupilOffset({ x: 0, y: 0 }, { x: 0, y: -50 });
    expect(near.dx).toBeCloseTo(0);
    expect(near.dy).toBeLessThan(0);
    expect(Math.abs(near.dy)).toBeLessThan(1.4);
    const far = pupilOffset({ x: 10, y: 10 }, { x: -500, y: 900 });
    expect(Math.hypot(far.dx, far.dy)).toBeLessThanOrEqual(1.41);
  });
});

describe('home content', () => {
  it('has four feature cards, AI ones marked, each a real link', () => {
    expect(FEATURES.map((f) => [f.title, f.ai])).toEqual([
      ['Fix', false],
      ['Redesign with AI', true],
      ['Translate into 10 languages', true],
      ['Clean and convert', false],
    ]);
    for (const f of FEATURES) {
      const path = f.href.split('#')[0]!;
      expect(path === '/tools' || live.has(path.replace('/tools/', ''))).toBe(true);
    }
    expect(STEPS).toHaveLength(3);
  });

  it('has six FAQs, none repeated on the pricing page, and a matching FAQPage', () => {
    expect(HOME_FAQ).toHaveLength(6);
    const pricing = new Set<string>(PRICING_FAQ.map((f) => f.q));
    for (const f of HOME_FAQ) expect(pricing.has(f.q)).toBe(false);
    expect(new Set(HOME_FAQ.map((f) => f.q)).size).toBe(6);
    const ld = faqJsonLd(HOME_FAQ);
    expect(ld.mainEntity).toHaveLength(6);
    expect(ld.mainEntity[0]!.acceptedAnswer.text).toBe(HOME_FAQ[0]!.a);
    const all = HOME_FAQ.map((f) => f.q + f.a).join(' ');
    expect(all).not.toMatch(LONG_DASH);
    expect(all).not.toMatch(/infographic/i);
  });

  it('groups every tool once on the /tools page: Fix, AI, Files', () => {
    expect(TOOL_GROUPS.map((g) => g.id)).toEqual(['fix', 'ai', 'files']);
    const slugs = TOOL_GROUPS.flatMap((g) => g.tools.map((t) => t.slug));
    expect(slugs.sort()).toEqual(TOOLS.map((t) => t.slug).sort());
    expect(TOOL_GROUPS[1]!.tools.every((t) => t.category === 'ai')).toBe(true);
  });
});
