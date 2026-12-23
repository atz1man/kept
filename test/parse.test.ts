import { describe, expect, it } from 'vitest';
import { addDays, toISODate } from '../src/lib/dates';
import { money } from '../src/lib/money';
import { compiledAliasPatterns, parseReceiptText, UNKNOWN_STORE_WINDOW_DAYS } from '../src/lib/parse';
import { fromScan } from '../src/lib/receipt-scan';

const TODAY = new Date(2026, 7, 28); // Friday 28 August 2026

function parse(text: string) {
  const out = parseReceiptText(text, TODAY);
  if (!out.ok) throw new Error(`expected a parse, got ${out.reason}`);
  return out.value;
}

describe('rejections', () => {
  it('rejects an empty paste', () => {
    expect(parseReceiptText('   ', TODAY)).toEqual({ ok: false, reason: 'empty' });
  });

  it('rejects a paste with neither a known shop nor a price', () => {
    expect(parseReceiptText('thanks for your order, see you soon', TODAY)).toEqual({ ok: false, reason: 'nothing-found' });
  });

  it('accepts a price with no recognised shop', () => {
    const p = parse('Your order from Some Corner Shop · Total £42.00');
    expect(p.store).toBeNull();
    expect(money(p.amount!)).toBe('£42.00');
    expect(p.windowDays).toBe(UNKNOWN_STORE_WINDOW_DAYS);
  });
});

describe('store matching', () => {
  it('finds the retailer and its verified window', () => {
    const p = parse('Your IKEA order is on its way. Total £199.00');
    expect(p.store).toBe('IKEA');
    expect(p.windowDays).toBe(365);
  });

  it('is case-insensitive', () => {
    expect(parse('currys order total £89').store).toBe('Currys');
  });

  it('prefers the longer alias when two could match', () => {
    // "next" appears inside the sentence too; "john lewis" is the real shop.
    const p = parse('Your John Lewis order — next delivery slot confirmed. Total £120.00');
    expect(p.store).toBe('John Lewis');
  });

  it('carries the retailer gotcha through', () => {
    expect(parse('Zara order dispatched · £34.99').policy?.gotcha).toMatch(/dispatch/i);
  });
});

describe('amount', () => {
  it('takes the labelled total over the line items', () => {
    const p = parse(`ASOS order
      Ribbed vest £12.00
      Cargo trousers £38.00
      Delivery £3.95
      Order total £53.95`);
    expect(money(p.amount!)).toBe('£53.95');
  });

  it('falls back to the largest figure when nothing is labelled', () => {
    const p = parse('Currys · £12.00 · £89.00 · £4.99');
    expect(money(p.amount!)).toBe('£89.00');
  });

  it('reads thousands separators', () => {
    expect(money(parse('Apple order total £1,299.00').amount!)).toBe('£1,299.00');
  });

  it('reads a whole-pound amount with no decimals', () => {
    expect(money(parse('Argos total £64').amount!)).toBe('£64.00');
  });
});

describe('purchase date', () => {
  it('reads "25 Aug" as this year when that is in the past', () => {
    expect(parse('Apple order · Total £129.00 · 25 Aug').purchasedOn).toBe('2026-08-25');
  });

  it('reads a bare month-day still ahead of us as last year', () => {
    // An order confirmation describes a purchase that already happened;
    // reading "5 Dec" as this coming December would invent a future receipt.
    expect(parse('Boots order · £24.98 · 5 Dec').purchasedOn).toBe('2025-12-05');
  });

  it('reads day-first slashes, as the UK writes them', () => {
    expect(parse('Argos · £64.99 · 05/08/2026').purchasedOn).toBe('2026-08-05');
  });

  /*
   * Month first, which nothing here had ever asked for.
   *
   * Found by deleting the whole `push` in the month-first loop and watching
   * every test pass. The format is implemented and explained in a comment, and
   * only that loop handles it — the day-first pattern needs digits before
   * letters, so "Aug 25" matches nothing else. Remove it and the paste yields
   * no date at all, which does not fail loudly: the parser falls back to today
   * and flags the date as assumed, so an order placed three weeks ago is
   * quietly filed as bought this afternoon, with three weeks of the window
   * given back. A US-formatted confirmation from a UK-facing retailer is the
   * ordinary way in.
   */
  it('reads a month-first date with a year', () => {
    expect(parse('Apple order · Total £129.00 · Aug 25, 2026').purchasedOn).toBe('2026-08-25');
  });

  it('reads a month-first date written out, with no year', () => {
    expect(parse('Apple order · Total £129.00 · August 25').purchasedOn).toBe('2026-08-25');
  });

  it('says it read a month-first date rather than assuming today', () => {
    // The half that discriminates. Without the month-first loop the date is
    // today either way on a receipt bought today; `dateFound` is what tells
    // the person whether the app read the email or gave up on it.
    expect(parse('Apple order · Total £129.00 · Aug 25, 2026').dateFound).toBe(true);
  });

  it('reads an explicit year', () => {
    expect(parse('IKEA · £199.00 · 14 February 2026').purchasedOn).toBe('2026-02-14');
  });

  it('reads an ISO date', () => {
    expect(parse('Uniqlo · £39.90 · 2026-07-02').purchasedOn).toBe('2026-07-02');
  });

  it('ignores a delivery date in the future and keeps the order date', () => {
    const p = parse('Currys order placed 20 Aug · £89.00 · arriving 2 Sep');
    expect(p.purchasedOn).toBe('2026-08-20');
  });

  it('falls back to today and says so when no date is readable', () => {
    const p = parse('Boots order confirmation. Total £24.98');
    expect(p.purchasedOn).toBe(toISODate(TODAY));
    expect(p.dateFound).toBe(false);
  });

  it('takes the most recent past date when several appear and none is announced', () => {
    const p = parse('Apple · £129.00 · 10 Aug, then 12 Aug');
    expect(p.purchasedOn).toBe('2026-08-12');
  });
});

describe('which of an order email’s several dates is the purchase', () => {
  /*
   * An order confirmation carries the order date, an estimated delivery, a
   * dispatch note and a return-by, and only one of them starts the clock this
   * app exists to count. "The most recent past date" read the WRONG one on a
   * perfectly ordinary Currys email — six days late, so the app promised days
   * the shop would not honour, on the single number it has to get right.
   */
  it('prefers a labelled order date over a later estimated delivery', () => {
    const p = parse(`Order date: 18 Aug 2026
      Currys · JBL headphones £89.00
      Order total £92.99
      Estimated delivery: 24 Aug 2026`);
    expect(p.purchasedOn).toBe('2026-08-18');
  });

  it('prefers a labelled order date over a later date with no cue at all', () => {
    /*
     * This is the case the LABEL rule exists for, and the only kind that
     * proves it: deprioritising delivery and dispatch wording is a blocklist,
     * so it can only ever catch phrasings someone thought of. A promotional
     * footer is not one of them, and it is on half the order emails ever sent.
     * Without the label this reads 26 Aug and starts the clock eight days late.
     */
    const p = parse(`Order date: 18 Aug 2026
      Currys · JBL headphones £89.00
      Order total £92.99
      20% off your next one — offer ends 26 Aug 2026`);
    expect(p.purchasedOn).toBe('2026-08-18');
  });

  it.each([
    ['Order date: 18 Aug 2026'],
    ['Ordered on 18 Aug 2026'],
    ['Order placed on 18 Aug 2026'],
    ['Date of order — 18 Aug 2026'],
    ['Purchase date 18 Aug 2026'],
    ['Purchased on 18 Aug 2026'],
  ])('reads the order date from "%s"', (line) => {
    expect(parse(`Currys £89.00\n${line}\nDelivered 24 Aug 2026`).purchasedOn).toBe('2026-08-18');
  });

  it('is not fooled by a return-by date that sits beside the word "order"', () => {
    // The near-miss that rules out matching the bare word: a return deadline
    // read as the purchase date would move the real deadline weeks out.
    const p = parse('Currys £89.00 · bought 18 Aug 2026 · return your order by 26 Aug 2026');
    expect(p.purchasedOn).toBe('2026-08-18');
  });

  it('takes the order over a dispatch date, with neither labelled', () => {
    const p = parse('Apple · £129.00 · 10 Aug, dispatched 12 Aug');
    expect(p.purchasedOn).toBe('2026-08-10');
  });

  it('still uses a delivery date rather than assuming today, when it is all there is', () => {
    // Preference, not a filter. Assuming today would be further from the truth
    // and in the same direction — later than the purchase.
    const p = parse('Currys £89.00 · delivered 24 Aug 2026');
    expect(p.purchasedOn).toBe('2026-08-24');
    expect(p.dateFound).toBe(true);
  });

  it('ignores a labelled order date that is in the future', () => {
    // A purchase that has already happened cannot be dated next month; the
    // label does not make a future date credible.
    const p = parse('Currys £89.00 · 20 Aug 2026 · Order date: 20 Sep 2026');
    expect(p.purchasedOn).toBe('2026-08-20');
  });
});

