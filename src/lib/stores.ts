import { daysBetween, fmtDateLong, fromISODate } from './dates';
import type { Category } from './types';

/**
 * The verified UK retailer policy table.
 *
 * This is the app's product, not a lookup convenience: the whole pitch is
 * that Kept knows each shop's REAL window and the trap inside it. Every entry
 * carries the window, the wording a user would need at the counter, and — the
 * part that actually saves money — where the clock starts. `clockStart:
 * 'dispatch'` is why a Zara coat can be out of time on the day it feels like
 * day 20.
 */
export interface StorePolicy {
  /** Canonical display name. */
  name: string;
  /** Lowercase strings that identify this retailer in a pasted order email. */
  aliases: string[];
  windowDays: number;
  policy: string;
  /**
   * Where the RETAILER's own window starts counting — which is not always the
   * till.
   *
   * Three values because three things happen: the thing is bought, it leaves
   * the warehouse, it lands on the mat. Zara counts from the second, Apple,
   * Amazon and ASOS from the third, everyone else from the first. This was a
   * two-value field read by nothing at all, while three of the entries below
   * carried a `gotcha` explaining in prose that they count from delivery and
   * the app could not.
   *
   * Distinct from `Receipt.arrivedOn`, which is a FACT about one parcel. This
   * is a RULE about a shop, and a shop does not change which of the three it
   * counts from the way it changes how many days it gives — which is why
   * reading it from the table at render time is right where re-reading the
   * window would not be.
   */
  clockStart: 'purchase' | 'dispatch' | 'delivery';
  /**
   * Where the clock starts for an ONLINE order, when that is not `clockStart`.
   *
   * One clock per shop was a simplification the table could not hold: many
   * shops count an in-store purchase from the till and an online order from
   * the day it arrives. With one field, those online orders counted from the
   * order — the safe direction, but a window closed on a day the shop would
   * still take the thing back.
   *
   * Set ONLY from the retailer's own page (`npm run check:retailers`), never
   * from a search result: setting it can only lengthen a window, which is the
   * direction this app must never guess in. Until a page says so, it is unset
   * and the shop runs one clock.
   */
  onlineClockStart?: 'purchase' | 'dispatch' | 'delivery';
  /**
   * The window for an ONLINE order, when the shop gives a different number of
   * days online than in store — Liberty, New Look, Fortnum & Mason.
   *
   * One length per shop held those shops out of the table altogether: their
   * pages were read and quoted, and a row could say only one of the two
   * numbers. Set ONLY from the retailer's own page, like `onlineClockStart`,
   * and only where it differs from `windowDays`; the policy sentence names
   * both (test/stores.test.ts).
   */
  onlineWindowDays?: number;
  gotcha?: string;
  /**
   * True when this shop's name is also an ordinary word a receipt might use
   * for something else — "next day delivery", "walking boots".
   *
   * Those three retailers are why the paste parser will not name a shop on a
   * bare mention of their alias: a Vinted order for walking boots was reported
   * as a Boots purchase, with Boots' 35-day window and Boots' policy wording
   * quoted at the counter. Naming no shop is a flagged assumption on screen;
   * naming the wrong one is a confident lie. See `pickStore` in parse.ts for
   * what it takes to count instead.
   */
  commonWord?: boolean;
  /** Typical category, used to pick a row icon when nothing better is known. */
  cat?: Category;
}

