import { afterEach, describe, expect, it, vi } from 'vitest';
import { incomingFrom, JUST_SHARED_MS, openAtOnce, readWaitingText, triage, type WaitingOrder, type WaitingRead } from '../src/lib/share-inbox';
import { reducer, type AppState } from '../src/app/state';
import type { Receipt } from '../src/lib/types';

/*
 * Orders waiting to be checked: an Email automation passes on whatever matches
 * a word, so most of what this holds is what must NOT happen — an order lost,
 * one used up by saving something else, one offered as new when it is saved.
 */
const today = new Date(2026, 11, 30);
const order = (over: Partial<Extract<WaitingRead, { kind: 'order' }>> = {}): WaitingRead => ({
  kind: 'order', store: 'ASOS', amount: 3200, item: null, orderRef: null, ...over,
});
const waiting = (id: string, read: WaitingRead = order(), over: Partial<WaitingOrder> = {}): WaitingOrder => ({
  id, name: 'order.txt', mime: 'text/plain', from: 'mail', at: 1, read, ...over,
});
const receipt = (over: Partial<Receipt> = {}) => ({ id: 'r1', store: 'ASOS', ...over }) as Receipt;
const app = (over: Partial<AppState> = {}) =>
  ({ screen: 'home', sharedText: null, receipts: [], alertsSent: [], settings: {}, ...over }) as unknown as AppState;

describe('what is made of an email nobody has looked at', () => {
  it('lists an order with its shop, total and order number', () => {
    expect(readWaitingText('Thanks for your ASOS order\nOrder number: 123456789\nTotal £32.00', today)).toMatchObject({
      kind: 'order', store: 'ASOS', amount: 3200, orderRef: '123456789',
    });
  });

  it('says why something is not one', () => {
    expect(readWaitingText('Your refund is on its way\nASOS\nTotal £32.00', today)).toMatchObject({ kind: 'other', why: 'refund' });
    expect(readWaitingText('Deliveroo\nYour order\nTotal £18.50', today)).toMatchObject({ kind: 'other', why: 'not-goods' });
    expect(readWaitingText('In order to join the call, press 1', today)).toMatchObject({ kind: 'other', why: 'no-total', line: 'In order to join the call, press 1' });
  });

  it('takes a message handed over as HTML to the reader that strips it', () => {
    const base64 = Buffer.from('<html><body><p>Total £32.00</p></body></html>').toString('base64');
    const out = incomingFrom({ name: 'order.txt', mime: 'text/plain', base64 });
    expect(out && 'file' in out && out.file.type).toBe('text/html');
  });
});

describe('the list in two', () => {
  const why = (r: ReturnType<typeof triage>) => r.aside.map((a) => [a.order.id, a.why]);

  it('sets aside the same order again, saved or waiting, however its number is written', () => {
    const list = [waiting('a', order({ orderRef: 'AB-12345' })), waiting('b', order({ orderRef: 'ab12345' })), waiting('c', order({ orderRef: '99999' }))];
    const out = triage(list, [receipt({ orderRef: '99999' })]);
    expect(out.orders.map((w) => w.id)).toEqual(['a']);
    expect(why(out)).toEqual([['b', 'repeated'], ['c', 'saved']]);
  });

  it('does not match on a short number, a different shop, or no number at all', () => {
    const list = [
      waiting('a', order({ orderRef: '1234' })), waiting('b', order({ orderRef: '1234' })),
      waiting('c', order({ store: 'Boots', orderRef: '555555' })), waiting('d'), waiting('e'),
    ];
    expect(triage(list, [receipt({ orderRef: '555555' })]).aside).toEqual([]);
  });

  it('is not used up by an email without a total: the one with it still leads', () => {
    const list = [waiting('sent', order({ amount: null, orderRef: '777777' })), waiting('paid', order({ orderRef: '777777' }))];
    const out = triage(list, []);
    expect(out.orders.map((w) => w.id)).toEqual(['paid']);
    expect(why(out)).toEqual([['sent', 'no-total']]);
  });

  it('never doubts what somebody shared by hand for want of a total', () => {
    const other: WaitingRead = { kind: 'other', why: 'no-total', line: '' };
    const out = triage([waiting('hand', other, { from: 'share' }), waiting('auto', other)], []);
    expect(out.orders.map((w) => w.id)).toEqual(['hand']);
    expect(why(out)).toEqual([['auto', 'no-total']]);
  });

  it('loses nothing: every one is in one half or the other', () => {
    const reads: WaitingRead[] = [order(), { kind: 'document', what: 'PDF' }, { kind: 'unreadable' }, { kind: 'other', why: 'refund', line: '' }];
    const out = triage(reads.map((r, i) => waiting(String(i), r)), []);
    expect(out.orders.length + out.aside.length).toBe(reads.length);
  });
});

