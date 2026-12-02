import { addDays, daysBetween, fromISODate } from './dates';
import { COOLING_OFF_DAYS, PRESUMED_FAULT_MONTHS, presumedFaultEnds, REJECT_DAYS } from './legal';
import { deadlineIsFloor, type DerivedReceipt } from './receipts';
import type { Receipt } from './types';
import { possessive } from './words';

/**
 * Everything that covers a purchase, on one line, in the order it runs out.
 *
 * The receipt screen held these clocks in three places: the shop's window in a
 * ring, the legal rights in a panel of prose below the buttons, and the
 * guarantee in a chip under that. Each was right and none could be compared
 * with another at a glance — which is the question the screen exists to
 * answer: "what do I still have, and what goes next?"
 *
 * Dates only, from the same constants and the same starting day every other
 * surface reads (`firstToClose` in legal.ts): the legal clocks run from the day
 * the goods arrived, the shop's from whatever it counts from, the guarantee
 * from purchase. The six-year claim is left off: it has no single end date
 * (six years in England and Wales, five in Scotland), and a line that draws
 * one would be stating a number the law does not.
 */
export type ProtectionKey = 'shop' | 'cancel' | 'reject' | 'presumed' | 'guarantee';

export interface ProtectionStage {
  key: ProtectionKey;
  /** What it lets you do, in the words a person would use. */
  title: string;
  /** Whose rule it is, said small. */
  source: string;
  /** The last day it holds — inclusive. */
  ends: Date;
  /** Whole days from today to `ends`; negative once it has ended. */
  daysLeft: number;
  live: boolean;
  /** True where the date is the earliest it could be, because the day the clock started is not known. */
  hedged: boolean;
}

/**
 * The stages for a receipt that is still in hand — active, or being kept.
 * Nothing for one that has gone back: its clocks are history, and the screen
 * says where the money is instead.
 *
 * A kept receipt drops the two change-of-mind stages (the shop's window and,
 * online, the right to cancel): the person has said they are not using them,
 * and the screen above already says "Keeping it".
 */
export function protectionStages(r: Receipt, today: Date, d: DerivedReceipt): ProtectionStage[] {
  if (r.status !== 'active' && r.status !== 'kept') return [];
  const known = !r.distance || r.arrivedOn !== undefined;
  const from = fromISODate(r.arrivedOn ?? r.purchasedOn);
  const stage = (key: ProtectionKey, title: string, source: string, ends: Date, hedged: boolean): ProtectionStage => {
    const daysLeft = daysBetween(today, ends);
    return { key, title, source, ends, daysLeft, live: daysLeft >= 0, hedged };
  };

  const stages: ProtectionStage[] = [];
  if (r.status === 'active') {
    stages.push(stage('shop', 'Send it back for any reason', `${possessive(r.store)} own returns window`, d.deadline, deadlineIsFloor(r)));
    if (r.distance) {
      stages.push(stage('cancel', 'Cancel the order for any reason', `${COOLING_OFF_DAYS} days by law, for anything bought online`, addDays(from, COOLING_OFF_DAYS), !known));
    }
  }
  stages.push(stage('reject', 'Full refund if it is faulty', `${REJECT_DAYS} days by law, wherever you bought it`, addDays(from, REJECT_DAYS), !known));
  stages.push(stage('presumed', 'A fault is taken to have been there from the start', `${PRESUMED_FAULT_MONTHS} months by law — the shop has to show it was not`, presumedFaultEnds(from), !known));
  if (d.warranty) {
    stages.push(stage('guarantee', 'Free repairs under the guarantee', `${d.warranty.months}-month guarantee, from the day you bought it`, d.warranty.ends, false));
  }
  // In the order they run out; equal dates keep the order above, which leads
  // with the any-reason rights a person is usually asking about.
  return stages
    .map((s, i) => ({ s, i }))
    .sort((a, b) => daysBetween(b.s.ends, a.s.ends) || a.i - b.i)
    .map(({ s }) => s);
}

/**
 * Past its date, but the date was only the earliest it could end: an online
 * order with no arrival day recorded, or a shop that counts from delivery.
 * It may still be running, and the screen must not call it ended — the same
 * care `passedDeadline` takes on the Add card and the ring takes with "open?".
 */
export function mayStillRun(s: ProtectionStage): boolean {
  return !s.live && s.hedged;
}

/** The first stage still running: the one the screen should point at. */
export function nextToEnd(stages: readonly ProtectionStage[]): ProtectionStage | null {
  return stages.find((s) => s.live) ?? null;
}

/**
 * How long is left, in the fewest words that are still true: days while it is
 * close, months once days stop meaning anything, years beyond that.
 *
 * Never "days left": the receipt screen says that once, of the return window,
 * and a second countdown in the same words reads as the same clock.
 */
export function remainingWords(daysLeft: number): string {
  if (daysLeft < 0) return 'Ended';
  if (daysLeft === 0) return 'Ends today';
  if (daysLeft === 1) return '1 day';
  if (daysLeft < 60) return `${daysLeft} days`;
  const months = Math.floor(daysLeft / 30.44);
  if (months < 24) return `${months} months`;
  const years = Math.floor(months / 12);
  return `${years} years`;
}