describe('a whole realistic email', () => {
  it('lands the store, total, date and window together', () => {
    const p = parse(`From: Zara <no-reply@zara.com>
      Subject: Your order has been dispatched

      Hi — your order placed on 15 Aug 2026 is on its way.

      Wool-blend overcoat   £34.99
      Delivery              £0.00
      Total                 £34.99`);
    expect(p.store).toBe('Zara');
    expect(money(p.amount!)).toBe('£34.99');
    expect(p.purchasedOn).toBe('2026-08-15');
    expect(p.windowDays).toBe(30);
    expect(toISODate(addDays(new Date(2026, 7, 15), p.windowDays))).toBe('2026-09-14');
  });
});

describe('the day it arrived — read, never guessed', () => {
  it('reads a labelled delivery date', () => {
    const p = parse('John Lewis · Order placed 24 August 2026 · Total £329.00 · Delivered 27 August 2026');
    expect(p.purchasedOn).toBe('2026-08-24');
    expect(p.arrivedOn).toBe('2026-08-27');
  });

  it.each([
    ['delivered on', 'Currys order 10 Aug 2026 · £89.00 · Delivered on 13 Aug 2026'],
    ['arrived', 'Currys order 10 Aug 2026 · £89.00 · Arrived 13 Aug 2026'],
    ['delivery date', 'Currys order 10 Aug 2026 · £89.00 · Delivery date: 13 Aug 2026'],
  ])('recognises "%s"', (_label, text) => {
    expect(parse(text).arrivedOn).toBe('2026-08-13');
  });

  it('reads the day a click-and-collect order was collected as the day it arrived', () => {
    expect(parse('Argos order 10 Aug 2026 · £30.00 · Collected 13 Aug 2026').arrivedOn).toBe('2026-08-13');
    expect(parse('Argos order 10 Aug 2026 · £30.00 · Picked up on 13 Aug 2026').arrivedOn).toBe('2026-08-13');
    // Ready is not collected, and neither is a deadline to collect by.
    expect(parse('Argos order 10 Aug 2026 · £30.00 · Ready to collect from 12 Aug 2026').arrivedOn).toBeNull();
    expect(parse('Argos order 10 Aug 2026 · £30.00 · Can be collected from 12 Aug 2026').arrivedOn).toBeNull();
    expect(parse('Argos order 10 Aug 2026 · £30.00 · Must be collected by 14 Aug 2026').arrivedOn).toBeNull();
  });

  it('says nothing when the paste says nothing', () => {
    expect(parse('Argos · Total £64.99 · 12 Aug 2026').arrivedOn).toBeNull();
  });

  it('never takes an unlabelled date for a delivery', () => {
    // Two dates, neither introduced as an arrival. Guessing here would put a
    // fact in a field the app then treats as one.
    expect(parse('Boots · 5 Aug 2026 · Total £24.98 · see 20 Aug 2026').arrivedOn).toBeNull();
  });

  it('refuses an estimate that has since become the past', () => {
    // "Estimated delivery" is not a day anything landed. Most are in the
    // future and excluded anyway; this is the email read a fortnight late.
    expect(parse('Currys order 5 Aug 2026 · £89.00 · Estimated delivery 12 Aug 2026').arrivedOn).toBeNull();
    expect(parse('Currys order 5 Aug 2026 · £89.00 · Expected delivery 12 Aug 2026').arrivedOn).toBeNull();
  });

  it('refuses a delivery date that has not happened yet', () => {
    expect(parse('Currys order 20 Aug 2026 · £89.00 · Delivered 20 Sept 2026').arrivedOn).toBeNull();
  });

  it('refuses a delivery before the purchase it is attached to', () => {
    // The app rejects that pair when it is typed by hand; it must not put it
    // there itself.
    expect(parse('Currys order placed 20 Aug 2026 · £89.00 · Delivered 12 Aug 2026').arrivedOn).toBeNull();
  });

  it('takes the later of two deliveries, which is the clock that counts', () => {
    const p = parse('ASOS order placed 1 Aug 2026 · £40.00 · Delivered 5 Aug 2026 · redelivered 9 Aug 2026');
    expect(p.arrivedOn).toBe('2026-08-09');
  });

  it('leaves the purchase date alone', () => {
    // The delivery label demotes a date for pickDate and promotes it here:
    // the two must not fight over the same one.
    const p = parse('Zara · order placed 15 Aug 2026 · £34.99 · Delivered 18 Aug 2026');
    expect(p.purchasedOn).toBe('2026-08-15');
    expect(p.arrivedOn).toBe('2026-08-18');
  });
});

describe('the day it was dispatched — a third clock, kept apart', () => {
  it('takes a dispatch date of today, which is when most of these emails arrive', () => {
    /*
     * `daysBetween(today, hit.date) <= 0` — already happened, today included.
     * Every case here used a date safely in the past, so tightening it to
     * `< 0` threw away the commonest one of all: the dispatch email that
     * arrives the day the parcel leaves.
     *
     * Not cosmetic. `dispatchedOn` becomes `windowStartsOn`, and the shops
     * that count from dispatch — Zara among them — have their whole deadline
     * moved by it. Losing it falls back to the order date and shortens the
     * window the app counts down, silently.
     */
    const p = parse('Zara · Order placed 13 Aug 2026 · £34.99 · Dispatched 28 Aug 2026');
    expect(p.dispatchedOn).toBe('2026-08-28');
  });

  it('refuses a dispatch date still in the future, which is a promise', () => {
    // The other side of the same comparison. "Dispatching by Friday" is not an
    // event, and the field is null rather than a date it has not happened on.
    const p = parse('Zara · Order placed 13 Aug 2026 · £34.99 · Dispatched 30 Aug 2026');
    expect(p.dispatchedOn).toBeNull();
  });

  it('reads a labelled dispatch date', () => {
    const p = parse('Zara · Order placed 13 Aug 2026 · £34.99 · Dispatched 15 Aug 2026');
    expect(p.purchasedOn).toBe('2026-08-13');
    expect(p.dispatchedOn).toBe('2026-08-15');
  });

  it.each([
    ['dispatched on', 'Zara order 13 Aug 2026 · £34.99 · Dispatched on 15 Aug 2026'],
    ['despatched', 'Zara order 13 Aug 2026 · £34.99 · Despatched 15 Aug 2026'],
    ['shipped', 'Zara order 13 Aug 2026 · £34.99 · Shipped 15 Aug 2026'],
    ['left our warehouse', 'Zara order 13 Aug 2026 · £34.99 · Left our warehouse 15 Aug 2026'],
  ])('recognises "%s"', (_label, text) => {
    expect(parse(text).dispatchedOn).toBe('2026-08-15');
  });

  it('says nothing when the paste says nothing', () => {
    expect(parse('Zara · Total £34.99 · 13 Aug 2026').dispatchedOn).toBeNull();
  });

  it('refuses a promise of dispatch rather than a dispatch', () => {
    expect(parse('Zara order 5 Aug 2026 · £34.99 · Estimated dispatch 12 Aug 2026').dispatchedOn).toBeNull();
  });

  it('refuses one that has not happened yet', () => {
    expect(parse('Zara order 20 Aug 2026 · £34.99 · Dispatched 20 Sept 2026').dispatchedOn).toBeNull();
  });

  it('refuses one before the order it belongs to', () => {
    expect(parse('Zara order placed 20 Aug 2026 · £34.99 · Dispatched 12 Aug 2026').dispatchedOn).toBeNull();
  });

  it('takes the EARLIEST of two, where an arrival takes the latest', () => {
    // A second dispatch is a second parcel or a replacement; the clock the
    // shop is running started when the first one left.
    const p = parse('Zara order 1 Aug 2026 · £34.99 · Dispatched 5 Aug 2026 · dispatched again 9 Aug 2026');
    expect(p.dispatchedOn).toBe('2026-08-05');
  });

  it('keeps the three dates apart', () => {
    // Order, dispatch, delivery: three clocks, three sources, and conflating
    // any two of them is how the app came to state one when it meant another.
    const p = parse('Zara · Order placed 13 Aug 2026 · £34.99 · Dispatched 15 Aug 2026 · Delivered 18 Aug 2026');
    expect(p.purchasedOn).toBe('2026-08-13');
    expect(p.dispatchedOn).toBe('2026-08-15');
    expect(p.arrivedOn).toBe('2026-08-18');
  });
});

