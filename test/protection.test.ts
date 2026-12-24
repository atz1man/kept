import { describe, expect, it } from 'vitest';
import { addDays, fromISODate, toISODate } from '../src/lib/dates';
import { COOLING_OFF_DAYS, firstToClose, presumedFaultEnds, REJECT_DAYS } from '../src/lib/legal';
import { mayStillRun, nextToEnd, protectionStages, remainingWords } from '../src/lib/protection';
import { derive } from '../src/lib/receipts';
import type { Receipt } from '../src/lib/types';

const TODAY = new Date(2026, 10, 30);
const base: Receipt = {
  id: 'r1', store: 'Currys', item: 'Headphones', cat: 'audio', amount: 8900, purchasedOn: '2026-11-18',
  windowDays: 14, policy: 'Currys · 14 days', distance: false, status: 'active',
} as Receipt;
const stagesOf = (r: Receipt, today = TODAY) => protectionStages(r, today, derive(r, today));

describe('everything that covers a purchase, in the order it runs out', () => {
  it('lists a counter purchase: the shop, the right to reject, the presumed fault — soonest first', () => {
    const s = stagesOf(base);
    expect(s.map((x) => x.key)).toEqual(['shop', 'reject', 'presumed']);
    expect(toISODate(s[0].ends)).toBe('2026-12-02');
    expect(toISODate(s[1].ends)).toBe(toISODate(addDays(fromISODate('2026-11-18'), REJECT_DAYS)));
    expect(toISODate(s[2].ends)).toBe(toISODate(presumedFaultEnds(fromISODate('2026-11-18'))));
    expect(s.every((x) => x.live && !x.hedged)).toBe(true);
  });

  it('adds the right to cancel for an online order, and the guarantee where one is recorded', () => {
    const r = { ...base, distance: true, arrivedOn: '2026-11-20', warranty: { months: 24 } } as Receipt;
    const s = stagesOf(r);
    expect(s.map((x) => x.key)).toEqual(['shop', 'cancel', 'reject', 'presumed', 'guarantee']);
    expect(toISODate(s[1].ends)).toBe(toISODate(addDays(fromISODate('2026-11-20'), COOLING_OFF_DAYS)));
    expect(toISODate(s[4].ends)).toBe('2028-11-18');
  });

  it('puts a long shop window after the legal rights it outlasts', () => {
    // IKEA's year: the first thing to go is the 30 days, as firstToClose has always said.
    const ikea = { ...base, store: 'IKEA', windowDays: 365 } as Receipt;
    const s = stagesOf(ikea);
    expect(s.map((x) => x.key)).toEqual(['reject', 'presumed', 'shop']);
    expect(nextToEnd(s)?.key).toBe(firstToClose(ikea, TODAY, derive(ikea, TODAY).deadline)?.which);
  });

  it('agrees with firstToClose on which clock is next, across a year of days', () => {
    const r = { ...base, distance: true, arrivedOn: '2026-11-20' } as Receipt;
    for (let n = 0; n < 60; n += 1) {
      const day = addDays(TODAY, n);
      const first = firstToClose(r, day, derive(r, day).deadline);
      const next = nextToEnd(stagesOf(r, day).filter((x) => x.key === 'shop' || x.key === 'cancel' || x.key === 'reject'));
      expect(next?.key ?? null).toBe(first?.which ?? null);
    }
  });

  it('marks a date as the earliest it could be while an online order has not said it arrived', () => {
    const s = stagesOf({ ...base, distance: true } as Receipt);
    expect(s.filter((x) => x.key !== 'shop').every((x) => x.hedged)).toBe(true);
  });

  it('says what has ended, and what is next', () => {
    const later = addDays(TODAY, 20);
    const s = stagesOf(base, later);
    expect(s.find((x) => x.key === 'shop')?.live).toBe(false);
    expect(nextToEnd(s)?.key).toBe('presumed');
  });

  it('drops the change-of-mind stages for something being kept, and everything for something gone back', () => {
    expect(stagesOf({ ...base, distance: true, status: 'kept' } as Receipt).map((x) => x.key)).toEqual(['reject', 'presumed']);
    for (const status of ['sent', 'returned'] as const) expect(stagesOf({ ...base, status } as Receipt)).toEqual([]);
  });
});

describe('how long is left, in words', () => {
  it('counts days while it is close, then months, then years', () => {
    expect([-1, 0, 1, 18, 59].map(remainingWords)).toEqual(['Ended', 'Ends today', '1 day', '18 days', '59 days']);
    expect(remainingWords(61)).toBe('2 months');
    expect(remainingWords(400)).toBe('13 months');
    expect(remainingWords(800)).toBe('2 years');
  });

  it('never says "days left": that phrase belongs to the return window alone', () => {
    for (let n = -5; n < 900; n += 7) expect(remainingWords(n)).not.toMatch(/left/);
  });
});

describe('whose rule it is', () => {
  it('writes a shop ending in s the way the rest of the app does', () => {
    const s = protectionStages(base, TODAY, derive(base, TODAY));
    expect(s.find((x) => x.key === 'shop')?.source).toBe('Currys’ own returns window');
  });
});

describe('a date that was only the earliest it could end', () => {
  it('is never called ended once it has passed: it may still be running', () => {
    // Bought online, arrival not recorded: the legal clocks run from a day nobody has given.
    const online = { ...base, distance: true } as Receipt;
    const later = addDays(TODAY, 40);
    const s = protectionStages(online, later, derive(online, later));
    const reject = s.find((x) => x.key === 'reject')!;
    expect(reject.live).toBe(false);
    expect(mayStillRun(reject)).toBe(true);
    // With the arrival day known, the same date is certain, and ended is ended.
    const known = { ...online, arrivedOn: '2026-11-18' } as Receipt;
    const k = protectionStages(known, later, derive(known, later)).find((x) => x.key === 'reject')!;
    expect(k.live).toBe(false);
    expect(mayStillRun(k)).toBe(false);
  });
});
