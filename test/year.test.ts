import { describe, expect, it } from 'vitest';
import { recoveredPence } from '../src/lib/receipts';
import { yearSummary } from '../src/lib/year';
import type { Receipt } from '../src/lib/types';

const TODAY = new Date(2026, 11, 1);
const r = (over: Partial<Receipt>): Receipt => ({
  id: over.id ?? Math.random().toString(36).slice(2), store: 'Currys', item: 'Thing', cat: 'audio', amount: 10000,
  purchasedOn: '2026-11-20', windowDays: 14, policy: 'p', distance: false, status: 'active', ...over,
} as Receipt);

describe('the last twelve months, added up', () => {
  it('counts the money that came back in the period, and not before it', () => {
    const s = yearSummary([
      r({ status: 'returned', amount: 8900, returnedOn: '2026-10-02', purchasedOn: '2026-09-20' }),
      r({ status: 'returned', amount: 5000, refunded: 4000, returnedOn: '2025-12-01', purchasedOn: '2025-11-20' }),
      r({ status: 'returned', amount: 7000, returnedOn: '2025-11-30', purchasedOn: '2025-11-10' }),
    ], TODAY);
    expect(s.recovered).toBe(8900 + 4000);
    expect(s.returns).toBe(2);
  });

  it('agrees with the home screen\'s total when every return is inside the year', () => {
    const all = [
      r({ status: 'returned', amount: 8900, returnedOn: '2026-10-02' }),
      r({ status: 'returned', amount: 3000, exchanged: true, returnedOn: '2026-10-05' }),
      r({ status: 'kept' }),
    ];
    const s = yearSummary(all, TODAY);
    expect(s.recovered).toBe(recoveredPence(all));
    // A swap brought back a thing, not money: no pounds, and not a return counted.
    expect(s.returns).toBe(1);
  });

  it('counts what is still covered: a guarantee or a faulty-goods right running, on something still in hand', () => {
    const s = yearSummary([
      r({ id: 'new', amount: 20000, purchasedOn: '2026-11-20' }),
      r({ id: 'guaranteed', status: 'kept', amount: 30000, purchasedOn: '2025-06-01', warranty: { months: 24 } }),
      r({ id: 'old', status: 'kept', amount: 9900, purchasedOn: '2024-01-01' }),
      r({ id: 'gone', status: 'returned', amount: 5000, returnedOn: '2026-11-25' }),
    ], TODAY);
    expect(s.covered).toBe(2);
    expect(s.coveredValue).toBe(50000);
  });

  it('names the cover that ends soonest', () => {
    const s = yearSummary([
      r({ id: 'new', item: 'Kettle', purchasedOn: '2026-11-20' }),
      r({ id: 'guaranteed', item: 'Mixer', status: 'kept', purchasedOn: '2025-06-01', warranty: { months: 24 } }),
    ], TODAY);
    // The kettle's 30 days to reject end on 20 December, long before the mixer's guarantee.
    expect(s.nextToEnd).toMatchObject({ id: 'new', item: 'Kettle' });
    expect(s.nextToEnd?.stage.key).toBe('reject');
  });

  it('is about the samples only while they are all there is, and says so', () => {
    const samples = [r({ demo: true, status: 'returned', amount: 8900, returnedOn: '2026-11-01' }), r({ demo: true })];
    expect(yearSummary(samples, TODAY)).toMatchObject({ samples: true, recovered: 8900, covered: 1 });
    const withReal = yearSummary([...samples, r({ id: 'mine', amount: 1234 })], TODAY);
    expect(withReal).toMatchObject({ samples: false, recovered: 0, covered: 1, coveredValue: 1234 });
  });

  it('is all zeros, and not about samples, with nothing held', () => {
    expect(yearSummary([], TODAY)).toMatchObject({ recovered: 0, returns: 0, covered: 0, coveredValue: 0, nextToEnd: null, samples: false });
  });
});