describe('date boundaries nothing pinned', () => {
  /*
   * Both found by mutation, and both would have been silent.
   *
   * `d > 31` flipped to `d >= 31` rejects the thirty-first of any month — one
   * purchase date in thirty-one — and every test still passed, because none
   * used one. The real-date check below it (`dt.getDate() === d`) is what
   * catches a 31 April; the first gate is only meant to be cheap.
   *
   * `daysBetween(today, hit.date) <= 0` flipped to `< 0` drops a date equal to
   * today, which is the commonest purchase there is: something bought this
   * morning, added this afternoon.
   */
  it('reads a purchase made on the thirty-first', () => {
    const r = parse('Currys · Order placed 31 July 2026 · Kettle · Total £29.00');
    expect(r.purchasedOn).toBe('2026-07-31');
  });

  it('reads a purchase made on a thirty-first written in numbers', () => {
    const r = parse('Currys · Order placed 31/07/2026 · Kettle · Total £29.00');
    expect(r.purchasedOn).toBe('2026-07-31');
  });

  it('reads a purchase made today, rather than falling back to today', () => {
    // The assertion that discriminates is `dateFound`, not the date. When no
    // date is read the parser uses today anyway — so a receipt bought today
    // gets the right answer either way, and the difference is only whether the
    // app READ it or guessed it. The screen says which, so the flag is the
    // user-visible half and the one worth pinning.
    const r = parse(`Currys · Order placed ${toISODate(TODAY).split('-').reverse().join('/')} · Kettle · Total £29.00`);
    expect(r.purchasedOn).toBe(toISODate(TODAY));
    expect(r.dateFound).toBe(true);
  });
});

describe('the dates themselves, which are facts rather than heuristics', () => {
  /*
   * Most of parse.ts is judgement — how far a date may sit from its label, how
   * far back to look for a disqualifying phrase — and those constants want a
   * real corpus rather than a reflex test each. I deferred the whole file on
   * that basis, and that was too broad a brush.
   *
   * The month table is not a judgement. "Mar" is the third month, and mutating
   * that entry to 3 makes every March purchase parse as April — a deadline a
   * month out, from a paste that looked right. Eight mutations of that table
   * survived the suite, together with the day-first reading and the two-digit
   * year, and none of them needs a corpus to state: they need the calendar.
   *
   * (The range check beside them is a documented equivalent — the round-trip
   * that follows rejects everything it would have, which the source says.)
   */
  const on = (when: string) => parse(`Currys · Order placed ${when} · £20.00`).purchasedOn;

  it.each([
    ['Jan', '01'], ['Feb', '02'], ['Mar', '03'], ['Apr', '04'],
    ['May', '05'], ['Jun', '06'], ['Jul', '07'], ['Aug', '08'],
    ['Sep', '09'], ['Oct', '10'], ['Nov', '11'], ['Dec', '12'],
  ])('reads %s as month %s', (name, mm) => {
    expect(on(`15 ${name} 2025`)).toBe(`2025-${mm}-15`);
  });

  it.each([
    ['the full name', '15 March 2025', '2025-03-15'],
    ['an ordinal', '15th Feb 2025', '2025-02-15'],
    ['the last day of a month', '31 Dec 2025', '2025-12-31'],
  ])('reads %s', (_label, text, expected) => {
    expect(on(text)).toBe(expected);
  });

  it('reads a slashed date DAY first, because this is a UK app', () => {
    // 05/08 is the fifth of August and never the eighth of May. Swap the two
    // group indices and every slashed date in the app moves by months.
    expect(on('05/08/2026')).toBe('2026-08-05');
    expect(on('11/12/2025')).toBe('2025-12-11');
  });

  it('reads a two-digit year as this century', () => {
    expect(on('05/08/26')).toBe('2026-08-05');
    expect(on('05/08/26')).toBe(on('05/08/2026'));
  });

  it('reads an ISO date as itself', () => {
    expect(on('2026-08-05')).toBe('2026-08-05');
  });

  it.each([
    ['a month that has not come round yet is LAST year', '25 Dec', '2025-12-25'],
    ['a month already past is this year', '1 Jan', '2026-01-01'],
    ['today itself is this year, not last', '28 Aug', '2026-08-28'],
    ['and so is yesterday', '27 Aug', '2026-08-27'],
  ])('with no year written down, %s', (_label, when, expected) => {
    /*
     * The comment on `resolveYear` says what is at stake: a bare "25 Dec"
     * pasted in August, read as this coming December, starts a return clock on
     * a date that has not arrived and reports a window months too generous.
     *
     * Both edges of that decision survived the suite. `> 0` loosened to `>= 0`
     * throws TODAY back a year, and the `- 1` flipped to `+ 1` sends an
     * undated future month forward instead of back. Neither needs a corpus to
     * state — it is the calendar and the clock.
     */
    expect(on(when)).toBe(expected);
  });

  it('reads a two-digit year beside a month name as this century', () => {
    expect(on('5 Aug 26')).toBe('2026-08-05');
    expect(on('5 Aug 26')).toBe(on('5 Aug 2026'));
  });

  it('refuses a day that does not exist in its month', () => {
    /*
     * The round trip: `new Date(2026, 1, 31)` rolls into 3 March, so the date
     * is discarded rather than silently moved. A deadline computed from a day
     * that never happened is worse than no date at all.
     */
    const out = parseReceiptText('Currys · Order placed 31 Feb 2026 · £20.00', TODAY);
    expect(out.ok ? out.value.purchasedOn : null).not.toBe('2026-03-03');
  });
});

