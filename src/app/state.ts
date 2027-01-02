import { useEffect, useReducer, useRef, useState } from 'react';
import { alertKey, inheritedKeys, movedRungs, pruneSent, remindedBeforeWindow } from '../lib/alerts';
import { planAlerts, recordLate, type PlannedAlert } from '../lib/schedule';
import { embedded } from '../lib/embed';
import { isNative } from '../lib/mirror';
import { cleanupPhotos } from '../lib/photos';
import { onNotificationTap, syncScheduled } from './schedule-native';
import { writeWidget } from './widget-native';
import { listInbox, readAllWaiting, readInbox, removeWaiting, type InboxEntry } from './share-inbox-native';
import { openAtOnce, type WaitingOrder } from '../lib/share-inbox';
import { widgetSnapshot } from '../lib/widget-snapshot';
import { askForReview } from './purchases';
import { celebrationLeft, shouldAskForReview, type ReviewAsked } from '../lib/review-prompt';
import { addDays, currentDay, daysBetween, fromISODate, toISODate, ukDay } from '../lib/dates';
import { REPLY_DAYS } from '../lib/fault-letter';
import { collectedShare, sharedTextFrom, strippedShareUrl } from '../lib/share';
import { canSplit, splitReceipt, validSplit } from '../lib/split';
import { awaitingArrival, countsAsMoney, deadlineIsFloor, derive, makeReceiptId, refundOf, swapInFate } from '../lib/receipts';
import { mergeBackup, type ImportSummary, type RestoreReport } from '../lib/backup';
import { windowStartFor } from '../lib/draft';
import { readReturnRef } from '../lib/refund-chase';
import { readLetterName } from '../lib/sign-off';
import { freshState, load, onExternalChange, save, setAsideIds, type KeptState, type Settings } from '../lib/storage';
import { seedUpdates } from '../lib/seed';
import { quotaFull as quotaFullFor } from '../lib/quota';
import { ONBOARDING_STEPS } from './screens/Onboarding';
import { capsLibrary, offerFor, type Offer } from '../lib/pricing';
import { noteFor, ownershipNote, planAfter, rememberedPrice, STORE_ASKING, type Outcome, type Ownership, type Shelf, type StoreView } from '../lib/app-store';
import type { PolicyUpdate, Receipt, Screen } from '../lib/types';

export interface AppState extends KeptState {
  screen: Screen;
  /** An order email shared in from another app, waiting for the Add screen. */
  sharedText: string | null;
  /** A PDF or picture shared in from another app on iPhone, waiting for the Add screen. */
  sharedFile?: File | null;
  /** Counts shares that arrived while the app was open, so Add starts afresh for each. */
  shareId?: number;
  /** Orders waiting on this iPhone to be checked and saved (lib/share-inbox.ts). */
  waiting?: WaitingOrder[];
  /** The waiting order Add was opened with. */
  openWaiting?: string | null;
  /** Waiting orders saved or removed: off the list at once, off the phone when the library is written. */
  spentWaiting?: string[];
  /**
   * Waiting orders just taken off the list by hand, while "Undo" is on offer.
   * They are still on the phone: each may be the only copy of an order, so
   * nothing is deleted until the offer has gone. If the app is closed first
   * they are back on the list, which is the safe way for that to fail.
   */
  justRemoved?: WaitingOrder[] | null;
  /**
   * The waiting order `justAdded` was made from, kept on the phone as long as
   * its undo is on offer: Undo used to take the receipt away with the email it
   * was made from already deleted, and the order was gone altogether.
   */
  savedFrom?: WaitingOrder | null;
  /** Of `spentWaiting`, the ones the person said to get rid of: told about if the phone will not. */
  unwanted?: string[];
  /** How many the phone would not delete, said on the waiting list until the next thing is done. */
  notRemoved?: number;
  /** How a Siri or Shortcuts action asked Add to start — the paste box or the camera — until Add has. */
  intentStart?: 'paste' | 'scan';
  /** True in the landing page's demo, framed or not (see embed.ts): nothing is read or written to disk. */
  embedded: boolean;
  /**
   * The receipt just deleted, held only long enough to offer it back.
   * Deliberately not persisted: if the app is closed during the window the
   * delete stands, which is the safer reading of walking away.
   */
  justDeleted: Receipt | null;
  /**
   * The receipts just settled as kept in one tap from WINDOW CLOSED, held
   * only long enough to offer them back — the same timed undo as a delete,
   * and for the same reason: one tap moved several rows at once.
   */
  justKept: string[] | null;
  /**
   * The receipt just saved, held only long enough to offer it back. Saving
   * dropped the person on the list with nothing to say it had worked, or
   * where the new row went, and a receipt saved from the wrong email could be
   * removed only by finding it and deleting it.
   */
  justAdded: string | null;
  /**
   * The receipt just marked returned, and what it was before, held only long
   * enough to offer it back. The swipe that marks a return is a one-finger
   * gesture on a row you might have meant to open, so it fires by accident;
   * delete had an undo and this, the easier one to trigger, did not. `was`
   * because a kept item can be returned after all, and undoing that must put
   * it back under KEEPING IT with its date, not into the deadlines.
   */
  justReturned: { id: string; was: Pick<Receipt, 'status' | 'keptOn'> } | null;
  /** Marked as posted back, offered back from the bar — the swipe on an online order lands here. */
  justSent: string | null;
  /**
   * A swap just taken back with "Not swapped after all", held long enough to
   * offer it back: the day the original went, and the receipt the swap had
   * produced. That tap removes a receipt, and every other tap here that
   * removes one has an undo — this one did not, and it was the one that could
   * take a refund with it.
   */
  justUnswapped: { id: string; returnedOn?: string; swapIns: Receipt[] } | null;
  /**
   * The receipt just swapped, while "Undo" is on offer. A swap was the one
   * settling tap with no undo bar: it opened a new receipt carrying the same
   * name and dates, so it looked as if nothing had happened, and the way back
   * ("Not swapped after all") sat on the other receipt's screen.
   */
  justSwapped?: string | null;
  /**
   * What the last restore did, for the sentence under the button. Decided by
   * the reducer, because the reducer is what did it: the screen used to merge
   * a copy of the receipts it had rendered with, after waiting for the file.
   */
  restored: RestoreReport | null;
  /**
   * Whether the policy list fetched this time was refused: signed with a key
   * other than the one this build trusts, or not signed at all once a key is
   * set (lib/feed-signature.ts). The list kept is the one already held, which
   * is right, but the Watch screen said it was "fetched each time you open
   * the app" as though what was on it had just arrived. Not saved: the next
   * launch checks again, and only that answer is true of it.
   */
  feedRefused?: boolean;
  /** The receipt open on the detail screen. */
  selId: string | null;
  obStep: number;
  /**
   * The refund the celebrate screen is showing; null when it is not showing
   * one.
   *
   * `inTime` and `warned` are recorded at the moment of the return because
   * the screen was asserting both of them unconditionally. It said "Recovered
   * from IKEA before the window closed" on a receipt whose window had closed —
   * the button is offered on any active receipt, expired or not, and a refund
   * won after the window (goodwill, or the faulty-goods route) is exactly the
   * one worth celebrating. And the shareable line said "kept. reminded me
   * before the window shut" whether or not kept had said anything at all: a
   * claim about the product, put in the user's mouth, to be sent to their
   * friends.
   */
  /*
   * `id` and `cost` so the figure can be corrected where it is celebrated: a
   * £30 refund on a £60 order was shown, and shared, as "£60 back".
   */
  celebrating: { id: string; amount: number; cost: number; store: string; inTime: boolean | null; warned: boolean } | null;
  /**
   * What happened when the win was shared. Not a boolean, because "the copy
   * failed" and "it has not been tried" are different things to say — and the
   * button said "Copied ✓" for both.
   */
  shared: 'no' | 'shared' | 'copied' | 'failed';
  /**
   * Whether someone tapped the price and is waiting to be told what tapping it
   * actually does.
   *
   * It used to do this: flip `plan` to 'pro', immediately, with no card, no
   * confirmation and no word about either. Someone taps the price, the
   * paywall disappears, and the only reading available to them is that they
   * were charged it. Payments are not built (see the README), so
   * nothing was — and an app that shows a price, takes a tap, and then behaves
   * as though money changed hands is making a claim about their bank account
   * that is not true.
   */
  upgrading: boolean;
  /** The App Store on iPhone: what it sells and what is in flight (lib/app-store.ts). Unused on the web. */
  store: StoreView;
}

