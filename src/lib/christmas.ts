import { fmtDateLong, fromISODate } from './dates';
import { findStore } from './stores';
import type { Receipt } from './types';

/**
 * Christmas returns: the later date a shop gives for things bought in the
 * run-up to Christmas, so a present can still go back in January.
 *
 * Without it the app was wrong in the one season most returns happen. A
 * jumper bought from Dunelm on 1 December has 28 days, so the app said
 * "return by 29 December" — and reminded, and coloured the row red, and put
 * it in the claim pack as late after that — when Dunelm's own page says it
 * can go back until 31 January. The person most likely to trust the date is
 * the one who was given the thing and never saw the receipt.
 *
 * Each row is what the shop's own returns page says, quoted in the report
 * named by `checkedOn` (store/retailer-check/), read twice; test/christmas
 * holds every row to its quote. Nothing here comes from a search result or a
 * news story: an extension the shop has not published is not an extension.
 *
 * An extension only ever moves a deadline LATER. Every shop that states it
 * either says "whichever is later" or gives a date past any ordinary window
 * for the purchases it covers, and none takes days away — so the date is the
 * later of the two, never the extension's alone.
 *
 * One with a CONDITION the app cannot see on a receipt (full-price items only,
 * unworn) does not move the deadline. Telling a person whose sale jumper does
 * not qualify that it can go back in January is the one mistake here that
 * costs them the refund. It is SAID instead, beside the date, with the
 * condition, and they decide.
 */
export interface ChristmasExtension {
  /** The shop's name exactly as in the table. */
  store: string;
  /** First purchase day it covers, inclusive. */
  boughtFrom: string;
  /** Last purchase day it covers, inclusive; absent where the shop gives no end. */
  boughtTo?: string;
  /** The last day it can go back, inclusive. */
  returnBy: string;
  /** Which purchases: 'online' orders only, 'store' purchases only, or both. */
  appliesTo: 'all' | 'online' | 'store';
  /** What an item must be to qualify, in the shop's terms — the app cannot tell. */
  condition?: string;
  /**
   * What the shop leaves out that is not most things — Next's Christmas
   * decorations, a jeweller's monthly warranty — as a sentence. Said beside
   * the date; it does not hold the deadline back, because nearly everything
   * bought qualifies.
   */
  excludes?: string;
  /** The report in store/retailer-check/ the quote is in. */
  checkedOn: string;
}

/*
 * Christmas 2026, read on 3 November 2026 (store/retailer-check/2026-11-03-christmas.md).
 * Shops that sell only online are 'all': a receipt from one may not be marked
 * online, and there is no other way to have bought it.
 */
