import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { color, font, gradient, radius, shadow } from '../../tokens';
import { YearCard } from '../components/YearCard';
import { yearSummary } from '../../lib/year';
import { addDays, fmtDate, fmtDateNear, fromISODate } from '../../lib/dates';
import { money, sumPence } from '../../lib/money';
import { awaitingArrival, bucket, settledRows, coverLine, deadlineIsFloor, derive, floorClock, floorWords, refundOf, everyReturnInTime, countsAsMoney, stillReturnablePence, timelineDots } from '../../lib/receipts';
import { search, searchStatus, shouldOfferSearch } from '../../lib/search';
import { midSentence } from '../../lib/words';
import { TAGLINE_LEAD } from '../../lib/brand';
import { heroCount, urgency, windowRemaining } from '../../lib/urgency';
import type { Receipt } from '../../lib/types';
import { ArrowRight, CameraGlyph, Logo, LogoDashed, ReceiptGlyph, SearchGlyph, Tick, Wordmark } from '../components/Icons';
import { Avatar } from '../components/Avatar';
import type { AddStart } from './Add';
import { Pressable } from '../components/Pressable';
import { ReceiptRow, SampleTag } from '../components/ReceiptRow';
import { refundChase } from '../../lib/refund-chase';
import { SCROLL_PAD_TOP } from '../scroll-pad';

interface Props {
  receipts: Receipt[];
  today: Date;
  urgentDays: number;
  policyAlert: string | null;
  /** Receipts a policy change lands on, by id, decided once in App and shared
      by the banner, the tab dot and every row badge so they cannot disagree.
      By id rather than by shop, because a sample change speaks only to a
      sample receipt — see `policyAlertFor`. */
  changedIds: ReadonlySet<string>;
  onOpen: (id: string) => void;
  /** The row swiped left: returned, or for an online order, sent back. */
  onSwipe: (id: string) => void;
  /** An undo bar is up over the tab bar: the list needs the room to scroll its last row clear of it. */
  undoShowing?: boolean;
  /** Settle every closed window on screen as kept, in one tap (undoable). */
  onKeepClosed: (ids: string[]) => void;
  /** Present when the iPhone app should explain its reminders before iOS asks. */
  reminders?: { onYes: () => void; onNo: () => void };
  /** The orders waiting to be checked, where there are any (components/WaitingOrders.tsx). */
  waiting?: React.ReactNode;
  /** To the Add screen; with a way in, it starts there — the camera, the file picker, the paste box. */
  onAdd: (start?: AddStart) => void;
  onWatch: () => void;
  /** Takes the five samples off the list, leaving the person's own receipts. */
  onClearSamples: () => void;
}

/** A section's heading, as a statement heads a month: big and black, red only where a deadline is. */
const sectionLabel = (c: string) => ({
  fontSize: 18, fontWeight: 700, color: c === color.muted ? color.ink : c, margin: '26px 4px 10px', letterSpacing: '-0.02em',
});