describe('a promised delivery is not a delivery', () => {
  /*
   * Both statutory clocks run from the day the parcel landed, and `arrivedOn`
   * is the one field the app treats as fact rather than hedging — it is the
   * difference between "at least until 27 September" and "27 September". So
   * reading a PROMISE as an event starts both clocks before the parcel
   * existed, which makes a live right look expired: the expensive direction.
   *
   * The guard existed and looked only at the text BEFORE the label, so it
   * caught the one word order it was written for. Measured before the fix, on
   * an order dated 1 September read on 20 September: "Estimated delivery 3
   * September" was correctly refused, while "Delivery expected", "Delivery
   * due" and "Delivered by" all became an arrival of the 3rd, and "Dispatch
   * scheduled" a dispatch of it — the last being the shape the code's own
   * comment offered as its example of what it excluded.
   *
   * These are short and invented, and that is fine here in a way it would not
   * be for the picking heuristics: what is being tested is the RULE the module
   * already states — a promise is not an event — not a guess about how any
   * particular shop writes its emails.
   */
  const read = new Date(2026, 8, 20);
  const order = 'Zara\nOrder date: 1 September 2026\n';
  const parse = (line: string) => {
    const outcome = parseReceiptText(`${order}${line}\nTotal £61.00`, read);
    if (!outcome.ok) throw new Error(outcome.reason);
    return outcome.value;
  };

  it('refuses a promise whichever side of the label it sits', () => {
    for (const line of [
      'Estimated delivery 3 September 2026',
      'Delivery expected 3 September 2026',
      'Delivery due 3 September 2026',
      'Expected delivery date 3 September 2026',
      'Delivery scheduled 3 September 2026',
    ]) {
      expect(parse(line).arrivedOn, line).toBeNull();
    }
  });

  it('refuses a promised dispatch too', () => {
    for (const line of [
      'Dispatch scheduled 3 September 2026',
      'Dispatching by 3 September 2026',
      'Estimated dispatch 3 September 2026',
    ]) {
      expect(parse(line).dispatchedOn, line).toBeNull();
    }
  });

  it('still reads the event when the paste announces one', () => {
    // The guard has to stay one-sided in the right direction: refusing every
    // arrival would be safe and useless, since the field only exists to stop
    // the app hedging when it does not need to.
    expect(parse('Delivered 3 September 2026').arrivedOn).toBe('2026-09-03');
    expect(parse('Dispatched 3 September 2026').dispatchedOn).toBe('2026-09-03');
    expect(parse('Date delivered: 3 September 2026').arrivedOn).toBe('2026-09-03');
  });

  it('tells "by 3 September" from "by DPD on 3 September"', () => {
    /*
     * `by` is the one ambiguous word, which is why it is not in the list with
     * the others: it means a promise only when it stands against the date.
     * A courier's name between the two is an event.
     */
    expect(parse('Delivered by 3 September 2026').arrivedOn).toBeNull();
    expect(parse('Delivered by DPD on 3 September 2026').arrivedOn).toBe('2026-09-03');
  });
});

describe('a shipping date is not a purchase date, whichever side its word sits', () => {
  /*
   * `pickDate` prefers a date NOT announced as a delivery or a dispatch, and
   * read only backwards for that word — so it saw "Dispatched 12 August" and
   * missed "12 August dispatched". Measured on an order placed 1 August, read
   * on 20 September: the first correctly gave the 1st, the second, the table
   * column and the parenthesised form all gave the 12th. Eleven days late, and
   * late is the direction that matters — the return window then runs from a
   * day after the purchase, so the app promises days the shop will not honour.
   */
  const read = new Date(2026, 8, 20);
  const bought = (body: string) => {
    const outcome = parseReceiptText(`Zara\n${body}\nTotal £61.00`, read);
    if (!outcome.ok) throw new Error(outcome.reason);
    return outcome.value.purchasedOn;
  };

  it('ignores a shipping date whose word follows it', () => {
    for (const line of [
      '12 August 2026 dispatched',
      '12 August 2026    Delivered',
      '12 August 2026 (delivery)',
      '12 August 2026 — shipped',
    ]) {
      expect(bought(`1 August 2026\n${line}`), line).toBe('2026-08-01');
    }
  });

  it('still ignores one whose word precedes it', () => {
    expect(bought('1 August 2026\nDispatched 12 August 2026')).toBe('2026-08-01');
  });

  it('does not throw away a purchase date because a later clause mentions shipping', () => {
    /*
     * The guard rail on the rule above, and the reason only whitespace, a
     * bracket or a dash may stand between the date and the word. A comma
     * starts a new clause: "Ordered 1 August 2026, dispatch to follow" is a
     * purchase date, and reading it as a shipping date would hand the answer
     * to the delivery date underneath — which is the very defect being fixed,
     * arriving by way of the fix.
     */
    expect(bought('Ordered 1 August 2026, dispatch to follow\nDelivered 5 August 2026')).toBe('2026-08-01');
    expect(bought('1 August 2026 order confirmed\nDelivered 5 August 2026')).toBe('2026-08-01');
  });

  it('leaves a labelled order date alone either way', () => {
    // The label wins before any of this is consulted, which is the point of
    // having it: a shop that writes "Order date" is not being second-guessed.
    expect(bought('Order date: 1 August 2026\n12 August 2026 delivered')).toBe('2026-08-01');
  });
});

describe('a label claims only the date that follows it', () => {
  /*
   * `pickDate` treats a date as labelled when it sits AFTER an order-date
   * phrase and within reach of it. Both halves, and the first had nothing
   * standing over it: loosen the conjunction and a date sitting BEFORE the
   * label satisfies the reach test with a negative distance, so the shipping
   * line above "Order date" becomes the purchase.
   *
   * Found by mutation — `&&` to `||` survived the whole suite — and it is the
   * same question as the two fixes above, asked of the label rather than of
   * the qualifier: which side of the date is the word on.
   */
  const read = new Date(2026, 8, 20);
  const bought = (body: string) => {
    const outcome = parseReceiptText(`Zara\n${body}\nTotal £61.00`, read);
    if (!outcome.ok) throw new Error(outcome.reason);
    return outcome.value.purchasedOn;
  };

  it('does not let a date above the label be read as the labelled one', () => {
    expect(bought('12 August 2026 delivered\nOrder date: 1 August 2026')).toBe('2026-08-01');
  });

  it('reads it the usual way round too', () => {
    // The guard rail: a rule that rejected everything would satisfy the case
    // above and lose the labelled date entirely.
    expect(bought('Order date: 1 August 2026\n12 August 2026 delivered')).toBe('2026-08-01');
  });
});

/**
 * Three misreads of an ordinary order email, each one a wrong figure on a real
 * receipt. Found by a review of src/lib and confirmed by running the parser.
 */
