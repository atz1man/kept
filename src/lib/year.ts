import { addMonths, daysBetween, fromISODate } from './dates';
import { protectionStages, type ProtectionStage } from './protection';
import { countsAsMoney, derive, refundOf } from './receipts';
import { sumPence } from './money';
import type { Receipt } from './types';

/**
 * What the app has done for its owner over the last twelve months, in three
 * figures: the money that came back, what is still covered, and the next
 * cover to run out.
 *
 * The app tracked each deadline and never added them up. "Kept back so far"
 * is one number with no period and no story; what a guarantee is worth is
 * invisible until something breaks. This is the answer to "is it earning its
 * place?", from the receipts already held — nothing new is recorded.
 *
 * The same rules as the totals on the home screen: samples count only while
 * they are all there is (`countsAsMoney`), a swap recovered no money
 * (`refundOf`), and "covered" means a clock that `protectionStages` says is
 * still running — the guarantee, or one of the two legal rights about faults.
 * The shop's own change-of-mind window is not cover: it is the deadline the
 * rest of the screen is about.
 */
export interface YearSummary {
  /** The first day of the twelve months, inclusive. */
  since: Date;
  /** Money back from returns made in the period, in pence. */
  recovered: number;
  /** How many returns that was. */
  returns: number;
  /** Things still in hand with a guarantee or a faulty-goods right running. */
  covered: number;
  /** What those things cost, in pence. */
  coveredValue: number;
  /** The cover that ends soonest among them, or null when nothing is covered. */
  nextToEnd: { id: string; item: string; stage: ProtectionStage } | null;
  /** True when every figure is about the samples, not the owner's own receipts. */
  samples: boolean;
}

const COVER: readonly ProtectionStage['key'][] = ['reject', 'presumed', 'guarantee'];

export function yearSummary(receipts: readonly Receipt[], today: Date): YearSummary {
  const since = addMonths(today, -12);
  const counts = countsAsMoney(receipts);
  const mine = receipts.filter(counts);

  // A return with no day recorded is dated by its purchase, which is the
  // latest it can have happened after: it is in the period if that is.
  const back = mine.filter((r) => r.status === 'returned' && daysBetween(since, fromISODate(r.returnedOn ?? r.purchasedOn)) >= 0);

  let covered = 0;
  const values: number[] = [];
  let nextToEnd: YearSummary['nextToEnd'] = null;
  for (const r of mine) {
    const live = protectionStages(r, today, derive(r, today)).filter((s) => s.live && COVER.includes(s.key));
    if (live.length === 0) continue;
    covered += 1;
    values.push(r.amount);
    // Stages come soonest first, so the first live one is this receipt's next.
    if (!nextToEnd || daysBetween(live[0].ends, nextToEnd.stage.ends) > 0) nextToEnd = { id: r.id, item: r.item, stage: live[0] };
  }

  return {
    since,
    recovered: sumPence(back.map(refundOf)),
    returns: back.filter((r) => !r.exchanged).length,
    covered,
    coveredValue: sumPence(values),
    nextToEnd,
    samples: mine.length > 0 && mine.every((r) => r.demo),
  };
}
