import { SLIDEY_TOOLS } from '@slidecraft/tools';
import { describe, expect, it } from 'vitest';
import { LIVE_TOOLS } from '@/lib/tools';

describe('Slidey catalogue matches the website tools', () => {
  it('lists every live tool with the same slug, name and plan', () => {
    const slidey = SLIDEY_TOOLS.filter((t) => !t.comingSoon).map((t) => ({
      slug: t.slug,
      name: t.name,
      plan: t.plan,
    }));
    const site = LIVE_TOOLS.map((t) => ({ slug: t.slug, name: t.name, plan: t.plan }));
    const bySlug = (a: { slug: string }, b: { slug: string }) => (a.slug < b.slug ? -1 : 1);
    expect([...slidey].sort(bySlug)).toEqual([...site].sort(bySlug));
  });

  it('marks only tools without a live page as coming soon', () => {
    const live = new Set(LIVE_TOOLS.map((t) => t.slug));
    for (const t of SLIDEY_TOOLS.filter((x) => x.comingSoon)) expect(live.has(t.slug)).toBe(false);
    expect(SLIDEY_TOOLS.find((t) => t.slug === 'infographics')).toMatchObject({ plan: 'max' });
    expect(live.has('infographics')).toBe(true);
    expect(SLIDEY_TOOLS.find((t) => t.slug === 'add-images')).toMatchObject({
      plan: 'max',
      comingSoon: true,
    });
    expect(live.has('add-images')).toBe(false);
  });
});
