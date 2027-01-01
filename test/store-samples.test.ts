import { describe, expect, it } from 'vitest';
// @ts-expect-error - a small JS module the screenshot script reads
import { SAMPLES, pictureReceipts, uncheckedOnScreen } from '../scripts/store-samples.mjs';
import { CHECKED_ON, STORE_POLICIES } from '../src/lib/stores';

/**
 * The shops in the App Store pictures are ones whose windows were checked.
 *
 * The first set was made from the app's samples and showed Currys at 14 days
 * and Zara at 30, neither of which anyone had read off the shop's own page.
 */
const table = { STORE_POLICIES, CHECKED_ON };
const day = (n: number) => `day-${n}`;

describe('the App Store pictures', () => {
  it('show only checked shops, with the table’s own window and terms', () => {
    const receipts = pictureReceipts(table, day);
    expect(receipts).toHaveLength(5);
    for (const r of receipts) {
      expect(CHECKED_ON[r.store], r.store).toBeTruthy();
      const shop = STORE_POLICIES.find((p) => p.name === r.store)!;
      expect([r.windowDays, r.policy]).toEqual([shop.windowDays, shop.policy]);
    }
  });

  it('count a delivered order from the day it arrived, where the shop does', () => {
    const asos = pictureReceipts(table, day).find((r: { store: string }) => r.store === 'ASOS')!;
    expect(STORE_POLICIES.find((p) => p.name === 'ASOS')!.clockStart).toBe('delivery');
    expect([asos.arrivedOn, asos.windowStartsOn]).toEqual(['day-6', 'day-6']);
  });

  it('refuse a shop nobody has checked', () => {
    const { [SAMPLES[0].store]: _, ...rest } = CHECKED_ON;
    expect(() => pictureReceipts({ STORE_POLICIES, CHECKED_ON: rest }, day)).toThrow(/has not been read off its own page/);
  });

  it('notice an unchecked shop on screen, and leave checked ones alone', () => {
    const unread = { STORE_POLICIES: [{ name: 'Currys' }, { name: 'Argos' }], CHECKED_ON: { Argos: '2026-10-28' } };
    expect(uncheckedOnScreen(unread, 'Stand mixer · CURRYS · Argos')).toEqual(['Currys']);
    expect(uncheckedOnScreen(unread, 'Stand mixer · Argos')).toEqual([]);
  });
});
