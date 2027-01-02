import { daysBetween, fmtDateNear, fromISODate, ukDay } from './dates';
import type { Pence } from './money';
import { parseReceiptText } from './parse';
import type { Receipt } from './types';

/**
 * The orders waiting on an iPhone to be added (packages/share-inbox).
 *
 * Someone shares an order email's text, a PDF of an order, or a screenshot
 * from another app, or an Email automation in Shortcuts passes one on; each is
 * kept in the App Group container on the phone until its receipt is saved or
 * the person removes it, and the app looks each time it is in front. Apple does not
 * let a share extension open its app, so this is the one honest route — and
 * the item goes into the same Add screen a paste or a picked file does, read
 * by the same code, so nothing about a shared order is read differently.
 */
export interface InboxItem {
  name: string;
  mime: string;
  /** The bytes, base64 — the only way the bridge carries them. */
  base64: string;
}

/** What Add should be handed: text goes in the paste box, anything else is a file. */
export type Incoming = { text: string } | { file: File };

/** Kinds the extension accepts and the Add screen can read. */
export const INBOX_TYPES = ['text/plain', 'application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'text/html', 'message/rfc822'] as const;

function bytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** The item as Add wants it, or null for anything it could not read. */
export function incomingFrom(item: InboxItem | null | undefined): Incoming | null {
  if (!item || !item.base64 || !(INBOX_TYPES as readonly string[]).includes(item.mime)) return null;
  let data: Uint8Array<ArrayBuffer>;
  try {
    data = bytes(item.base64);
  } catch {
    return null;
  }
  if (item.mime === 'text/plain') {
    const text = new TextDecoder('utf-8').decode(data).trim();
    // An automation can hand a message over as its HTML, under the name of
    // text. The file reader takes the markup off; the paste box would show it.
    if (/^(?:<!doctype html|<html|<head|<body|<meta|<table|<div)\b/i.test(text)) {
      return { file: new File([text], 'order.html', { type: 'text/html' }) };
    }
    return text ? { text } : null;
  }
  return { file: new File([data], item.name || 'shared', { type: item.mime }) };
}

/** What was made of a waiting item without anybody looking at it: enough to list it, never enough to save it. */
export type WaitingRead =
  | {
      kind: 'order'; store: string | null; amount: Pence | null; item: string | null; orderRef: string | null;
      /** `amount` is null because the total is in euros or dollars, not because there is none. */
      foreign?: boolean;
    }
  /** A PDF or a picture: read when it is opened, which is where the readers are. */
  | { kind: 'document'; what: 'PDF' | 'picture' }
  /** Read, and it is not a purchase that could go back. Its first line, so the person can tell which email it was. */
  | { kind: 'other'; why: 'refund' | 'not-goods' | 'no-total'; line: string }
  | { kind: 'unreadable' };

export interface WaitingOrder {
  id: string;
  name: string;
  mime: string;
  /** Shared by hand, or passed on by an automation nobody was watching. */
  from: 'share' | 'mail';
  /** When it was kept, in ms; null for one an earlier version left. */
  at: number | null;
  read: WaitingRead;
}

export function readWaitingText(text: string, today: Date): WaitingRead {
  const outcome = parseReceiptText(text, today);
  const line = (text.split('\n').map((l) => l.trim()).find(Boolean) ?? '').slice(0, 80);
  if (!outcome.ok) return { kind: 'other', why: 'no-total', line };
  const v = outcome.value;
  if (v.refund) return { kind: 'other', why: 'refund', line };
  if (v.notGoods) return { kind: 'other', why: 'not-goods', line };
  return { kind: 'order', store: v.store, amount: v.foreignTotal ? null : v.amount, item: v.item, orderRef: v.orderRef, ...(v.foreignTotal ? { foreign: true } : {}) };
}

const refKey = (ref: string | null | undefined) => {
  const key = (ref ?? '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  // "1234" is a till's counter as often as it is an order.
  return key.length >= 5 ? key : null;
};

type Told = { store: string | null; orderRef?: string | null; amount?: Pence | null };
const sameOrder = (a: Told, b: Told) => {
  const ref = refKey(a.orderRef);
  if (ref === null || ref !== refKey(b.orderRef)) return false;
  if (a.store !== null && b.store !== null) return a.store === b.store;
  // Two shops can use one number. With a shop unknown, two different totals
  // are two orders: wrongly listed twice is seen, wrongly set aside is not.
  return a.amount == null || b.amount == null || a.amount === b.amount;
};

/** Read as an order, and nothing in it says what was paid. */
const noTotal = (w: WaitingOrder) => w.read.kind === 'order' && w.read.amount === null && !w.read.foreign;

export type SetAside = 'saved' | 'repeated' | 'refund' | 'not-goods' | 'no-total' | 'unreadable';

/**
 * The waiting list in two: what looks like a new order, and what does not and
 * why. Nothing is thrown away on this judgement; it only decides which are
 * put in front of the person first.
 *
 * One order sends several emails (confirmed, dispatched, delivered), and all
 * of them match "order" in an automation, so the same order number a second
 * time is set aside. Nor does a missing total settle it: many shops send
 * "your order is on its way" with a number and no price, and where that is the
 * only email that came, setting it aside hid a real order. So one from a known
 * shop with an order number is listed, after every email that does give a
 * total has had its turn, and Add asks for the total. With neither number nor
 * total it is as likely an advert, and is still set aside.
 *
 * What somebody shared BY HAND is only ever set aside as
 * already saved or repeated: they chose it, so "no total" is a thing to put
 * right on the Add screen, not a reason to doubt them.
 */
export function triage(
  waiting: readonly WaitingOrder[],
  receipts: readonly (Pick<Receipt, 'store' | 'orderRef'> & Partial<Pick<Receipt, 'amount'>>)[],
): { orders: WaitingOrder[]; aside: { order: WaitingOrder; why: SetAside }[] } {
  const orders: WaitingOrder[] = [];
  const doubts = new Map<WaitingOrder, SetAside>();
  const doubt = (w: WaitingOrder): SetAside | null => {
    const { read } = w;
    if (read.kind === 'unreadable') return 'unreadable';
    if (read.kind === 'other') return w.from === 'mail' ? read.why : null;
    if (read.kind === 'document') return null;
    if (receipts.some((r) => sameOrder(r, read))) return 'saved';
    if (noTotal(w) && w.from === 'mail' && (read.store === null || refKey(read.orderRef) === null)) return 'no-total';
    if (orders.some((o) => o.read.kind === 'order' && sameOrder(o.read, read))) return 'repeated';
    return null;
  };
  // Those without a total last, whenever they came, so the email that leads for an order is one that gives it.
  for (const w of [...waiting.filter((x) => !noTotal(x)), ...waiting.filter(noTotal)]) {
    const why = doubt(w);
    if (why) doubts.set(w, why);
    else orders.push(w);
  }
  return {
    orders: waiting.filter((w) => !doubts.has(w)),
    aside: waiting.flatMap((w) => (doubts.has(w) ? [{ order: w, why: doubts.get(w)! }] : [])),
  };
}

/**
 * Whether this iPhone can pass emails on by itself. Shortcuts runs an Email
 * automation without asking from iOS 17; before it, each one waits to be
 * tapped. An iPad does not give its version, so only a known older one is no.
 */
export function collectsByItself(userAgent: string): boolean {
  const ios = /\bOS (\d+)_\d/.exec(userAgent);
  return !ios || Number(ios[1]) >= 17;
}

/** How long after sharing something a person opening the app has come to add it. */
export const JUST_SHARED_MS = 30 * 60_000;

/**
 * The one to open on arrival, or null for the list. Only a thing shared by
 * hand moments ago, alone, and not already opened this time round: a launch
 * a day later goes to the person's receipts, with the order waiting on them.
 */
export function openAtOnce(items: readonly Pick<WaitingOrder, 'id' | 'from' | 'at'>[], opened: ReadonlySet<string>, now: number): string | null {
  const fresh = items.filter((i) => i.from === 'share' && !opened.has(i.id) && i.at !== null && now - i.at >= 0 && now - i.at < JUST_SHARED_MS);
  return fresh.length === 1 ? fresh[0].id : null;
}

/** Where a Siri or Shortcuts action (ios/App/App/QuidsInIntents.swift) asks the app to start. */
export type IntentStart = 'paste' | 'scan';

/** The intent's word ("add" or "scan") as the Add screen's start, or null for anything else. */
export function intentStart(open: string | null | undefined): IntentStart | null {
  return open === 'scan' ? 'scan' : open === 'add' ? 'paste' : null;
}

/**
 * What can honestly be said about when a waiting order with no order date in
 * it was bought: one fact, and that the fact is not the answer.
 *
 * Neither day is the purchase. `sentOn` is the email's own header, and a
 * dispatch email is sent days after the order. `keptAt` is only this phone's
 * clock when Quids In stored the item: a share, or an automation that may have
 * run late. So they are said and never filled in. A day still to come is a
 * wrong clock and is not repeated.
 */
export function undatedNote(sentOn: string | null, keptAt: number | null, today: Date): string {
  const known = (d: Date, verb: string) =>
    daysBetween(d, today) >= 0 ? ` It was ${verb} on ${fmtDateNear(d, today)}, which may not be the day you ordered.` : '';
  const kept = keptAt === null ? null : new Date(keptAt);
  const fact = sentOn !== null
    ? known(fromISODate(sentOn), 'sent')
    : kept && !Number.isNaN(kept.getTime()) ? known(ukDay(kept), 'put in Quids In') : '';
  return `Quids In couldn’t find an order date in it.${fact} Check the email, your account with the shop or your bank.`;
}
