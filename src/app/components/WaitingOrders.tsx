import { useEffect, useRef, useState } from 'react';
import { color, radius } from '../../tokens';
import { daysBetween, fmtDateNear, ukDay } from '../../lib/dates';
import { money } from '../../lib/money';
import { triage, type SetAside, type WaitingOrder } from '../../lib/share-inbox';
import type { Receipt } from '../../lib/types';
import { Pressable } from './Pressable';
import { ChevronRight } from './Icons';

const WHY: Record<SetAside, string> = {
  saved: 'Same order number as a receipt you’ve saved',
  repeated: 'Another email about an order above',
  refund: 'Looks like a refund or a return',
  'not-goods': 'Nothing in it that could go back',
  'no-total': 'No total found in it',
  unreadable: 'Quids In couldn’t read it',
};

/** How many are shown before "Show all". */
const FIRST = 3;

function title(w: WaitingOrder): string {
  const { read } = w;
  if (read.kind === 'document') return `A ${read.what} you ${w.from === 'share' ? 'shared' : 'kept'}`;
  if (read.kind === 'other' && read.line) return read.line;
  if (read.kind !== 'order') return w.from === 'share' ? 'Something you shared' : 'An email';
  return [read.store ?? 'Shop not recognised', read.amount === null ? null : money(read.amount)].filter(Boolean).join(' · ');
}

/** The day this phone stored it, with its year where that is not this one; nothing for a day still to come, which is a wrong clock. */
function keptDay(at: number | null): string {
  const today = ukDay(new Date());
  return at === null || daysBetween(ukDay(new Date(at)), today) < 0 ? '' : ` ${fmtDateNear(ukDay(new Date(at)), today)}`;
}

function detail(w: WaitingOrder): string {
  const came = w.from === 'share' ? `Shared${keptDay(w.at)}` : `From your email${keptDay(w.at) && `, stored${keptDay(w.at)}`}`;
  if (w.read.kind !== 'order') return came;
  // Said before it is opened, since Add will ask for it.
  const total = w.read.amount !== null ? null : w.read.foreign ? 'Total not in pounds' : 'No total found in it';
  return [w.read.item, total, came].filter(Boolean).join(' · ');
}

/**
 * The orders waiting to be checked, on the home screen (lib/share-inbox.ts).
 * A list to work through, never receipts already: nothing here counts towards
 * the money or the deadlines until the person has looked at it and saved it.
 */