export type Action =
  | { type: 'go'; screen: Screen }
  | { type: 'incoming'; text?: string; file?: File; start?: 'paste' | 'scan'; waitingId?: string }
  | { type: 'waiting'; orders: WaitingOrder[] }
  | { type: 'waiting-unreadable'; id: string }
  | { type: 'remove-waiting'; ids: string[] }
  | { type: 'undo-remove-waiting' }
  /** The app went to the background. */
  | { type: 'left' }
  /** The phone still holds these: removing them failed. */
  | { type: 'waiting-not-removed'; ids: string[] }
  | { type: 'intent-started' }
  | { type: 'open'; id: string }
  | { type: 'ob-next' }
  | { type: 'ob-skip' }
  | { type: 'return'; id: string }
  | { type: 'delete'; id: string }
  | { type: 'unreturn'; id: string }
  | { type: 'exchange'; id: string; newId: string }
  | { type: 'unexchange'; id: string }
  | { type: 'split'; id: string; item: string; pence: number; newId: string }
  | { type: 'unsplit'; id: string }
  | { type: 'undo-delete' }
  | { type: 'dismiss-undo' }
  | { type: 'wipe' }
  | { type: 'clear-samples' }
  | { type: 'sync'; state: KeptState }
  /** `fromWaiting`: made from the waiting order Add was opened with, which is then done with. */
  | { type: 'add'; receipt: Receipt; fromWaiting?: boolean }
  | { type: 'update'; receipt: Receipt }
  /** The file as read: merged by the reducer against the receipts it lands on. */
  | { type: 'restore'; backup: ImportSummary }
  | { type: 'undo-unswap' }
  | { type: 'undo-swap' }
  | { type: 'alerted'; keys: string[] }
  /** A plan iOS now holds: its late single-shot lodgings are remembered (schedule.ts `recordLate`). */
  | { type: 'lodged'; plan: readonly PlannedAlert[] }
  | { type: 'feed'; updates: PolicyUpdate[] }
  | { type: 'feed-checked'; refused: boolean }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'keep'; id: string }
  /** `undoable`: from the swipe, which fires on rows people meant to open; the receipt's own screen has "Not sent after all" beside it. */
  | { type: 'send'; id: string; undoable?: boolean }
  | { type: 'cancel-sent'; id: string }
  | { type: 'cancel-unsent'; id: string }
  | { type: 'set-refund'; id: string; pence: number | null }
  | { type: 'set-credit'; id: string; credit: { expires?: string } | null }
  | { type: 'credit-spent'; id: string }
  | { type: 'credit-unspent'; id: string }
  | { type: 'unsend'; id: string }
  | { type: 'fault-sent'; id: string; what: string }
  | { type: 'fault-unsent'; id: string }
  | { type: 'final-reject-sent'; id: string; what: string }
  | { type: 'final-reject-unsent'; id: string }
  | { type: 'set-return-ref'; id: string; ref: string | null }
  | { type: 'arrived'; id: string }
  | { type: 'unkeep'; id: string }
  | { type: 'keep-closed'; ids: string[] }
  | { type: 'undo-keep' }
  | { type: 'undo-return' }
  | { type: 'undo-send' }
  | { type: 'undo-add' }
  | { type: 'shared'; outcome: 'shared' | 'copied' | 'failed' }
  /** iOS was just asked for its rating prompt: when, and by which version (lib/review-prompt.ts). */
  | { type: 'review-asked'; asked: ReviewAsked }
  | { type: 'upgrade-ask' }
  | { type: 'upgrade-cancel' }
  /** What the App Store said it sells, this launch. */
  | { type: 'store-shelf'; shelf: Shelf }
  /** Whether this Apple ID owns the unlock: at launch, and whenever StoreKit says it changed. */
  | { type: 'store-ownership'; ownership: Ownership }
  | { type: 'store-busy'; busy: 'buying' | 'restoring' }
  | { type: 'store-outcome'; outcome: Outcome };

/**
 * Which screen a launch opens on.
 *
 * Three-way and easy to get subtly wrong, and it was inline in `useReducer`
 * where nothing could reach it — mutating either half of its condition left the
 * whole suite green.
 *
 * A shared order wins over everything: someone who shared an order email is
 * telling you exactly what they came to do, whether or not they ever finished
 * onboarding. The landing page's demo iframe skips onboarding too, because a
 * visitor who has never opened the app should land on the receipts list rather
 * than on step one of a flow they cannot see the point of yet.
 */
export function openingScreen(
  { shared, onboardingSeen, embedded }: { shared: boolean; onboardingSeen: boolean; embedded: boolean },
): Screen {
  if (shared) return 'add';
  return onboardingSeen || embedded ? 'home' : 'onboard';
}

function withoutWaiting(state: AppState, ids: readonly string[]): Pick<AppState, 'waiting' | 'spentWaiting'> {
  return {
    waiting: state.waiting?.filter((w) => !ids.includes(w.id)),
    spentWaiting: [...(state.spentWaiting ?? []), ...ids],
  };
}

/** Off the list, still on the phone, while an undo is on offer. */
const held = (state: AppState) => [...(state.justRemoved ?? []), ...(state.savedFrom ? [state.savedFrom] : [])];
const everyWaiting = (state: AppState) => [...(state.waiting ?? []), ...held(state)].map((w) => w.id);
/** In the order the phone lists them: the names begin with the time. */
const putBack = (state: AppState, back: WaitingOrder[]) => [...(state.waiting ?? []), ...back].sort((a, b) => (a.id < b.id ? -1 : 1));

/** The undo has gone: what was removed by hand may now come off the phone. */
function commitRemoved(state: AppState): AppState {
  const ids = state.justRemoved?.map((w) => w.id);
  if (!ids) return state;
  return { ...state, ...withoutWaiting(state, ids), unwanted: [...(state.unwanted ?? []), ...ids], justRemoved: null };
}

/** Open a waiting order on the Add screen. It stays waiting until it is saved. */
export async function openWaitingOrder(entry: InboxEntry, dispatch: (a: Action) => void): Promise<void> {
  const incoming = await readInbox(entry);
  dispatch(incoming ? { type: 'incoming', ...incoming, waitingId: entry.id } : { type: 'waiting-unreadable', id: entry.id });
}

/**
 * One undo is on offer at a time, and leaving the screen ends it. Every other
 * undo is cleared by the action that replaces it; this one also has files to
 * let go of, so it is settled in one place rather than in each of those.
 */
export function reducer(state: AppState, action: Action, today: Date): AppState {
  let next = reduce(state, action, today);
  // Its receipt is no longer on offer to undo, so the order is done with.
  if (next.savedFrom && !next.justAdded) next = { ...next, ...withoutWaiting(next, [next.savedFrom.id]), savedFrom: null };
  if (!next.justRemoved || next.justRemoved !== state.justRemoved) return next;
  const another = next.justDeleted || next.justKept || next.justAdded || next.justReturned || next.justSent || next.justUnswapped || next.justSwapped;
  return another || action.type === 'go' || next.screen !== state.screen ? commitRemoved(next) : next;
}