describe('which is opened on arrival', () => {
  const now = 10 * JUST_SHARED_MS;
  const none = new Set<string>();
  const e = (id: string, at: number | null = now - 1000, from: 'share' | 'mail' = 'share') => ({ id, at, from });

  it('the one just shared, and only once', () => {
    expect(openAtOnce([e('a')], none, now)).toBe('a');
    expect(openAtOnce([e('a')], new Set(['a']), now)).toBeNull();
  });

  it('never one that arrived by itself, an old one, or a pick between two', () => {
    expect(openAtOnce([e('m', now - 1000, 'mail')], none, now)).toBeNull();
    expect(openAtOnce([e('old', now - JUST_SHARED_MS)], none, now)).toBeNull();
    expect(openAtOnce([e('left', null)], none, now)).toBeNull();
    expect(openAtOnce([e('a'), e('b')], none, now)).toBeNull();
    expect(openAtOnce([e('m', now - 5, 'mail'), e('a')], none, now)).toBe('a');
  });
});

describe('a waiting order stays until it is dealt with', () => {
  const start = app({ waiting: [waiting('a'), waiting('b')] });
  const opened = reducer(start, { type: 'incoming', text: 'order a', waitingId: 'a' }, today);

  it('opened and left, it is still waiting, and Add is empty for the next thing', () => {
    const left = reducer(opened, { type: 'go', screen: 'home' }, today);
    expect(left.waiting?.map((w) => w.id)).toEqual(['a', 'b']);
    expect(left.spentWaiting ?? []).toEqual([]);
    expect(left.sharedText).toBeNull();
  });

  it('saved, it goes; the others stay', () => {
    const saved = reducer(opened, { type: 'add', receipt: receipt(), fromWaiting: true }, today);
    expect(saved.waiting?.map((w) => w.id)).toEqual(['b']);
    expect(saved.spentWaiting).toEqual(['a']);
  });

  it('the next one opens with the last one’s undo bar gone, which sat over Save', () => {
    const saved = reducer(opened, { type: 'add', receipt: receipt(), fromWaiting: true }, today);
    expect(saved.justAdded).toBe('r1');
    expect(reducer(saved, { type: 'incoming', text: 'order b', waitingId: 'b' }, today).justAdded).toBeNull();
  });

  it('something else saved from the same screen does not use it up', () => {
    const saved = reducer(opened, { type: 'add', receipt: receipt(), fromWaiting: false }, today);
    expect(saved.waiting?.map((w) => w.id)).toEqual(['a', 'b']);
    expect(saved.spentWaiting ?? []).toEqual([]);
  });

  it('is not put back by a list asked for before it was saved', () => {
    const saved = reducer(opened, { type: 'add', receipt: receipt(), fromWaiting: true }, today);
    expect(reducer(saved, { type: 'waiting', orders: [waiting('a'), waiting('b')] }, today).waiting?.map((w) => w.id)).toEqual(['b']);
  });

  it('goes with everything else on Erase everything', () => {
    const wiped = reducer(opened, { type: 'wipe' }, today);
    expect(wiped.waiting).toEqual([]);
    expect(wiped.spentWaiting).toEqual(['a', 'b']);
    expect(wiped.sharedText).toBeNull();
  });
});

describe('taking them off the phone', () => {
  afterEach(() => {
    vi.doUnmock('@capacitor/core');
    vi.doUnmock('../src/lib/mirror');
    vi.resetModules();
  });

  it('asks once for each, and again where the phone refused', async () => {
    const remove = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(undefined);
    vi.resetModules();
    vi.doMock('@capacitor/core', () => ({ registerPlugin: () => ({ remove }) }));
    vi.doMock('../src/lib/mirror', () => ({ isNative: () => true }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { removeWaiting } = await import('../src/app/share-inbox-native');
    await removeWaiting(['a']);
    await removeWaiting(['a']);
    await removeWaiting(['a', 'b']);
    expect(remove.mock.calls.map((c) => c[0].ids)).toEqual([['a'], ['a'], ['b']]);
  });
});
