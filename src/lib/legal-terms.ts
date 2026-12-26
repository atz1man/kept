/**
 * Parliament's numbers and the sentences that state them, with nothing behind
 * them.
 *
 * Apart from `legal.ts`, which applies them to a receipt and so needs the
 * receipt's shop, and so every shop: the rights page quotes these and downloaded
 * the whole shop table to do it. `legal.ts` re-exports them, so there is still
 * one telling of each.
 */

/**
 * Consumer Rights Act 2015, s.22 — every purchase, faulty goods only.
 *
 * Exported because the landing page states it in prose, and a statutory number
 * quoted in two places is a number that can disagree with itself. Pinned by a
 * test as a literal, on this codebase's rule that a threshold WE chose is not
 * a fact but one Parliament chose is — the same call as `MAX_PENDING` at 64
 * because that is iOS's, and `AA_TEXT` at 4.5 because that is WCAG's.
 */
export const REJECT_DAYS = 30;

/** Consumer Contracts Regs 2013 — distance and off-premises only, any reason. */
export const COOLING_OFF_DAYS = 14;

/**
 * And how long there is to actually send it back once cancelled — reg. 35(4):
 * without undue delay, and no later than 14 days after telling the trader.
 *
 * Its own constant although it is also fourteen, because it is a DIFFERENT
 * fourteen. The cancellation period and the return period are separate
 * provisions that could move apart, and one constant serving both would
 * quietly rewrite the sentence about sending the goods back the day somebody
 * changed the sentence about cancelling.
 */
export const RETURN_AFTER_CANCEL_DAYS = 14;

/**
 * How long after something went back it is worth asking whether the money
 * came. Fourteen days is the Consumer Contracts Regulations' limit for
 * refunding a cancelled online order once the goods are back (reg. 34), and a
 * common shop promise besides; after it, a missing refund is worth chasing.
 *
 * Here with the statute's other periods rather than in alerts.ts, where it
 * started: the refund reminder now asks refund-chase.ts whether reg. 34
 * applies, and refund-chase.ts and cancel-notice.ts read this number, so
 * keeping it in alerts.ts would have made those files import each other.
 */
export const REFUND_CHASE_DAYS = 14;

/** Reg. 28(1)(e), in the words the cooling-off sentence carries for toiletries and cosmetics. */
export const SEALED_EXCEPTION = 'Not for sealed toiletries or cosmetics once the seal is broken.';

/**
 * The extension nobody is told about, said where it is worth money.
 *
 * Regulation 31 of the 2013 Regulations: if the trader did not give the
 * consumer the cancellation information the Regulations require, the
 * cancellation period does not simply end. Supply it late and the period runs
 * 14 days from then; never supply it and the period ends twelve months after
 * it otherwise would have. So an expired cooling-off is not always an expired
 * cooling-off, and the app was closing the door on it.
 *
 * Stated only in the EXPIRED case, and as something to check rather than a
 * conclusion, because whether the shop gave that information is a fact only
 * the buyer has. While the right is plainly live there is nothing here worth
 * the words.
 */
export const UNTOLD_EXTENSION =
  'If the shop never told you about this right in writing, the law can extend it by up to a year — worth checking what came with the order.';

/**
 * What remains once the short-term right to reject has passed.
 *
 * Both jurisdictions, because the app is sold UK-wide and a Scottish reader
 * given only "six years in England and Wales" is given no number at all. The
 * periods are the Limitation Act 1980's six years and the Prescription and
 * Limitation (Scotland) Act 1973's five. Exported so the rights page says the
 * same sentence the detail screen does, rather than a second telling of it.
 */
export const LATER_FAULTS =
  'you can still ask for a free repair or replacement if a fault appears, for up to six years in England and Wales, five in Scotland.';

/**
 * Consumer Rights Act 2015, s.19(14)-(15): goods that turn out faulty within
 * this many months of delivery are taken not to have been right on the day
 * they were delivered, unless the shop proves otherwise. After it, proving
 * the fault was there from the start falls to the buyer.
 *
 * The most useful date in the second half of a purchase's life, and the app
 * never said it: once the thirty days went, the screen offered "a free repair
 * or replacement for up to six years" as if those years were all alike, when
 * in the first stretch of them the shop has to disprove the fault and after
 * it the buyer has to prove it. Parliament's number, pinned as a literal.
 */
export const PRESUMED_FAULT_MONTHS = 6;

/**
 * The rule in general, for the rights page, which states it without a
 * purchase to date it from. Exported for the same reason `LATER_FAULTS` is:
 * one telling of a legal rule, not two.
 */
export const PRESUMED_FAULT_RULE =
  `For the first ${PRESUMED_FAULT_MONTHS} months after you have it, a fault is taken to have been there from the start, so it is for the shop to show it was not. After that, it is for you to show it was.`;

export const LEGAL_DISCLAIMER = 'Guidance, not legal advice.';