function reduce(state: AppState, action: Action, today: Date): AppState {
  switch (action.type) {
    case 'incoming':
      // Shared in from another app while Quids In was closed or behind it:
      // straight to Add, as a share at launch does (`openingScreen`).
      return {
        // Arriving at Add is arriving at Add, however it came about: the undo
        // bar of a receipt just saved sat over the next one's Save button.
        ...reducer(state, { type: 'go', screen: 'add' }, today),
        sharedText: action.text ?? null,
        sharedFile: action.file ?? null,
        shareId: (state.shareId ?? 0) + 1,
        intentStart: action.start,
        openWaiting: action.waitingId ?? null,
      };
    case 'waiting': {
      // One saved or removed while the phone was being asked is not put back.
      const spent = new Set([...(state.spentWaiting ?? []), ...held(state).map((w) => w.id)]);
      return { ...state, waiting: action.orders.filter((w) => !spent.has(w.id)) };
    }
    case 'waiting-unreadable':
      return { ...state, waiting: state.waiting?.map((w) => (w.id === action.id ? { ...w, read: { kind: 'unreadable' } } : w)) };
    case 'remove-waiting':
      {
        // Several removed one after another are one undo, not the last of them.
        const going = (state.waiting ?? []).filter((w) => action.ids.includes(w.id));
        if (going.length === 0) return state;
        const before = state.justRemoved ?? [];
        const rest = before.length ? state : reducer(state, { type: 'dismiss-undo' }, today);
        return { ...rest, waiting: state.waiting?.filter((w) => !going.includes(w)), justRemoved: [...before, ...going], notRemoved: undefined };
      }
    case 'left':
      return state.savedFrom ? { ...state, justAdded: null } : state;
    case 'undo-remove-waiting':
      return state.justRemoved ? { ...state, waiting: putBack(state, state.justRemoved), justRemoved: null } : state;
    case 'waiting-not-removed': {
      // One whose receipt was saved stays off the list, or it would be offered
      // as new beside its own receipt. The next save asks the phone again.
      const back = action.ids.filter((id) => state.unwanted?.includes(id));
      if (back.length === 0) return state;
      return {
        ...state,
        spentWaiting: state.spentWaiting?.filter((id) => !back.includes(id)),
        unwanted: state.unwanted?.filter((id) => !back.includes(id)),
        notRemoved: back.length,
      };
    }
    case 'intent-started':
      return { ...state, intentStart: undefined };
    case 'go':
      // The edit screen belongs to the receipt open behind it, so the
      // selection survives the trip in both directions.
      return {
        ...state,
        justDeleted: null,
        justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: null,
        notRemoved: undefined,
        // Said once, where it happened: a Settings visit next week is not told
        // about last week's restore.
        restored: null,
        // The undo is gone, so what was said about the receipt it held goes too.
        alertsSent: state.justDeleted ? pruneSent(state.alertsSent, state.receipts) : state.alertsSent,
        screen: action.screen,
        // A waiting order is on the home list until it is saved, so the next
        // visit to Add is for whatever the person came to add.
        ...(state.openWaiting ? { sharedText: null, sharedFile: null, openWaiting: null } : {}),
        selId: action.screen === 'detail' || action.screen === 'edit' || action.screen === 'pack' ? state.selId : null,
      };
    case 'open': {
      /*
       * Only if it is still held.
       *
       * Every caller inside the app passes an id off a row that is on screen,
       * so this could not previously miss. A tapped notification can: it was
       * lodged with iOS days or weeks earlier and the receipt may have been
       * returned, deleted, or erased since. `App.tsx` renders the detail screen
       * as `screen === 'detail' && selected`, so a missing one is not an error
       * — it is a blank page under the tab bar, which is the exact failure
       * `Recovery` exists for and a miserable thing to meet from a lock screen.
       *
       * The list is the honest answer: the receipt is genuinely not there. The
       * same reasoning the `sync` case applies when another tab deletes what
       * this one has open.
       */
      const held = state.receipts.some((r) => r.id === action.id);
      return held
        ? { ...state, justDeleted: null, justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: null, screen: 'detail', selId: action.id }
        : { ...state, justDeleted: null, justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: null, screen: 'home', selId: null };
    }
    case 'ob-next':
      return state.obStep >= ONBOARDING_STEPS - 1
        ? { ...state, screen: 'home', onboardingSeen: true }
        : { ...state, obStep: state.obStep + 1 };
    case 'ob-skip':
      return { ...state, screen: 'home', onboardingSeen: true };
    case 'return': {
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r || r.status === 'returned') return state;
      const receipts = state.receipts.map((x) =>
        // `sentOn` stays: it is the day that decides whether this was in time.
        x.id === action.id ? { ...x, status: 'returned' as const, returnedOn: toISODate(today), keptOn: undefined, refunded: undefined, credit: undefined } : x,
      );
      /*
       * A sample, once there is real money beside it, is tidied away — not
       * celebrated. The screen said "MONEY BACK £89.00" and offered to share
       * "Just got £89.00 back from Currys" about a purchase nobody made, beside
       * a "kept back so far" that rightly left it out. Same rule as the totals
       * (`countsAsMoney`): while the samples are all there is, returning one
       * IS the demonstration, and it is celebrated.
       */
      // Offered back either way: celebrated or tidied away, it may have been
      // the wrong row. The only undo on offer; a delete's is forgotten as if
      // dismissed.
      const undo = {
        // No `sentOn` to hold: a return never clears it, so undo finds it on the receipt.
        justReturned: { id: r.id, was: { status: r.status, keptOn: r.keptOn } },
        justSent: null, justUnswapped: null, justSwapped: null,
        justDeleted: null,
        justKept: null,
        justAdded: null,
        alertsSent: state.justDeleted ? pruneSent(state.alertsSent, state.receipts) : state.alertsSent,
      };
      if (!countsAsMoney(state.receipts)(r)) {
        return { ...state, receipts, screen: 'home', selId: null, ...undo };
      }
      return {
        ...state,
        receipts,
        ...undo,
        screen: 'celebrate',
        celebrating: {
          id: r.id,
          amount: r.amount,
          cost: r.amount,
          store: r.store,
          // Judged on the day it went back, where that was recorded: posted on
          // day 27 and refunded on day 35 is a return made in time. Null when
          // it cannot be judged: past a floor (`deadlineIsFloor`) is not past
          // the window, and "after the shop's own window had closed" on a
          // card somebody shares is a claim about a day nobody recorded.
          inTime: (r.sentOn
            ? daysBetween(fromISODate(r.sentOn), derive(r, today).deadline) >= 0
            : !derive(r, today).expired) || (deadlineIsFloor(r) ? null : false),
          // What the share line claims is a reminder before the window shut —
          // not the guarantee alert, not the refund chase, not "window closed".
          warned: remindedBeforeWindow(state.alertsSent, r.id),
        },
        shared: 'no',
        selId: null,
      };
    }
    case 'exchange': {
      /*
       * Swapped for another. The one that went back is settled as returned
       * with nothing recovered; the one that came home is a receipt of its
       * own, opened straight away. It keeps the original's dates — the
       * earlier clock, so any reminder comes early rather than late — and the
       * screen says to change them if the shop gave a new receipt. What a
       * shop's swap does to its window is the shop's policy, and not guessed.
       */
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r || r.status !== 'active' || state.receipts.some((x) => x.id === action.newId)) return state;
      const { returnedOn: _r, keptOn: _k, sentOn: _s, refunded: _f, credit: _c, returnRef: _t, faultClaim: _fc, cancelledOn: _cn, ...rest } = r as Receipt & { cancelledOn?: string };
      const swapIn: Receipt = { ...rest, id: action.newId, status: 'active', swappedFrom: r.id };
      return {
        ...state,
        receipts: [
          ...state.receipts.map((x) => (x.id === r.id ? { ...x, status: 'returned' as const, returnedOn: toISODate(today), exchanged: true as const } : x)),
          swapIn,
        ],
        // The original's dates, so what was already said about them is not
        // said again about the one that came home (`inheritedKeys`).
        alertsSent: [...new Set([...state.alertsSent, ...inheritedKeys(state.alertsSent, r, swapIn, today)])],
        screen: 'detail',
        selId: swapIn.id,
        justDeleted: null, justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: r.id,
      };
    }
    case 'unexchange': {
      // Not swapped after all: the original back in hand, and the receipt the
      // swap produced gone with it — it described an item that never came.
      const r = state.receipts.find((x) => x.id === action.id && x.exchanged);
      if (!r) return state;
      // Unless something has happened to that receipt since: a refund, a
      // posting, a second swap. Removing it then deleted the record of real
      // money (`swapInFate` has the measurement). Refused, and the screen says
      // why rather than offering the button.
      if (swapInFate(state.receipts, r.id)) return state;
      return {
        ...state,
        receipts: state.receipts
          .filter((x) => x.swappedFrom !== r.id)
          .map((x) => (x.id === r.id ? { ...x, status: 'active' as const, returnedOn: undefined, exchanged: undefined } : x)),
        // Offered back like a delete, because it is one. One undo at a time.
        justUnswapped: { id: r.id, returnedOn: r.returnedOn, swapIns: state.receipts.filter((x) => x.swappedFrom === r.id) },
        justDeleted: null, justKept: null, justReturned: null, justSent: null, justAdded: null, justSwapped: null,
        alertsSent: state.justDeleted ? pruneSent(state.alertsSent, state.receipts) : state.alertsSent,
      };
    }
    case 'undo-swap': {
      // The swap taken back from its own bar: the original in hand again, on
      // its own screen, and the receipt the swap made gone — exactly what
      // "Not swapped after all" does, without then offering to undo the undo.
      const id = state.justSwapped;
      if (!id) return state;
      const after = reducer({ ...state, justSwapped: null }, { type: 'unexchange', id }, today);
      if (after.receipts === state.receipts) return { ...state, justSwapped: null };
      return { ...after, justUnswapped: null, screen: 'detail', selId: id };
    }
    case 'undo-unswap': {
      const held = state.justUnswapped;
      if (!held) return state;
      // Only while the original is still the one this tap put back in hand:
      // one returned, kept or posted since is left as it now is. And a
      // swap-in already back (another tab) is not added twice.
      const here = state.receipts.find((x) => x.id === held.id);
      if (!here || here.status !== 'active') return { ...state, justUnswapped: null };
      const missing = held.swapIns.filter((s) => !state.receipts.some((x) => x.id === s.id));
      return {
        ...state,
        receipts: [
          ...state.receipts.map((x) =>
            x.id === held.id ? { ...x, status: 'returned' as const, returnedOn: held.returnedOn, exchanged: true as const } : x,
          ),
          ...missing,
        ],
        justUnswapped: null, justSwapped: null,
      };
    }
    case 'split': {
      // A part out of a basket, as a receipt of its own; opened, since the
      // reason to split is usually to do something with that part.
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r || !canSplit(r) || state.receipts.some((x) => x.id === action.newId)) return state;
      if (!validSplit(r, action.item, action.pence)) return state;
      const { rest, part } = splitReceipt(r, action.item.trim().replace(/\s+/g, ' '), action.pence, action.newId);
      return {
        ...state,
        receipts: [...state.receipts.map((x) => (x.id === r.id ? rest : x)), part],
        // The basket's clocks are the part's, and what was said about them
        // was said about the part as well (`inheritedKeys`).
        alertsSent: [...new Set([...state.alertsSent, ...inheritedKeys(state.alertsSent, r, part, today)])],
        screen: 'detail',
        selId: part.id,
        justDeleted: null, justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: null,
      };
    }
    case 'unsplit': {
      // Back into the receipt it came from, money and all — only while that
      // receipt is still here, so the amount has somewhere to go.
      const part = state.receipts.find((x) => x.id === action.id);
      const from = part?.splitFrom ? state.receipts.find((x) => x.id === part.splitFrom) : undefined;
      // And only while both are still in hand: folding a returned part's
      // money back, or money into a returned receipt, would rewrite a refund.
      if (!part || !from || !canSplit(part) || !canSplit(from)) return state;
      return {
        ...state,
        receipts: state.receipts
          .filter((x) => x.id !== part.id)
          // Back on the list it came off, where there still is one.
          .map((x) => (x.id === from.id ? { ...x, amount: x.amount + part.amount, ...(x.lines ? { lines: [...x.lines, { item: part.item, pence: part.amount }] } : {}) } : x)),
        alertsSent: pruneSent(state.alertsSent, state.receipts.filter((x) => x.id !== part.id)),
        screen: 'detail',
        selId: from.id,
      };
    }
    case 'unreturn':
      /*
       * The swipe is a one-finger gesture on a row you might have meant to
       * open, so it is going to fire by accident. Putting the receipt back is
       * the whole point of being able to reach it again.
       *
       * One step back, not two. A receipt that was POSTED and then marked
       * refunded goes back to waiting for the refund: the parcel went, and
       * what is being taken back is the money. Sending it to active wiped the
       * day it was posted and its tracking number, and started "go now or
       * lose it" alerts about a parcel already at the warehouse. Undoing the
       * posting as well is the next tap, "Not sent after all", which says so.
       */
      return {
        ...state,
        receipts: state.receipts.map((r) =>
          r.id !== action.id || r.status !== 'returned'
            ? r
            : r.sentOn
              ? { ...r, status: 'sent' as const, returnedOn: undefined, refunded: undefined, credit: undefined, exchanged: undefined }
              : { ...r, status: 'active' as const, returnedOn: undefined, refunded: undefined, returnRef: undefined, credit: undefined, exchanged: undefined },
        ),
      };
    case 'keep':
      // Only an active receipt: a returned one has already ended, and keeping
      // it would bury the refund the money-back total counts.
      return {
        ...state,
        receipts: state.receipts.map((r) =>
          r.id === action.id && r.status === 'active' ? { ...r, status: 'kept' as const, keptOn: toISODate(today) } : r,
        ),
      };
    case 'unkeep':
      return {
        ...state,
        receipts: state.receipts.map((r) =>
          r.id === action.id && r.status === 'kept' ? { ...r, status: 'active' as const, keptOn: undefined } : r,
        ),
      };
    case 'set-refund': {
      /*
       * Less than was paid, recorded after the fact: the refund arrives, and
       * it is £30 of the £60. Only on a refund, never more than the price,
       * and the whole price (or null) clears it back to the one-tap case.
       */
      const receipts = state.receipts.map((r) => {
        if (r.id !== action.id || r.status !== 'returned') return r;
        const p = action.pence;
        if (p === null || p === r.amount) return { ...r, refunded: undefined };
        if (!Number.isInteger(p) || p < 0 || p > r.amount) return r;
        return { ...r, refunded: p };
      });
      const changed = receipts.find((r) => r.id === action.id);
      // The celebration of this very refund follows it, and a line already
      // shared about the old figure is not a line shared about this one.
      const celebrating =
        state.celebrating && changed && state.celebrating.id === action.id && refundOf(changed) !== state.celebrating.amount
          ? { ...state.celebrating, amount: refundOf(changed) }
          : state.celebrating;
      return {
        ...state,
        receipts,
        celebrating,
        ...(celebrating !== state.celebrating ? { shared: 'no' as const } : {}),
      };
    }
    case 'set-credit': {
      /*
       * Store credit instead of money, and the day it runs out where the note
       * says. Only on a refund. An expiry that is not a real date, or falls
       * before the day it was given, is refused rather than stored: a
       * reminder planned for a day that cannot exist fires never or at once.
       */
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r || r.status !== 'returned') return state;
      const expires = action.credit?.expires;
      if (expires !== undefined) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || toISODate(fromISODate(expires)) !== expires) return state;
        if (r.returnedOn && daysBetween(fromISODate(r.returnedOn), fromISODate(expires)) < 0) return state;
      }
      // The day it was spent survives a corrected expiry; "It was money after
      // all" takes the whole credit, spent or not.
      const spentOn = r.credit?.spentOn;
      const next: Receipt = { ...r, credit: action.credit ? { ...(expires ? { expires } : {}), ...(spentOn ? { spentOn } : {}) } : undefined };
      // A reminder already given about a different expiry says nothing about this one.
      const moved = (r.credit?.expires ?? '') !== (next.credit?.expires ?? '');
      const key = alertKey(r.id, 'credit');
      return {
        ...state,
        receipts: state.receipts.map((x) => (x.id === r.id ? next : x)),
        alertsSent: moved ? state.alertsSent.filter((k) => k !== key) : state.alertsSent,
      };
    }
    case 'credit-spent':
      /*
       * Spent. Credit was the one thing kept could be told about and never
       * told it had gone: "spend it before then" still fired a month before
       * the note's date on credit used the week it was given, and the only
       * ways to stop it — clear the date, or "It was money after all" — made
       * the record say something false. Only on credit not already spent.
       */
      return {
        ...state,
        receipts: state.receipts.map((r) =>
          r.id === action.id && r.status === 'returned' && r.credit && !r.credit.spentOn
            ? { ...r, credit: { ...r.credit, spentOn: toISODate(today) } }
            : r,
        ),
      };
    case 'credit-unspent':
      return {
        ...state,
        receipts: state.receipts.map((r) => {
          if (r.id !== action.id || !r.credit?.spentOn) return r;
          const { spentOn: _gone, ...credit } = r.credit;
          return { ...r, credit };
        }),
      };
    case 'fault-sent':
      /*
       * The fault letter has gone. On a receipt still with its owner — active
       * or kept — which is where the panel that writes it lives. The words
       * are kept, tidied, so the letter can be shown again as it was sent.
       */
      return {
        ...state,
        receipts: state.receipts.map((r) => {
          if (r.id !== action.id || (r.status !== 'active' && r.status !== 'kept')) return r;
          const what = action.what.trim().replace(/\s+/g, ' ');
          return { ...r, faultClaim: { sentOn: toISODate(today), ...(what ? { what } : {}) } };
        }),
        // A reply asked about for an earlier letter says nothing about this one.
        alertsSent: state.alertsSent.filter((k) => k !== alertKey(action.id, 'fault')),
      };
    case 'fault-unsent':
      return {
        ...state,
        receipts: state.receipts.map((r) => (r.id === action.id ? { ...r, faultClaim: undefined } : r)),
        alertsSent: state.alertsSent.filter((k) => k !== alertKey(action.id, 'fault')),
      };
    case 'final-reject-sent': {
      /*
       * The second letter has gone: the final right to reject, after a repair
       * or replacement that did not work. Only after a first letter — it says
       * "I wrote to you about a fault on …" — and only on a receipt still with
       * its owner, as the first. The words are kept, tidied, so the pack can
       * show the letter again as it was sent.
       */
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r?.faultClaim || (r.status !== 'active' && r.status !== 'kept')) return state;
      const what = action.what.trim().replace(/\s+/g, ' ');
      const faultClaim = { ...r.faultClaim, finalReject: { sentOn: toISODate(today), ...(what ? { what } : {}) } };
      return {
        ...state,
        receipts: state.receipts.map((x) => (x.id === r.id ? { ...x, faultClaim } : x)),
        // "Has the shop replied?" is now about this letter, on its own day.
        alertsSent: state.alertsSent.filter((k) => k !== alertKey(action.id, 'fault')),
      };
    }
    case 'final-reject-unsent': {
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r?.faultClaim?.finalReject) return state;
      const { finalReject: _gone, ...faultClaim } = r.faultClaim;
      /*
       * The question goes back to the first letter. Where that letter's own
       * reply day has already come, it is not asked again: it was asked, or
       * the repair this letter followed answered it.
       */
      const key = alertKey(action.id, 'fault');
      const firstDue = daysBetween(addDays(fromISODate(faultClaim.sentOn), REPLY_DAYS), today) >= 0;
      const others = state.alertsSent.filter((k) => k !== key);
      return {
        ...state,
        receipts: state.receipts.map((x) => (x.id === r.id ? { ...x, faultClaim } : x)),
        alertsSent: firstDue ? [...others, key] : others,
      };
    }
    case 'cancel-sent':
      /*
       * Notice of cancellation has gone. Only on an online order still in
       * hand, and once: the first day it went is the day the law counts from.
       */
      return {
        ...state,
        receipts: state.receipts.map((r) =>
          r.id === action.id && r.distance && r.status === 'active' && !r.cancelledOn ? { ...r, cancelledOn: toISODate(today) } : r,
        ),
      };
    case 'cancel-unsent':
      return {
        ...state,
        receipts: state.receipts.map((r) => (r.id === action.id && r.cancelledOn ? { ...r, cancelledOn: undefined } : r)),
      };
    case 'send':
      /*
       * Gone back, money still to come. From active only: a kept item that
       * turns out faulty goes back through "Not keeping it after all" first,
       * which is one tap and says what happened; a refund has already ended.
       */
    {
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r || r.status !== 'active') return state;
      return {
        ...state,
        receipts: state.receipts.map((x) =>
          x.id === action.id ? { ...x, status: 'sent' as const, sentOn: toISODate(today) } : x,
        ),
        // Offered back like a return when it came from the swipe: on a phone
        // that is how an online order is sent, and a swipe fires on rows
        // people meant to open. One undo on offer at a time.
        ...(action.undoable
          ? {
              justSent: r.id, justUnswapped: null, justSwapped: null,
              justReturned: null,
              justKept: null,
              justAdded: null,
              justDeleted: null,
              alertsSent: state.justDeleted ? pruneSent(state.alertsSent, state.receipts) : state.alertsSent,
            }
          : {}),
      };
    }
    case 'unsend':
      return {
        ...state,
        receipts: state.receipts.map((r) =>
          r.id === action.id && r.status === 'sent' ? { ...r, status: 'active' as const, sentOn: undefined, returnRef: undefined } : r,
        ),
      };
    case 'set-return-ref':
      /*
       * Proof it went, added the day it goes. Only while it is on its way: a
       * reference means nothing on a receipt that has not been sent, and one
       * the screen would refuse is refused here too.
       */
      return {
        ...state,
        receipts: state.receipts.map((r) => {
          if (r.id !== action.id || r.status !== 'sent') return r;
          const read = readReturnRef(action.ref ?? '');
          if (!read.ok) return r;
          return { ...r, returnRef: read.ref ?? undefined };
        }),
      };
    case 'keep-closed': {
      /*
       * The backlog, cleared in one tap. A library left alone fills up with
       * windows that shut months ago: each one red under WINDOW CLOSED, the
       * oldest of them on the hero card in place of the next deadline that
       * can still be met, and clearing them meant opening every one.
       *
       * Only receipts that are still active AND whose window has shut, decided
       * here rather than trusted from the screen: an id that was returned in
       * another tab, or a window that turned out to be open, is not the
       * person's to have settled by this tap.
       *
       * Nor one whose deadline is a floor (`deadlineIsFloor`): past the
       * earliest day its window could close is not past the day it closes,
       * and Home no longer offers it here. Refused here as well, for the same
       * reason the status is.
       */
      const ids = new Set(
        state.receipts
          .filter((r) => action.ids.includes(r.id) && r.status === 'active' && derive(r, today).daysLeft < 0 && !deadlineIsFloor(r))
          .map((r) => r.id),
      );
      if (ids.size === 0) return state;
      const on = toISODate(today);
      return {
        ...state,
        receipts: state.receipts.map((r) => (ids.has(r.id) ? { ...r, status: 'kept' as const, keptOn: on } : r)),
        justKept: [...ids],
        justAdded: null,
        // One undo on offer at a time; a delete's is forgotten as if dismissed.
        justDeleted: null,
        justReturned: null, justSent: null, justUnswapped: null, justSwapped: null,
        alertsSent: state.justDeleted ? pruneSent(state.alertsSent, state.receipts) : state.alertsSent,
      };
    }
    case 'undo-return': {
      const held = state.justReturned;
      if (!held) return state;
      return {
        ...state,
        // Only if it is still the refund this tap made: one reopened and
        // changed since, here or in another tab, is left as it now is.
        receipts: state.receipts.map((r) =>
          r.id === held.id && r.status === 'returned'
            ? { ...r, status: held.was.status, returnedOn: undefined, keptOn: held.was.keptOn, refunded: undefined, credit: undefined }
            : r,
        ),
        justReturned: null, justSent: null,
        // Off the celebration: there is nothing to celebrate.
        ...(state.screen === 'celebrate' ? { screen: 'home' as const, celebrating: null } : {}),
      };
    }
    case 'undo-send': {
      const id = state.justSent;
      if (!id) return state;
      return {
        ...state,
        // Only while it is still the posting this tap made: one refunded or
        // put back since is left as it now is.
        receipts: state.receipts.map((r) =>
          r.id === id && r.status === 'sent' ? { ...r, status: 'active' as const, sentOn: undefined, returnRef: undefined } : r,
        ),
        justSent: null,
      };
    }
    case 'undo-keep': {
      const ids = new Set(state.justKept ?? []);
      if (ids.size === 0) return state;
      return {
        ...state,
        // Only what is still kept: one reopened on its own since is left alone.
        receipts: state.receipts.map((r) =>
          ids.has(r.id) && r.status === 'kept' ? { ...r, status: 'active' as const, keptOn: undefined } : r,
        ),
        justKept: null, justReturned: null, justSent: null, justAdded: null,
      };
    }
    case 'delete': {
      const removed = state.receipts.find((x) => x.id === action.id) ?? null;
      const receipts = state.receipts.filter((x) => x.id !== action.id);
      return {
        ...state,
        receipts,
        // Held so it can be offered back. Delete is one tap, immediate, and
        // was the only action in the app with no way out — a backup is not an
        // undo.
        justDeleted: removed,
        justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: null,
        // Forget what we said about receipts that no longer exist, so the
        // sent-list cannot grow without bound over years of use — but NOT yet
        // about this one. It is on offer to undo, and an undo that brought
        // the receipt back without the record of its alerts showed them all
        // again and lost the "kept reminded me" when it was returned. It is
        // forgotten when the undo is: dismissed, navigated past, or replaced
        // by the next delete.
        alertsSent: pruneSent(state.alertsSent, removed ? [...receipts, removed] : receipts),
        screen: 'home',
        selId: null,
      };
    }
    case 'undo-delete': {
      const restoring = state.justDeleted;
      if (!restoring) return state;
      // Another tab can put the receipt back before the undo is tapped — its
      // own state still had it, and adopting that is the point of `sync`. In
      // practice the other tab usually adopts the delete first, but a lost or
      // late event leaves this reachable, and a duplicated receipt is a bad
      // way to find out: two rows, and the money counted twice.
      if (state.receipts.some((r) => r.id === restoring.id)) return { ...state, justDeleted: null };
      return { ...state, receipts: [...state.receipts, restoring], justDeleted: null };
    }
    case 'dismiss-undo':
      if (state.justRemoved) return commitRemoved(state);
      if (state.justAdded) return { ...state, justAdded: null };
      if (state.justKept) return { ...state, justKept: null };
      if (state.justReturned) return { ...state, justReturned: null, justSent: null };
      if (state.justSent) return { ...state, justSent: null };
      if (state.justUnswapped) return { ...state, justUnswapped: null };
      if (state.justSwapped) return { ...state, justSwapped: null };
      return state.justDeleted
        ? { ...state, justDeleted: null, alertsSent: pruneSent(state.alertsSent, state.receipts) }
        : state;
    case 'add': {
      const from = action.fromWaiting ? state.waiting?.find((w) => w.id === state.openWaiting) : undefined;
      // A shared email is spent once it is saved. It was never cleared, so
      // every later visit to Add re-read it and offered it again — two rows,
      // the money counted twice. Leaving Add WITHOUT saving keeps it.
      // Offered back at once, the only undo on offer; a delete's is forgotten.
      return {
        ...state,
        receipts: [...state.receipts, action.receipt],
        ...(from ? { waiting: state.waiting?.filter((w) => w !== from) } : {}),
        // One saved just before is settled: only the latest can be undone.
        spentWaiting: state.savedFrom ? [...(state.spentWaiting ?? []), state.savedFrom.id] : state.spentWaiting,
        savedFrom: from ?? null,
        openWaiting: null,
        screen: 'home',
        sharedText: null,
        sharedFile: null,
        justAdded: action.receipt.id,
        justDeleted: null,
        justKept: null,
        justReturned: null, justSent: null, justUnswapped: null, justSwapped: null,
        alertsSent: state.justDeleted ? pruneSent(state.alertsSent, state.receipts) : state.alertsSent,
      };
    }
    case 'undo-add': {
      const id = state.justAdded;
      if (!id) return state;
      const receipts = state.receipts.filter((r) => r.id !== id);
      const back = state.savedFrom ? { waiting: putBack(state, [state.savedFrom]), savedFrom: null } : {};
      return { ...state, ...back, receipts, justAdded: null, alertsSent: pruneSent(state.alertsSent, receipts) };
    }
    case 'arrived': {
      /*
       * "It arrived today" — the one tap that turns a floor into a date. The
       * arrival starts both statutory clocks, and the shop's own for a shop
       * that counts from delivery; `windowStartFor` is the same rule an edit
       * saves by, so the two ways of saying it cannot disagree. Routed through
       * `update` so a moved deadline, or a moved right to reject, forgets
       * what was said about the old one.
       */
      const r = state.receipts.find((x) => x.id === action.id);
      if (!r || !awaitingArrival(r, today)) return state;
      const arrivedOn = toISODate(today);
      const receipt: Receipt = {
        ...r,
        arrivedOn,
        windowStartsOn: windowStartFor(r.store, { dispatchedOn: r.windowStartsOn, arrivedOn, distance: r.distance }),
      };
      return reducer(state, { type: 'update', receipt }, today);
    }
    case 'update': {
      /*
       * An edit that moves the deadline makes what was already said about the
       * old one meaningless. The rungs stayed recorded, so a window corrected
       * from 14 days to 30 on its last day never warned at the real
       * three-days-left or last day — the moment a warning was for.
       */
      /*
       * Each clock on its own. The guarantee's end moves with its length (or
       * the purchase date), and a length corrected after its reminder fired
       * was never reminded about again; and moving the RETURN deadline used
       * to forget the guarantee reminder too, so it could arrive twice.
       */
      /*
       * And the right to reject, which runs from the day it came, so "It
       * arrived today" or a corrected date moves it. Its reminder stayed
       * recorded and the real last days went unannounced: an IKEA sofa
       * ordered on 1 September was told on the 28th that the right ended "no
       * earlier than 1 Oct", came on the 30th, and nothing was due on 27
       * October, three days before its right really ended.
       *
       * Which clocks moved is `movedRungs`: the comparison a split or a swap
       * carries its reminders by, so what an edit forgets and what a new
       * receipt inherits are decided by one rule.
       */
      const before = state.receipts.find((r) => r.id === action.receipt.id);
      const id = action.receipt.id;
      const forget = new Set(movedRungs(before, action.receipt, today).map((rung) => alertKey(id, rung)));
      return {
        ...state,
        alertsSent: forget.size > 0 ? state.alertsSent.filter((k) => !forget.has(k)) : state.alertsSent,
        receipts: state.receipts.map((r) => (r.id === action.receipt.id ? action.receipt : r)),
        screen: 'detail',
        selId: action.receipt.id,
      };
    }
    case 'restore': {
      /*
       * Merged HERE, against the receipts the restore lands on. The Settings
       * screen used to merge the copy it had rendered with, after awaiting the
       * file, and dispatch the finished list — so anything that changed while
       * the file was read (another tab's write, adopted by `sync`) was
       * overwritten by a list that predated it. `mergeBackup` has the rule.
       *
       * Deliberately stays on Settings: the screen reports what the restore
       * actually did ("12 restored · 2 already here"), and bouncing to the
       * list would throw that away at the moment it matters most.
       */
      /*
       * A backup with the person's own receipts in it replaces the samples,
       * as their first real receipt would have. Restoring onto a new phone
       * — the moment a backup exists for — left the five samples mixed in
       * with the forty real ones, under "Remove the samples" a person then
       * had to find. A backup of samples alone changes nothing.
       */
      const base = action.backup.receipts.some((r) => !r.demo) ? reducer(state, { type: 'clear-samples' }, today) : state;
      const m = mergeBackup(base.receipts, action.backup.receipts);
      // The name letters are signed with comes back with the receipts, as
      // they do: only where this phone has none. See `ImportSummary`.
      const fromFile = readLetterName(action.backup.letterName);
      const takeName = !readLetterName(base.settings.letterName) && fromFile !== '';
      return {
        ...base,
        settings: takeName ? { ...base.settings, letterName: fromFile } : base.settings,
        receipts: m.receipts,
        alertsSent: pruneSent(base.alertsSent, m.receipts),
        selId: null,
        restored: { added: m.added, alreadyHere: m.alreadyHere, undoneHere: m.undoneHere, skipped: action.backup.skipped },
      };
    }
    case 'settings':
      // Any settings change closes the notice: the only one that reaches it
      // is the unlock it was asking about, and leaving the sheet up over an
      // app that has just unlocked would be its own small lie.
      return { ...state, settings: { ...state.settings, ...action.patch }, upgrading: false };
    case 'upgrade-ask':
      return { ...state, upgrading: true };
    case 'upgrade-cancel':
      return { ...state, upgrading: false };
    case 'store-shelf':
      return {
        ...state,
        store: { ...state.store, shelf: action.shelf },
        settings: { ...state.settings, appStorePrice: rememberedPrice(action.shelf, state.settings.appStorePrice) },
      };
    case 'store-ownership': {
      const plan = planAfter(state.settings.plan, action.ownership);
      if (plan === state.settings.plan) return state;
      return { ...state, settings: { ...state.settings, plan }, store: { ...state.store, note: ownershipNote(state.settings.plan, plan) } };
    }
    case 'store-busy':
      return { ...state, store: { ...state.store, busy: action.busy, note: null } };
    case 'store-outcome': {
      // Only what StoreKit verified unlocks: a purchase, or a restore that
      // found one. Everything else leaves the plan exactly as it was.
      const unlocked = action.outcome.kind === 'purchased' || action.outcome.kind === 'restored';
      return {
        ...state,
        settings: unlocked ? { ...state.settings, plan: 'pro' } : state.settings,
        store: { ...state.store, busy: null, note: noteFor(action.outcome) },
      };
    }
    case 'wipe':
      // Everything, including what the app remembers about having spoken:
      // alert keys naming receipts that no longer exist would be a residue of
      // exactly the thing the user just asked to be rid of.
      return {
        ...state,
        receipts: [],
        alertsSent: [],
        alertsLate: {},
        // Back to the samples a fresh install has: see `erasedFrom` in
        // storage.ts for why the held news goes too, and why these two paths
        // must write the same thing.
        updates: seedUpdates(today),
        // The settings stay, but not the name letters are signed with: that is
        // who the person is, and erasing everything has to take it. The same
        // as `erasedFrom` writes to the store.
        settings: { ...state.settings, letterName: '' },
        // The orders not yet saved are this person's purchases as well.
        ...withoutWaiting(state, everyWaiting(state)),
        unwanted: [...(state.unwanted ?? []), ...everyWaiting(state)],
        justRemoved: null,
        savedFrom: null,
        openWaiting: null,
        sharedText: null,
        sharedFile: null,
        justDeleted: null,
        justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: null,
        restored: null,
        selId: null,
        screen: 'home',
      };
    case 'clear-samples': {
      /*
       * The five samples, and nothing else. They had no way out but deleting
       * each in turn or Erase everything, which takes the real receipts with
       * them, so they sat on the list beside real purchases for good. No undo
       * on offer: nothing anybody spent goes with them, and the library they
       * leave behind is exactly the person's own.
       */
      if (!state.receipts.some((r) => r.demo)) return state;
      const receipts = state.receipts.filter((r) => !r.demo);
      const gone = (id: string | null) => !!id && !receipts.some((r) => r.id === id);
      return {
        ...state,
        receipts,
        alertsSent: pruneSent(state.alertsSent, receipts),
        // An undo that names a sample would put it back; one that names a
        // real receipt is left on offer.
        justDeleted: state.justDeleted?.demo ? null : state.justDeleted,
        justKept: state.justKept?.some((id) => gone(id)) ? null : state.justKept,
        justReturned: gone(state.justReturned?.id ?? null) ? null : state.justReturned,
        justAdded: gone(state.justAdded) ? null : state.justAdded,
        justSent: gone(state.justSent) ? null : state.justSent,
        justUnswapped: gone(state.justUnswapped?.id ?? null) ? null : state.justUnswapped,
        justSwapped: gone(state.justSwapped ?? null) ? null : state.justSwapped,
        ...(gone(state.selId) ? { selId: null, screen: 'home' as const } : {}),
      };
    }
    case 'sync': {
      // Adopt what another tab stored, keeping this tab's transient UI —
      // screen, selection, an undo still on offer. If the receipt open here
      // was deleted there, fall back rather than showing a blank detail.
      const stillThere = state.selId && action.state.receipts.some((r) => r.id === state.selId);
      return {
        ...state,
        ...action.state,
        selId: stillThere ? state.selId : null,
        screen: stillThere || (state.screen !== 'detail' && state.screen !== 'edit' && state.screen !== 'pack') ? state.screen : 'home',
      };
    }
    case 'feed':
      return { ...state, updates: action.updates };
    case 'feed-checked':
      return state.feedRefused === action.refused ? state : { ...state, feedRefused: action.refused };
    case 'alerted':
      // Recorded only for what was actually shown (plus the gentler rungs it
      // superseded), so an alert that failed to display is tried again rather
      // than lost.
      return { ...state, alertsSent: [...new Set([...state.alertsSent, ...action.keys])] };
    case 'lodged': {
      // The same state back when nothing changed, so the sync effect that
      // dispatched this does not run again for a record it already holds.
      const alertsLate = recordLate(state.alertsLate, action.plan, state.receipts, new Set(state.alertsSent));
      return alertsLate === state.alertsLate ? state : { ...state, alertsLate };
    }
    case 'shared':
      return { ...state, shared: action.outcome };
    case 'review-asked':
      return { ...state, reviewAsked: action.asked };
  }
}

