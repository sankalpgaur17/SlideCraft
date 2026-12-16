import { describe, expect, it } from 'vitest';
import { endsLabel, parsePricing, PRICING, savings, savingsLabel } from '@/lib/pricing';
import { captionOf, keyStep, nextPhase, TIMING } from '@/lib/showcase-player';
import { SHOWCASE } from '@/lib/showcase';

describe('savings', () => {
  it('is the list price minus the early-bird price, in the currency step', () => {
    expect(savings({ price: 99, list: 249 }, 'INR')).toBe(150);
    expect(savings({ price: 4.99, list: 9.99 }, 'USD')).toBe(5);
    expect(savings({ price: 7.99, list: 14.99 }, 'USD')).toBe(7);
    expect(savings({ price: 1.99, list: 3.99 }, 'USD')).toBe(2);
    expect(savings({ price: 10, list: 10 }, 'INR')).toBe(0);
  });

  it('labels like "Save ₹150" or nothing', () => {
    expect(savingsLabel({ price: 99, list: 249 }, 'INR')).toBe('Save ₹150');
    expect(savingsLabel({ price: 4.99, list: 9.99 }, 'USD')).toBe('Save $5');
    expect(savingsLabel({ price: 49, list: 49 }, 'USD')).toBe('');
  });

  it('matches every plan in pricing.json (never typed by hand)', () => {
    for (const c of ['INR', 'USD'] as const)
      for (const p of ['premium', 'max'] as const)
        for (const d of ['day', 'month', 'year'] as const) {
          const x = PRICING.prices[c][p][d];
          expect(savings(x, c)).toBeCloseTo(x.list - x.price, 2);
        }
  });
});

describe('optional early-bird end', () => {
  const base = JSON.parse(JSON.stringify(PRICING)) as Record<string, unknown>;
  // the shipped file has the launch end date; these tests start from none
  delete base.earlyBirdEndsAt;

  it('absent: no end date, no countdown', () => {
    const rest = { ...base };
    delete rest.earlyBirdEndsAt;
    expect(parsePricing(rest).earlyBirdEndsAt).toBeNull();
    expect(parsePricing({ ...base, earlyBird: {} }).earlyBirdEndsAt).toBeNull();
    expect(endsLabel(null)).toBe('');
  });

  it('earlyBird.endsAt sets the end', () => {
    const p = parsePricing({ ...base, earlyBird: { endsAt: '2027-01-31T18:29:59Z' } });
    expect(p.earlyBirdEndsAt).toBe('2027-01-31T18:29:59Z');
    expect(endsLabel(p.earlyBirdEndsAt)).toBe('Ends 31 Jan 2027');
  });

  it('refuses a broken or contradicting date', () => {
    expect(() => parsePricing({ ...base, earlyBird: { endsAt: 'soon' } })).toThrow(
      '"earlyBird.endsAt"',
    );
    expect(() => parsePricing({ ...base, earlyBird: 'x' })).toThrow('"earlyBird"');
    expect(() =>
      parsePricing({
        ...base,
        earlyBirdEndsAt: '2027-01-01T00:00:00Z',
        earlyBird: { endsAt: '2027-02-01T00:00:00Z' },
      }),
    ).toThrow('disagree');
  });

  it('the shipped config ends the early bird at the end of 31 January 2027 (India time)', () => {
    expect(PRICING.earlyBirdEndsAt).toBe('2027-01-31T18:29:59Z');
  });
});

describe('hero player', () => {
  it('moves the divider with arrows, Page keys, Home and End', () => {
    expect(keyStep('ArrowRight', 50)).toBe(55);
    expect(keyStep('ArrowLeft', 2)).toBe(0);
    expect(keyStep('PageUp', 90)).toBe(100);
    expect(keyStep('PageDown', 50)).toBe(30);
    expect(keyStep('Home', 40)).toBe(0);
    expect(keyStep('End', 40)).toBe(100);
    expect(keyStep('a', 40)).toBeNull();
  });

  it('loops before, sweep, after, then the next scenario', () => {
    expect(nextPhase('before')).toEqual({ phase: 'sweep', advance: false });
    expect(nextPhase('sweep')).toEqual({ phase: 'after', advance: false });
    expect(nextPhase('after')).toEqual({ phase: 'before', advance: true });
    expect(TIMING.before).toBeGreaterThanOrEqual(2000);
    expect(TIMING.after).toBeGreaterThanOrEqual(2500);
  });

  it('captions fall back to the label', () => {
    const s = SHOWCASE[0]!;
    expect(captionOf(s)).toBe(s.caption || s.label);
    const bare = { ...s };
    delete bare.caption;
    expect(captionOf(bare)).toBe(s.label);
    expect(captionOf({ ...s, caption: 'Translate to Hindi' })).toBe('Translate to Hindi');
    expect(captionOf({ ...s, caption: '' })).toBe(s.label);
  });
});