describe('what an order email actually looks like', () => {
  it('reads the Total, not the Subtotal that comes before it', () => {
    // `total` had no word boundary, so it matched inside "Subtotal" — which
    // precedes the real total in almost every order email, and is the figure
    // before delivery. £200.00 saved against a £204.99 refund.
    const p = parse('Your Currys order\nSubtotal £200.00\nDelivery £4.99\nTotal £204.99');
    expect(money(p.amount!)).toBe('£204.99');
  });

  it('is not fooled by "Sub-total" or "Sub total" either', () => {
    expect(money(parse('Argos\nSub-total £80.00\nDelivery £3.95\nOrder total £83.95').amount!)).toBe('£83.95');
    expect(money(parse('Argos\nSub total £80.00\nDelivery £3.95\nTotal: £83.95').amount!)).toBe('£83.95');
  });

  it('does not take a savings or VAT line for the total', () => {
    expect(money(parse('Boots\nTotal savings £5.00\nTotal £19.99').amount!)).toBe('£19.99');
    expect(money(parse('Boots\nTotal VAT £3.33\nTotal £19.99').amount!)).toBe('£19.99');
  });

  it('does not take a product called "Total" for the total', () => {
    // Colgate Total is toothpaste. On a till slip the item lines come first,
    // so the first "total" followed by a price was the toothpaste at £4.97,
    // saved as the price of a £62.47 basket. Found scanning a Boots slip.
    const slip = 'Boots\nNO7 SERUM £32.50\nCOLGATE TOTAL 125ML x2 £4.97\nTOTAL £62.47';
    expect(money(parse(slip).amount!)).toBe('£62.47');
    expect(money(parse('Boots\nHead & Shoulders Total Care £6.00\nOrder total £18.50').amount!)).toBe('£18.50');
    // Split onto one line, as a pasted email often is.
    expect(money(parse('Boots · Colgate Total £4.97 · Total £62.47').amount!)).toBe('£62.47');
  });

  it('still reads a total with a name in front of it when it is the only one', () => {
    // A name in front, and a larger figure above it — the one reading the
    // largest amount instead would pick.
    expect(money(parse('Argos\nKenwood mixer £80.00\nPromotion -£16.00\nArgos total £64.00').amount!)).toBe('£64.00');
  });

  it('reads a date written with dots or dashes, or year first', () => {
    // Only slashes were read, so these fell back to today: a deadline later
    // than the real one.
    expect(parse('H&M order\nOrder date 23.08.2026\nTotal £38.97').purchasedOn).toBe('2026-08-23');
    expect(parse('H&M order\nOrder date 23-08-2026\nTotal £38.97').purchasedOn).toBe('2026-08-23');
    expect(parse('Uniqlo order\nOrder Date: 2026/08/20\nTotal £18.85').purchasedOn).toBe('2026-08-20');
    expect(parse('Uniqlo order\nOrder Date: 2026.8.20\nTotal £18.85').purchasedOn).toBe('2026-08-20');
  });

  it('does not read a price, or a mix of separators, as a date', () => {
    const p = parse('Argos order\nCable 12.50\nRef 23.07-2026\nTotal £12.50');
    expect(p.dateFound).toBe(false);
  });

  it('reads a shop of two words from its web address', () => {
    const jl = parse('Thanks for shopping with us!\nwww.johnlewis.com\nOrder date 1 December 2026\nToaster £45.00\nTotal £45.00');
    expect(jl.store).toBe('John Lewis');
    expect(parse('From: orders@email.marksandspencer.com\nOrder date 1 December 2026\nJumper £35.00\nTotal £35.00').store).toBe('M&S');
    // Only as the address itself: not inside a longer name, and not without a domain.
    expect(parse('Order date 1 December 2026\nnotjohnlewis.com\nToaster £45.00\nTotal £45.00').store).toBeNull();
    expect(parse('Order date 1 December 2026\nref johnlewis 2291\nToaster £45.00\nTotal £45.00').store).toBeNull();
  });

  it('takes a shop from a whole line at the top, not from a word elsewhere', () => {
    // The logo line an email opens with.
    expect(parse('NEXT\nThanks!\nTotal £55.00').store).toBe('Next');
    expect(parse('Apple Store\nTotal £229.00').store).toBe('Apple');
    // Not a whole line, or not near the top: still not the shop.
    expect(parse('Next day delivery\nTotal £55.00').store).toBeNull();
    expect(parse('Garden centre\nPlants\nCompost\nThanks\nnext\nTotal £55.00').store).toBeNull();
  });

  it('reads a price written GBP, before or after the figure', () => {
    // Every reader looked for a £, so these came back with no price at all.
    expect(money(parse('Decathlon order\nTent GBP 59.99\nSubtotal GBP 59.99\nDelivery GBP 3.99\nTotal GBP 63.98').amount!)).toBe('£63.98');
    expect(money(parse('Zara order\nCoat 45.99 GBP\nTotal 45.99 GBP').amount!)).toBe('£45.99');
    expect(money(parse('Apple order\nTotal: GBP1,049.00').amount!)).toBe('£1,049.00');
    // And the item is named without the currency left on it.
    expect(parse('Decathlon order\nTent 2 person GBP 59.99\nTotal GBP 59.99').item).toBe('Tent 2 person');
  });

  it('reads a long run of digits or commas in a moment, not seconds', () => {
    // The GBP rule could start a match at every digit and scan to the end of
    // the run from each: 100,000 digits took ten seconds, on the main thread.
    // Linear, it is a few milliseconds; the bound is two hundred times that,
    // so it fails on the slow version and never on a slow machine.
    for (const run of ['1'.repeat(100_000), '1,'.repeat(60_000) + '0']) {
      const started = performance.now();
      parse(`Argos order\n${run}\nTotal £20.00`);
      expect(performance.now() - started).toBeLessThan(2000);
    }
  });

  it('reads a paste full of spaces, blank lines or repeated words in a moment, not minutes', () => {
    /*
     * Measured on main, each with the app frozen while it ran: "Order no" and
     * 2,000 spaces 3.7 s, and 6,000 spaces more than 20 s (three adjacent \s*
     * in the order-number rule, cubic); 40,000 blank lines 3.9 s; 40,000
     * spaces inside a priced line 4.3 s; one 40,000-character line repeating
     * "total" 1.9 s. Fixed, each is under 50 ms; the bound is ten times that,
     * so it fails on the slow version and never on a slow machine.
     */
    const pastes: [string, string][] = [
      ['spaces after "Order no"', `Argos\nTotal £5.00\nOrder no${' '.repeat(40_000)}!`],
      ['spaces inside a priced line', `Argos\nTotal £5.00\nx${' '.repeat(40_000)}y £3.00`],
      ['blank lines', `Argos\nTotal £5.00${'\n'.repeat(40_000)}x`],
      ['lines of one space', `Argos\nTotal £5.00\n${' \n'.repeat(20_000)}x`],
      ['one line saying "total" over and over', `Argos ${'foo total £1 '.repeat(3_100)}`],
    ];
    for (const [what, paste] of pastes) {
      const started = performance.now();
      const out = parseReceiptText(paste, TODAY);
      expect(performance.now() - started, what).toBeLessThan(500);
      // And it still reads what is there.
      expect(out.ok, what).toBe(true);
    }
  });

  it('reads the same with runs of spaces or blank lines as without', () => {
    const plain = parse('Argos order\nOrder number: 600123456\nOrder date: 1 September 2026\nKettle £24.99\nTotal £24.99');
    const spaced = parse('Argos   order\n\n\n\nOrder number:      600123456\n \n \nOrder date:\t1 September 2026\nKettle      £24.99\n\n\nTotal      £24.99');
    expect(spaced).toEqual(plain);
  });

  it('compiles a shop name\'s pattern once, and only for a shop the paste mentions', () => {
    /*
     * Each of the 163 aliases' patterns was built again on every read: 128 ms
     * for the first "Read it" on a desktop, the better part of a second on a
     * phone. Now a paste that does not contain an alias never builds its
     * pattern, and one that does builds it once for the life of the app.
     */
    const before = compiledAliasPatterns();
    parse('Thanks for shopping with Bloggs Hardware\nOrder date: 1 September 2026\n1 x Hammer £12.99\nTotal £12.99');
    expect(compiledAliasPatterns() - before).toBeLessThan(5);
    const email = 'Your John Lewis order\nOrder date: 1 September 2026\nLamp £45.00\nTotal £45.00';
    expect(parse(email).store).toBe('John Lewis');
    const once = compiledAliasPatterns();
    expect(parse(email).store).toBe('John Lewis');
    expect(compiledAliasPatterns()).toBe(once);
  });

  describe('"delivered today", read against the email, never the paste', () => {
    const order = (header: string, line: string) =>
      `${header}Your Amazon.co.uk package\nOrdered on 14 August 2026\n${line}\nOrder Total: £25.99`;

    it('takes "today" and "yesterday" from the email\'s own Date: or Sent: line', () => {
      expect(parse(order('From: Amazon.co.uk <a@amazon.co.uk>\nSubject: Delivered\nDate: 20 August 2026 at 14:03:11 BST\n\n', 'Delivered today')).arrivedOn).toBe('2026-08-20');
      expect(parse(order('---------- Forwarded message ---------\nFrom: Amazon.co.uk\nDate: Thu, 20 Aug 2026 at 10:12\n\n', 'Your package was delivered yesterday')).arrivedOn).toBe('2026-08-19');
      expect(parse(order('From: Amazon.co.uk\nSent: 20 August 2026 18:44\nTo: Sam\n\n', 'Delivered today')).arrivedOn).toBe('2026-08-20');
    });

    it('reads nothing without the email\'s header: the day of pasting is not the day it came', () => {
      // Pasted on the 28th, an email saying "today" about the 20th would have
      // moved the deadline eight days later than the real one.
      expect(parse(order('', 'Delivered today')).arrivedOn).toBeNull();
      // An order email's own "Date:" line is the ORDER, not the email.
      expect(parse(order('Date: 22/08/2026\n', 'Delivered today')).arrivedOn).toBeNull();
    });
  });

  it('still reads a total that mentions VAT in passing', () => {
    expect(money(parse('Currys\nTotal (inc. VAT) £204.99').amount!)).toBe('£204.99');
  });

  it('reads a thousand pounds written without a comma', () => {
    // The comma-grouped alternative accepted ZERO groups, so "1299" stopped
    // after three digits: £1,299.00 saved as £129.00 — a tenth of the refund.
    expect(money(parse('Apple Store order\nOrder total: £1299.00').amount!)).toBe('£1,299.00');
    expect(money(parse('Apple Store order\nMacBook £1299.00\nCase £49.00').amount!)).toBe('£1,299.00');
  });

  it('does not read a time of day as a date', () => {
    // "1 Aug 23:10": `mdy` read "Aug 23" and `dmy` read 23 as the year 2023,
    // and the newest-past-date rule chose 23 August — a clock starting 22 days
    // late, promising days the shop will not honour.
    expect(parse('Currys order\nOrdered Sat 1 Aug 23:10\nTotal £29.00').purchasedOn).toBe('2026-08-01');
    expect(parse('Currys order\nPlaced Aug 1 09:45\nTotal £29.00').purchasedOn).toBe('2026-08-01');
  });
});