export function WaitingOrders({ waiting, receipts, notRemoved = 0, onOpen, onRemove }: {
  waiting: readonly WaitingOrder[];
  receipts: readonly Receipt[];
  /** How many the phone would not delete, just now. */
  notRemoved?: number;
  onOpen: (w: WaitingOrder) => void;
  onRemove: (ids: string[]) => void;
}) {
  const [showAside, setShowAside] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { orders, aside } = triage(waiting, receipts);
  // What could not be read may be a real order, so it is never swept up with
  // the rest: each of those is removed by its own button.
  const sweep = aside.filter((a) => a.why !== 'unreadable');
  const unread = aside.filter((a) => a.why === 'unreadable');
  // A backlog must not bury the deadlines under it.
  const shown = showAll || orders.length <= FIRST + 1 ? orders : orders.slice(0, FIRST);

  // The button pressed goes with its row, and focus with it: hand it to the
  // heading, or to the screen's own when that was the last of them.
  const heading = useRef<HTMLHeadingElement>(null);
  const removing = useRef(false);
  useEffect(() => {
    if (!removing.current) return;
    removing.current = false;
    heading.current?.focus({ preventScroll: true });
  });
  const remove = (ids: string[]) => {
    removing.current = true;
    if (ids.length === waiting.length) document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    onRemove(ids);
  };

  if (waiting.length === 0) return null;
  const row = (w: WaitingOrder, note: string) => (
    <li key={w.id} data-waiting={w.id} style={{ display: 'flex', alignItems: 'stretch' }}>
      <Pressable
        className="k-row-plain"
        onClick={() => onOpen(w)}
        style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '12px 4px 12px 16px', textAlign: 'left' }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{title(w)}</span>
          <span style={{ display: 'block', fontSize: 13, color: color.muted, lineHeight: 1.45, marginTop: 2, overflowWrap: 'anywhere' }}>{note}</span>
        </span>
        <ChevronRight />
      </Pressable>
      <Pressable
        className="k-row-plain"
        onClick={() => remove([w.id])}
        aria-label={`Remove ${title(w)}`}
        style={{ width: 'auto', minWidth: 44, minHeight: 44, flexShrink: 0, display: 'flex', alignItems: 'center', padding: '0 14px 0 8px', fontSize: 13, fontWeight: 600, color: color.bodyStrong }}
      >
        Remove
      </Pressable>
    </li>
  );

  return (
    <section aria-labelledby="waiting-title" data-waiting-orders style={{ marginBottom: 16 }}>
      <h2 id="waiting-title" ref={heading} tabIndex={-1} style={{ margin: '4px 4px 4px', fontSize: 16, fontWeight: 600 }}>
        {orders.length === 0 ? 'No new orders waiting' : orders.length === 1 ? '1 order to check' : `${orders.length} orders to check`}
      </h2>
      <p style={{ margin: '0 4px 10px', fontSize: 13, lineHeight: 1.5, color: color.body }}>
        {orders.length === 0
          ? 'What arrived doesn’t look like a new order.'
          : 'Not counted or reminded about until you save them. They stay on this phone.'}
      </p>
      {notRemoved > 0 && (
        <p role="alert" style={{ margin: '0 4px 10px', fontSize: 13, lineHeight: 1.5, fontWeight: 600, color: color.danger }}>
          {`Your phone wouldn’t delete ${notRemoved === 1 ? 'one of these' : `${notRemoved} of these`}, so ${notRemoved === 1 ? 'it’s' : 'they’re'} still here. Try removing ${notRemoved === 1 ? 'it' : 'them'} again.`}
        </p>
      )}
      {orders.length > 0 && <ul className="k-group">{shown.map((w) => row(w, detail(w)))}</ul>}
      {shown.length < orders.length && (
        <Pressable
          onClick={() => setShowAll(true)}
          style={{ minHeight: 44, padding: '10px 4px', textAlign: 'left', fontSize: 13.5, fontWeight: 600, color: color.accentInk }}
        >
          {`Show all ${orders.length}`}
        </Pressable>
      )}
      {aside.length > 0 && (
        <>
          <Pressable
            onClick={() => setShowAside(!showAside)}
            aria-expanded={showAside}
            style={{ minHeight: 44, padding: '10px 4px', textAlign: 'left', fontSize: 13.5, fontWeight: 600, color: color.accentInk }}
          >
            {`${showAside ? 'Hide' : 'Show'} ${aside.length} that ${aside.length === 1 ? 'doesn’t look like a new order' : 'don’t look like new orders'}`}
          </Pressable>
          {showAside && (
            <>
              {sweep.length > 0 && <ul className="k-group">{sweep.map(({ order, why }) => row(order, WHY[why]))}</ul>}
              {sweep.length > 1 && (
                <Pressable
                  className="k-row-white k-secondary"
                  onClick={() => remove(sweep.map((a) => a.order.id))}
                  style={{ marginTop: 9, padding: 13, textAlign: 'center', background: color.surface, border: `1px solid ${color.borderSoft}`, borderRadius: radius.control, fontWeight: 600, fontSize: 14 }}
                >
                  {`Remove these ${sweep.length}`}
                </Pressable>
              )}
              {unread.length > 0 && <ul className="k-group" style={{ marginTop: sweep.length > 0 ? 12 : 0 }}>{unread.map(({ order, why }) => row(order, WHY[why]))}</ul>}
            </>
          )}
        </>
      )}
    </section>
  );
}