export const STORE_POLICIES: readonly StorePolicy[] = [
  {
    name: 'Apple', commonWord: true, aliases: ['apple'], windowDays: 14, clockStart: 'delivery', cat: 'audio',
    policy: 'Apple · 14 days from delivery, any reason, original condition and packaging. Refund to the original payment method.',
    gotcha: 'Apple counts the 14 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Amazon', aliases: ['amazon'], windowDays: 30, clockStart: 'delivery',
    policy: 'Amazon · 30 days from delivery for most items. Some categories (opened software, groceries) are excluded.',
    gotcha: 'Amazon counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Currys', aliases: ['currys', 'pc world'], windowDays: 14, clockStart: 'purchase', cat: 'audio',
    policy: 'Currys · 14 days change of mind, unopened or unwanted. Refund to original payment method.',
  },
  {
    name: 'Argos', aliases: ['argos'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'kitchen',
    policy: 'Argos · 30 days with proof of purchase: from collection in store, or from delivery for an order sent to you. Return to any store or arrange collection.',
    gotcha: 'Argos counts an order sent to you from the day it arrives, not from your order — put the arrival date on the receipt and Quids In counts from there.',
  },
  {
    name: 'IKEA', aliases: ['ikea'], windowDays: 365, clockStart: 'purchase', cat: 'furniture',
    policy: 'IKEA · 365 days, even assembled, with proof of purchase. 14 days for cut fabric.',
    gotcha: 'Cut fabric, plants and custom worktops get 14 days, not 365 — the long window does not cover them.',
  },
  {
    name: 'Zara', aliases: ['zara'], windowDays: 30, clockStart: 'dispatch', cat: 'clothing',
    policy: 'Zara · 30 days from dispatch, not delivery. Postal returns now £1.95 — in-store drop-off still free.',
    gotcha: 'Zara counts from the day the parcel is dispatched, not the day it arrives — the window is already running when it lands.',
  },
  {
    name: 'Boots', commonWord: true, aliases: ['boots'], windowDays: 35, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'beauty',
    policy: 'Boots · 35 days, unopened, with receipt: from purchase in store, from delivery online. Advantage Card refunds go back as points.',
    gotcha: 'An online order counts the 35 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Uniqlo', aliases: ['uniqlo'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Uniqlo · 30 days, unwashed and unused with tags: from purchase in store, from delivery online. Online orders are refunded by post only.',
    gotcha: 'Uniqlo will not refund an online order at the till — it has to go back by post. An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'ASOS', aliases: ['asos'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'ASOS · 28 days from delivery for a refund. An order in several parcels counts from the last one to arrive.',
    gotcha: 'ASOS counts the 28 days from the day it arrives, not from your order — put the arrival date on the receipt and Quids In counts from there.',
  },
  {
    name: 'Next', commonWord: true, aliases: ['next'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Next · 28 days for a full refund to the way you paid, unworn with tags: from purchase in store, from delivery online (or from collection, for an order sent to a store).',
    gotcha: 'Next counts an online order’s 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be. After the 28 days Next still takes it back, but as an eVoucher, not a refund.',
  },
  {
    name: 'John Lewis', aliases: ['john lewis'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'John Lewis · 30 days after you receive it, unused with proof of purchase: from purchase in a shop, from delivery online.',
    gotcha: 'John Lewis counts an online order’s 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'M&S', aliases: ['m&s', 'marks and spencer', 'marks & spencer'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'M&S · 28 days with receipt, unworn with labels (sale items 14): from purchase in store, from delivery online. Food and bought-in-store bras excluded.',
    gotcha: 'Sale items get 14 days, not 28. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'H&M', aliases: ['h&m', 'hennes'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'H&M · 30 days, or 14 for sale items and designer collections. An online order counts from delivery.',
    gotcha: 'Sale items and designer collections get 14 days at H&M, not 30 — and an online order counts from the day it arrives, not from your order.',
  },
  {
    name: 'Sports Direct', aliases: ['sports direct', 'sportsdirect'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'Sports Direct · 28 days from purchase. Bought in store, it comes back as a credit note or an exchange.',
    gotcha: 'Taken back to a store within the 28 days, you get a credit note or an exchange, not your money back.',
  },
  {
    name: 'Screwfix', aliases: ['screwfix'], windowDays: 30, clockStart: 'purchase',
    policy: 'Screwfix · 30 days, unused and in original packaging, to any branch.',
  },
  {
    name: 'B&Q', aliases: ['b&q', 'b and q'], windowDays: 90, clockStart: 'purchase', cat: 'furniture',
    policy: 'B&Q · 90 days with proof of purchase, unused. Cut timber and mixed paint excluded.',
    gotcha: 'Cut-to-size timber and colour-mixed paint are non-returnable, whatever the receipt says.',
  },
  {
    name: 'Wickes', aliases: ['wickes'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'furniture',
    policy: 'Wickes · 30 days, unused and in original packaging, with proof of purchase: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Decathlon', aliases: ['decathlon'], windowDays: 30, clockStart: 'purchase',
    policy: 'Decathlon · 30 days, unused with proof of purchase — 365 days for Decathlon members. Worn items assessed in store.',
    gotcha: 'The 365 days are for Decathlon members whose card was scanned when they paid; everyone else gets 30. If that was you, change the window on this receipt.',
  },
  {
    name: 'Sainsbury’s', aliases: ['sainsbury', 'sainsburys', 'sainsbury’s'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'Sainsbury’s · 30 days in original condition with proof of purchase: from purchase in store, from delivery (or collection) online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Tesco', aliases: ['tesco'], windowDays: 30, clockStart: 'purchase',
    policy: 'Tesco · 30 days with receipt for non-food, in original condition.',
  },
  /*
   * Added 3 October 2026 from each shop's own returns page, read by
   * `npm run check:candidates`; the quotes are in
   * store/retailer-check/2026-10-03-candidates.md. Online orders count from
   * delivery only where the page says so in so many words.
   */
  {
    name: 'Lidl', aliases: ['lidl'], windowDays: 30, clockStart: 'purchase',
    policy: 'Lidl · non-food Specials bought in store: 30 days with your receipt if you change your mind.',
    gotcha: 'The 30 days are for non-food Specials bought in a Lidl store. Food is not covered by them.',
  },
  {
    name: 'Fenwick', aliases: ['fenwick'], windowDays: 14, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Fenwick · 14 days for a refund: from purchase in store, from delivery online. In store, full-price items on days 15 to 28 get a gift card or exchange.',
    gotcha: 'In store, full-price items brought back on days 15 to 28 get a Fenwick gift card or an exchange, not your money back. An online order counts the 14 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Debenhams', aliases: ['debenhams'], windowDays: 21, clockStart: 'delivery', cat: 'clothing',
    policy: 'Debenhams · 21 days from the day it arrives, for a refund or store credit.',
    gotcha: 'Debenhams counts the 21 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'River Island', aliases: ['river island', 'riverisland'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'River Island · 28 days: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Matalan', aliases: ['matalan'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Matalan · 28 days: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Boohoo', aliases: ['boohoo'], windowDays: 21, clockStart: 'delivery', cat: 'clothing',
    policy: 'Boohoo · 21 days from the day it arrives, for a refund or gift card.',
    gotcha: 'Boohoo counts the 21 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'PrettyLittleThing', aliases: ['prettylittlething', 'pretty little thing'], windowDays: 21, clockStart: 'delivery', cat: 'clothing',
    policy: 'PrettyLittleThing · tell them within 21 days from the day it arrives.',
    gotcha: 'PrettyLittleThing counts the 21 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Clarks', commonWord: true, aliases: ['clarks'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'Clarks · 28 days from delivery (sale items 14), unworn and in original condition.',
    gotcha: 'Sale items get 14 days, not 28. Clarks counts from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'White Stuff', commonWord: true, aliases: ['white stuff', 'whitestuff'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'White Stuff · 30 days (sale items 14): from purchase in store, from delivery online.',
    gotcha: 'Sale items get 14 days, and anything bought from a White Stuff outlet gets 14. An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Monsoon', commonWord: true, aliases: ['monsoon'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Monsoon · 30 days: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'AllSaints', commonWord: true, aliases: ['allsaints', 'all saints'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'AllSaints · 28 days after purchase, online or in store.',
  },
  {
    name: 'Nike', commonWord: true, aliases: ['nike'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Nike · most items within 30 days: from purchase in a Nike store, from delivery online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Dunelm', aliases: ['dunelm'], windowDays: 28, clockStart: 'purchase', cat: 'furniture',
    policy: 'Dunelm · change your mind within 28 days of purchase, some exclusions.',
  },
  {
    name: 'B&M', aliases: ['b&m', 'b & m', 'bmstores'], windowDays: 30, clockStart: 'purchase',
    policy: 'B&M · 30 days in original condition with proof of purchase, for a refund or replacement.',
  },
  {
    name: 'Toolstation', aliases: ['toolstation'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'Toolstation · 30 days unused: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Habitat', commonWord: true, aliases: ['habitat'], windowDays: 30, clockStart: 'delivery', cat: 'furniture',
    policy: 'Habitat · 30 days from delivery (or collection) to ask for a return.',
    gotcha: 'Habitat counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'The Body Shop', aliases: ['the body shop', 'thebodyshop'], windowDays: 45, clockStart: 'delivery', cat: 'beauty',
    policy: 'The Body Shop · 45 days from delivery, with your receipt.',
    gotcha: 'The Body Shop counts the 45 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Lookfantastic', aliases: ['lookfantastic', 'look fantastic'], windowDays: 30, clockStart: 'delivery', cat: 'beauty',
    policy: 'Lookfantastic · start a return within 30 days from delivery, in pristine condition.',
    gotcha: 'Lookfantastic counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Holland & Barrett', aliases: ['holland & barrett', 'holland and barrett', 'hollandandbarrett'], windowDays: 30, clockStart: 'purchase', cat: 'beauty',
    policy: 'Holland & Barrett · 30 days from purchase, unopened with seals intact.',
  },
  {
    name: 'Go Outdoors', commonWord: true, aliases: ['go outdoors', 'gooutdoors'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Go Outdoors · 28 days: from purchase in store, from delivery (or collection) online. Refurbished items bought online get 14.',
    gotcha: 'Refurbished items bought online get 14 days from delivery, not 28. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Pets at Home', aliases: ['pets at home', 'petsathome'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'Pets at Home · 30 days with proof of purchase if you change your mind, unwanted and unused: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  /*
   * Added 3 October 2026, second reading: these shops' homepages refuse an
   * automated browser or hide the link, and their own returns pages, listed
   * in retailer-candidates.json, did not. Quotes in
   * store/retailer-check/2026-10-03-candidates-2.md.
   */
  {
    name: 'Aldi', aliases: ['aldi'], windowDays: 60, clockStart: 'purchase',
    policy: 'Aldi · 60 days to bring back anything bought in store for a refund.',
  },
  {
    name: 'FatFace', aliases: ['fatface', 'fat face'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'FatFace · 28 days from delivery (sale items 15), to your home or to a store.',
    gotcha: 'Sale items get 15 days, not 28. FatFace counts from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Richer Sounds', aliases: ['richer sounds', 'richersounds'], windowDays: 30, clockStart: 'purchase', cat: 'audio',
    policy: 'Richer Sounds · 30 days from purchase for a full refund if sealed and unused; opened items may carry a 10% handling fee.',
    gotcha: 'The full refund is for sealed boxes. Open it and a return in mint condition may lose 10% to a handling fee.',
  },
  {
    name: 'Samsung', commonWord: true, aliases: ['samsung'], windowDays: 14, clockStart: 'delivery', cat: 'audio',
    policy: 'Samsung · tell them within 14 days from delivery, then 14 more to send it back.',
    gotcha: 'Samsung counts the 14 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Selfridges', aliases: ['selfridges'], windowDays: 14, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Selfridges · 14 days: from purchase in store, from delivery (or collection) online.',
    gotcha: 'Sale or clearance items bought in store can come back within the 14 days for an exchange or gift card only. An online order counts the 14 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'The Works', commonWord: true, aliases: ['the works', 'theworks'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'The Works · 28 days with a receipt: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  /*
   * Added 3 October 2026, third reading: UK retailers new to the candidates
   * file, read from their own returns pages. Quotes in
   * store/retailer-check/2026-10-03-candidates-3.md.
   */
  {
    name: 'Card Factory', aliases: ['card factory', 'cardfactory'], windowDays: 28, clockStart: 'purchase',
    policy: 'Card Factory · 28 days from purchase with a receipt, in original condition and packaging, for an exchange or refund.',
  },
  {
    name: 'Seasalt', commonWord: true, aliases: ['seasalt', 'seasalt cornwall'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'Seasalt · 28 days from delivery under their voluntary promise.',
    gotcha: 'Seasalt counts the 28 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Mint Velvet', aliases: ['mint velvet', 'mintvelvet'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'Mint Velvet · 28 days for a full refund, unworn.',
  },
  {
    name: 'Hobbs', commonWord: true, aliases: ['hobbs'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Hobbs · 30 days with proof of purchase (sale items 14): from purchase in store, from delivery online.',
    gotcha: 'Sale items get 14 days, not 30. An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Whistles', commonWord: true, aliases: ['whistles'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Whistles · 28 days (sale items 14): from purchase in store, from delivery online. Refunds lose a £1.95 processing fee.',
    gotcha: 'Sale items get 14 days, not 28, and a refund comes back less a £1.95 processing fee. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Jigsaw', commonWord: true, aliases: ['jigsaw'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Jigsaw · 28 days for full-price items: from purchase in store, from delivery online. Sale items 14 days from purchase.',
    gotcha: 'Sale items get 14 days, counted from the day you bought them, not 28. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Boden', aliases: ['boden'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Boden · 30 days from delivery in original condition (sale items 14).',
    gotcha: 'Sale items get 14 days, not 30. Boden counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Gymshark', aliases: ['gymshark'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Gymshark · 30 days in original condition: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Oliver Bonas', aliases: ['oliver bonas', 'oliverbonas'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'Oliver Bonas · most items within 30 days: from purchase in store, from delivery online, whichever is later.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Kurt Geiger', commonWord: true, aliases: ['kurt geiger', 'kurtgeiger'], windowDays: 30, clockStart: 'purchase', cat: 'clothing',
    policy: 'Kurt Geiger · 30 days from purchase for full-price unworn items (sale items 14).',
    gotcha: 'Sale items get 14 days, not 30.',
  },
  {
    name: 'Dune London', aliases: ['dune london', 'dunelondon'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Dune London · 28 days for a refund: from purchase in store, from delivery for a home delivery.',
    gotcha: 'A home delivery counts the 28 days from the day it arrives; a click-and-collect order from the day it was ready to collect. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Crew Clothing', aliases: ['crew clothing', 'crewclothing'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'Crew Clothing · 28 days from purchase (sale items 14), original condition with tags.',
    gotcha: 'Sale items get 14 days, not 28.',
  },
  {
    name: 'Peacocks', commonWord: true, aliases: ['peacocks'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Peacocks · 28 days with a receipt: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Cult Beauty', aliases: ['cult beauty', 'cultbeauty'], windowDays: 30, clockStart: 'delivery', cat: 'beauty',
    policy: 'Cult Beauty · 30 days from delivery, in pristine condition.',
    gotcha: 'Cult Beauty counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Charlotte Tilbury', commonWord: true, aliases: ['charlotte tilbury', 'charlottetilbury'], windowDays: 30, clockStart: 'delivery', cat: 'beauty',
    policy: 'Charlotte Tilbury · 30 days from delivery, unused or gently used, for a full refund.',
    gotcha: 'Charlotte Tilbury counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Beaverbrooks', aliases: ['beaverbrooks'], windowDays: 30, clockStart: 'purchase',
    policy: 'Beaverbrooks · 30 days from purchase, unworn with proof of purchase and original packaging; pre-owned watches 14.',
    gotcha: 'Pre-owned watches get 14 days, not 30.',
  },
  {
    name: 'LEGO', commonWord: true, aliases: ['lego'], windowDays: 35, clockStart: 'delivery',
    policy: 'LEGO · 35 days from delivery to return an order free of charge.',
    gotcha: 'LEGO counts the 35 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Muji', aliases: ['muji'], windowDays: 30, clockStart: 'delivery',
    policy: 'Muji · register a return within 30 days from delivery.',
    gotcha: 'Muji counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Foot Locker', aliases: ['foot locker', 'footlocker'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'Foot Locker · 28 days from delivery, unused and complete.',
    gotcha: 'Foot Locker counts the 28 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Ellis Brigham', aliases: ['ellis brigham', 'ellis-brigham'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Ellis Brigham · 30 days from delivery, new and unused.',
    gotcha: 'Ellis Brigham counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Blacks', commonWord: true, aliases: ['blacks'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Blacks · 28 days: from purchase in store, from delivery (or collection) online. Refurbished items bought online get 14.',
    gotcha: 'Refurbished items bought online get 14 days from delivery, not 28. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Millets', commonWord: true, aliases: ['millets'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Millets · 28 days: from purchase in store, from delivery (or collection) online. Refurbished items bought online get 14.',
    gotcha: 'Refurbished items bought online get 14 days from delivery, not 28. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Trespass', commonWord: true, aliases: ['trespass'], windowDays: 21, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Trespass · 21 days with tags attached: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 21 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Regatta', commonWord: true, aliases: ['regatta'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Regatta · 30 days, unworn: from purchase in store, from delivery online.',
    gotcha: 'An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Mamas & Papas', aliases: ['mamas & papas', 'mamas and papas', 'mamasandpapas'], windowDays: 30, clockStart: 'purchase',
    policy: 'Mamas & Papas · a 30-day returns policy.',
  },
  {
    name: 'JD Williams', aliases: ['jd williams', 'jdwilliams'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'JD Williams · 28 days from delivery, back to their warehouse.',
    gotcha: 'JD Williams counts the 28 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Jacamo', aliases: ['jacamo'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'Jacamo · 28 days from delivery, back to their warehouse.',
    gotcha: 'Jacamo counts the 28 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Topps Tiles', aliases: ['topps tiles', 'toppstiles'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'furniture',
    policy: 'Topps Tiles · 30 days unused in original packaging: from purchase in store, from delivery online. Powdered adhesive and levelling compound 7.',
    gotcha: 'Powdered adhesive and levelling compound get 7 days, not 30. An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Selco', aliases: ['selco'], windowDays: 28, clockStart: 'purchase', cat: 'furniture',
    policy: 'Selco · 28 days with your invoice, some items excluded.',
  },
  {
    name: 'Poundstretcher', aliases: ['poundstretcher'], windowDays: 28, clockStart: 'purchase',
    policy: 'Poundstretcher · 28 days in original condition with proof of purchase.',
  },
  {
    name: 'Levi\'s', commonWord: true, aliases: ['levi\'s', 'levi’s', 'levis'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'Levi’s · 28 days from purchase.',
  },
  {
    name: 'Jack & Jones', commonWord: true, aliases: ['jack & jones', 'jack and jones', 'jackjones'], windowDays: 100, clockStart: 'delivery', cat: 'clothing',
    policy: 'Jack & Jones · 100 days from delivery for an online order.',
    gotcha: 'Jack & Jones counts the 100 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Bershka', aliases: ['bershka'], windowDays: 30, clockStart: 'dispatch', cat: 'clothing',
    policy: 'Bershka · 30 days from dispatch (the shipping confirmation email).',
    gotcha: 'Bershka counts from the shipping confirmation, not the day it arrives — the window is already running when it lands. After the 30 days a return is refunded as a voucher.',
  },
  {
    name: 'Massimo Dutti', aliases: ['massimo dutti', 'massimodutti'], windowDays: 30, clockStart: 'dispatch', cat: 'clothing',
    policy: 'Massimo Dutti · 30 days from dispatch to request a return of an online order.',
    gotcha: 'Massimo Dutti counts from the day the order ships, not the day it arrives — the window is already running when it lands.',
  },
  {
    name: 'Accessorize', commonWord: true, aliases: ['accessorize'], windowDays: 30, clockStart: 'purchase', cat: 'clothing',
    policy: 'Accessorize · 30 days in original condition (sale items 14).',
    gotcha: 'Sale items get 14 days, not 30.',
  },
  {
    name: 'Ann Summers', aliases: ['ann summers', 'annsummers'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'Ann Summers · 28 days from purchase, unworn with tags and hygiene seals intact.',
  },
  {
    name: 'Microsoft Store', aliases: ['microsoft store'], windowDays: 60, clockStart: 'delivery',
    policy: 'Microsoft Store · 60 days from delivery for physical Microsoft products.',
    gotcha: 'Microsoft Store counts the 60 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Appliances Direct', aliases: ['appliances direct', 'appliancesdirect'], windowDays: 30, clockStart: 'delivery', cat: 'kitchen',
    policy: 'Appliances Direct · 30 days from delivery to arrange a return.',
    gotcha: 'Appliances Direct counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Bose', commonWord: true, aliases: ['bose'], windowDays: 30, clockStart: 'delivery', cat: 'audio',
    policy: 'Bose · 30 days from delivery for a return request.',
    gotcha: 'Bose counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Joe Browns', aliases: ['joe browns', 'joebrowns'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'Joe Browns · 28 days from delivery, free.',
    gotcha: 'Joe Browns counts the 28 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Nobody\'s Child', aliases: ['nobody\'s child', 'nobody’s child', 'nobodyschild'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Nobody’s Child · 30 days from delivery for full-price items (sale items 14).',
    gotcha: 'Sale and markdown items get 14 days, not 30. Nobody’s Child counts the 30 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Coast', commonWord: true, aliases: ['coast'], windowDays: 21, clockStart: 'delivery', cat: 'clothing',
    policy: 'Coast · 21 days from the day it arrives, for a refund or store credit.',
    gotcha: 'Coast counts the 21 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Karen Millen', aliases: ['karen millen', 'karenmillen'], windowDays: 21, clockStart: 'delivery', cat: 'clothing',
    policy: 'Karen Millen · 21 days from the day it arrives.',
    gotcha: 'Karen Millen counts the 21 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Lands\' End', aliases: ['lands\' end', 'lands’ end', 'landsend'], windowDays: 90, clockStart: 'purchase', cat: 'clothing',
    policy: 'Lands’ End · 90 days from purchase with proof of purchase.',
  },
  {
    name: 'Toast', commonWord: true, aliases: ['toast'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Toast · 28 days for full-price items (sale items 14): from purchase in store, from delivery online.',
    gotcha: 'Sale items get 14 days, not 28; bought in store, they come back as an exchange or a gift card. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  /*
   * Added 3 October 2026 once a row could hold an online window of its own
   * (`onlineWindowDays`): these four give a different number of days online
   * than in store, and were read and held for want of it. Quotes in
   * store/retailer-check/2026-10-03-candidates.md (Liberty),
   * 2026-10-03-candidates-2.md (New Look) and 2026-10-03-candidates-3.md.
   */
  {
    name: 'Liberty', commonWord: true, aliases: ['liberty london', 'libertylondon', 'liberty'], windowDays: 14, clockStart: 'purchase', onlineWindowDays: 30, onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Liberty · 14 days from purchase in store; 30 days from delivery for an online order.',
    gotcha: 'Bought in the store, it is 14 days, not 30. An online order counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'New Look', aliases: ['new look', 'newlook'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'New Look · 28 days, discounted items included (sale items 14): from the date on your receipt in store, from delivery or collection online.',
    gotcha: 'An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be. Sale items get 14 days: in store for an exchange only.',
  },
  {
    name: 'Snow+Rock', aliases: ['snow+rock', 'snow and rock', 'snowandrock'], windowDays: 30, clockStart: 'purchase', onlineWindowDays: 14, onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Snow+Rock · 30 days from purchase for full-priced products (100 for Explore More members, sale 14); online orders not collected in store, 14 days from delivery.',
    gotcha: 'Sale, clearance and outlet items get 14 days, and an online order delivered to you gets 14 from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be. Explore More members get 100 days on full-priced products bought in store.',
  },
  {
    name: 'Fortnum & Mason', aliases: ['fortnum & mason', 'fortnum and mason', 'fortnums'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'kitchen',
    policy: 'Fortnum & Mason · 30 days from purchase in store, with your receipt; an online or phone order, 30 days from the day you receive it (their goodwill guarantee, beyond the legal 14), counted from delivery.',
    gotcha: 'An online order counts the 30 days from the day it arrives, and once you tell them, it has to go back within 14 days. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  /*
   * Added 3 October 2026, fourth reading: candidates whose pages answered on
   * a later run. Quotes in store/retailer-check/2026-10-03-candidates-4.md.
   */
  {
    name: 'Bonmarché', aliases: ['bonmarché', 'bonmarche'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Bonmarché · 28 days with tags attached (sale items 14): from purchase in store, from delivery online.',
    gotcha: 'Sale items get 14 days from the day you bought them, not 28. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Cotswold Outdoor', aliases: ['cotswold outdoor', 'cotswoldoutdoor'], windowDays: 30, clockStart: 'purchase', onlineWindowDays: 14, onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Cotswold Outdoor · 30 days from purchase for full-priced products (100 for Explore More members, sale 14); online orders not collected in store, 14 days from delivery.',
    gotcha: 'Sale and clearance items get 14 days, and an online order delivered to you gets 14 from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be. Explore More members get 100 days on full-priced products bought in store.',
  },
  {
    name: 'GAME', commonWord: true, aliases: ['game'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'GAME · 28 days: from purchase in store, for a credit note or exchange; from delivery online, by post.',
    gotcha: 'Taken back to a store within the 28 days, you get a credit note or an exchange, not your money back. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Home Bargains', aliases: ['home bargains', 'homebargains'], windowDays: 28, clockStart: 'purchase',
    policy: 'Home Bargains · 28 days from purchase with your receipt, unused, for a full refund or exchange.',
  },
  {
    name: 'Space NK', aliases: ['space nk', 'spacenk'], windowDays: 28, clockStart: 'purchase', cat: 'beauty',
    policy: 'Space NK · 28 days from purchase with proof of purchase, sale items included.',
  },
  /*
   * Added 2 November 2026: candidates whose own pages state the window for
   * the way people buy from them (online-only shops, or both channels), each
   * read twice, independently. Quotes in
   * store/retailer-check/2026-11-02-fetched.md. Shops whose pages state only
   * an online window while they also sell in their own shops stay
   * candidates: a countdown for an in-store purchase would claim a right
   * their page does not give.
   */
  {
    name: 'Office', commonWord: true, aliases: ['office'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Office · full-price items 28 days (sale items 14): from purchase in store, from delivery online. Concessions excluded.',
    gotcha: 'Sale items get 14 days, not 28. An online order counts from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Rixo', commonWord: true, aliases: ['rixo'], windowDays: 14, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Rixo · 14 days: from purchase in store, from delivery online. Sale items bought in store are exchange only.',
    gotcha: 'An online order counts the 14 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Ernest Jones', aliases: ['ernest jones', 'ernestjones'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'Ernest Jones · 30 days: in store from purchase; online from delivery (the period ends 30 days after the day following delivery). Clearance items get an exchange or credit, not a refund; piercing items excluded unless unopened.',
    gotcha: 'Their page gives 30 days in store without saying when they start, so Quids In counts from the day you bought it, the earliest it could be. An online order counts from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'H.Samuel', aliases: ['h.samuel', 'h samuel', 'hsamuel'], windowDays: 30, clockStart: 'purchase', onlineClockStart: 'delivery',
    policy: 'H.Samuel · 30 days: in store from purchase; online from delivery, ending 30 days after the day following delivery. Clearance items get an exchange or credit, not a refund.',
    gotcha: 'Their page gives 30 days in store without saying when they start, so Quids In counts from the day you bought it, the earliest it could be. An online order counts from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Sosandar', aliases: ['sosandar'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'Sosandar · 14 days from delivery. Earrings and face coverings cannot be returned.',
    gotcha: 'Sosandar counts the 14 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'In The Style', commonWord: true, aliases: ['in the style', 'inthestyle'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'In The Style · 14 days from delivery (the day you receive your parcel), unworn. No exchanges.',
    gotcha: 'In The Style counts the 14 days from the day it arrives, not from your order. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Laptops Direct', aliases: ['laptops direct', 'laptopsdirect'], windowDays: 14, clockStart: 'delivery',
    policy: 'Laptops Direct · 14 days from delivery (the day after it arrives) to cancel, in writing. Goods sent back without a written cancellation can cost a £49 fee.',
    gotcha: 'Cancel in writing within the 14 days, counted from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Overclockers UK', aliases: ['overclockers uk', 'overclockers'], windowDays: 14, clockStart: 'delivery',
    policy: 'Overclockers UK · 14 days from delivery once a product has been opened; 30 days from the final delivery if it is unopened and brand new. Unsealed software cannot be returned.',
    gotcha: 'Quids In shows the 14 days that apply once a product is opened. Still sealed, you have 30 days from the last delivery. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Dell', commonWord: true, aliases: ['dell'], windowDays: 14, clockStart: 'delivery',
    policy: 'Dell · 14 days from delivery (or from your order confirmation, if that came later) to ask to cancel and return; then send it back within 14 days.',
    gotcha: 'Dell counts the 14 days from delivery (or your order confirmation, if that came later). Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Thorntons', commonWord: true, aliases: ['thorntons'], windowDays: 14, clockStart: 'delivery', cat: 'kitchen',
    policy: 'Thorntons · 14 days from delivery to cancel an order under £250 that is not personalised, then 14 more to send it back.',
    gotcha: 'The 14 days count from the day it arrives. Personalised gifts and orders of £250 or more are not covered. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Very', commonWord: true, aliases: ['very'], windowDays: 28, clockStart: 'delivery', cat: 'other',
    policy: 'Very · 28 days from delivery for most goods, complete, unused and in the original packaging.',
    gotcha: 'Very counts the 28 days from the day it arrives. Some goods are excluded, and the product page says which. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'JD Sports', aliases: ['jd sports'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'JD Sports · 28 days, with your despatch note. Things bought in a shop go back to a shop.',
    gotcha: 'JD does not say which day its 28 days start, so Quids In counts from the day you bought it, the earliest it can be. Underwear cannot be returned, and swimwear only with its seal intact.',
  },
  {
    name: 'Halfords', aliases: ['halfords'], windowDays: 28, clockStart: 'purchase', cat: 'other',
    policy: 'Halfords · 28 days from purchase, unused, in its original packaging, with proof of purchase (another of its pages says 30). 14 days for a bike.',
    gotcha: 'A bike gets 14 days, not 28, and so does anything refurbished. Halfords says 28 days on one page and 30 on another: Quids In shows the shorter.',
  },
  {
    name: 'Superdrug', aliases: ['superdrug'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'beauty',
    policy: 'Superdrug · 28 days, unused and resalable: from purchase in store, from delivery online. Marketplace items go back to the seller, not to Superdrug.',
    gotcha: 'Medicines, and sealed health and beauty items once opened, cannot be returned. An online order counts the 28 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'The Range', commonWord: true, aliases: ['the range'], windowDays: 14, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'furniture',
    policy: 'The Range · 14 days, unused: from purchase in store, from delivery online. A fee applies if you changed your mind.',
    gotcha: 'Only 14 days, and The Range charges a fee for a change of mind. An online order counts from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Mountain Warehouse', aliases: ['mountain warehouse'], windowDays: 60, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Mountain Warehouse · 60 days: from purchase in store, from delivery online. Bought in store, it goes back to a store.',
    gotcha: 'An online order counts the 60 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Harrods', aliases: ['harrods'], windowDays: 14, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Harrods · 14 days: from purchase in store, from delivery online.',
    gotcha: 'A sale item bought in the shop is refunded to a gift card, not to your card. An online order counts the 14 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Zalando', aliases: ['zalando'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Zalando · 30 days from delivery, unworn with the labels still attached.',
    gotcha: 'Zalando counts the 30 days from the day it arrives. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Temu', aliases: ['temu'], windowDays: 90, clockStart: 'purchase', cat: 'other',
    policy: 'Temu · 90 days from purchase for most things. Some electronics and large appliances get only 45 or 60.',
    gotcha: 'Some electronics and large appliances get 45 or 60 days, not 90. The product’s own page says which, so check it before you rely on the date here.',
  },
  {
    name: 'George at Asda', aliases: ['george at asda', 'george.com'], windowDays: 100, clockStart: 'delivery', cat: 'clothing',
    policy: 'George at Asda · 100 days from delivery or collection for most items ordered on the George website.',
    gotcha: 'This is for George orders made online. Asda groceries and other things follow different rules. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: '& Other Stories', aliases: ['& other stories', 'stories.com'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: '& Other Stories · 28 days from delivery for full-price items. Sale items 14.',
    gotcha: 'Sale and Last Chance items get 14 days, not 28. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Arket', aliases: ['arket'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Arket · 30 days from delivery for full-price items. Sale items 14.',
    gotcha: 'Sale items get 14 days, not 30. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Barker and Stonehouse', aliases: ['barker and stonehouse'], windowDays: 14, clockStart: 'delivery', cat: 'furniture',
    policy: 'Barker and Stonehouse · 14 days from delivery to tell them in writing, then 14 more to return it.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Beauty Bay', aliases: ['beauty bay'], windowDays: 30, clockStart: 'delivery', cat: 'beauty',
    policy: 'Beauty Bay · 30 days from delivery, by post.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Bensons for Beds', aliases: ['bensons for beds'], windowDays: 14, clockStart: 'delivery', cat: 'furniture',
    policy: 'Bensons for Beds · 14 days from delivery for something bought online or by phone.',
    gotcha: 'This is for online and phone orders. Ask in the shop about something bought there. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Birkenstock', commonWord: true, aliases: ['birkenstock'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Birkenstock · 30 days from delivery for orders from Birkenstock itself.',
    gotcha: 'Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Box', commonWord: true, aliases: ['box'], windowDays: 30, clockStart: 'purchase', cat: 'audio',
    policy: 'Box · 30 days from purchase. TVs 14.',
    gotcha: 'It has to be back with Box inside the 30 days, not just posted. A TV gets only 14 days.',
  },
  {
    name: 'BrandAlley', aliases: ['brandalley'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'BrandAlley · 30 days from delivery to get the parcel back to them.',
    gotcha: 'The parcel has to be back inside the 30 days, not just posted. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Bravissimo', aliases: ['bravissimo'], windowDays: 60, clockStart: 'purchase', cat: 'clothing',
    policy: 'Bravissimo · 60 days, labels intact, online or in store. Sale items 28.',
    gotcha: 'Sale items get 28 days, not 60.',
  },
  {
    name: 'Calvin Klein', commonWord: true, aliases: ['calvin klein'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Calvin Klein · 30 days from delivery for orders from Calvin Klein itself.',
    gotcha: 'Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'CeX', aliases: ['cex'], windowDays: 14, clockStart: 'delivery', cat: 'audio',
    policy: 'CeX · 14 days from delivery for an unwanted online order.',
    gotcha: 'This is for online orders. Items with “(s)” in the name cannot be returned. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Cox & Cox', aliases: ['cox & cox'], windowDays: 30, clockStart: 'delivery', cat: 'furniture',
    policy: 'Cox & Cox · 30 days from delivery if you change your mind.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Craghoppers', aliases: ['craghoppers'], windowDays: 30, clockStart: 'purchase', cat: 'clothing',
    policy: 'Craghoppers · 30 days.',
  },
  {
    name: 'Crocs', commonWord: true, aliases: ['crocs'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Crocs · 30 days from delivery, unworn, for orders from Crocs itself. Special collaborations 14.',
    gotcha: 'Special collaborations get 14 days. Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Crocus', commonWord: true, aliases: ['crocus'], windowDays: 14, clockStart: 'delivery', cat: 'other',
    policy: 'Crocus · 14 days from delivery to tell them, then 14 more to return it.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Damart', aliases: ['damart'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'Damart · 14 days from delivery.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Disney Store', aliases: ['disney store'], windowDays: 30, clockStart: 'delivery', cat: 'other',
    policy: 'Disney Store · 30 days from delivery. After 14, the delivery charge is not refunded.',
    gotcha: 'Send it back after the first 14 days and you lose the delivery charge. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Dreams', commonWord: true, aliases: ['dreams'], windowDays: 14, clockStart: 'delivery', cat: 'furniture',
    policy: 'Dreams · 14 days from delivery for unused, unopened bedding.',
    gotcha: 'This is for bedding. Mattresses and beds have their own terms, so check with Dreams. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Dyson', commonWord: true, aliases: ['dyson'], windowDays: 35, clockStart: 'purchase', cat: 'kitchen',
    policy: 'Dyson · 35 days for a machine bought from Dyson itself. Purifiers, fans and heaters 14.',
    gotcha: 'Purifiers, fans, heaters and cosmetics get 14 days, not 35. Bought from another shop, it is that shop’s window that counts.',
  },
  {
    name: 'Emma Bridgewater', aliases: ['emma bridgewater'], windowDays: 30, clockStart: 'delivery', cat: 'kitchen',
    policy: 'Emma Bridgewater · 30 days from delivery.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Euro Car Parts', aliases: ['euro car parts'], windowDays: 60, clockStart: 'purchase', cat: 'other',
    policy: 'Euro Car Parts · 60 days from purchase, unused.',
  },
  {
    name: 'F.Hinds', aliases: ['f.hinds', 'f hinds', 'fhinds'], windowDays: 30, clockStart: 'purchase', cat: 'other',
    policy: 'F.Hinds · 30 days if you change your mind. Personalised and specially ordered items excluded.',
    gotcha: 'Rings outside the standard sizes, and smartwatches once paired, cannot be returned.',
  },
  {
    name: 'Flying Tiger', aliases: ['flying tiger'], windowDays: 14, clockStart: 'delivery', cat: 'other',
    policy: 'Flying Tiger · 14 days from delivery for an online order.',
    gotcha: 'This is for online orders. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Footasylum', aliases: ['footasylum'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'Footasylum · 28 days, in the original shoe box with no tape or labels on it.',
    gotcha: 'Tape or a label on the shoe box itself can cost you the refund.',
  },
  {
    name: 'Freemans', aliases: ['freemans'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'Freemans · 14 days from delivery to arrange the return (another line on its page says 28).',
    gotcha: 'Freemans says 14 days in one place and 28 in another: Quids In shows the shorter. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Funky Pigeon', aliases: ['funky pigeon'], windowDays: 14, clockStart: 'delivery', cat: 'other',
    policy: 'Funky Pigeon · 14 days from delivery for gifts that are not personalised.',
    gotcha: 'Personalised cards and gifts cannot be returned. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Glasses Direct', aliases: ['glasses direct'], windowDays: 120, clockStart: 'dispatch', cat: 'other',
    policy: 'Glasses Direct · 120 days from dispatch.',
    gotcha: 'The 120 days run from the day they were sent out, and the glasses have to be back by then, not just posted.',
  },
  {
    name: 'Goldsmiths', aliases: ['goldsmiths'], windowDays: 14, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'other',
    policy: 'Goldsmiths · 14 days: from purchase in store, from delivery online.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Hughes', commonWord: true, aliases: ['hughes'], windowDays: 14, clockStart: 'delivery', cat: 'kitchen',
    policy: 'Hughes · 14 days from delivery to ask, then 14 more to return it.',
    gotcha: 'Headphones and similar cannot go back once the seal is broken. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'JoJo Maman Bébé', aliases: ['jojo maman bébé', 'jojo maman bebe'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'JoJo Maman Bébé · 14 days from delivery to cancel an online or phone order.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Kiddies Kingdom', aliases: ['kiddies kingdom'], windowDays: 30, clockStart: 'purchase', cat: 'other',
    policy: 'Kiddies Kingdom · 30 days for a refund. After that, up to 365, an exchange or store credit.',
    gotcha: 'The advertised 365 days is for an exchange or credit. Money back stops at 30.',
  },
  {
    name: 'Lenovo', commonWord: true, aliases: ['lenovo'], windowDays: 14, clockStart: 'delivery', cat: 'audio',
    policy: 'Lenovo · 14 days from delivery for orders from Lenovo itself.',
    gotcha: 'Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Littlewoods', aliases: ['littlewoods'], windowDays: 28, clockStart: 'purchase', cat: 'other',
    policy: 'Littlewoods · 28 days, complete, unused and in the original packaging.',
    gotcha: 'Littlewoods does not say which day its 28 days start, so Quids In counts from the day you bought it, the earliest it can be.',
  },
  {
    name: 'Moss', commonWord: true, aliases: ['moss', 'moss bros'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'Moss · 14 days from delivery for something bought online.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Mulberry', commonWord: true, aliases: ['mulberry'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Mulberry · 30 days from delivery for full-price items bought online. Sale items 14.',
    gotcha: 'Sale items get 14 days, not 30. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Phase Eight', aliases: ['phase eight'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Phase Eight · 28 days: from purchase in store, from delivery online. Sale items bought online 14.',
    gotcha: 'A sale item bought online gets 14 days, not 28. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Pro:Direct', aliases: ['pro:direct', 'pro direct', 'prodirectsport'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'Pro:Direct · 28 days from delivery (another line on its page says 30).',
    gotcha: 'Pro:Direct says 28 days in one place and 30 in another: Quids In shows the shorter. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Puma', commonWord: true, aliases: ['puma'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Puma · 30 days from delivery for orders from Puma itself.',
    gotcha: 'Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Radley', commonWord: true, aliases: ['radley'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'Radley · 14 days from delivery.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Reiss', aliases: ['reiss'], windowDays: 28, clockStart: 'purchase', onlineClockStart: 'delivery', cat: 'clothing',
    policy: 'Reiss · 28 days: from purchase in store, from delivery online.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Rohan', commonWord: true, aliases: ['rohan'], windowDays: 14, clockStart: 'delivery', cat: 'clothing',
    policy: 'Rohan · 14 days from delivery to cancel an online order.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Sigma Sports', aliases: ['sigma sports'], windowDays: 30, clockStart: 'purchase', cat: 'other',
    policy: 'Sigma Sports · 30 days from purchase, unused and in original condition.',
  },
  {
    name: 'Silentnight', commonWord: true, aliases: ['silentnight'], windowDays: 14, clockStart: 'delivery', cat: 'furniture',
    policy: 'Silentnight · 14 days from delivery for orders from Silentnight itself.',
    gotcha: 'Its longer comfort offer is an exchange, not a refund. Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Simply Be', commonWord: true, aliases: ['simply be'], windowDays: 28, clockStart: 'delivery', cat: 'clothing',
    policy: 'Simply Be · 28 days from delivery to reach their warehouse.',
    gotcha: 'It has to be back at the warehouse inside the 28 days, not just posted. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'SportsShoes', aliases: ['sportsshoes', 'sportsshoes.com'], windowDays: 100, clockStart: 'delivery', cat: 'clothing',
    policy: 'SportsShoes · 100 days from delivery, labels attached and in the original packaging.',
    gotcha: 'The 100 days start when the first item arrives. The return label fee comes off your refund. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Swoon', commonWord: true, aliases: ['swoon', 'swoon editions'], windowDays: 100, clockStart: 'delivery', cat: 'furniture',
    policy: 'Swoon · 100 days from delivery to decide.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Ted Baker', commonWord: true, aliases: ['ted baker'], windowDays: 28, clockStart: 'purchase', cat: 'clothing',
    policy: 'Ted Baker · 28 days from purchase for an online order from Ted Baker itself.',
    gotcha: 'Counted from the day you bought it, not the day it arrives. Bought from another shop, it is that shop’s window that counts.',
  },
  {
    name: 'The Perfume Shop', aliases: ['the perfume shop'], windowDays: 90, clockStart: 'purchase', onlineClockStart: 'delivery', onlineWindowDays: 30, cat: 'beauty',
    policy: 'The Perfume Shop · 90 days from purchase in store, 30 days from delivery online, unused and unopened.',
    gotcha: 'An online order gets 30 days, not 90. Once opened, it cannot go back. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Tommy Hilfiger', commonWord: true, aliases: ['tommy hilfiger'], windowDays: 30, clockStart: 'delivery', cat: 'clothing',
    policy: 'Tommy Hilfiger · 30 days from delivery for orders from Tommy Hilfiger itself.',
    gotcha: 'Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Tredz', aliases: ['tredz'], windowDays: 90, clockStart: 'delivery', cat: 'other',
    policy: 'Tredz · 90 days from delivery, complete and unused, bikes included.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Tripp', commonWord: true, aliases: ['tripp'], windowDays: 28, clockStart: 'delivery', cat: 'other',
    policy: 'Tripp · 28 days from delivery, unused.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Under Armour', commonWord: true, aliases: ['under armour'], windowDays: 60, clockStart: 'delivery', cat: 'clothing',
    policy: 'Under Armour · 60 days from delivery for orders from Under Armour itself.',
    gotcha: 'Bought from another shop, it is that shop’s window that counts. Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Victorian Plumbing', aliases: ['victorian plumbing'], windowDays: 30, clockStart: 'delivery', cat: 'other',
    policy: 'Victorian Plumbing · 30 days from delivery.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
  {
    name: 'Vision Express', aliases: ['vision express'], windowDays: 100, clockStart: 'purchase', cat: 'other',
    policy: 'Vision Express · 100 days from purchase, online or in store, with proof of purchase.',
  },
  {
    name: 'Waitrose', aliases: ['waitrose'], windowDays: 35, clockStart: 'purchase', cat: 'kitchen',
    policy: 'Waitrose · 35 days, with proof of purchase and in its original packaging. Chilled and frozen food excluded.',
    gotcha: 'Chilled and frozen food, baby food and gift cards cannot be returned.',
  },
  {
    name: 'Zooplus', aliases: ['zooplus'], windowDays: 14, clockStart: 'delivery', cat: 'other',
    policy: 'Zooplus · 14 days from delivery.',
    gotcha: 'Put the arrival date on the receipt and Quids In counts from there; without it the date shown is the earliest it can be.',
  },
] as const;

/** How many retailers the marketing copy may honestly claim. */
/** How many shops the table holds. Not how many have been checked — see
 *  TABLE_CHECKED_ON below, which is the thing that word used to imply. */
export const STORE_COUNT = STORE_POLICIES.length;

/**
 * The day someone last checked all of these against the retailers' own
 * published terms — not the day the file was last edited.
 *
 * `null` until that has actually happened, and the Settings screen says so
 * rather than implying otherwise. It said "20 verified today", which nothing
 * anywhere recorded or could have recorded: this table is maintained by hand
 * and the README's own pre-ship task is to check every entry. Claiming
 * freshness for the data the whole product rests on, on the screen where
 * someone would go to ask about it, is the worst place to be vague.
 *
 * Same shape as the flag the landing page's social proof carried until it was
 * cut, for the same reason: content that is not yet true says so, visibly,
 * until it is.
 */
export const TABLE_CHECKED_ON: string | null = null;

/**
 * The day each shop's window was last read off the shop's OWN returns page.
 *
 * `TABLE_CHECKED_ON` is one date for the whole table, and it stays null until
 * every row has been checked. That left the app with two answers and no third:
 * Settings said the whole list was unchecked when most of it had been read and
 * quoted, and reminders treated every row as checked, so a Currys reminder said
 * "That window has closed" about a number nobody had read off Currys' page.
 *
 * A shop is here only with evidence: test/verified.test.ts finds, in a report
 * under store/retailer-check/ from that day, a sentence quoted from the shop's
 * own site naming the row's number of days. A shop missing from this list is
 * one Kept has not been able to read, and it says so wherever it would
 * otherwise speak for the shop.
 */
export const CHECKED_ON: Readonly<Record<string, string>> = {
  Apple: '2026-10-03',
  'IKEA': '2026-10-03',
  'Uniqlo': '2026-10-03',
  'Next': '2026-11-02',
  'M&S': '2026-10-03',
  'Sports Direct': '2026-10-03',
  'Screwfix': '2026-10-03',
  'B&Q': '2026-10-03',
  'Wickes': '2026-10-03',
  'Decathlon': '2026-10-03',
  'Sainsbury’s': '2026-10-03',
  'Tesco': '2026-10-03',
  'Lidl': '2026-10-03',
  'Fenwick': '2026-10-03',
  'Debenhams': '2026-10-03',
  'River Island': '2026-10-03',
  'Matalan': '2026-10-03',
  'Boohoo': '2026-10-03',
  'PrettyLittleThing': '2026-10-03',
  'Clarks': '2026-10-03',
  'White Stuff': '2026-10-03',
  'Monsoon': '2026-10-03',
  'AllSaints': '2026-10-03',
  'Nike': '2026-10-03',
  'Dunelm': '2026-10-03',
  'B&M': '2026-10-03',
  'Toolstation': '2026-10-03',
  'Habitat': '2026-10-03',
  'The Body Shop': '2026-10-03',
  'Argos': '2026-10-28',
  'ASOS': '2026-10-28',
  'H&M': '2026-10-28',
  'Lookfantastic': '2026-10-03',
  'Holland & Barrett': '2026-10-03',
  'Go Outdoors': '2026-10-03',
  'Pets at Home': '2026-11-02',
  'Aldi': '2026-10-03',
  'FatFace': '2026-10-03',
  'Richer Sounds': '2026-10-03',
  'Samsung': '2026-10-03',
  'Selfridges': '2026-10-03',
  'The Works': '2026-10-03',
  'Card Factory': '2026-10-03',
  'Seasalt': '2026-10-03',
  'Mint Velvet': '2026-10-03',
  'Hobbs': '2026-10-03',
  'Whistles': '2026-10-03',
  'Jigsaw': '2026-10-03',
  'Boden': '2026-10-03',
  'Gymshark': '2026-10-03',
  'Oliver Bonas': '2026-10-03',
  'Kurt Geiger': '2026-10-03',
  'Dune London': '2026-11-02',
  'Crew Clothing': '2026-10-03',
  'Peacocks': '2026-10-03',
  'Cult Beauty': '2026-10-03',
  'Charlotte Tilbury': '2026-10-03',
  'Beaverbrooks': '2026-10-03',
  'LEGO': '2026-10-03',
  'Muji': '2026-10-03',
  'Foot Locker': '2026-10-03',
  'Ellis Brigham': '2026-10-03',
  'Blacks': '2026-10-03',
  'Millets': '2026-10-03',
  'Trespass': '2026-10-03',
  'Regatta': '2026-10-03',
  'Mamas & Papas': '2026-10-03',
  'JD Williams': '2026-10-03',
  'Jacamo': '2026-10-03',
  'Topps Tiles': '2026-10-03',
  'Selco': '2026-10-03',
  'Poundstretcher': '2026-10-03',
  "Levi's": '2026-10-03',
  'Jack & Jones': '2026-10-03',
  'Bershka': '2026-10-03',
  'Massimo Dutti': '2026-10-03',
  'Accessorize': '2026-10-03',
  'Ann Summers': '2026-10-03',
  'Microsoft Store': '2026-10-03',
  'Appliances Direct': '2026-10-03',
  'Bose': '2026-10-03',
  'Joe Browns': '2026-10-03',
  "Nobody's Child": '2026-10-03',
  'Coast': '2026-10-03',
  'Karen Millen': '2026-10-03',
  "Lands' End": '2026-10-03',
  'Toast': '2026-10-03',
  'Liberty': '2026-10-03',
  'New Look': '2026-11-02',
  'Snow+Rock': '2026-10-03',
  'Fortnum & Mason': '2026-11-02',
  'Bonmarché': '2026-10-03',
  'Cotswold Outdoor': '2026-10-03',
  'GAME': '2026-10-03',
  'Home Bargains': '2026-10-03',
  'Space NK': '2026-10-03',
  'John Lewis': '2026-11-02',
  'Boots': '2026-11-02',
  'Office': '2026-11-02',
  'Rixo': '2026-11-02',
  'Ernest Jones': '2026-11-02',
  'H.Samuel': '2026-11-02',
  'Sosandar': '2026-11-02',
  'In The Style': '2026-11-02',
  'Laptops Direct': '2026-11-02',
  'Overclockers UK': '2026-11-02',
  'Dell': '2026-11-02',
  'Thorntons': '2026-11-02',
  'Very': '2026-12-25',
  'JD Sports': '2026-12-25',
  'Halfords': '2026-12-25',
  'Superdrug': '2026-12-25',
  'The Range': '2026-12-25',
  'Mountain Warehouse': '2026-12-25',
  'Harrods': '2026-12-25',
  'Zalando': '2026-12-25',
  'Temu': '2026-12-25',
  'George at Asda': '2026-10-03',
  '& Other Stories': '2026-12-26',
  'Arket': '2026-12-26',
  'Barker and Stonehouse': '2026-12-26',
  'Beauty Bay': '2026-12-26',
  'Bensons for Beds': '2026-12-26',
  'Birkenstock': '2026-12-26',
  'Box': '2026-12-26',
  'BrandAlley': '2026-12-26',
  'Bravissimo': '2026-12-26',
  'Calvin Klein': '2026-12-26',
  'CeX': '2026-12-26',
  'Cox & Cox': '2026-12-26',
  'Craghoppers': '2026-12-26',
  'Crocs': '2026-12-26',
  'Crocus': '2026-12-26',
  'Damart': '2026-12-26',
  'Disney Store': '2026-12-26',
  'Dreams': '2026-12-26',
  'Dyson': '2026-12-26',
  'Emma Bridgewater': '2026-12-26',
  'Euro Car Parts': '2026-12-26',
  'F.Hinds': '2026-12-26',
  'Flying Tiger': '2026-12-26',
  'Footasylum': '2026-12-26',
  'Freemans': '2026-12-26',
  'Funky Pigeon': '2026-12-26',
  'Glasses Direct': '2026-12-26',
  'Goldsmiths': '2026-12-26',
  'Hughes': '2026-12-26',
  'JoJo Maman Bébé': '2026-12-26',
  'Kiddies Kingdom': '2026-12-26',
  'Lenovo': '2026-12-26',
  'Littlewoods': '2026-12-26',
  'Moss': '2026-12-26',
  'Mulberry': '2026-12-26',
  'Phase Eight': '2026-12-26',
  'Pro:Direct': '2026-12-26',
  'Puma': '2026-12-26',
  'Radley': '2026-12-26',
  'Reiss': '2026-12-26',
  'Rohan': '2026-12-26',
  'Sigma Sports': '2026-12-26',
  'Silentnight': '2026-12-26',
  'Simply Be': '2026-12-26',
  'SportsShoes': '2026-12-26',
  'Swoon': '2026-12-26',
  'Ted Baker': '2026-12-26',
  'The Perfume Shop': '2026-12-26',
  'Tommy Hilfiger': '2026-12-26',
  'Tredz': '2026-12-26',
  'Tripp': '2026-12-26',
  'Under Armour': '2026-12-26',
  'Victorian Plumbing': '2026-12-26',
  'Vision Express': '2026-12-26',
  'Waitrose': '2026-12-26',
  'Zooplus': '2026-12-26',
};

/**
 * How long a check stays worth quoting.
 *
 * Our judgement, not a fact, so no test asserts the number — what is asserted
 * is the property: that there IS an expiry and that it bites. A year is the
 * unit retailers themselves review terms in, and it is long enough that the
 * caveat means something when it appears.
 */
const CHECK_GOOD_FOR_DAYS = 365;

export type TableCheck =
  | { state: 'never' }
  | { state: 'fresh'; on: Date }
  | { state: 'stale'; on: Date };

/**
 * What the Settings row may honestly say about the table.
 *
 * `TABLE_CHECKED_ON` was added because "20 verified today" claimed a freshness
 * nothing recorded. It fixed the claim and stopped one step short: a date, once
 * set, sits there forever. Measured — with the date at 3 September 2026, the
 * row reads "20 shops · checked 3 September 2026" on the 4th and reads exactly
 * the same in 2029, presented as reassurance on the screen where somebody goes
 * to ask how current the data is.
 *
 * That matters here more than it would elsewhere: this table is maintained by
 * hand, and the app has a whole policy feed precisely BECAUSE shops change
 * their windows. A check that is three years old is not a check.
 *
 * A date in the future reads as fresh rather than stale. A device clock behind
 * the day of the check is the ordinary cause, and calling a check that has just
 * happened "old" would be the worse mistake of the two.
 */
export function tableCheck(today: Date, checkedOn: string | null = TABLE_CHECKED_ON): TableCheck {
  if (checkedOn === null) return { state: 'never' };
  const on = fromISODate(checkedOn);
  const age = daysBetween(on, today);
  return age > CHECK_GOOD_FOR_DAYS ? { state: 'stale', on } : { state: 'fresh', on };
}

/**
 * When this shop's window was last read off its own page, if that was within
 * the year a check stays good for; otherwise null.
 */
export function shopCheckedOn(name: string, today: Date = new Date(), checked: Readonly<Record<string, string>> = CHECKED_ON): Date | null {
  const on = checked[name];
  if (!on) return null;
  return tableCheck(today, on).state === 'fresh' ? fromISODate(on) : null;
}

/** How many of the table's shops have a current check, and which do not. */
export function checkedCount(today: Date = new Date(), checked: Readonly<Record<string, string>> = CHECKED_ON): { checked: number; total: number; unchecked: string[] } {
  const unchecked = STORE_POLICIES.filter((s) => !shopCheckedOn(s.name, today, checked)).map((s) => s.name);
  return { checked: STORE_POLICIES.length - unchecked.length, total: STORE_POLICIES.length, unchecked };
}

const BY_ALIAS = new Map<string, StorePolicy>();
for (const s of STORE_POLICIES) for (const a of s.aliases) BY_ALIAS.set(a, s);

/**
 * The sentence a receipt carries about its return window.
 *
 * Derived from the shop AND the window together, because they are one fact
 * stated two ways and they were drifting apart. A receipt keeps its own
 * `windowDays` — the terms it was bought under, which is right — and it also
 * kept the table's sentence whatever happened to that number: editing a Boots
 * receipt from 35 days to 20 left the detail screen showing RETURN BY 9 Sept
 * above a STORE POLICY card reading "Boots · 35 days". Fifteen days apart, on
 * one screen, and the card is the wording someone repeats at a counter — so
 * the number they would act on was the wrong one, in the direction that makes
 * them late.
 *
 * The table's own wording is used only while the window still matches it.
 * Anything else says what the receipt actually holds and admits it is not
 * verified. One function, so the add screen and the edit screen cannot phrase
 * the same situation differently — which they already did.
 */
/**
 * The sentence a receipt carries, matching the window it was actually given.
 *
 * Three provenances now, and the third arrived the day the Add screen started
 * taking its window from the policy feed. Before that a window differing from
 * the table could only have been typed by the person, so one fallback covered
 * it: "as entered, not verified". Said of a number the app took from its own
 * policy watch, that is simply untrue — it tells someone to go and check a
 * receipt against a figure the app is more confident in than the one it
 * shipped with, and it hides where the number came from on the one screen that
 * explains the deadline.
 */
const FROM_A_POLICY_CHANGE = 'from a policy change on';

export function policyFor(store: string, windowDays: number, changedOn: string | undefined, distance: boolean): string {
  const known = findStore(store);
  if (known && windowFor(known, distance) === windowDays) return known.policy;
  if (changedOn) {
    return `${store} · ${windowDays}-day return window, ${FROM_A_POLICY_CHANGE} ${fmtDateLong(fromISODate(changedOn))}.`;
  }
  return `${store} · ${windowDays}-day return window — as entered, not verified. Check the receipt.`;
}

/**
 * Whether a receipt's window is one Kept has checked: the shop is in the
 * table and the window is the table's, or it came from a cited policy change.
 *
 * Everything else is a guess or a number typed in, and the two cannot be told
 * apart once saved — "as entered, not verified" covers both. Most shops a
 * person uses are not in the table, so most windows are this kind, and a
 * reminder that says "Today is the last day" about one is stating a guess as
 * fact in the one place a person acts on without opening the app.
 */
export function windowChecked(r: { store: string; windowDays: number; policy: string; distance: boolean }, today: Date = new Date()): boolean {
  const known = findStore(r.store);
  if (!known) return false;
  // A window from a cited policy change was checked when the change was.
  if (r.policy.includes(FROM_A_POLICY_CHANGE)) return true;
  // A row nobody has read off the shop's own page is Kept's guess, however
  // confidently it is written: Currys' 14 days among them.
  if (!shopCheckedOn(known.name, today)) return false;
  // The window for the way it was bought: Liberty's in-store number on an
  // online order is a number Kept has checked, but not for that order.
  return windowFor(known, r.distance) === r.windowDays;
}

/**
 * The window a purchase from this shop gets: the online one for an order
 * placed online, when the shop has one; otherwise the shop's window. The
 * twin of `clockFor`, read by the Add screen and by every check of whether a
 * saved window is the shop's.
 */
export function windowFor(policy: Pick<StorePolicy, 'windowDays' | 'onlineWindowDays'>, distance: boolean): number {
  return distance ? (policy.onlineWindowDays ?? policy.windowDays) : policy.windowDays;
}

/**
 * The clock a purchase from this shop runs: the online one for an order
 * placed online, when the shop has one; otherwise the shop's clock. One rule,
 * read by the Add and Edit screens, the saved receipt and the Detail screen.
 */
export function clockFor(policy: Pick<StorePolicy, 'clockStart' | 'onlineClockStart'>, distance: boolean): StorePolicy['clockStart'] {
  return distance ? (policy.onlineClockStart ?? policy.clockStart) : policy.clockStart;
}

/**
 * The shop's own name for whatever someone typed.
 *
 * A receipt's `store` is not only a label: `assess` matches a policy update's
 * `affectsStores` against it exactly, so a receipt saved as "boots" is a
 * receipt every change Boots publishes silently misses — no banner, no flag on
 * the Watch tab — while the same receipt happily carries Boots' verified
 * 35-day policy text, because `findStore` is case-insensitive and the rest of
 * the app was not.
 */
export function canonicalStoreName(typed: string): string {
  return findStore(typed)?.name ?? typed.trim();
}

export function findStore(name: string): StorePolicy | undefined {
  return BY_ALIAS.get(name.trim().toLowerCase());
}

/**
 * Longest alias first, so "john lewis" is not swallowed by a future "john"
 * and "marks and spencer" beats a bare "m&s" appearing later in the same
 * email footer.
 */
export const ALIASES_BY_LENGTH: readonly { alias: string; store: StorePolicy }[] = [...BY_ALIAS.entries()]
  .map(([alias, store]) => ({ alias, store }))
  .sort((a, b) => b.alias.length - a.alias.length);