describe('what was bought', () => {
  it('never names a receipt after money about the order', () => {
    // A line with a price on it is an item only if it is not a total, a
    // delivery charge, VAT, a discount or a payment line.
    expect(parse('Currys order\nDelivery £4.99\nVAT £5.00\nTotal £29.99').item).toBeNull();
    expect(parse('Argos\nPaid by Visa £29.99\nOrder total £29.99').item).toBeNull();
  });

  it('prefers a labelled item to a priced line', () => {
    expect(parse('Argos\nItem: Toaster\nGift wrap £2.00\nTotal £31.99').item).toBe('Toaster');
  });

  it('names a price that sits on a "Qty" or "Price" line after the line above it', () => {
    // Zara puts the price on `Qty: 1   £29.99` under the name and a colour
    // line; Argos on `Price: £59.99`. The leftover label was the receipt's
    // name — a card reading "Qty: 1", a basket of two lines both called that.
    const zara = parse('ZARA\nRibbed knit jumper\nColour: Ecru  Size: M\nQty: 1   £29.99\n\nWide-leg trousers\nColour: Black  Size: 10\nQty: 1   £35.99\n\nTotal £65.98');
    expect(zara.item).toBe('Ribbed knit jumper');
    expect(zara.lines.map((l) => l.item)).toEqual(['Ribbed knit jumper', 'Wide-leg trousers']);
    expect(parse('Argos\nTower 1.7L Kettle\nPrice: £59.99\n\nTotal: £59.99').item).toBe('Tower 1.7L Kettle');
    expect(parse('Argos\nTower 1.7L Kettle\nUnit price £59.99\nTotal: £59.99').item).toBe('Tower 1.7L Kettle');
  });

  it('takes a sale\'s price comparison as part of the price, never the name', () => {
    // Black Friday emails print "Was £379.00 Now £249.00" under the product,
    // or "RRP £60.00 save £30.00" on its line. The first named the receipt
    // "Was Now"; the second "No7 gift set RRP save".
    expect(parse('Currys\nSony WH-1000XM5 headphones\nWas £379.00 Now £249.00\nOrder total £249.00').item).toBe('Sony WH-1000XM5 headphones');
    expect(parse('Boots\nNo7 gift set RRP £60.00 save £30.00 £30.00\nOrder total £30.00').item).toBe('No7 gift set');
    const two = parse('John Lewis\nLEGO Star Wars set\nWas £99.99 Now £84.99\nLEGO Technic set\nWas £59.99 Now £49.99\nTotal to pay: £134.98');
    expect(two.lines).toEqual([{ item: 'LEGO Star Wars set', pence: 8499 }, { item: 'LEGO Technic set', pence: 4999 }]);
    // A name that merely contains one of the words keeps it.
    expect(parse('Argos\nNow TV Smart Stick £24.99\nTotal £24.99').item).toBe('Now TV Smart Stick');
    // A till slip writes the comparison without a £: only the last figure gets one.
    expect(parse(fromScan('ARGOS\n28/09/2026\nTOWER KETTLE\nWAS 39.99 NOW 24.99   24.99\nTOTAL   24.99')).item).toBe('TOWER KETTLE');
    expect(parse('Boots\nNow 2 pack toothbrush heads £12.00\nTotal £12.00').item).toBe('Now 2 pack toothbrush heads');
  });

  it('names a line of a split order after the thing, not where its parcel is', () => {
    const argos = parse('Argos\nPart of your order is on its way\nOrdered: 20 Sep 2026\nDispatched today: Ninja blender £79.99\nStill to come: Tefal pan set £49.99\nOrder total: £129.98');
    expect(argos.item).toBe('Ninja blender');
    expect(argos.lines).toEqual([{ item: 'Ninja blender', pence: 7999 }, { item: 'Tefal pan set', pence: 4999 }]);
  });

  it('names a bare price after the product above it, but never after a heading, a date or a greeting', () => {
    // Amazon and Apple put the price on the line under the product, and the
    // name was left blank. The same layout under a heading must stay blank:
    // the card cannot mark a name as a guess.
    const amazon = parse('Amazon.co.uk\nPlaced on 20 September 2026\nBose QuietComfort earbuds\n£179.95\nAnker charger\n£25.99\nOrder Total: £205.94');
    expect(amazon.item).toBe('Bose QuietComfort earbuds');
    expect(amazon.lines).toEqual([{ item: 'Bose QuietComfort earbuds', pence: 17995 }, { item: 'Anker charger', pence: 2599 }]);
    expect(parse('ASOS\nOrder date: 20 Sep 2026\nPuffer jacket\nColour: Black\nSize: M\n£80.00\nTotal £80.00').item).toBe('Puffer jacket');
    for (const above of ['Order summary', 'Your items', '20 September 2026', '20/09/2026', 'Thanks for your order, Sam!']) {
      expect(parse(`John Lewis\nOrdered 20 September 2026\n${above}\n£49.00\nTotal £49.00`).item).toBeNull();
    }
  });

  it('never saves a receipt at the nothing left to pay', () => {
    // A till's balance line once the card has gone through.
    const till = parse('Argos\nOrder placed 2 December 2026\nKettle £25.00\nTotal £25.00\nBalance due £0.00');
    expect(till.amount).toBe(2500);
    expect(till.how.amount).toBe('label');
    // Paid with a gift card: the jumper still cost what it cost.
    const gift = parse('Marks & Spencer\nOrder confirmed 29 November 2026\nCashmere jumper £89.00\nOrder total £89.00\nGift card -£89.00\nTotal to pay £0.00');
    expect(gift.amount).toBe(8900);
    // Zero is the only total printed: the largest figure, and marked as that.
    const voucher = parse('John Lewis\nOrder date: 30 November 2026\nAnker USB-C cable £9.99\nVoucher applied -£9.99\nAmount paid £0.00');
    expect(voucher.amount).toBe(999);
    expect(voucher.how.amount).toBe('largest');
    // A zero beside the total is still not a second total to argue with.
    expect(parse('Next\nOrdered 1 December 2026\nScarf £18.00\nDelivery £0.00\nTotal £18.00').how.amount).toBe('label');
  });

  it('saves an order with a deposit at what it cost, not what is still owed', () => {
    const sofa = parse('DFS\nOrder date 1 December 2026\nZinc 3 seater sofa £1,299.00\nOrder total £1,299.00\nDeposit paid £129.90\nBalance due £1,169.10');
    expect(sofa.amount).toBe(129900);
    expect(sofa.how.amount).toBe('several');
    // A discount is not a deposit: the figure charged is still the one.
    const promo = parse('Next\nOrdered 1 December 2026\nWool coat £95.00\nOrder total £95.00\nPromo code -£10.00\nTotal to pay £85.00');
    expect(promo.amount).toBe(8500);
  });

  it('saves something bought on credit at its price, not the price plus interest', () => {
    const washer = parse('AO\nOrdered 2 December 2026\nBosch washing machine £449.00\nTotal £449.00\nFinance: 24 payments of £22.10\nTotal payable £530.40');
    expect(washer.amount).toBe(44900);
    expect(washer.how.amount).toBe('several');
    // Interest-free: both figures agree, and nothing is marked.
    const tv = parse('Currys\nOrder date 1 December 2026\nLG OLED TV £1,099.00\nOrder total £1,099.00\n12 monthly payments of £91.58\nTotal amount payable £1,099.00');
    expect(tv.amount).toBe(109900);
    expect(tv.how.amount).toBe('label');
    // No word of credit: the larger figure charged is delivery added, and stands.
    expect(parse('Next\nOrdered 1 December 2026\nScarf £18.00\nOrder total £18.00\nTotal to pay £21.99').amount).toBe(2199);
  });

  it('names the thing, not what a till prints around it', () => {
    // A stock code before the name; a model number inside it stays.
    expect(parse('Currys\nOrder date 1 December 2026\n10245678 SONY WH-CH520 Headphones £39.00\nTotal £39.00').item).toBe('SONY WH-CH520 Headphones');
    expect(parse('Currys\nOrder date 1 December 2026\n2000W kettle £25.00\nTotal £25.00').item).toBe('2000W kettle');
    // A unit price and a count.
    expect(parse('B&Q\n02/12/2026\nEmulsion paint 2.5L @ £18.00 each x2 £36.00\nTOTAL £36.00').item).toBe('Emulsion paint 2.5L');
    // The quantity on its own line between the name and its price.
    expect(parse('Next\nOrdered 1 December 2026\nSocks 3 pack\nQty: 2\n£16.00\nTotal £16.00').item).toBe('Socks 3 pack');
    // A marketplace title that ends in its price is cut to a name; a long banner is still refused.
    const title = 'Anker 735 Charger (Nano II 65W), PPS 3-Port Fast Compact Foldable Charger for MacBook Pro/Air, iPad Pro, Galaxy S23, Dell XPS 13 and More';
    expect(parse(`Amazon.co.uk\nOrder placed 1 December 2026\n${title} £39.99\nOrder total £39.99`).item).toBe('Anker 735 Charger (Nano II 65W), PPS 3-Port Fast Compact');
    expect(parse(`Amazon.co.uk\nOrder placed 1 December 2026\nSpend £40.00 or more on selected chargers this week and get a further ten per cent off at the checkout today\nOrder total £39.99`).item).toBeNull();
  });

  it('guesses the day the email was sent, not today, when no order date is given', () => {
    const at = (text: string) => {
      const out = parseReceiptText(text, new Date(2026, 11, 21, 12));
      if (!out.ok) throw new Error(out.reason);
      const { purchasedOn, dateFound, emailSentOn } = out.value;
      return { purchasedOn, dateFound, emailSentOn };
    };
    const body = '\nThanks for your order\nKettle £25.00\nTotal £25.00';
    const head = (when: string) => `From: Argos <e@argos.co.uk>\nDate: ${when}\nSubject: Your order\n${body}`;
    // A guess still, so the card still asks: `dateFound` stays false.
    expect(at(head('Sat, 12 Dec 2026 at 09:14'))).toEqual({ purchasedOn: '2026-12-12', dateFound: false, emailSentOn: '2026-12-12' });
    // Forwarded: the day the shop wrote, not the day it was passed on.
    expect(at(`From: Sam <s@x.com>\nDate: Sun, 20 Dec 2026 19:00\nSubject: Fwd\n\n${head('Wed, 9 Dec 2026 at 10:02')}`).purchasedOn).toBe('2026-12-09');
    // An order date in the body is read, and the header says nothing.
    expect(at(head('Sat, 12 Dec 2026') + '\nOrder date 7 December 2026')).toEqual({ purchasedOn: '2026-12-07', dateFound: true, emailSentOn: null });
    // No header, or one dated tomorrow: today, as before.
    expect(at(`Argos${body}`)).toEqual({ purchasedOn: '2026-12-21', dateFound: false, emailSentOn: null });
    expect(at(head('Fri, 25 Dec 2026')).purchasedOn).toBe('2026-12-21');
  });

  it('finds the name past the size, the colour and the count under it', () => {
    const item = (body: string) => parse(`Order date 1 August 2026\n${body}`).item;
    expect(item('TEXTURED COAT\nBlack - M\n1 unit / £89.99\nTotal £89.99')).toBe('TEXTURED COAT');
    expect(item('Tilden Cap leather shoes\nBlack - 9.5\nQty 1\n£60.00\nTotal £60.00')).toBe('Tilden Cap leather shoes');
    expect(item('Le Creuset Cast Iron Casserole, 24cm\nVolcanic\nQuantity 1 £285.00\nTotal £285.00')).toBe('Le Creuset Cast Iron Casserole, 24cm');
    // One word is the thing itself under anything that is not a title.
    for (const above of ['Deliver to 12 High Street, Poole', 'Thanks for shopping, Sam', 'Order number: 1187 2236 4410']) {
      expect(item(`${above}\nToaster\nQty: 1 £45.00\nTotal £45.00`), above).toBe('Toaster');
    }
    expect(item('2 piece bistro set\n£85.00\nTotal £85.00')).toBe('2 piece bistro set');
    // Money off is not a thing.
    expect(item('Coupon: -£5.00\nPoints -£1.00\nOrder Total: £27.47')).toBeNull();
  });

  it('names the thing on an Amazon order page, which prints no price beside it', () => {
    const page = (name: string) => parse(`Amazon.co.uk\nOrder placed\n12 August 2026\nTotal\n£41.98\nDelivered 14 August\n${name}Return items: Eligible through 31 August 2026\nBuy it again`).item;
    expect(page('Echo Dot (5th Gen)\n')).toBe('Echo Dot (5th Gen)');
    expect(page('')).toBeNull();
  });

  it('never offers gift wrap as something bought', () => {
    const ms = parse('M&S\nOrder date: 20/09/2026\nCashmere scarf £49.00\nLeather gloves £35.00\nGift wrap £4.00\nGift message £0.00\nTotal £88.00');
    expect(ms.lines.map((l) => l.item)).toEqual(['Cashmere scarf', 'Leather gloves']);
    // A product with "gift" in its name is still one.
    expect(parse('Boots\nNo7 gift set £30.00\nTotal £30.00').item).toBe('No7 gift set');
  });

  it('never takes a banner\'s "from £5" for something bought', () => {
    const jl = parse('Black Friday deals from £5 — shop now\nJohn Lewis\nOrdered on 20 September 2026\nDyson V15 vacuum £499.00\nLEGO Technic set £49.99\nTotal to pay: £548.99');
    expect(jl.item).toBe('Dyson V15 vacuum');
    expect(jl.lines).toEqual([{ item: 'Dyson V15 vacuum', pence: 49900 }, { item: 'LEGO Technic set', pence: 4999 }]);
    expect(parse('Argos\nToys starting at £9.99\nKettle £29.00\nTotal £29.00').item).toBe('Kettle');
  });

  it('gives a bare price line no name when what is above it is not one', () => {
    // Above the label is another price, or nothing: no guess, rather than a
    // wrong one that reads like the answer.
    expect(parse('Argos\nSubtotal £59.99\nPrice: £59.99\nTotal: £59.99').item).toBeNull();
    expect(parse('Argos\nPrice: £59.99\nTotal: £59.99').item).toBeNull();
    // A name beginning with a label word is still a name.
    expect(parse('Argos\nPrice Tag Gun £12.00\nTotal £12.00').item).toBe('Price Tag Gun');
  });

  it('does not take the shop’s own name for the item', () => {
    // An unambiguous name: "Boots £12.00" alone could be walking boots, and
    // the parser rightly does not take it for the shop.
    expect(parse('Argos £12.00\nTotal £12.00').item).toBeNull();
  });
});

