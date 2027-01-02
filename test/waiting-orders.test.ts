import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectsByItself, incomingFrom, JUST_SHARED_MS, openAtOnce, readWaitingText, triage, type WaitingOrder, type WaitingRead } from '../src/lib/share-inbox';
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
    expect(why(out)).toEqual([['sent', 'repeated']]);
  });

  describe('with no total', () => {
    const sent = (over: Partial<Extract<WaitingRead, { kind: 'order' }>> = {}) => order({ amount: null, orderRef: '777777', ...over });

    it('is listed when a known shop gives an order number, read from the email itself', () => {
      const read = readWaitingText('ASOS\nYour order is on its way\nOrder number: 777777', today);
      expect(read).toMatchObject({ kind: 'order', store: 'ASOS', amount: null, orderRef: '777777' });
      expect(triage([waiting('sent', read)], []).orders.map((w) => w.id)).toEqual(['sent']);
    });

    it('is still set aside with no number, one too short to trust, or no shop', () => {
      const list = [waiting('advert', sent({ orderRef: null })), waiting('till', sent({ orderRef: '1234' })), waiting('who', sent({ store: null }))];
      expect(why(triage(list, []))).toEqual([['advert', 'no-total'], ['till', 'no-total'], ['who', 'no-total']]);
      expect(triage([waiting('ad', readWaitingText('ASOS\nOrder now: new season in', today))], []).orders).toEqual([]);
    });

    it('is not offered again once saved, and two about one order are one', () => {
      expect(why(triage([waiting('sent', sent())], [receipt({ orderRef: '777777' })]))).toEqual([['sent', 'saved']]);
      const out = triage([waiting('sent', sent()), waiting('here', sent())], []);
      expect(out.orders.map((w) => w.id)).toEqual(['sent']);
      expect(why(out)).toEqual([['here', 'repeated']]);
    });

    it('never leads over the email with the total, even shared by hand first', () => {
      const out = triage([waiting('hand', sent(), { from: 'share' }), waiting('paid', order({ orderRef: '777777' }))], []);
      expect(out.orders.map((w) => w.id)).toEqual(['paid']);
      expect(why(out)).toEqual([['hand', 'repeated']]);
    });

    it('keeps both halves in the order they arrived', () => {
      const list = [waiting('1', sent()), waiting('2', sent({ orderRef: null })), waiting('3'), waiting('4', { kind: 'unreadable' })];
      const out = triage(list, []);
      expect(out.orders.map((w) => w.id)).toEqual(['1', '3']);
      expect(out.aside.map((a) => a.order.id)).toEqual(['2', '4']);
    });

    it('a refund or a cancellation with an order number is still not one', () => {
      for (const text of ['Your refund is on its way\nASOS\nOrder number: 777777', 'Your ASOS order has been cancelled\nOrder number: 777777']) {
        expect(why(triage([waiting('r', readWaitingText(text, today))], []))).toEqual([['r', 'refund']]);
      }
    });
  });

  it('a total in euros is a total: listed, with no pounds claimed', () => {
    const read = readWaitingText('Thanks for your ASOS order\nTotal €45.00', today);
    expect(read).toMatchObject({ kind: 'order', amount: null, foreign: true });
    expect(triage([waiting('eu', read)], []).orders.map((w) => w.id)).toEqual(['eu']);
  });

  it('with the shop unknown, takes two totals to be two orders', () => {
    const list = [waiting('a', order({ orderRef: '100200' })), waiting('b', order({ store: null, amount: 9900, orderRef: '100200' })), waiting('c', order({ store: null, orderRef: '100200' }))];
    const out = triage(list, []);
    expect(out.orders.map((w) => w.id)).toEqual(['a', 'b']);
    expect(why(out)).toEqual([['c', 'repeated']]);
    expect(triage([list[1]], [receipt({ orderRef: '100200', amount: 3200 })]).aside).toEqual([]);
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

describe('whether setting up collection is offered', () => {
  const ua = (v: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`;
  it('not where Shortcuts would ask each time, which is before iOS 17', () => {
    expect(['15_8', '16_7_2'].map((v) => collectsByItself(ua(v)))).toEqual([false, false]);
    expect(['17_0', '18_6', '26_0'].map((v) => collectsByItself(ua(v)))).toEqual([true, true, true]);
  });
  it('and where the version is not given, as on an iPad, yes: the card says what it needs', () => {
    expect(collectsByItself('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)')).toBe(true);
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
    // Kept on the phone until its undo has gone, then let go of.
    expect(saved.spentWaiting ?? []).toEqual([]);
    for (const end of [{ type: 'dismiss-undo' }, { type: 'go', screen: 'add' }, { type: 'left' }] as const) {
      expect(reducer(saved, end, today).spentWaiting, end.type).toEqual(['a']);
    }
    expect(reducer(saved, { type: 'remove-waiting', ids: ['b'] }, today).spentWaiting).toEqual(['a']);
  });

  it('saved and then undone, the order is waiting again and not deleted', () => {
    const saved = reducer(opened, { type: 'add', receipt: receipt(), fromWaiting: true }, today);
    const undone = reducer(saved, { type: 'undo-add' }, today);
    expect(undone.receipts).toEqual([]);
    expect(undone.waiting?.map((w) => w.id)).toEqual(['a', 'b']);
    expect(undone.spentWaiting ?? []).toEqual([]);
    expect(reducer(undone, { type: 'go', screen: 'home' }, today).spentWaiting ?? []).toEqual([]);
  });

  it('two saved one after the other: the first is done with, the second can be undone', () => {
    const one = reducer(opened, { type: 'add', receipt: receipt(), fromWaiting: true }, today);
    const two = reducer(reducer(one, { type: 'incoming', text: 'order b', waitingId: 'b' }, today), { type: 'add', receipt: receipt({ id: 'r2' }), fromWaiting: true }, today);
    expect(two.spentWaiting).toEqual(['a']);
    expect(reducer(two, { type: 'undo-add' }, today).waiting?.map((w) => w.id)).toEqual(['b']);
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

  describe('removed by hand', () => {
    const list = app({ waiting: [waiting('a'), waiting('b'), waiting('c')] });
    const ids = (s: AppState) => s.waiting?.map((w) => w.id);
    const off = (s: AppState, ...gone: string[]) => reducer(s, { type: 'remove-waiting', ids: gone }, today);

    it('is off the list but not yet off the phone, and Undo puts it back where it was', () => {
      const gone = off(list, 'b');
      expect(ids(gone)).toEqual(['a', 'c']);
      expect(gone.spentWaiting ?? []).toEqual([]);
      const back = reducer(gone, { type: 'undo-remove-waiting' }, today);
      expect(ids(back)).toEqual(['a', 'b', 'c']);
      expect(back.justRemoved).toBeNull();
      expect(back.spentWaiting ?? []).toEqual([]);
    });

    it('several in a row are one Undo, so the first is not lost to the second', () => {
      const back = reducer(off(off(list, 'a'), 'b'), { type: 'undo-remove-waiting' }, today);
      expect(ids(back)).toEqual(['a', 'b', 'c']);
    });

    it('comes off the phone once the offer has gone: timed out, left, or replaced', () => {
      const gone = off(list, 'a', 'b');
      const ends: AppState[] = [
        reducer(gone, { type: 'dismiss-undo' }, today),
        reducer(gone, { type: 'go', screen: 'home' }, today),
        reducer(gone, { type: 'incoming', text: 'order c', waitingId: 'c' }, today),
        reducer({ ...gone, receipts: [receipt()] }, { type: 'delete', id: 'r1' }, today),
      ];
      for (const end of ends) {
        expect(end.justRemoved).toBeNull();
        expect(end.spentWaiting).toEqual(['a', 'b']);
      }
    });

    it('is not put back by the phone being asked again while Undo is on offer', () => {
      const asked = reducer(off(list, 'a'), { type: 'waiting', orders: [waiting('a'), waiting('b'), waiting('d')] }, today);
      expect(ids(asked)).toEqual(['b', 'd']);
      expect(asked.justRemoved?.map((w) => w.id)).toEqual(['a']);
    });

    it('ends the offer that was there before, as every undo does', () => {
      const gone = off({ ...list, justAdded: 'r1' } as AppState, 'a');
      expect(gone.justAdded).toBeNull();
      expect(gone.justRemoved).toHaveLength(1);
    });

    it('that the phone would not delete comes back, with how many', () => {
      const asked = reducer(off(list, 'a', 'b'), { type: 'dismiss-undo' }, today);
      const told = reducer(asked, { type: 'waiting-not-removed', ids: ['a'] }, today);
      expect(told.notRemoved).toBe(1);
      expect(told.spentWaiting).toEqual(['b']);
      expect(ids(reducer(told, { type: 'waiting', orders: [waiting('a'), waiting('c')] }, today))).toEqual(['a', 'c']);
      expect(off(told, 'c').notRemoved).toBeUndefined();
    });

    it('but one whose receipt was saved is not offered again as new', () => {
      const saved = reducer(reducer(opened, { type: 'add', receipt: receipt(), fromWaiting: true }, today), { type: 'dismiss-undo' }, today);
      expect(reducer(saved, { type: 'waiting-not-removed', ids: ['a'] }, today)).toBe(saved);
    });

    it('goes on Erase everything even with Undo still on offer', () => {
      const wiped = reducer(off(list, 'a'), { type: 'wipe' }, today);
      expect([...wiped.spentWaiting!].sort()).toEqual(['a', 'b', 'c']);
      expect(wiped.justRemoved).toBeNull();
    });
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

  const native = async (plugin: object) => {
    vi.resetModules();
    vi.doMock('@capacitor/core', () => ({ registerPlugin: () => plugin }));
    vi.doMock('../src/lib/mirror', () => ({ isNative: () => true }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    return import('../src/app/share-inbox-native');
  };

  it('hears which ones the phone kept although it answered, and asks for those again', async () => {
    const remove = vi.fn().mockResolvedValueOnce({ failed: ['b'] }).mockResolvedValue({ failed: [] });
    const { removeWaiting } = await native({ remove });
    expect(await removeWaiting(['a', 'b'])).toEqual(['b']);
    expect(await removeWaiting(['a', 'b'])).toEqual([]);
    expect(remove.mock.calls.map((c) => c[0].ids)).toEqual([['a', 'b'], ['b']]);
  });

  it('reads again one that could not be read, and not one that could', async () => {
    const base64 = Buffer.from('Thanks for your ASOS order\nTotal £32.00').toString('base64');
    const read = vi.fn().mockResolvedValueOnce({ base64: null }).mockResolvedValue({ base64 });
    const { readAllWaiting } = await native({ read });
    const entry = { id: 'a', name: 'order.txt', mime: 'text/plain', from: 'mail' as const, at: 1 };
    expect((await readAllWaiting([entry], today))[0].read.kind).toBe('unreadable');
    expect((await readAllWaiting([entry], today))[0].read.kind).toBe('order');
    await readAllWaiting([entry], today);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