export function Home({ receipts, today, urgentDays, policyAlert, changedIds, onOpen, onSwipe, onKeepClosed, reminders, waiting, onAdd, onWatch, onClearSamples, undoShowing = false }: Props) {
  const [query, setQuery] = useState('');
  /*
   * The list follows the box; it does not hold it up. A search expands the
   * settled lists in full, so on a library of 3,000 receipts the first letter
   * puts hundreds of rows on screen, and with the CPU slowed four times — a
   * mid-range phone — the first letter took 1.4 s to appear in the box, and
   * typing "kettle" a key every 200 ms froze the page for up to a second and
   * took 3.3 s to show the answer. Deferred, the letter appears in under
   * 100 ms, a render overtaken by the next letter is dropped rather than
   * finished, and "kettle" is answered in 1.5 s (a second of it the typing)
   * with nothing longer than 160 ms in the way. The list that lands is the
   * same list. Everything below reads `shown`; only the box reads `query`.
   */
  const shown = useDeferredValue(query);
  const [openReturned, setOpenReturned] = useState(false);
  const [openKept, setOpenKept] = useState(false);
  const offerSearch = shouldOfferSearch(receipts);
  const searching = offerSearch && shown.trim().length > 0;
  // Filtered inside the urgency buckets rather than flattened into one list:
  // "which of these is about to close" is the question the grouping answers,
  // and it is still the question while you are looking for something.
  // Held while the box changes and the list has not caught up: the render
  // that shows the new letter does not search and sort the library again.
  const visible = useMemo(() => (searching ? search(receipts, shown) : receipts), [searching, receipts, shown]);

  const { unsure, closed, urgent, later, returned, kept, sent } = useMemo(() => bucket(visible, today, urgentDays), [visible, today, urgentDays]);
  // The unsure first: like the closed, their day has gone by on the count
  // kept has, and unlike them they may still be saved by one date.
  const active = [...unsure, ...closed, ...urgent, ...later];
  // Whether a sample still counts is decided over EVERY receipt, not the ones
  // a search left visible: the samples stop being money the moment a real
  // receipt exists, whatever is on screen.
  const counts = countsAsMoney(receipts);
  /*
   * The headline is a real receipt once there is one. It took `active[0]`,
   * and the samples sit in the same buckets: somebody who had just saved
   * their first purchase read "£89.00 back if it goes back by…" about
   * Currys headphones nobody bought, and three days later "WINDOW ALREADY
   * CLOSED" over them, above the receipt they actually cared about. A sample
   * still leads while nothing real is live — it says it is one.
   */
  const next = searching ? undefined : (active.find(counts) ?? active[0]);
  const stillReturnable = stillReturnablePence({ unsure, closed, urgent, later, returned, kept, sent }, receipts);
  const keptBack = sumPence(returned.filter(counts).map(refundOf));
  const dots = timelineDots(receipts, today);
  const year = useMemo(() => yearSummary(receipts, today), [receipts, today]);
  const empty = receipts.length === 0;
  // Kept counts as settled: nothing is waiting to go back.
  const allDone = !searching && active.length === 0 && (returned.length > 0 || kept.length > 0 || sent.length > 0);
  const allInTime = everyReturnInTime(returned, today);
  const nothingMatched = searching && visible.length === 0;
  /*
   * A refund that is late is a thing to do, not a thing to wait for. It was
   * the last row on the screen — under Later, under everything — so the one
   * receipt where the shop owed money and had not paid was the one a person
   * scrolled past. Late is `refundChase`'s word, the same one the receipt's
   * own chase panel and the reminder use.
   */
  const lateRefunds = sent.filter((r) => refundChase(r, today)?.late);
  const awaitedRefunds = sent.filter((r) => !refundChase(r, today)?.late);

  /*
   * Said out loud, after a pause.
   *
   * A polite live region rewritten on every keystroke is ten interruptions of
   * the typing it is reporting on, so the count waits until the typing stops.
   * The region itself is rendered from the moment the box is — a live region
   * that arrives on the page at the same moment as its text is not reliably
   * announced, which is the same reason App's is always mounted.
   */
  const [spokenCount, setSpokenCount] = useState('');
  const matchCount = visible.length;
  useEffect(() => {
    if (!searching) {
      setSpokenCount('');
      return undefined;
    }
    const t = setTimeout(() => setSpokenCount(searchStatus(matchCount, shown)), 450);
    return () => clearTimeout(t);
  }, [searching, shown, matchCount]);

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: `6px 16px ${undoShowing ? 212 : 120}px`, scrollPaddingTop: SCROLL_PAD_TOP, scrollPaddingBottom: undoShowing ? 212 : 120 }}>
      {/* Wraps, and the masthead keeps its width: with the phone's text made
          larger the wordmark is wider than the space beside the pill, and a
          masthead allowed to shrink drew "in!" under "On this phone". The
          pill goes to the next line instead. */}
      <header className="k-fade" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 2px 16px' }}>
        <h1 tabIndex={-1} style={{ display: 'flex', alignItems: 'center', gap: 9, margin: 0, fontWeight: 400 }}>
          <Logo size={28} />
          <span>
            <Wordmark />
            <span style={{ display: 'block', fontSize: 11, fontWeight: 500, letterSpacing: 0, color: color.muted, marginTop: 2 }}>
              {TAGLINE_LEAD}
            </span>
          </span>
        </h1>
        {/* nowrap + no shrink: at 320px this was breaking to "ON-" / "DEVICE".
            The masthead beside it wraps instead, which it does gracefully. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: color.bodyStrong, whiteSpace: 'nowrap', flexShrink: 0, background: color.surfaceAlt, borderRadius: radius.pill, padding: '7px 11px' }}>
          <span style={{ width: 6, height: 6, borderRadius: 999, background: color.accent }} />
          On this phone
        </div>
      </header>

      {/* Before iOS asks, which it does once and never again. Worded as
          Settings words the iPhone's reminders — the mechanism and the
          moment, not a promise. */}
      {reminders && (
        <section
          aria-labelledby="reminders-title"
          style={{ background: color.surface, border: `1px solid ${color.border}`, borderRadius: radius.card, padding: '16px 16px 14px', marginBottom: 14 }}
        >
          <h2 id="reminders-title" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Reminders for your deadlines</h2>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, lineHeight: 1.5, color: color.bodyStrong }}>
            Quids In can lodge each deadline with iOS, so a reminder arrives at 9am on the day, even with Quids In shut. iOS
            asks for permission once, so this is what it is for.
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            <Pressable
              className="k-primary"
              onClick={reminders.onYes}
              style={{ flex: '1 1 150px', padding: 13, textAlign: 'center', background: color.accent, color: color.white, border: 0, borderRadius: radius.control, fontWeight: 600, fontSize: 14 }}
            >
              Turn on reminders
            </Pressable>
            <Pressable
              className="k-row-white k-secondary"
              onClick={reminders.onNo}
              style={{ flex: '1 1 100px', padding: 13, textAlign: 'center', background: color.surface, border: `1px solid ${color.borderSoft}`, borderRadius: radius.control, fontWeight: 600, fontSize: 14 }}
            >
              Not now
            </Pressable>
          </div>
        </section>
      )}

      {!searching && waiting}

      {!empty && !searching && (
        <Balance
          returnable={stillReturnable}
          keptBack={keptBack}
          live={active.filter(counts).length}
          dueThisWeek={[...urgent, ...later].filter((r) => counts(r) && derive(r, today).daysLeft <= 7).length}
          samples={!receipts.some((r) => !r.demo)}
        />
      )}

      {!searching && <QuickActions onAdd={onAdd} />}

      {next && (
        <HeroCard
          receipt={next}
          today={today}
          onOpen={() => onOpen(next.id)}
        />
      )}

      {/* Once there is a real receipt, the samples are clutter beside it, and
          their only way out was one at a time or Erase everything. Offered
          here, where the clutter is, and not while nothing real exists:
          then the samples ARE the app, showing what it does. */}
      {!searching && receipts.some((r) => !r.demo) && receipts.some((r) => r.demo) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', margin: '14px 2px 4px', fontSize: 13, color: color.muted }}>
          <span style={{ minWidth: 0 }}>Receipts marked sample are ours, not yours.</span>
          <Pressable
            onClick={onClearSamples}
            style={{ display: 'inline-flex', width: 'auto', minHeight: 44, alignItems: 'center', fontSize: 13, fontWeight: 600, color: color.ink, textDecoration: 'underline' }}
          >
            Remove the samples
          </Pressable>
        </div>
      )}

      {offerSearch && (
        <div style={{ margin: '0 2px 4px' }}>
          <label htmlFor="receipt-search" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
            Search your receipts
          </label>
          {/* A magnifier at the head of the box, as a phone's own search
              fields draw one, so it reads as search before anything is typed
              in it. Decorative: the label names the field. */}
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
              <SearchGlyph />
            </span>
            <input
              id="receipt-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shop or item"
              style={{
                width: '100%', boxSizing: 'border-box', padding: '11px 14px 11px 37px', borderRadius: radius.control,
                border: `1px solid ${color.border}`, background: color.surface,
                fontFamily: font.ui, fontSize: 14.5, color: color.ink,
              }}
            />
          </div>
          <div className="k-sr" role="status" aria-live="polite">{spokenCount}</div>
        </div>
      )}

      {policyAlert && !searching && (
        <Pressable
          className="k-banner k-fade"
          onClick={onWatch}
          style={{
            display: 'flex', alignItems: 'center', gap: 10, background: color.accentSoft,
            borderRadius: radius.card, padding: '13px 16px', marginTop: 12,
          }}
        >
          <span className="k-pulse" style={{ width: 7, height: 7, borderRadius: 999, background: color.accent, flexShrink: 0 }} />
          <span style={{ flex: 1, fontSize: 13, fontWeight: 500, lineHeight: 1.4, textAlign: 'left', color: color.bodyStrong }}>{policyAlert}</span>
          <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1, color: color.muted }}>›</span>
        </Pressable>
      )}

      {next && (
        <section className="k-fade" style={{ margin: '18px 2px 0' }} aria-label="Deadlines in the next 30 days">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 500, color: color.muted, letterSpacing: 0 }}>
            <span>Next 30 days</span>
            <span style={{ fontFamily: font.figures }}>today → {fmtDate(addDays(today, 30))}</span>
          </div>
          <div style={{ position: 'relative', height: 22, marginTop: 8 }}>
            <div style={{ position: 'absolute', top: 10.5, left: 0, right: 0, height: 1, background: color.rail }} />
            {dots.map((d, i) => (
              <div
                key={`${d.store}-${i}`}
                title={`${d.store} · ${d.daysLeft} days left`}
                style={{
                  position: 'absolute', top: 6, left: `${d.left}%`, width: 10, height: 10,
                  marginLeft: -5, borderRadius: 999, background: urgency(d.daysLeft, urgentDays).dot,
                  border: `2px solid ${color.canvas}`, boxSizing: 'content-box',
                }}
              />
            ))}
          </div>
        </section>
      )}

      {empty && <EmptyState onAdd={onAdd} />}

      {nothingMatched && (
        <div style={{ textAlign: 'center', padding: '40px 24px' }}>
          <div style={{ fontFamily: font.display, fontSize: 20, fontWeight: 600, letterSpacing: '-0.4px' }}>
            Nothing matches “{shown.trim()}”
          </div>
          <div style={{ fontSize: 14, color: color.muted, lineHeight: 1.6, marginTop: 8 }}>
            Try the shop’s name, or what the thing was.
          </div>
        </div>
      )}

      {allDone && (
        <div style={{ textAlign: 'center', padding: '36px 24px 8px' }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: color.accentSoft, border: `1px solid ${color.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <Tick size={26} />
          </div>
          <div style={{ fontFamily: font.display, fontSize: 22, fontWeight: 600, letterSpacing: '-0.5px' }}>All squared away</div>
          {/* "Every return made it back in time" was unconditional, and a
              return can be made after the shop's window shuts — by goodwill,
              or the faulty-goods route, which is the harder one. Same fault
              the celebrate card had: a claim about timing that nothing
              checked. Said only when it is true; the money is true either
              way. */}
          <div style={{ fontSize: 14, color: color.muted, lineHeight: 1.6, marginTop: 8 }}>
            {returned.length > 0
              ? `${allInTime ? 'Every return made it back in time. ' : ''}${money(keptBack)} recovered — not bad.`
              : 'Nothing is waiting to go back.'}
          </div>
        </div>
      )}

      {/* Above every deadline list: these are owed now, and the receipt's
          own screen has the letter that chases them. */}
      {lateRefunds.length > 0 && (
        <>
          <h2 style={sectionLabel(color.danger)}>Refund late · chase it</h2>
          <ul className="k-group" data-late-refunds>
            {lateRefunds.map((r) => (
              <SentRow key={r.id} receipt={r} today={today} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}

      {/*
        * Ordered online from a shop that counts from delivery or dispatch,
        * past the earliest day its window could close, and nobody has said
        * when it came (`bucket`'s `unsure`, read off `deadlineIsFloor`). These
        * were under WINDOW CLOSED, and "I'm keeping all" settled them with
        * the rest. Here instead, with no keep-all — nothing about them is
        * known to be over — and pointed at the one date that settles each:
        * the row opens the receipt, whose "Has it arrived?" and Edit take it.
        */}
      {unsure.length > 0 && (
        <>
          <h2 style={sectionLabel(color.ink)}>May still be open · when did it arrive?</h2>
          <p style={{ margin: '-4px 4px 10px', fontSize: 13, lineHeight: 1.5, color: color.body }}>{unsureNote(unsure)}</p>
          <ul className="k-group" data-unsure>
            {unsure.map((r) => (
              <ActiveRow
                key={r.id}
                receipt={r}
                today={today}
                urgentDays={urgentDays}
                hedged={deadlineIsFloor(r)}
                emphasised
                policyChanged={changedIds.has(r.id)}
                onOpen={onOpen}
                onSwipe={onSwipe}
              />
            ))}
          </ul>
        </>
      )}

      {/* Above "go now or lose it", because these are already lost and the
          heading below cannot be done about them — but still at the top,
          because the money may be recoverable under the statutory rights and
          this is the row a person most needs to see. */}
      {closed.length > 0 && (
        <>
          <h2 style={sectionLabel(color.danger)}>Window closed · check your rights</h2>
          <ul className="k-group">
            {closed.map((r) => (
              <ActiveRow
                key={r.id}
                receipt={r}
                today={today}
                urgentDays={urgentDays}
                hedged={false}
                emphasised
                policyChanged={changedIds.has(r.id)}
                onOpen={onOpen}
                onSwipe={onSwipe}
              />
            ))}
          </ul>
          {/* The way out of the backlog. Not offered mid-search: a tap that
              settles "these" should settle what the section holds, not
              whatever a half-typed query happened to leave in it. */}
          {!searching && (
            <Pressable
              className="k-row-white k-secondary"
              onClick={() => onKeepClosed(closed.map((r) => r.id))}
              style={{ marginTop: 9, padding: 13, textAlign: 'center', background: color.surface, border: `1px solid ${color.borderSoft}`, borderRadius: radius.control, fontWeight: 600, fontSize: 14 }}
            >
              {closed.length === 1 ? 'I’m keeping it' : `I’m keeping all ${closed.length}`}
            </Pressable>
          )}
        </>
      )}

      {urgent.length > 0 && (
        <>
          <h2 style={sectionLabel(color.danger)}>Due soon</h2>
          <ul className="k-group">
            {urgent.map((r) => (
              <ActiveRow
                key={r.id}
                receipt={r}
                today={today}
                urgentDays={urgentDays}
                hedged={false}
                emphasised
                policyChanged={changedIds.has(r.id)}
                onOpen={onOpen}
                onSwipe={onSwipe}
              />
            ))}
          </ul>
        </>
      )}

      {later.length > 0 && (
        <>
          <h2 style={sectionLabel(color.muted)}>Later</h2>
          <ul className="k-group">
            {later.map((r) => (
              <ActiveRow
                key={r.id}
                receipt={r}
                today={today}
                urgentDays={urgentDays}
                hedged={false}
                emphasised={false}
                policyChanged={changedIds.has(r.id)}
                onOpen={onOpen}
                onSwipe={onSwipe}
              />
            ))}
          </ul>
        </>
      )}

      {awaitedRefunds.length > 0 && (
        <>
          {/* In between: gone back, the money not yet seen. Out of the
              deadlines (the parcel is in the post), not yet in the total.
              Not late yet, so below the deadlines; the late ones are at the
              top of the screen. */}
          <h2 style={sectionLabel(color.muted)}>Sent back · waiting for the refund</h2>
          <ul className="k-group">
            {awaitedRefunds.map((r) => (
              <SentRow key={r.id} receipt={r} today={today} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}

      {returned.length > 0 && (
        <>
          <h2 style={sectionLabel(color.muted)}>Money back ✓</h2>
          <ul id="money-back-list" className="k-group">
            {settledRows(returned, openReturned, searching).rows.map((r) => (
              <MoneyBackRow key={r.id} receipt={r} onOpen={onOpen} />
            ))}
          </ul>
          <ShowAll list="money-back-list" total={returned.length} hidden={settledRows(returned, openReturned, searching).hidden} open={openReturned} onToggle={() => setOpenReturned((v) => !v)} />
        </>
      )}

      {kept.length > 0 && (
        <>
          {/* Settled, not lost: no reminders, and not in red. Still one tap
              from its warranty, its photo and the rights that outlast the
              shop's window, which is why it is kept here rather than deleted. */}
          <h2 style={sectionLabel(color.muted)}>Keeping</h2>
          <ul id="keeping-list" className="k-group">
            {settledRows(kept, openKept, searching).rows.map((r) => (
              <KeepingRow key={r.id} receipt={r} today={today} onOpen={onOpen} />
            ))}
          </ul>
          <ShowAll list="keeping-list" total={kept.length} hidden={settledRows(kept, openKept, searching).hidden} open={openKept} onToggle={() => setOpenKept((v) => !v)} />
        </>
      )}

      {/* The sum of the rows above, once there are rows: what came back,
          what is still covered, what runs out next. Not while searching —
          the figures are of everything, and the list then is not. */}
      {!empty && !searching && <YearCard year={year} today={today} onOpen={onOpen} />}
    </div>
  );
}

/*
 * The rows, each memoised on what it shows.
 *
 * Home renders again on every keystroke in the search box, and a search
 * expands the settled lists in full: on a library of 3,000 receipts one
 * letter puts hundreds of them on screen, and every later letter rendered
 * every surviving row again — the same receipt, the same day, the same
 * words — before React found nothing to change. Measured with the CPU slowed
 * four times, a mid-range phone: the last letters of "kettle", which barely
 * change the list, took 90–140 ms each, and 50–95 ms memoised. Each row now
 * takes only what it shows, and the callbacks Home was handed rather than an
 * arrow made per row per render, so a row whose receipt has not changed is
 * skipped. test/big-library.test.ts holds the rows to being memoised and to
 * taking no fresh arrow from Home.
 */

/** A row under the deadline headings. `hedged` is the unsure section's floor. */
export const ActiveRow = memo(function ActiveRow({ receipt: r, today, urgentDays, hedged, emphasised, policyChanged, onOpen, onSwipe }: {
  receipt: Receipt;
  today: Date;
  urgentDays: number;
  hedged: boolean;
  emphasised: boolean;
  policyChanged: boolean;
  onOpen: (id: string) => void;
  onSwipe: (id: string) => void;
}) {
  return (
    <ReceiptRow
      receipt={r}
      onItsWay={awaitingArrival(r, today)}
      urgency={urgency(derive(r, today).daysLeft, urgentDays, hedged)}
      emphasised={emphasised}
      policyChanged={policyChanged}
      onOpen={() => onOpen(r.id)}
      onSwipe={() => onSwipe(r.id)}
    />
  );
});

/**
 * The rows under the settled headings, drawn as the deadline rows are: a row
 * in a grouped list, the shop's avatar, the ITEM as the title and the shop
 * beneath it. Sent-back rows were white cards with a border and no avatar, a
 * second design in the middle of the first one.
 */
const groupedRow = { display: 'flex', alignItems: 'center', gap: 13, padding: '14px 16px', background: color.surfaceAlt, border: 0, borderRadius: 0 } as const;
const rowTitle = { display: 'block', fontWeight: 600, fontSize: 15.5, letterSpacing: '-0.015em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;
const rowSub = { fontSize: 13, color: color.muted, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;

export const SentRow = memo(function SentRow({ receipt: r, today, onOpen }: { receipt: Receipt; today: Date; onOpen: (id: string) => void }) {
  const went = r.sentOn ? `sent back ${fmtDateNear(fromISODate(r.sentOn), today)}` : 'sent back';
  const late = !!refundChase(r, today)?.late;
  return (
    <li style={{ listStyle: 'none' }}>
      <Pressable
        className={late ? 'k-row-white k-row' : 'k-row-plain k-row'}
        onClick={() => onOpen(r.id)}
        aria-label={`${r.item}${r.demo ? ' (sample)' : ''}, ${r.store}, ${money(r.amount)}, ${went}, ${late ? 'refund late' : 'waiting for the refund'}`}
        style={groupedRow}
      >
        <Avatar store={r.store} cat={r.cat} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <span data-name className="k-row-line" style={rowTitle}>{r.item}</span>
          <div className="k-row-line" style={rowSub}>
            {r.demo && <SampleTag />}
            {r.store} · {went}
          </div>
        </div>
        <div className="k-row-end" style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontFamily: font.figures, fontSize: 15.5, fontWeight: 650, letterSpacing: '-0.01em' }}>{money(r.amount)}</div>
          {/* Said as the deadline rows say theirs: in colour and in words. */}
          <div style={{ marginTop: 2, fontSize: 12.5, fontWeight: late ? 600 : 500, color: late ? color.danger : color.muted }}>
            {late ? 'refund late' : 'waiting'}
          </div>
        </div>
      </Pressable>
    </li>
  );
});

export const MoneyBackRow = memo(function MoneyBackRow({ receipt: r, onOpen }: { receipt: Receipt; onOpen: (id: string) => void }) {
  return (
    <li style={{ listStyle: 'none' }}>
      {/* Reachable. These were inert, so a receipt marked returned by
          a stray swipe could never be opened, corrected or deleted. */}
      <Pressable
        className="k-row-plain k-row"
        onClick={() => onOpen(r.id)}
        aria-label={`${r.item}${r.demo ? ' (sample)' : ''}, ${r.store}, ${r.exchanged ? 'swapped for another' : `${money(refundOf(r))} ${r.credit ? 'in credit' : 'back'}, returned`}`}
        style={groupedRow}
      >
        <div style={{ width: 44, height: 44, borderRadius: '50%', background: color.accentSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Tick />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span data-name className="k-row-line" style={{ ...rowTitle, textDecoration: 'line-through', color: color.muted }}>{r.item}</span>
          {/* The marker survives the return. This list is where "which of
              these were mine" is asked, and the row stopped saying so the
              moment it was ticked off. */}
          <div className="k-row-line" style={rowSub}>
            {r.demo && <SampleTag />}
            {r.store}
          </div>
        </div>
        <div className="k-row-end" style={{ textAlign: 'right', flexShrink: 0 }}>
          {/* A swap brought an item back, not money: said, not shown as £0.00. */}
          <div style={{ fontFamily: font.figures, fontSize: 15.5, fontWeight: 650, color: color.accentInk }}>{r.exchanged ? 'swapped' : money(refundOf(r))}</div>
          {/* Credit is not cash: it is still at the shop, to be spent. */}
          {r.credit && <div style={{ fontSize: 11, fontWeight: 600, color: color.muted, marginTop: 2 }}>credit</div>}
        </div>
      </Pressable>
    </li>
  );
});

export const KeepingRow = memo(function KeepingRow({ receipt: r, today, onOpen }: { receipt: Receipt; today: Date; onOpen: (id: string) => void }) {
  const cover = coverLine(r, today);
  return (
    <li style={{ listStyle: 'none' }}>
      <Pressable
        className="k-row-plain k-row"
        onClick={() => onOpen(r.id)}
        aria-label={`${r.item}${r.demo ? ' (sample)' : ''}, ${r.store}, ${money(r.amount)}, ${cover ? `${cover}, ` : ''}keeping it`}
        style={groupedRow}
      >
        <Avatar store={r.store} cat={r.cat} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <span data-name className="k-row-line" style={{ ...rowTitle, color: color.body }}>{r.item}</span>
          <div className="k-row-line" style={rowSub}>
            {r.demo && <SampleTag />}
            {r.store}
            {cover && ` · ${cover}`}
          </div>
        </div>
        <div className="k-row-end" style={{ fontFamily: font.figures, fontSize: 15.5, fontWeight: 650, color: color.muted, flexShrink: 0 }}>{money(r.amount)}</div>
      </Pressable>
    </li>
  );
});

/**
 * The way to the rest of a settled section, and back. Rendered only where
 * something is, or was, held back — never under a list that fits.
 */
function ShowAll({ list, total, hidden, open, onToggle }: { list: string; total: number; hidden: number; open: boolean; onToggle: () => void }) {
  if (!open && hidden === 0) return null;
  return (
    <Pressable
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={list}
      style={{ display: 'flex', width: 'auto', minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4, fontSize: 13.5, fontWeight: 600, color: color.bodyStrong, textDecoration: 'underline' }}
    >
      {open ? 'Show fewer' : `Show all ${total}`}
    </Pressable>
  );
}

/**
 * The line under "May still be open": why, and what settles it. For one
 * receipt, its shop and its clock; for several, the clocks they share.
 */
function unsureNote(unsure: readonly Receipt[]): string {
  const clocks = new Set(unsure.map((r) => floorClock(r) ?? 'delivery'));
  const only = clocks.size === 1 ? [...clocks][0] : null;
  if (unsure.length === 1) {
    const { countsFrom, addIt } = floorWords(only ?? 'delivery');
    return `Counted from the order, its window has passed — but ${unsure[0].store} counts from ${countsFrom}, so it may still be open. Open it and ${addIt}.`;
  }
  const countsFrom = only ? floorWords(only).countsFrom : 'delivery or dispatch';
  const addIt = only ? floorWords(only).addIt : 'add the day it arrived or was dispatched';
  return `Counted from the order, these windows have passed — but these shops count from ${countsFrom}, so they may still be open. Open one and ${addIt}.`;
}

function HeroCard({ receipt, today, onOpen }: { receipt: Receipt; today: Date; onOpen: () => void }) {
  const d = derive(receipt, today);
  const floor = floorClock(receipt);
  const { count, word } = heroCount(d.daysLeft, floor !== null);
  /*
   * The two lines around the headline used to contradict it.
   *
   * On a library with a backlog, the most urgent active receipt is an EXPIRED
   * one — deliberately, because `bucket` keeps it at the top rather than
   * hiding the row a person most needs to see. The headline knew: "Gone — the
   * window closed on your Towels". The label above it still said NEXT WINDOW
   * TO CLOSE, and the line below it still said "£193.25 back if it goes back
   * by 21 Mar", a date five months past. Three statements, one screen, and
   * two of them false.
   */
  const closed = d.daysLeft < 0;
  // Past a floor (`floorClock`): the day kept counted to has gone, the shop's
  // own may not have. Said as that, in ink rather than red.
  const unsure = closed && floor !== null;
  const accent = d.daysLeft <= 3 && !unsure ? color.danger : color.ink;
  // The date is one word to a reader: "by 21 Oct" broke as "by 21 / Oct" on
  // a narrow phone, the day at the end of one line and its month on the next.
  // Held together here rather than in `fmtDate`, whose strings every test and
  // sweep compares; a date in a sentence is the one place it can break.
  const on = <span data-date style={{ whiteSpace: 'nowrap' }}>{fmtDateNear(d.deadline, today)}</span>;

  return (
    <Pressable
      className="k-fade"
      onClick={onOpen}
      style={{
        // A white card floating on the page: the money is said once, big, in
        // the hero above; this is the one purchase to act on, and its number
        // and date carry the urgency, in red when it is close.
        background: color.surface, borderRadius: radius.cardLg, padding: '14px 18px 13px', marginTop: 12,
        position: 'relative', overflow: 'hidden', color: color.ink,
        boxShadow: shadow.raisedLg, textAlign: 'left',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 7, height: 7, borderRadius: 999, background: d.daysLeft <= 3 && !unsure ? color.dangerDot : color.accent }} />
        <span style={{ fontSize: 13, color: color.muted, fontWeight: 600 }}>
          {unsure ? 'May still be open' : closed ? 'Window closed' : 'Next to close'}
        </span>
        {/* The shop, as its row in the list draws it, so the eye matches the
            card to the row below without reading either. */}
        <span style={{ marginLeft: 'auto' }}>
          <Avatar store={receipt.store} cat={receipt.cat} size={40} />
        </span>
      </div>
      {/* No wrap: the count and the sentence share a baseline, and the
          sentence wraps inside its own column rather than dropping below a
          44px number and leaving it stranded on a line of its own. */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
        <span className="k-display" style={{ fontFamily: font.figures, fontVariantNumeric: 'proportional-nums', fontSize: 44, fontWeight: 700, letterSpacing: '-0.05em', color: accent, lineHeight: 1, flexShrink: 0 }}>
          {count}
        </span>
        <span style={{ fontSize: 16, fontWeight: 600, color: color.bodyStrong, lineHeight: 1.3, letterSpacing: '-0.01em' }}>
          {word} {midSentence(receipt.item)}
        </span>
      </div>
      <div style={{ fontSize: 13, color: color.muted, marginTop: 6, lineHeight: 1.45 }}>
        {/* As every row says it: a figure about a purchase nobody made is labelled. */}
        {receipt.demo && 'Sample · '}
        {unsure ? (
          <>{receipt.store} · counted from your order its window ended {on}, but the shop counts from {floorWords(floor).countsFrom} — {floorWords(floor).addIt} to know</>
        ) : closed ? (
          <>{receipt.store} · the shop’s window shut on {on} — your legal rights may not have</>
        ) : (
          <>{receipt.store} · {money(receipt.amount)} back if it goes back by {on}</>
        )}
      </div>
      {/* How much of the window is spent, as a bar that fills towards the
          deadline in the colour the count is in. Decorative: the number and
          the date above already say it in words. */}
      {!closed && (
        <div data-window-bar aria-hidden="true" style={{ height: 8, borderRadius: radius.pill, background: color.surfaceDeep, marginTop: 10, overflow: 'hidden' }}>
          <div
            style={{
              height: '100%', borderRadius: radius.pill, background: d.daysLeft <= 3 ? color.dangerDot : gradient.accent,
              width: `${Math.max(4, Math.round((1 - windowRemaining(d.daysLeft, d.windowLength)) * 100))}%`,
              transition: 'width .6s ease',
            }}
          />
        </div>
      )}
      {/* The way forward as a quiet line of its own, not a slab of colour:
          the whole card is the button, and the number already says how
          urgent it is. */}
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 10, color: color.accentInk, fontWeight: 600, fontSize: 14 }}>
        See what to do <ArrowRight stroke={color.accentInk} />
      </div>
    </Pressable>
  );
}

/** £1,234.56 as the two parts a balance is drawn in: pounds, and smaller pence. */
function splitMoney(pence: number): [string, string] {
  const shown = money(pence);
  const dot = shown.lastIndexOf('.');
  return dot === -1 ? [shown, ''] : [shown.slice(0, dot), shown.slice(dot)];
}

/**
 * The balance: what is still returnable, said once and big, the way a bank
 * app opens on what is in the account.
 *
 * The figure used to sit in the footer of the next-to-close card in 12.5px
 * grey — the one number on the screen a person would want to be told first,
 * set smallest. It is the same figure, from the same sum
 * (`stillReturnablePence`); the agreement sweep reads it here, by
 * `data-balance`, and checks it against the rows below.
 */
function Balance({ returnable, keptBack, live, dueThisWeek, samples }: {
  returnable: number; keptBack: number; live: number; dueThisWeek: number; samples: boolean;
}) {
  const [pounds, pence] = splitMoney(returnable);
  const chip = { fontSize: 12.5, fontWeight: 600, color: color.white, background: color.onHeroChip, borderRadius: radius.pill, padding: '6px 11px', whiteSpace: 'nowrap' as const };
  return (
    <section
      className="k-fade"
      aria-label="Your money"
      style={{
        // The colour declared is the gradient's LIGHTEST stop, where white is
        // weakest: the contrast sweep reads colours, not gradients, so every
        // word here is measured at its worst case rather than against the page.
        backgroundColor: color.heroEnd, backgroundImage: gradient.hero,
        borderRadius: radius.hero, padding: '16px 18px 15px', color: color.white,
        boxShadow: shadow.lift, position: 'relative', overflow: 'hidden',
      }}
    >
      {/* Light on the glass: two soft discs, decorative. */}
      <span aria-hidden="true" style={{ position: 'absolute', right: -60, top: -70, width: 200, height: 200, borderRadius: '50%', background: color.onHeroGlass, pointerEvents: 'none' }} />
      <span aria-hidden="true" style={{ position: 'absolute', right: 40, top: 70, width: 120, height: 120, borderRadius: '50%', background: color.onHeroGlass, opacity: 0.5, pointerEvents: 'none' }} />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ fontSize: 13.5, fontWeight: 600, color: color.onHeroSoft }}>Still returnable</span>
        {/* As every row says it: a figure about purchases nobody made is labelled. */}
        {samples && <span style={chip}>Samples</span>}
      </div>
      {/* The figure, and beside it what has already come back: the space to
          the right of the balance was empty, and "Kept back" had a line and a
          rule of its own below — 48px of a phone's first screen for what is
          usually the smallest number on it. It wraps under the figure when
          the text is large or the sum long. */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '4px 14px', flexWrap: 'wrap', marginTop: 4 }}>
        <div data-balance="returnable" className="k-display" style={{ fontFamily: font.figures, fontVariantNumeric: 'proportional-nums', fontSize: 42, fontWeight: 700, letterSpacing: '-0.05em', lineHeight: 1.05 }}>
          {pounds}
          <span style={{ fontSize: 26, letterSpacing: '-0.03em' }}>{pence}</span>
        </div>
        <div style={{ textAlign: 'right', marginLeft: 'auto', paddingBottom: 4 }}>
          <div style={{ fontSize: 12.5, fontWeight: 500, color: color.onHeroSoft, whiteSpace: 'nowrap' }}>Kept back so far</div>
          <div data-balance="kept-back" style={{ fontFamily: font.figures, fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em' }}>{money(keptBack)}</div>
        </div>
      </div>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <span style={chip}>{live === 1 ? '1 receipt open' : `${live} receipts open`}</span>
        {dueThisWeek > 0 && <span style={chip}>{dueThisWeek} due this week</span>}
      </div>
    </section>
  );
}

/**
 * The ways in that save a tap, under the balance — where a money app puts
 * "Add money" and "Send". Each opens the Add screen already doing the thing:
 * the camera, or the file picker.
 *
 * There were four, and two of them were the tab bar again. "Paste" opened Add
 * with its paste box focused, which is where the Add tab lands anyway, and
 * "Policies" opened the Watch tab, which is a tab. Two controls for one place,
 * on the same screen, are a question ("are these different?") with no answer
 * worth having. Scan and Upload stay because they are NOT one tap away: each
 * goes straight past the Add screen to the camera or the picker.
 */
function QuickActions({ onAdd }: { onAdd: (start?: AddStart) => void }) {
  const actions: { label: string; name: string; icon: React.ReactNode; go: () => void }[] = [
    { label: 'Scan', name: 'Scan a receipt', icon: <CameraGlyph size={21} stroke={color.accentInk} />, go: () => onAdd('scan') },
    { label: 'Upload', name: 'Upload a PDF or email', icon: <ReceiptGlyph size={20} stroke={color.accentInk} />, go: () => onAdd('file') },
  ];
  return (
    // Each takes its own width and the pair wraps: with the phone's text made
    // larger, two side by side on a 320px phone read "Sc…" and "Upl…".
    <nav aria-label="Quick actions" data-quick-actions style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '12px 0 0' }}>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          className="k-row-plain"
          onClick={a.go}
          aria-label={a.name}
          style={{ display: 'flex', alignItems: 'center', gap: 10, flex: '1 1 max-content', minWidth: 0, padding: '6px 12px', background: color.surfaceAlt, borderRadius: radius.control, color: color.bodyStrong }}
        >
          <span style={{ width: 32, height: 32, flexShrink: 0, borderRadius: '50%', background: color.accentSoft, display: 'grid', placeItems: 'center', color: color.accentInk }}>
            {a.icon}
          </span>
          <span className="k-row-line" style={{ fontSize: 14.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{a.label}</span>
        </Pressable>
      ))}
    </nav>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div style={{ textAlign: 'center', padding: '44px 24px 30px' }}>
      <LogoDashed />
      <div style={{ fontFamily: font.display, fontSize: 22, fontWeight: 600, letterSpacing: '-0.5px' }}>Nothing tracked yet</div>
      <div style={{ fontSize: 14, color: color.muted, lineHeight: 1.6, marginTop: 8 }}>
        Bought something this week? The return clock is already ticking. Add your first receipt and Quids In takes it from there.
      </div>
      <Pressable
        className="k-primary"
        onClick={onAdd}
        style={{
          display: 'inline-block', width: 'auto', marginTop: 18, padding: '14px 28px', background: color.accent, color: color.white,
          border: 0, borderRadius: radius.control, fontWeight: 600, fontSize: 14, boxShadow: shadow.raised,
        }}
      >
        Add your first receipt
      </Pressable>
    </div>
  );
}