describe('order-email shapes the parser used to misread', () => {
  const read = (text: string) => {
    const out = parseReceiptText(text, TODAY);
    if (!out.ok) throw new Error(out.reason);
    return out.value;
  };

  it('does not take a total BEFORE something for the total', () => {
    // Amazon's summary prints its ex-VAT line above the real one.
    expect(read('Amazon.co.uk\nItem(s) Subtotal: £25.99\nTotal before VAT: £21.66\nVAT: £4.33\nOrder Total: £25.99').amount).toBe(2599);
    expect(read('Argos\nTotal (ex VAT) £100.00\nTotal £120.00').amount).toBe(12000);
    expect(read('Argos\nTotal excl. VAT £100.00\nTotal £120.00').amount).toBe(12000);
    expect(read('Argos\nTotal exc. VAT £100.00\nTotal £120.00').amount).toBe(12000);
    expect(read('Argos\nNet total £80.00\nGrand total £96.00').amount).toBe(9600);
    // A total that only mentions VAT in passing is still the total.
    expect(read('Argos\nTotal (inc. VAT) £12.00').amount).toBe(1200);
  });

  it('finds the figure on the line after its label, as a pasted table puts it', () => {
    const t = read('John Lewis\nSubtotal\n£400.00\nDiscount\n-£51.00\nOrder total\n£349.00');
    expect(t.amount).toBe(34900);
  });

  it('shortens a long product title to a name instead of throwing it away', () => {
    const title = 'Anker USB C Charger, 735 Charger (Nano II 65W), 3-Port Fast Compact Foldable GaN Charger for MacBook Pro';
    const item = read(`Amazon.co.uk\n1 x ${title} £39.99\nOrder Total: £39.99`).item!;
    expect(item.length).toBeLessThanOrEqual(60);
    expect(title.startsWith(item)).toBe(true);
    expect(item).toMatch(/[A-Za-z0-9)]$/);
    expect(read(`Argos\nItem: ${title}\nTotal £39.99`).item).toBe(item);
  });

  it('still refuses a long priced line that is only a guess, which is more often a banner', () => {
    const banner = 'Spend just £10.00 more on eligible items from our partners to unlock free next day delivery today';
    expect(read(`Argos\n${banner}\nTotal £39.99`).item).toBeNull();
  });
});