const ON = '2026-11-03';
export const CHRISTMAS: readonly ChristmasExtension[] = [
  { store: 'Dunelm', boughtFrom: '2026-10-12', boughtTo: '2026-12-24', returnBy: '2027-01-31', appliesTo: 'all', excludes: 'Dunelm says exclusions apply.', checkedOn: ON },
  // From the 20th the page puts purchases back on 28 days, which reaches the 17th anyway.
  { store: 'Seasalt', boughtFrom: '2026-10-01', boughtTo: '2026-12-19', returnBy: '2027-01-17', appliesTo: 'all', checkedOn: ON },
  { store: 'Jigsaw', boughtFrom: '2026-10-15', boughtTo: '2026-12-26', returnBy: '2027-01-17', appliesTo: 'all', condition: 'full-price items', checkedOn: ON },
  { store: 'Next', boughtFrom: '2026-10-23', boughtTo: '2026-12-25', returnBy: '2027-01-05', appliesTo: 'all', excludes: 'Not for Outlet or Clearance stores, or Christmas decorations.', checkedOn: ON },
  { store: 'Boohoo', boughtFrom: '2026-10-29', returnBy: '2027-01-05', appliesTo: 'all', checkedOn: ON },
  { store: 'PrettyLittleThing', boughtFrom: '2026-10-29', returnBy: '2027-01-05', appliesTo: 'all', checkedOn: ON },
  { store: 'New Look', boughtFrom: '2026-10-26', boughtTo: '2026-12-06', returnBy: '2027-01-03', appliesTo: 'all', condition: 'unwanted gifts, not sale items,', checkedOn: ON },
  { store: 'Gymshark', boughtFrom: '2026-11-01', boughtTo: '2027-01-01', returnBy: '2027-01-31', appliesTo: 'all', checkedOn: ON },
  { store: 'Crew Clothing', boughtFrom: '2026-10-12', returnBy: '2027-01-23', appliesTo: 'all', condition: 'unworn full-price items with a receipt', checkedOn: ON },
  { store: 'Joe Browns', boughtFrom: '2026-10-22', returnBy: '2027-01-11', appliesTo: 'all', checkedOn: ON },
  { store: 'M&S', boughtFrom: '2026-10-22', returnBy: '2027-01-17', appliesTo: 'all', condition: 'full-price items', checkedOn: ON },
  { store: 'Oliver Bonas', boughtFrom: '2026-11-01', boughtTo: '2026-12-11', returnBy: '2027-01-10', appliesTo: 'all', excludes: 'It says “most items”.', checkedOn: ON },
  { store: 'Toast', boughtFrom: '2026-10-23', boughtTo: '2026-12-24', returnBy: '2027-01-16', appliesTo: 'all', condition: 'full-price items', checkedOn: ON },
  { store: 'Ernest Jones', boughtFrom: '2026-10-01', boughtTo: '2026-12-24', returnBy: '2027-01-23', appliesTo: 'all', excludes: 'Not for warranty bought on a monthly plan.', checkedOn: ON },
  { store: 'H.Samuel', boughtFrom: '2026-10-01', boughtTo: '2026-12-24', returnBy: '2027-01-23', appliesTo: 'all', excludes: 'Not for warranty bought on a monthly plan.', checkedOn: ON },
  { store: 'Dell', boughtFrom: '2026-11-01', boughtTo: '2026-12-29', returnBy: '2027-01-15', appliesTo: 'all', excludes: 'For consumers buying at Dell.com.', checkedOn: ON },
  /*
   * Christmas 2026, second pass, read on 22 November 2026
   * (store/retailer-check/2026-11-22-christmas.md): shops that had published
   * nothing on 3 November.
   */
  { store: 'Amazon', boughtFrom: '2026-11-01', boughtTo: '2026-12-25', returnBy: '2027-01-31', appliesTo: 'all', excludes: 'It says “most items”.', checkedOn: '2026-11-22' },
  { store: 'Argos', boughtFrom: '2026-09-23', boughtTo: '2026-12-25', returnBy: '2027-01-31', appliesTo: 'all', checkedOn: '2026-11-22' },
  { store: 'ASOS', boughtFrom: '2026-11-16', boughtTo: '2026-12-18', returnBy: '2027-01-18', appliesTo: 'all', checkedOn: '2026-11-22' },
  { store: 'John Lewis', boughtFrom: '2026-10-01', boughtTo: '2026-12-24', returnBy: '2027-01-23', appliesTo: 'all', condition: 'gifts', checkedOn: '2026-11-22' },
  // "Valid from 9th November until 14th December", and "purchases made from
  // 14th December … our usual 28 day refund policy": the 14th is claimed by
  // both, so it is left to the ordinary window, which is the cautious reading.
  { store: 'Dune London', boughtFrom: '2026-11-09', boughtTo: '2026-12-13', returnBy: '2027-01-11', appliesTo: 'all', checkedOn: '2026-11-22' },
  { store: 'Beaverbrooks', boughtFrom: '2026-10-18', boughtTo: '2026-12-06', returnBy: '2027-01-04', appliesTo: 'all', excludes: 'Not for made-to-order or personalised items, gift cards or pre-owned items.', checkedOn: '2026-11-22' },
  // Third pass, 1 December 2026 (store/retailer-check/2026-12-01-christmas.md).
  // Apple's dates are of RECEIPT, online only, not on finance: a condition,
  // so the date is said and the deadline is left alone.
  { store: 'Apple', boughtFrom: '2026-11-06', boughtTo: '2026-12-25', returnBy: '2027-01-08', appliesTo: 'online', condition: 'online orders that arrived by 25 December, not on finance,', checkedOn: '2026-12-01' },
  { store: 'Blacks', boughtFrom: '2026-11-01', returnBy: '2027-01-24', appliesTo: 'all', excludes: 'Blacks says its normal exclusions apply.', checkedOn: '2026-12-01' },
  { store: 'Millets', boughtFrom: '2026-11-01', returnBy: '2027-01-24', appliesTo: 'all', excludes: 'Millets says its normal exclusions apply.', checkedOn: '2026-12-01' },
  { store: 'Go Outdoors', boughtFrom: '2026-11-01', returnBy: '2027-01-24', appliesTo: 'all', excludes: 'Go Outdoors says its normal exclusions apply.', checkedOn: '2026-12-01' },
  { store: 'Matalan', boughtFrom: '2026-10-01', boughtTo: '2026-12-31', returnBy: '2027-01-31', appliesTo: 'all', condition: 'Matalan-branded items', checkedOn: '2026-12-01' },
  { store: 'Mint Velvet', boughtFrom: '2026-11-10', boughtTo: '2026-12-24', returnBy: '2027-01-31', appliesTo: 'all', checkedOn: '2026-12-01' },
  // In its shops a sale item gets an exchange or a gift card, not a refund: online only.
  { store: 'Office', boughtFrom: '2026-11-09', boughtTo: '2026-12-07', returnBy: '2027-01-05', appliesTo: 'online', checkedOn: '2026-12-01' },
  { store: 'Samsung', boughtFrom: '2026-11-04', boughtTo: '2026-12-23', returnBy: '2027-01-14', appliesTo: 'online', checkedOn: '2026-12-01' },
  // Fourth pass, 25 December 2026 (store/retailer-check/2026-12-25-shops.md): shops added that day.
  { store: 'Superdrug', boughtFrom: '2026-11-01', boughtTo: '2026-12-31', returnBy: '2027-01-15', appliesTo: 'all', condition: 'gifts', checkedOn: '2026-12-25' },
  { store: 'Mountain Warehouse', boughtFrom: '2026-10-22', returnBy: '2027-01-31', appliesTo: 'all', checkedOn: '2026-12-25' },
  // In the shop it is a gift card, not a refund: online only.
  { store: 'Harrods', boughtFrom: '2026-11-15', boughtTo: '2026-12-24', returnBy: '2027-01-16', appliesTo: 'online', condition: 'gifts', checkedOn: '2026-12-25' },
  // Fifth pass, 26 December 2026 (store/retailer-check/2026-12-26-shops.md): shops added that day.
  { store: 'Arket', boughtFrom: '2026-11-20', boughtTo: '2026-12-15', returnBy: '2027-01-15', appliesTo: 'online', checkedOn: '2026-12-26' },
  { store: 'Cox & Cox', boughtFrom: '2026-11-01', boughtTo: '2026-12-24', returnBy: '2027-01-10', appliesTo: 'all', condition: 'gifts', checkedOn: '2026-12-26' },
  { store: 'Craghoppers', boughtFrom: '2026-10-18', boughtTo: '2026-12-20', returnBy: '2027-01-30', appliesTo: 'all', condition: 'gifts', checkedOn: '2026-12-26' },
  { store: 'Disney Store', boughtFrom: '2026-11-01', boughtTo: '2026-12-25', returnBy: '2027-01-25', appliesTo: 'all', checkedOn: '2026-12-26' },
  { store: 'Dyson', boughtFrom: '2026-10-30', boughtTo: '2026-12-24', returnBy: '2027-01-31', appliesTo: 'all', condition: 'floorcare, hair care and lighting machines', checkedOn: '2026-12-26' },
  { store: 'Emma Bridgewater', boughtFrom: '2026-11-01', boughtTo: '2026-12-31', returnBy: '2027-01-31', appliesTo: 'online', checkedOn: '2026-12-26' },
  { store: 'Goldsmiths', boughtFrom: '2026-10-01', boughtTo: '2026-12-20', returnBy: '2027-01-03', appliesTo: 'all', checkedOn: '2026-12-26' },
  { store: 'Hughes', boughtFrom: '2026-11-03', boughtTo: '2026-12-23', returnBy: '2027-01-22', appliesTo: 'all', checkedOn: '2026-12-26' },
  { store: 'JoJo Maman Bébé', boughtFrom: '2026-09-20', boughtTo: '2026-12-24', returnBy: '2027-01-17', appliesTo: 'all', checkedOn: '2026-12-26' },
  { store: 'Littlewoods', boughtFrom: '2026-10-01', boughtTo: '2026-12-10', returnBy: '2027-01-08', appliesTo: 'all', condition: 'unused gifts', checkedOn: '2026-12-26' },
  { store: 'Moss', boughtFrom: '2026-10-20', boughtTo: '2026-12-17', returnBy: '2027-01-02', appliesTo: 'online', checkedOn: '2026-12-26' },
  { store: 'Mulberry', boughtFrom: '2026-10-24', returnBy: '2027-01-10', appliesTo: 'online', checkedOn: '2026-12-26' },
  { store: 'Phase Eight', boughtFrom: '2026-10-27', boughtTo: '2026-12-19', returnBy: '2027-01-16', appliesTo: 'all', checkedOn: '2026-12-26' },
  { store: 'Pro:Direct', boughtFrom: '2026-11-09', boughtTo: '2026-12-05', returnBy: '2027-01-06', appliesTo: 'online', checkedOn: '2026-12-26' },
  { store: 'Radley', boughtFrom: '2026-12-01', boughtTo: '2026-12-31', returnBy: '2027-01-31', appliesTo: 'online', checkedOn: '2026-12-26' },
  { store: 'Sigma Sports', boughtFrom: '2026-11-15', boughtTo: '2026-12-15', returnBy: '2027-01-14', appliesTo: 'all', condition: 'gifts', checkedOn: '2026-12-26' },
  { store: 'Ted Baker', boughtFrom: '2026-11-01', boughtTo: '2026-12-21', returnBy: '2027-01-31', appliesTo: 'online', checkedOn: '2026-12-26' },
  { store: 'Tripp', boughtFrom: '2026-10-30', boughtTo: '2026-12-24', returnBy: '2027-01-31', appliesTo: 'all', checkedOn: '2026-12-26' },
];

