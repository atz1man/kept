import { describe, expect, it } from 'vitest';
import { SAVE_LABEL, saveBlock } from '../src/lib/save-block';
import { undatedNote } from '../src/lib/share-inbox';

const today = new Date(2027, 0, 10);
const at = (iso: string) => Date.parse(iso);

describe('a waiting order with no order date', () => {
  it('says when it was stored, and that this may not be the order day', () => {
    const note = undatedNote(null, at('2027-01-01T12:00:00Z'), today);
    expect(note).toContain('put in Quids In on 1 Jan, which may not be the day you ordered');
  });
  it('prefers the day the email says it was sent, hedged the same way', () => {
    const note = undatedNote('2026-12-30', at('2027-01-01T12:00:00Z'), today);
    expect(note).toContain('sent on 30 Dec 2026, which may not be');
    expect(note).not.toContain('put in Quids In');
  });
  it('repeats no day it does not have, or that has not happened', () => {
    for (const note of [undatedNote(null, null, today), undatedNote(null, NaN, today), undatedNote(null, at('2027-03-01T12:00:00Z'), today), undatedNote('2027-03-01', null, today)]) {
      expect(note).not.toMatch(/\d/);
      expect(note).toContain('couldn’t find an order date');
    }
  });
  it('counts the stored day on the UK calendar', () => {
    expect(undatedNote(null, at('2026-07-01T23:30:00Z'), today)).toContain('2 Jul 2026');
  });
  it('blocks saving until the date is given, after the shop and total, before a wrong date', () => {
    const ready = { quotaFull: false, distance: true, needsStore: false, needsTotal: false };
    expect(saveBlock({ ...ready, needsDate: true })).toBe('date');
    expect(saveBlock({ ...ready, needsDate: true, needsTotal: true })).toBe('total');
    expect(saveBlock({ ...ready, needsDate: false })).toBeNull();
    expect(SAVE_LABEL.date).toBe('Add the purchase date to save');
  });
});