/**
 * `today` is fixed for the life of the session rather than read per render:
 * every screen derives its day-counts from it, and a value that changed
 * mid-render would let the home list and the detail ring disagree by a day
 * across a midnight boundary.
 */
export function useApp() {
  /**
   * The current day, and it has to stay current.
   *
   * This was memoised once per session, which is wrong for the one kind of app
   * where it matters most: phones resume a PWA from the background rather than
   * reloading it, so a deadline tracker left open overnight went on reporting
   * yesterday's counts — "2 days left" on the morning it had become the last
   * day. Every number on every screen derives from this value.
   *
   * Checked when the app comes back to the foreground, which is the common
   * case, and on a slow interval for the app that simply stays open. The
   * comparison is on the calendar day, so this sets state only when the date
   * actually turns over.
   */
  const [today, setToday] = useState(() => ukDay(new Date()));
  useEffect(() => {
    const check = () => setToday((current) => currentDay(current, new Date()));
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(check, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, []);
  const [state, rawDispatch] = useReducer(
    (s: AppState, a: Action) => reducer(s, a, today),
    today,
    (t): AppState => {
      // The landing page embeds this same build in an iframe as its live
      // demo. A visitor who has never opened the app should land on the
      // receipts list there, not on step one of an onboarding flow they
      // cannot see the point of yet.
      const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
      // Asked of embed.ts, which every store asks too, so the screens and the
      // stores cannot disagree about which page this is.
      const demo = embedded();
      // Handed over by the service worker before mounting (see main.tsx), or —
      // with no worker in front of an older install — still on the address.
      const incoming = collectedShare() ?? sharedTextFrom(params);
      // The demo on the marketing page is this same build at this same origin,
      // so it was reading and writing the real app's storage: swipe a receipt
      // in the shop window and you had changed what the installed app shows.
      // It runs entirely in memory instead — fully working, resetting to the
      // designed state on every load — so it has no reason to ask the store,
      // which turns the demo away in any case (`storage()`). Asking it was
      // once enough for `load` to set a copy of an unreadable library aside.
      const base = demo ? freshState(t) : load(t);
      return {
        ...base,
        // A shared order goes straight to Add, whether or not onboarding was
        // ever finished: someone who shared an email is telling you exactly
        // what they came to do.
        screen: openingScreen({ shared: incoming !== null, onboardingSeen: base.onboardingSeen, embedded: demo }),
        sharedText: incoming,
        sharedFile: null,
        shareId: 0,
        embedded: demo,
        justDeleted: null,
        justKept: null, justReturned: null, justSent: null, justAdded: null, justUnswapped: null, justSwapped: null,
        restored: null,
        selId: null,
        obStep: 0,
        celebrating: null,
        shared: 'no',
        upgrading: false,
        store: STORE_ASKING,
      };
    },
  );

  // Strip the shared payload from the address bar once it is in hand: a
  // reload must not silently re-add the same receipt, and an order email has
  // no business sitting in browser history. With the worker in front the
  // address only ever carries the `#shared` mark, which goes the same way.
  useEffect(() => {
    if (typeof location === 'undefined' || typeof history === 'undefined') return;
    const stripped = strippedShareUrl(location.href);
    if (stripped !== null) history.replaceState(null, '', stripped);
  }, []);

  /**
   * Whether the last write reached the disk. There is no server behind this,
   * so a failed write means the data is gone at the next launch while the
   * screen still shows it — the app has to say so.
   */
  const [saveFailed, setSaveFailed] = useState(false);

  // Another tab of the same app writes the whole library too. Adopting its
  // state is what stops this tab writing its own older copy over the top.
  useEffect(() => {
    if (state.embedded) return undefined;
    return onExternalChange((incoming) => rawDispatch({ type: 'sync', state: incoming }), today);
  }, [state.embedded, today]);

  const openedShares = useRef(new Set<string>());
  /** Ask the phone again what is waiting; set below, where the asking is. */
  const collectWaiting = useRef(() => {});

  useEffect(() => {
    if (state.embedded) return;
    const ok = save({
      version: state.version,
      receipts: state.receipts,
      updates: state.updates,
      onboardingSeen: state.onboardingSeen,
      settings: state.settings,
      alertsSent: state.alertsSent,
      alertsLate: state.alertsLate,
      reviewAsked: state.reviewAsked,
    });
    setSaveFailed(!ok);
    // Only once the receipt made from it is written: a save that failed keeps
    // the order waiting, which is then the only copy.
    if (ok && state.spentWaiting?.length) {
      void removeWaiting(state.spentWaiting).then((ids) => {
        if (ids.length === 0) return;
        rawDispatch({ type: 'waiting-not-removed', ids });
        collectWaiting.current();
      });
    }
  }, [state.spentWaiting, state.embedded, state.version, state.receipts, state.updates, state.onboardingSeen, state.settings, state.alertsSent, state.alertsLate, state.reviewAsked]);

  /*
   * Pictures whose receipt has gone, cleared once per launch.
   *
   * Not at the moment of deletion, because deleting is UNDOABLE here — the
   * undo bar restores the receipt, and it would come back to a photo already
   * thrown away. By the next launch the undo has been taken or it has not, and
   * the disk can safely follow the library. It also catches what no delete
   * path could: a photo left by a restore that replaced the library.
   *
   * Once, on the receipts the app booted with. Re-running it on every change
   * would race the undo it exists to respect.
   */
  useEffect(() => {
    if (state.embedded || !isNative()) return;
    // And every receipt the launch set aside: still recoverable from
    // Settings, so its photo is not an orphan.
    void cleanupPhotos([...state.receipts.map((r) => r.id), ...setAsideIds()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.embedded]);

  /*
   * A tapped notification opens the receipt it is about.
   *
   * The scheduler has been attaching `receiptId` to every alert since it was
   * written and nothing read it — a thing declared with nothing reading it,
   * which is a defect class this codebase has caught four times and had no
   * business reintroducing. Either the field goes or it is used; it earns its
   * place by taking someone from the lock screen to the coat.
   *
   * Registered once, not on every state change: the handler dispatches, and
   * the reducer is what knows whether the receipt is still held.
   */
  useEffect(() => {
    if (state.embedded || !isNative()) return undefined;
    let stop: (() => void) | undefined;
    let done = false;
    void onNotificationTap((id, key) => {
      /*
       * A tap is PROOF the system delivered it, and proof is the only thing
       * worth recording here.
       *
       * `alertsSent` is not only dedup: the celebration reads it to decide
       * whether to say "kept reminded me before the window shut", and that
       * line was once printed whether or not kept had said anything. On iOS
       * the system delivers while the app is closed, so nothing was recorded
       * and the celebration UNDERSTATED — it omitted credit kept had earned.
       *
       * Deliberately not inferred from the clock instead. "Its 9am has passed,
       * so it must have been delivered" is false whenever notifications are
       * refused at the system level, and being wrong THAT way puts the
       * original defect back: claiming a warning that never arrived. An
       * untapped alert therefore still goes unrecorded, which understates
       * rather than overstates, and that is the direction to be wrong in.
       */
      rawDispatch({ type: 'alerted', keys: [key] });
      rawDispatch({ type: 'open', id });
    }).then((off) => {
      if (done) off();
      else stop = off;
    });
    return () => {
      done = true;
      stop?.();
    };
  }, [state.embedded]);

  /*
   * The orders waiting on the phone (src/lib/share-inbox.ts), looked for when
   * the app opens and each time it comes back to the front — which is when
   * someone who just shared an order email arrives here, and is taken to it.
   */
  const alertsOn = state.settings.deadlineAlerts;
  useEffect(() => {
    if (state.embedded || !isNative()) return;
    const collect = () => {
      // Leaving the app takes the save as meant. Closed with its undo still on
      // offer, the order would be back next time beside its own receipt.
      if (document.visibilityState !== 'visible') return rawDispatch({ type: 'left' });
      void (async () => {
        const found = await listInbox(alertsOn);
        if (!found) return;
        const id = openAtOnce(found.items, openedShares.current, Date.now());
        // A Siri action asked for something in particular, so that comes first;
        // the order is on the list.
        if (found.start) rawDispatch({ type: 'incoming', start: found.start });
        else if (id) {
          openedShares.current.add(id);
          await openWaitingOrder(found.items.find((i) => i.id === id)!, rawDispatch);
        }
        rawDispatch({ type: 'waiting', orders: await readAllWaiting(found.items, ukDay(new Date())) });
      })();
    };
    collectWaiting.current = collect;
    collect();
    document.addEventListener('visibilitychange', collect);
    return () => document.removeEventListener('visibilitychange', collect);
  }, [state.embedded, alertsOn]);

  /*
   * The Home Screen widget's next deadlines, rewritten whenever the receipts
   * or the day change (src/lib/widget-snapshot.ts). Not from the embedded demo,
   * which is a sample library on a web page, and only in the iPhone app.
   */
  useEffect(() => {
    if (state.embedded || !isNative()) return;
    void writeWidget(widgetSnapshot(state.receipts, today));
  }, [state.embedded, state.receipts, today]);

  /*
   * Lodge the deadlines with iOS, so they arrive when the app is closed.
   *
   * Re-run whenever anything the plan is derived from moves: the receipts, the
   * urgency slider, and the record of what has already been said. `today`
   * too — a phone left overnight rolls the date and every deadline with it.
   *
   * The switch has to SWITCH. Turning deadline alerts off cancels what is
   * already lodged rather than merely declining to add more; otherwise
   * everything scheduled before the toggle keeps arriving for weeks, and the
   * control would be a stored boolean nothing acted on — which is exactly what
   * `policyWatch` turned out to be, on the row directly above it in Settings.
   */
  useEffect(() => {
    if (state.embedded || !isNative()) return;
    if (!state.settings.deadlineAlerts) {
      void syncScheduled([]);
      return;
    }
    /*
     * What iOS took is remembered where it was lodged late — after its one
     * notice morning had gone — so the next launch does not lodge it again
     * for a later morning (`LateLodged` in schedule.ts). Only once the plugin
     * has it: a sync that was refused or failed lodged nothing to remember.
     */
    const plan = planAlerts(state.receipts, today, state.settings.urgentDays, new Set(state.alertsSent), state.alertsLate);
    void syncScheduled(plan, state.settings.remindersExplained).then((lodged) => {
      if (lodged && plan.some((p) => p.late)) rawDispatch({ type: 'lodged', plan });
    });
  }, [
    state.embedded,
    state.receipts,
    state.settings.deadlineAlerts,
    state.settings.remindersExplained,
    state.settings.urgentDays,
    state.alertsSent,
    state.alertsLate,
    today,
  ]);

  /*
   * Apple's rating prompt, asked as a money-back celebration is LEFT.
   *
   * On leaving rather than on arriving, so the request can never land over
   * the card the person is looking at: iOS draws its dialog on top of
   * whatever is there, and what is there should be their £89, not a question
   * about the app. Leaving is any way off the screen (Back to receipts, a
   * tab, Back), and an undo leaves it too, which is why the decision reads the
   * receipt as it stands NOW: an undone return is not a win, and is not asked
   * about. A timer would have had to guess how long the card takes to read.
   *
   * Which celebration is held in a ref, by id, and spent as it is used
   * (`celebrationLeft`), so a remount (React's development double-run) or a
   * later change of tab cannot ask again. The record is
   * written as the ask goes out and whatever iOS does with it: Apple shows
   * the dialog at most three times a year, may show nothing, and says
   * nothing back either way (lib/review-prompt.ts).
   */
  const celebrated = useRef<string | null>(null);
  useEffect(() => {
    if (state.embedded || !isNative()) return;
    const step = celebrationLeft(celebrated.current, state.screen, state.celebrating?.id ?? null);
    celebrated.current = step.held;
    const id = step.left;
    if (id === null) return;
    const ask = shouldAskForReview({
      native: isNative(),
      embedded: state.embedded,
      won: state.receipts.find((r) => r.id === id),
      receipts: state.receipts,
      version: __KEPT_VERSION__,
      today,
      last: state.reviewAsked,
    });
    if (!ask) return;
    rawDispatch({ type: 'review-asked', asked: { on: toISODate(today), version: __KEPT_VERSION__ } });
    askForReview();
    // Only on a change of screen: that is the moment being watched for, and
    // the rest is read as it stands when it comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.screen]);

  return { state, dispatch: rawDispatch, today, saveFailed };
}

/** What this build offers, now: the web's unlock, the App Store's, or nothing (lib/pricing.ts). */
export function offerOf(state: AppState): Offer {
  return offerFor(isNative(), state.store.shelf, state.settings.appStorePrice);
}

export function quotaFull(state: AppState): boolean {
  // No cap where there is nothing to buy — see offerFor.
  return capsLibrary(offerOf(state)) && quotaFullFor(state.receipts, state.settings.plan);
}

export { makeReceiptId };