/** The extension that covers this purchase, conditional or not, or null. */
export function christmasCover(
  r: Pick<Receipt, 'store' | 'purchasedOn' | 'distance'>,
  table: readonly ChristmasExtension[] = CHRISTMAS,
): ChristmasExtension | null {
  const shop = findStore(r.store);
  if (!shop) return null;
  const bought = r.purchasedOn;
  for (const x of table) {
    if (x.store !== shop.name) continue;
    if (x.appliesTo === 'online' && !r.distance) continue;
    if (x.appliesTo === 'store' && r.distance) continue;
    // ISO dates compare as strings, and the purchase day is a calendar day:
    // no time zone can move it across a bound.
    if (bought < x.boughtFrom) continue;
    if (x.boughtTo && bought > x.boughtTo) continue;
    return x;
  }
  return null;
}

/**
 * The extension that moves this receipt's deadline — covered, no condition,
 * and later than the ordinary deadline — or null.
 */
export function christmasDeadline(
  r: Pick<Receipt, 'store' | 'purchasedOn' | 'distance'>,
  ordinary: Date,
  table: readonly ChristmasExtension[] = CHRISTMAS,
): Date | null {
  const x = christmasCover(r, table);
  if (!x || x.condition) return null;
  const by = fromISODate(x.returnBy);
  return by.getTime() > ordinary.getTime() ? by : null;
}