describe('the order number', () => {
  // Read past on purpose (it looks like a price) and then thrown away, and it
  // is the first thing a returns form asks for. Only a LABELLED one.
  const ref = (text: string) => {
    const out = parseReceiptText(text, TODAY);
    return out.ok ? out.value.orderRef : 'did not parse';
  };

  it('reads the labelled forms shops use, as the shop wrote it', () => {
    expect(ref('Argos\nOrder number: 600123456\nTotal £10.00')).toBe('600123456');
    expect(ref('Argos\nOrder #W1234567\nTotal £10.00')).toBe('W1234567');
    expect(ref('Argos\norder id: w1234567\nTotal £10.00')).toBe('W1234567');
    expect(ref('Argos\nOrder ref. 55512\nTotal £10.00')).toBe('55512');
  });

  it('reads an order number printed in groups whole, as the shop wrote it', () => {
    // Argos: the token stopped at the first space, and "Order 1187" went
    // onto the card, the claim pack and the refund letter.
    expect(ref('Argos\nOrder number: 1187 2236 4410\nTotal £10.00')).toBe('1187 2236 4410');
    expect(ref('Argos\nOrder no. 600123 456\nTotal £10.00')).toBe('600123 456');
  });

  it('reads "Your order 52318876401", with no "number" in between, only as a long run of digits', () => {
    expect(ref('ZARA\nYour order 52318876401\nTotal £10.00')).toBe('52318876401');
    expect(ref('Argos\nOrder 600123456 has shipped\nTotal £10.00')).toBe('600123456');
    expect(ref('Argos\nYour order 15 October\nTotal £10.00')).toBeNull();
    expect(ref('Argos\nYour order 12345 is on its way\nTotal £10.00')).toBeNull();
  });

  it('never takes a date, a total or a short code for one', () => {
    expect(ref('Argos\nOrder date: 21/08/2026\nOrder total: £10.00')).toBeNull();
    expect(ref('Argos\nOrder no. AB12\nTotal £10.00')).toBeNull();
    // Unlabelled digits are a phone number as often as an order.
    expect(ref('Argos\n0345 640 2020\nTotal £10.00')).toBeNull();
  });
});

describe('what the parse audit found', () => {
  /*
   * Single rules the audit's cases (test/parse-audit.test.ts) do not separate
   * on their own, because another rule happens to cover the same case there.
   * Each was found by deleting the rule and watching the audit stay green.
   */
  it('does not take a name off a marketplace "Sold by" line for the shop', () => {
    const p = parse('Your order has been placed\nOrdered on 20 August 2026\nSold by: Mamas & Papas Ltd\nOrder Total: £45.00');
    expect(p.store).toBeNull();
  });

  it('does not let a delivery label reach across a price to a date', () => {
    // "Delivery £3.99" is a price line; the date two lines down is not when it came.
    expect(parse('Uniqlo\nSubtotal £45.00\nDelivery £3.99\nTotal £48.99\n20 August 2026').arrivedOn).toBeNull();
  });

  it('does not read a delivery window as the day it came, however the window is written', () => {
    expect(parse('Zara\nOrder date 20/08/2026\nDelivery: 22 Aug - 24 Aug 2026\nTotal £59.99').arrivedOn).toBeNull();
    expect(parse('Zara\nOrder date 20/08/2026\nDelivery: 22 to 24 August 2026\nTotal £59.99').arrivedOn).toBeNull();
    expect(parse('Zara\nOrder date 20/08/2026\nDelivery: 22-24 Aug 2026\nTotal £59.99').arrivedOn).toBeNull();
    // A single day is still read.
    expect(parse('Zara\nOrder date 20/08/2026\nDelivered: 24 Aug 2026\nTotal £59.99').arrivedOn).toBe('2026-08-24');
  });

  it('does not read Outlook\'s "Sent:" as a dispatch label for the date below it', () => {
    // Zara counts from dispatch: a dispatch date here would start its clock.
    const p = parse('From: ZARA <noreply@zara.com>\nSent: 20 August 2026 10:02\nTo: Sam\n\n20 August 2026\nWool coat £119.00\nTotal £119.00');
    expect(p.store).toBe('Zara');
    expect(p.dispatchedOn).toBeNull();
    expect(p.purchasedOn).toBe('2026-08-20');
  });

  it('takes the last of two totals that disagree, and says so', () => {
    const p = parse('Argos\nTotal £20.00\nTotal £30.00');
    expect(p.amount).toBe(3000);
    expect(p.how.amount).toBe('several');
  });

  it('does not take "your next order" in any line for Next, and still takes "your Next order"', () => {
    expect(parse('Pret\nTotal £9.99\nSee you on your next order').store).toBeNull();
    expect(parse('Pret\nGet 10% off your next order today\nTotal £9.99').store).toBeNull();
    expect(parse('Thanks for your Next order\nTotal £9.99').store).toBe('Next');
  });
});
