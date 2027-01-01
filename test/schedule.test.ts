import { describe, expect, it } from 'vitest';
import { addDays, addMonths, toISODate } from '../src/lib/dates';
import { toPence } from '../src/lib/money';
import { FIRE_HOUR, MAX_PENDING, planAlerts } from '../src/lib/schedule';
import type { Receipt } from '../src/lib/types';

/*
 * Anchored well ahead of the real clock. `planAlerts` refuses anything already
 * past, measured against `new Date()` — which is right, and which would make a
 * fixture dated near today quietly shed rungs as the suite aged.
 */
const TODAY = new Date(new Date().getFullYear() + 1, 5, 1);
const iso = (d: Date) => toISODate(d);

function receipt(over: Partial<Receipt> = {}): Receipt {
  return {
    id: 'r1', store: 'Currys', item: 'Headphones', cat: 'audio',
    amount: toPence(89), purchasedOn: iso(TODAY), windowDays: 30,
    policy: 'p', distance: false, status: 'active',
    ...over,
  };
}

const keys = (list: { key: string }[]) => list.map((p) => p.key);
const plan = (receipts: Receipt[], urgentDays = 7, sent: string[] = []) =>
  planAlerts(receipts, TODAY, urgentDays, new Set(sent));

describe('what gets lodged with the system', () => {
  it('raises each rung once, at nine in the morning', () => {
    const out = plan([receipt()]);
    expect(keys(out)).toEqual(['r1:week', 'r1:soon', 'r1:today', 'r1:closed']);
    for (const p of out) expect(p.at.getHours()).toBe(FIRE_HOUR);
  });

  it('orders them soonest first', () => {
    const out = plan([receipt()]);
    const times = out.map((p) => p.at.getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('says "closed" the morning AFTER the deadline, never on the day', () => {
    // The one rule this app cannot break: a live right reported as expired.
    const out = plan([receipt()]);
    const deadline = addDays(TODAY, 30);
    const closed = out.find((p) => p.rung === 'closed')!;
    expect(toISODate(closed.at)).toBe(toISODate(addDays(deadline, 1)));
  });

  it('never schedules anything already past', () => {
    // From the real clock, not TODAY: TODAY is next June, so 400 days before
    // it is still ahead every January to April, and this failed each New Year.
    const old = receipt({ purchasedOn: iso(addDays(new Date(), -400)), windowDays: 14 });
    expect(plan([old])).toEqual([]);
  });

  it('says nothing about a receipt already returned', () => {
    expect(plan([receipt({ status: 'returned' })])).toEqual([]);
  });

  it('says nothing about the demo set', () => {
    /*
     * The same rule dueAlerts states, enforced again because this is a SECOND,
     * independent path to a lock screen. A rule enforced in one of two paths
     * is not a rule — and this path is the worse one to get wrong, because it
     * fires when the app is closed and nothing on screen explains it.
     */
    expect(plan([receipt({ demo: true })])).toEqual([]);
  });

  it('stays silent about a rung already delivered on screen', () => {
    const out = plan([receipt()], 7, ['r1:week', 'r1:soon']);
    expect(keys(out)).toEqual(['r1:today', 'r1:closed']);
  });

  it('uses the same words as the alert the app shows itself', () => {
    // Not a parameter, not a copy: one exported function feeds both paths.
    // A shop whose 30 days were read off its own page, so the copy is the
    // checked one; an unchecked window is worded as a guess (alerts.test.ts).
    const today = plan([receipt({ store: 'Tesco' })]).find((p) => p.rung === 'today')!;
    expect(today.title).toBe('Today is the last day');
    expect(today.body).toContain('£89.00');
  });

  it('states the shop’s fourteen days to refund only where the regulations give them', () => {
    // Came 19 days before it went back, under the shop's own window: outside
    // the cancellation period, so reg. 34 does not apply and is not stated.
    // Six days after it came, it does.
    const went = (afterArrival: number) => receipt({
      store: 'ASOS', distance: true, purchasedOn: iso(addDays(TODAY, -afterArrival - 2)), arrivedOn: iso(addDays(TODAY, -afterArrival)),
      status: 'sent', sentOn: iso(TODAY),
    });
    const refund = (r: Receipt) => plan([r]).find((p) => p.rung === 'refund')!.body;
    expect(refund(went(19))).not.toMatch(/days from getting it back/);
    expect(refund(went(6))).toMatch(/For an online order, the shop must refund you within 14 days from getting it back, or from your proof of postage if that came first\./);
  });
});

describe('when an alert is lodged for, and what it says', () => {
  it('fires at nine on the dot, not at nine-ish', () => {
    /*
     * `setHours(FIRE_HOUR, 0, 0, 0)` — the three zeros were untested, so an
     * alert could have been lodged for 09:01 or 09:00:01 and nothing noticed.
     * Nine is a choice about waking somebody up; a minute past nine is nobody's
     * choice at all.
     */
    for (const a of plan([receipt()])) {
      expect([a.at.getHours(), a.at.getMinutes(), a.at.getSeconds(), a.at.getMilliseconds()])
        .toEqual([FIRE_HOUR, 0, 0, 0]);
    }
    expect(FIRE_HOUR).toBe(9);
  });

  it('counts the days left from the day it will FIRE, not from today', () => {
    /*
     * The number in the words. `Math.round((deadline - when) / a day)` is
     * computed against the fire date, because an alert lodged today for a
     * fortnight's time has to say what will be true then, not what is true now.
     * Nothing asserted it: rounding could become truncation, or the subtraction
     * an addition, and every existing test still passed.
     */
    const bodies = Object.fromEntries(plan([receipt()]).map((a) => [a.rung, a.body]));
    expect(bodies.week).toContain('7 days left');
    expect(bodies.soon).toContain('3 days left');
  });

  it('still says seven when the week it counts crosses the clocks going forward', () => {
    /*
     * The same rounding as `daysBetween`, in the notification's own words.
     * One of the days between the fire date and the deadline is 23 hours long
     * across a spring transition, so a truncating divide reads that week as six
     * days — a lock screen saying "6 days left" on the morning it means seven.
     *
     * The fixture above sits in June, where every day is 24 hours and rounding
     * and truncation agree. The second Sunday in March is the US spring-forward,
     * and the suite runs in that zone precisely so this is reachable. Next
     * year's, not a fixed one: nothing past is scheduled, so a fixed year
     * stopped working once its March had gone.
     */
    const year = new Date().getFullYear() + 1;
    const eighth = new Date(year, 2, 8);
    const forward = addDays(eighth, (7 - eighth.getDay()) % 7);
    const dayBefore = addDays(forward, -1);
    // The crossing is real: that Sunday is 23 hours long.
    expect(addDays(forward, 1).getTime() - forward.getTime()).toBe(23 * 3_600_000);
    const spanning = receipt({ purchasedOn: iso(addDays(dayBefore, 7 - 30)), windowDays: 30 });
    const week = planAlerts([spanning], new Date(year, 2, 1), 7, new Set()).find((a) => a.rung === 'week');
    expect(week!.at.toDateString()).toBe(dayBefore.toDateString());
    expect(week!.body).toContain('7 days left');
  });
});

describe('the two boundaries iOS and the settings slider impose', () => {
  /*
   * The slider offers 2 to 21 days. The `soon` rung is fixed at 3.
   *
   * At 3 they land on the same morning: two notifications, one instant, one
   * receipt. At 2 the gentle one lands AFTER the urgent one — "5 days left"
   * arriving the morning after "go now or lose it". Both settings are inside
   * the range the screen offers, so neither is hypothetical.
   */
  it.each([[2], [3]])('drops the soft rung when urgentDays is %i, where it would collide or invert', (days) => {
    const out = plan([receipt()], days);
    expect(keys(out)).toEqual(['r1:soon', 'r1:today', 'r1:closed']);
  });

  it('keeps it at 4, the first value where it is genuinely earlier', () => {
    const out = plan([receipt()], 4);
    expect(keys(out)).toContain('r1:week');
    const week = out.find((p) => p.rung === 'week')!;
    const soon = out.find((p) => p.rung === 'soon')!;
    expect(week.at.getTime()).toBeLessThan(soon.at.getTime());
  });

  it('is capped at 64, because that is the number iOS keeps', () => {
    /*
     * A LITERAL, unlike the other caps in this codebase. MAX_UPDATES is our
     * judgement and no test pins it; this one is Apple's, and exceeding it does
     * not degrade gracefully — iOS keeps 64 pending local notifications per app
     * and silently drops the rest, without saying which. Every assertion here
     * reads the constant on both sides, so raising it to 65 changed nothing and
     * the feature would simply stop working on a device none of this runs on.
     */
    expect(MAX_PENDING).toBe(64);
  });

  it('never hands iOS more than it will keep', () => {
    // 30 receipts x 4 rungs = 120, against a limit of 64. Over the limit iOS
    // drops the excess itself, without saying which.
    const many = Array.from({ length: 30 }, (_, i) => receipt({ id: `r${i}`, windowDays: 30 + i }));
    const out = plan(many);
    expect(out.length).toBe(MAX_PENDING);
  });

  it('keeps the SOONEST when it has to cut, not whichever came first', () => {
    /*
     * The cut has to follow the sort. Cutting an unsorted list would drop
     * alerts at random, and the one dropped would as likely as not be
     * tomorrow's — the single alert the whole feature exists for.
     */
    const many = Array.from({ length: 30 }, (_, i) => receipt({ id: `r${i}`, windowDays: 400 - i * 10 }));
    const out = plan(many);
    const times = out.map((p) => p.at.getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    // r29 has the shortest window, so its rungs are the earliest of all.
    expect(keys(out).some((k) => k.startsWith('r29:'))).toBe(true);
  });
});

describe('a kept receipt, on iOS', () => {
  it('has no return reminder lodged with the system — only the right to reject it if faulty', () => {
    const r = receipt();
    expect(planAlerts([r], TODAY, 7, new Set()).length).toBeGreaterThan(0);
    expect(planAlerts([{ ...r, status: 'kept', keptOn: iso(TODAY) }], TODAY, 7, new Set()).map((a) => a.rung)).toEqual(['reject']);
  });
});

describe('a guarantee, lodged a month ahead', () => {
  // Bought today, 30-day window, 12-month guarantee.
  const covered = (over: Partial<Receipt> = {}) => receipt({ warranty: { months: 12 }, ...over });
  const ends = addMonths(TODAY, 12);

  it('is lodged for 9am a month before the cover ends, after the return ladder', () => {
    const out = plan([covered()]);
    expect(keys(out)).toEqual(['r1:week', 'r1:soon', 'r1:today', 'r1:closed', 'r1:warranty']);
    const w = out.find((p) => p.rung === 'warranty')!;
    expect(iso(w.at)).toBe(iso(addDays(ends, -30)));
    expect(w.at.getHours()).toBe(FIRE_HOUR);
    expect(w.body).toMatch(/30 days from now/);
  });

  it('is lodged for a kept receipt, and not for a returned one or a sample', () => {
    expect(keys(plan([covered({ status: 'kept', keptOn: iso(TODAY) })]))).toEqual(['r1:reject', 'r1:warranty']);
    expect(plan([covered({ status: 'returned', returnedOn: iso(TODAY) })])).toEqual([]);
    expect(plan([covered({ demo: true })])).toEqual([]);
  });

  it('is not lodged again once shown, nor once the cover has ended', () => {
    expect(keys(plan([covered()], 7, ['r1:warranty']))).not.toContain('r1:warranty');
    // Cover that ended yesterday by the REAL clock — `planAlerts` measures
    // "past" against the clock, not the fixture's TODAY. Nothing left to do.
    const ended = covered({ status: 'kept', keptOn: iso(TODAY), purchasedOn: iso(addDays(addMonths(new Date(), -12), -1)) });
    expect(keys(plan([ended]))).not.toContain('r1:warranty');
  });

  it('is lodged for the next 9am when its notice morning has gone but the cover has not', () => {
    /*
     * This used to assert the opposite — "nor for a morning already past" —
     * and so pinned the defect: a guarantee added with a fortnight to run was
     * raised on the web the morning the app opened and never lodged with iOS,
     * which is the only path to a lock screen there. schedule-late.test.ts
     * holds the boundaries against a pinned clock.
     */
    const now = new Date();
    const late = covered({ status: 'kept', keptOn: iso(TODAY), purchasedOn: iso(addDays(addMonths(now, -12), 14)) });
    const w = plan([late]).find((p) => p.rung === 'warranty')!;
    expect(w.at.getTime()).toBeGreaterThan(now.getTime());
    expect(w.at.getTime() - now.getTime()).toBeLessThanOrEqual(86_400_000);
    expect(w.at.getHours()).toBe(FIRE_HOUR);
    // Counted from the morning it fires: today's 9am says 14, tomorrow's 13.
    expect(w.body).toMatch(w.at.getDate() === now.getDate() ? /14 days from now/ : /13 days from now/);
  });
});

describe('the refund, chased from the lock screen', () => {
  it('is lodged for 9am a fortnight after it went back, and nothing about the window', () => {
    const out = plan([receipt({ status: 'sent', sentOn: iso(TODAY) })]);
    expect(keys(out)).toEqual(['r1:refund']);
    expect(iso(out[0].at)).toBe(iso(addDays(TODAY, 14)));
    expect(out[0].at.getHours()).toBe(FIRE_HOUR);
  });

  it('is not lodged once asked, nor for a sample', () => {
    expect(plan([receipt({ status: 'sent', sentOn: iso(TODAY) })], 7, ['r1:refund'])).toEqual([]);
    expect(plan([receipt({ status: 'sent', sentOn: iso(TODAY), demo: true })])).toEqual([]);
  });
});