/** "1 December 2026": the year always, since these straddle two. */
const day = (iso: string) => fmtDateLong(fromISODate(iso));

/**
 * The sentence the receipt's screen shows under the shop's policy, or null.
 *
 * Where the extension moved the deadline it says whose date it is and what
 * the ordinary window would have been, so a date a month later than the
 * receipt's "28 days" is not a mystery. Where it carries a condition the app
 * cannot see, it says the condition and the date, and leaves the deadline
 * alone — see the note at the top of this file.
 */
export function christmasLine(
  r: Pick<Receipt, 'store' | 'purchasedOn' | 'distance' | 'windowDays'>,
  d: { christmas: boolean; deadline: Date },
  table: readonly ChristmasExtension[] = CHRISTMAS,
): string | null {
  const x = christmasCover(r, table);
  if (!x) return null;
  const moved = d.christmas;
  // A Christmas date no later than the one shown offers nothing: M&S's 17
  // January is no help to something bought on 1 January with 28 days.
  if (x.condition && fromISODate(x.returnBy).getTime() <= d.deadline.getTime()) return null;
  const shop = findStore(r.store)!.name;
  const when = x.boughtTo ? `bought ${day(x.boughtFrom)} to ${day(x.boughtTo)}` : `bought from ${day(x.boughtFrom)}`;
  if (x.condition) return `Christmas returns: ${shop} takes ${x.condition} ${when} back until ${day(x.returnBy)}. If this qualifies, you have until then; the date above is the ordinary ${r.windowDays}-day window.`;
  if (!moved) return null;
  return `Christmas returns: ${shop} takes things ${when} back until ${day(x.returnBy)}, later than its usual ${r.windowDays} days.${x.excludes ? ` ${x.excludes}` : ''}`;
}
