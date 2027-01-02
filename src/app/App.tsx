import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { color, paperGrain } from '../tokens';
import { dueAlerts, supersededKeys } from '../lib/alerts';
import { mergeFeed, policyAlertFor, readFeed } from '../lib/policy-feed';
import { FEED_ORIGIN, feedLocation, feedRefreshes } from '../lib/feed-origin';
import { FEED_PUBLIC_KEY, feedIsAcceptable, verifyFeed } from '../lib/feed-signature';
import { currentNotifyState, deliver, offerReminders, type NotifyState } from './notify';
import { isNative } from '../lib/mirror';
import { money, sumPence } from '../lib/money';
import { canSplit } from '../lib/split';
import { countsAsMoney, derive, makeReceiptId, recoveredPence, swapInFate, swapInFateText } from '../lib/receipts';
import { fmtDateNear } from '../lib/dates';
import { headingOwed, placeOf } from '../lib/focus-place';
import { winSentence } from '../lib/words';
import { exportBackup, wipe } from '../lib/storage';
import { keepStorage } from '../lib/persist';
import { backupFilename, saveJsonFile } from '../lib/save-file';
import { SaveFailedBanner } from './components/SaveFailedBanner';
import { TabBar } from './components/TabBar';
import { UndoBar } from './components/UndoBar';
import { UpgradeNotice } from './components/UpgradeNotice';
import { Add, type AddStart } from './screens/Add';
import { Celebrate } from './screens/Celebrate';
import { Detail } from './screens/Detail';
import { Edit } from './screens/Edit';
import { Home } from './screens/Home';
import { Onboarding } from './screens/Onboarding';
const ClaimPack = lazy(() => import('./screens/ClaimPack').then((m) => ({ default: m.ClaimPack })));
const WaitingOrders = lazy(() => import('./components/WaitingOrders').then((m) => ({ default: m.WaitingOrders })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));
import { Watch } from './screens/Watch';
import { offerOf, openWaitingOrder, quotaFull, useApp } from './state';
import { useAppStore } from './purchases';
import type { PlanId } from '../lib/app-store';
import { backTarget, screenDepth } from './back';
import { LetterNameContext, type LetterName } from './letter-name';
import { loadReturnsPages } from './use-returns-page';

export function App() {
  const { state, dispatch, today, saveFailed } = useApp();
  // What a tap on a price does: the App Store's own sheet on iPhone, and on
  // the web the sheet that says nothing is charged (lib/pricing.ts `Offer`).
  const offer = offerOf(state);
  const appStore = useAppStore(dispatch, state.embedded);
  const upgrade = offer.kind === 'app-store' ? appStore.buy : (_plan: PlanId) => dispatch({ type: 'upgrade-ask' });

  /*
   * The phone's own Back. One history entry per level (`screenDepth`), pushed
   * as the app goes deeper and taken back as it comes up, so the browser's
   * Back steps up a level instead of leaving kept. Pops the app makes itself
   * are counted and ignored by the listener, which otherwise reads every pop
   * as the person pressing Back.
   *
   * Never inside the landing page's demo: an iframe shares the page's session
   * history, and entries pushed there would make the visitor's Back step
   * through the demo before it left the landing page.
   */
  const historyDepth = useRef(0);
  const ownPops = useRef(0);
  const screenNow = useRef(state.screen);
  screenNow.current = state.screen;
  // After the first paint, so the link is ready before a receipt is opened.
  useEffect(() => { void loadReturnsPages(); }, []);

  useEffect(() => {
    if (state.embedded) return;
    const onPop = (e: PopStateEvent) => {
      if (ownPops.current > 0) {
        ownPops.current -= 1;
        return;
      }
      const depth = (e.state as { keptDepth?: unknown } | null)?.keptDepth;
      historyDepth.current = typeof depth === 'number' ? depth : 0;
      const to = backTarget(screenNow.current);
      if (to) dispatch({ type: 'go', screen: to });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [state.embedded, dispatch]);
  useEffect(() => {
    if (state.embedded) return;
    const target = screenDepth(state.screen);
    if (target > historyDepth.current) {
      for (let d = historyDepth.current + 1; d <= target; d++) history.pushState({ keptDepth: d }, '');
      historyDepth.current = target;
    } else if (target < historyDepth.current) {
      const steps = historyDepth.current - target;
      historyDepth.current = target;
      ownPops.current += 1;
      history.go(-steps);
    }
  }, [state.screen, state.embedded]);
  const { screen, settings } = state;
  const letterName = useMemo<LetterName>(
    () => ({ name: settings.letterName, setName: (name) => dispatch({ type: 'settings', patch: { letterName: name } }) }),
    [settings.letterName, dispatch],
  );

  // The web build's library lives only in this browser; ask it to keep it.
  // Not from the landing page's demo frame, which stores nothing.
  const [storageKept, setStorageKept] = useState<boolean | null>(null);
  useEffect(() => {
    if (state.embedded || isNative()) return;
    let live = true;
    void keepStorage(typeof navigator === 'undefined' ? undefined : navigator.storage).then((kept) => {
      if (live) setStorageKept(kept);
    });
    return () => {
      live = false;
    };
  }, [state.embedded]);

  /*
   * What iOS would say if asked, read only while it matters: until the
   * reminders card has been answered. Read again as receipts change, because
   * the first real one is what makes the card worth showing.
   */
  const [nativePermission, setNativePermission] = useState<NotifyState | null>(null);
  useEffect(() => {
    if (!isNative() || settings.remindersExplained) return;
    let live = true;
    void currentNotifyState().then((p) => {
      if (live) setNativePermission(p);
    });
    return () => {
      live = false;
    };
  }, [settings.remindersExplained, state.receipts.length]);

  const selected = state.receipts.find((r) => r.id === state.selId) ?? null;
  /**
   * A policy change is only news if it lands on a receipt this person holds —
   * decided by the same `assess` the Watch tab reads, so the two screens
   * cannot disagree about whether a change is yours.
   */
  const { line: policyAlert, changed: changedIds } = useMemo(
    () => policyAlertFor(state.updates, state.receipts, today),
    [state.updates, state.receipts, today],
  );

  const recovered = recoveredPence(state.receipts);

  /**
   * Policy updates arrive rather than being frozen into the bundle. Served
   * from this app's own origin, and the download is of EVERY change — never a
   * query naming the shops this person holds, because that query would be the
   * leak the privacy notice rules out.
   *
   * Not inside the iPhone app unless the build names a host: there the
   * relative path is the bundle itself, and fetching the copy that shipped
   * is not an update. `feedLocation` decides, from the same answer every
   * screen that talks about the feed reads (lib/feed-origin.ts).
   */
  useEffect(() => {
    // The switch in Settings actually switches it.
    //
    // It was a stored boolean nothing read: the row said "Policy watch ·
    // Every launch · on", turning it off changed the word to "Off", and the
    // feed downloaded on every launch regardless. On an app whose privacy
    // card promises nothing is uploaded and whose only outbound request this
    // is, a control that claims to stop it and does not is the worst switch
    // to get wrong. The same defect the "Deadline alerts" row had, in the row
    // directly below it.
    if (!settings.policyWatch) return;
    const where = feedLocation(isNative(), FEED_ORIGIN);
    if (where === null) return;
    let cancelled = false;
    /*
     * Read as TEXT, not json, because a signature covers BYTES.
     *
     * Parsing first and signing the re-serialised object would let two
     * different documents share one signature wherever JSON.stringify
     * normalised a difference away — key order, whitespace, 1.0 against 1. What
     * is checked here is exactly what arrived.
     */
    void (async () => {
      try {
        const res = await fetch(where.feed, { cache: 'no-cache' });
        if (!res.ok) return;
        const body = await res.text();

        /*
         * The signature is only fetched once there is a key to check it with,
         * so the state this ships in makes no extra request at all.
         */
        let verified: boolean | null = null;
        if (FEED_PUBLIC_KEY !== null) {
          const sig = await fetch(where.sig, { cache: 'no-cache' })
            .then((r) => (r.ok ? r.text() : ''))
            .catch(() => '');
          verified = sig.trim() ? await verifyFeed(body, sig.trim(), FEED_PUBLIC_KEY) : null;
        }
        const accepted = feedIsAcceptable(FEED_PUBLIC_KEY, verified).accept;
        /*
         * Refused, the app keeps the feed it already holds. That is the right
         * failure: the held copy was accepted under the same rule, and taking
         * an unproven one would defeat the check. But the Watch screen says
         * the list is fetched each time the app opens, so it now also says
         * this one was not used (#7). Said both ways, so a list that passes
         * later in the session takes the sentence away.
         */
        if (!cancelled) dispatch({ type: 'feed-checked', refused: !accepted });
        if (!accepted) return;

        const incoming = readFeed(JSON.parse(body), 'network', today);
        if (cancelled || !incoming || incoming.length === 0) return;
        dispatch({ type: 'feed', updates: mergeFeed(state.updates, incoming) });
      } catch {
        // Offline is the normal case for this app, and the bundled feed is
        // already on screen. A failed refresh is not worth telling anyone
        // about — and unparseable JSON lands here too, which is the same
        // answer: keep what is held.
      }
    })();
    return () => {
      cancelled = true;
    };
    // Once per launch, and again if someone switches the watch back on —
    // which is what a person who has just enabled it expects to happen.
    // Deliberately not depending on `state.updates`: that changes when the
    // fetch lands, and re-running it on every state change would refetch on
    // every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.policyWatch]);

  /**
   * Deadline alerts, computed on open and whenever the app comes back to the
   * foreground. That is the honest ceiling for a web app — see notify.ts — and
   * the Settings screen says so rather than implying a background service.
   */
  const delivering = useRef(false);
  useEffect(() => {
    if (!settings.deadlineAlerts) return;

    const run = async () => {
      // React 18 mounts effects twice in development; without this guard the
      // same alert is delivered twice before either is recorded.
      if (delivering.current) return;
      const alerts = dueAlerts(state.receipts, today, settings.urgentDays, new Set(state.alertsSent));
      if (alerts.length === 0) return;
      delivering.current = true;
      try {
        const shown = await deliver(alerts);
        // Recorded even if the effect has since re-run. What was shown WAS
        // shown; dropping the record because a newer run exists — while the
        // guard above had made that newer run return without delivering —
        // left it unrecorded, and it was shown again at the next foreground.
        // Recording twice is harmless: 'alerted' is a union.
        if (shown.length === 0) return;
        dispatch({ type: 'alerted', keys: shown.flatMap((a) => [a.key, ...supersededKeys(a)]) });
      } finally {
        delivering.current = false;
      }
    };

    void run();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [state.receipts, state.alertsSent, settings.deadlineAlerts, settings.urgentDays, today, dispatch]);
  const onboarding = screen === 'onboard';

  /**
   * Where focus goes when the screen changes.
   *
   * It went to `document.body`. Every screen here is a swap inside one page,
   * so the control that was clicked — a receipt row, Edit, Skip — unmounts as
   * the new screen arrives, and the browser has nowhere to put focus but the
   * document. Measured on four transitions: three lost it outright. What that
   * costs is not theoretical. A keyboard user's next Tab restarts at the top
   * of the document rather than continuing in the screen they just opened, and
   * a screen reader announces nothing at all — the app silently becomes a
   * different app, which is the SPA failure axe cannot see, because nothing
   * about the markup is wrong.
   *
   * The heading is the target rather than the container: it is what the new
   * screen IS, so announcing it says where you have arrived, and it puts the
   * tab order at the top of the new content. `tabIndex={-1}` in each screen
   * makes it focusable without adding a stop to the tab order.
   *
   * Not on first paint — landing on a fresh page with focus already moved is
   * its own kind of disorienting, and there has been no transition to report.
   */
  // Where the app was when focus last had a reason to move: keyed on the
  // place, not on a count, so StrictMode's second run of the first paint is
  // still the first paint (lib/focus-place.ts).
  const lastPlace = useRef(placeOf(screen, state.selId));
  /** The place whose heading has yet to be focused or announced (`headingOwed`). */
  const awaitingHeading = useRef<string | null>(null);
  const [announced, setAnnounced] = useState('');
  /** A way into the Add screen chosen on home (Scan, Upload, Paste), held until Add has acted on it. */
  const [addStart, setAddStart] = useState<AddStart | undefined>(undefined);
  useEffect(() => {
    const place = placeOf(screen, state.selId);
    if (!headingOwed(lastPlace, awaitingHeading, place)) return;
    const arrive = (h1: HTMLElement) => {
      awaitingHeading.current = null;
      const heading = h1.textContent?.trim() ?? '';

      // Focus is RESTORED where it was lost, never taken from a control the
      // person is still on. Tapping a row unmounts the row, so focus falls to
      // the document and has to be put somewhere; tapping a tab-bar button does
      // not, and moving focus off the tab bar there would make the app's primary
      // navigation the hardest thing on the page to reach — it sits after
      // </main>, so getting back to it means tabbing through the whole screen.
      if (document.activeElement === document.body || document.activeElement === null) {
        // preventScroll: the new screen is already at its top, and scrolling to
        // a heading that is already in view is a jump with no cause.
        h1.focus({ preventScroll: true });
        setAnnounced('');
        return;
      }
      // Focus stayed put, so nothing has said the screen changed. The heading is
      // what the new screen IS, and it is the same words the focus move would
      // have read out — so the two paths tell the person the same thing.
      setAnnounced(heading);
    };
    const main = document.querySelector<HTMLElement>('main');
    const h1 = main?.querySelector<HTMLElement>('h1');
    if (h1) return arrive(h1);
    // A screen in a chunk of its own (Settings, the claim pack) mounts a
    // moment after the navigation. Its heading is owed the same move, so wait
    // for it rather than report an arrival nowhere.
    if (!main) return;
    const seen = new MutationObserver(() => {
      const late = main.querySelector<HTMLElement>('h1');
      if (!late) return;
      seen.disconnect();
      arrive(late);
    });
    seen.observe(main, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, [screen, state.selId]);

  // A backup that leaves the device only if the user says so — it goes to
  // their own file system, not to us. Where that is differs by platform, and
  // on iOS the browser's download does not exist at all: see save-file.ts.
  const exportNow = () =>
    saveJsonFile(backupFilename('backup', new Date()), exportBackup(state));

  /**
   * The sentence the share puts on the clipboard — built here rather than
   * inside the handler, because the Celebrate screen has to be able to show it
   * when the copy fails.
   */
  // Which half of it is earned is decided in `winSentence` — it is a claim
  // about the product, made to somebody else, and this file cannot be rendered.
  const winLine = state.celebrating
    ? winSentence({
        amount: money(state.celebrating.amount),
        store: state.celebrating.store,
        warned: state.celebrating.warned,
        inTime: state.celebrating.inTime,
      })
    : '';

  const shareWin = async () => {
    const line = winLine;
    const win = state.celebrating;
    /*
     * The phone's own share sheet first, with the card as a picture: what
     * people send each other is an image, and the card is designed to be one
     * (win-card.ts). Where there is no share sheet, or it refuses, the
     * sentence goes on the clipboard as before. A cancelled sheet is the
     * person changing their mind, not a failure, so it says nothing.
     */
    if (typeof navigator.share === 'function' && win) {
      try {
        const { renderWinCard } = await import('./win-card');
        const png = await renderWinCard({
          amount: money(win.amount),
          store: win.store,
          inTime: win.inTime,
          recovered: money(recovered),
        }).catch(() => null);
        const file = png ? new File([png], 'quids-in-money-back.png', { type: 'image/png' }) : null;
        const withPicture = file && navigator.canShare?.({ files: [file] });
        await navigator.share(withPicture ? { files: [file], text: line } : { text: line });
        dispatch({ type: 'shared', outcome: 'shared' });
        return;
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return;
        // Refused for another reason: the clipboard is still there.
      }
    }
    /*
     * Say which of the two things happened.
     *
     * It confirmed either way, on the reasoning that a control which appears
     * dead is worse than one that lies. Half right, and the same half this
     * codebase already got wrong once: `save` swallowed a failed write for the
     * same reason, and the fix was to say so rather than to stay quiet.
     *
     * `writeText` fails on an insecure origin — which is every deployment of
     * this over plain HTTP — and wherever the permission is refused. "Copied,
     * paste it anywhere" is then simply untrue, and the person finds out by
     * pasting nothing into a message to a friend.
     */
    let copied = false;
    try {
      await navigator.clipboard.writeText(line);
      copied = true;
    } catch {
      // Nowhere to report it but the screen, which is what the caller does.
    }
    dispatch({ type: 'shared', outcome: copied ? 'copied' : 'failed' });
  };

  return (
    <div
      style={{
        position: 'relative',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        ...paperGrain,
        // Room for the status bar on a phone, plus the design's own top inset.
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)',
        boxSizing: 'border-box',
        color: color.ink,
        overflow: 'hidden',
      }}
    >
      {/* One main landmark. Without it every screen's content sits outside any
          region, which is what a screen reader's landmark navigation moves
          between. */}
      {/* Above the screen rather than over it: this is not a transient toast,
          it is a standing condition, and it must be visible wherever the person
          happens to be when it starts. */}
      {saveFailed && !onboarding && <SaveFailedBanner onExport={exportNow} />}

      {/* Announces a screen change that did not move focus — see the effect
          above. Rendered always so the region exists before it has anything to
          say: a live region added to the page at the same moment as its text
          is not reliably announced. */}
      <div className="k-sr" role="status" aria-live="polite">{announced}</div>

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* The name letters are signed with, for every letter on every screen
          (letter-name.ts), and the one place it is changed from one. */}
      <LetterNameContext.Provider value={letterName}>
      {onboarding && (
        <Onboarding
          step={state.obStep}
          onNext={() => dispatch({ type: 'ob-next' })}
          onSkip={() => dispatch({ type: 'ob-skip' })}
        />
      )}

      {screen === 'home' && (
        <Home
          receipts={state.receipts}
          today={today}
          urgentDays={settings.urgentDays}
          policyAlert={policyAlert}
          changedIds={changedIds}
          onOpen={(id) => dispatch({ type: 'open', id })}
          undoShowing={!!(state.justRemoved || state.justReturned || state.justSent || state.justAdded || state.justKept || state.justDeleted || state.justUnswapped || state.justSwapped)}
          onSwipe={(id) => {
            // The same next step the receipt's own screen leads with: an
            // online order goes back in the post, and the money follows later.
            const r = state.receipts.find((x) => x.id === id);
            dispatch(r?.distance ? { type: 'send', id, undoable: true } : { type: 'return', id });
          }}
          onKeepClosed={(ids) => dispatch({ type: 'keep-closed', ids })}
          reminders={
            offerReminders({
              native: isNative(),
              alertsOn: settings.deadlineAlerts,
              explained: settings.remindersExplained,
              permission: nativePermission,
              receipts: state.receipts,
            })
              ? {
                  onYes: () => dispatch({ type: 'settings', patch: { remindersExplained: true } }),
                  // Declined here, before iOS was ever asked: the one chance
                  // at its dialog is kept for the day they switch it on.
                  onNo: () => dispatch({ type: 'settings', patch: { remindersExplained: true, deadlineAlerts: false } }),
                }
              : undefined
          }
          waiting={
            state.waiting?.length ? (
              <Suspense fallback={null}>
                <WaitingOrders
                  waiting={state.waiting}
                  receipts={state.receipts}
                  notRemoved={state.notRemoved}
                  onOpen={(w) => void openWaitingOrder(w, dispatch)}
                  onRemove={(ids) => dispatch({ type: 'remove-waiting', ids })}
                />
              </Suspense>
            ) : undefined
          }
          onClearSamples={() => dispatch({ type: 'clear-samples' })}
          onAdd={(start) => {
            setAddStart(start);
            dispatch({ type: 'go', screen: 'add' });
          }}
          onWatch={() => dispatch({ type: 'go', screen: 'watch' })}
        />
      )}

      {screen === 'watch' && <Watch updates={state.updates} receipts={state.receipts} today={today} watching={settings.policyWatch} refreshes={feedRefreshes(isNative(), FEED_ORIGIN)} refused={!!state.feedRefused} onOpen={(id) => dispatch({ type: 'open', id })} />}

      {screen === 'detail' && selected && (
        <Detail
          receipt={selected}
          today={today}
          urgentDays={settings.urgentDays}
          onBack={() => dispatch({ type: 'go', screen: 'home' })}
          onEdit={() => dispatch({ type: 'go', screen: 'edit' })}
          onSetWarranty={(months) => dispatch({ type: 'update', receipt: { ...selected, warranty: { months } } })}
          onPack={() => dispatch({ type: 'go', screen: 'pack' })}
          onReturn={() => dispatch({ type: 'return', id: selected.id })}
          onUnreturn={() => dispatch({ type: 'unreturn', id: selected.id })}
          onExchange={() => dispatch({ type: 'exchange', id: selected.id, newId: makeReceiptId() })}
          onSplit={(item, pence) => dispatch({ type: 'split', id: selected.id, item, pence, newId: makeReceiptId() })}
          splitFromReceipt={(selected.splitFrom && state.receipts.find((r) => r.id === selected.splitFrom)) || null}
          onUnsplit={(() => {
            const from = selected.splitFrom ? state.receipts.find((r) => r.id === selected.splitFrom) : undefined;
            return from && canSplit(from) && canSplit(selected) ? () => dispatch({ type: 'unsplit', id: selected.id }) : null;
          })()}
          onUnexchange={() => dispatch({ type: 'unexchange', id: selected.id })}
          swapBlocked={(() => {
            // Decided by the same function the reducer refuses with, so the
            // screen cannot offer what the tap would then not do.
            const held = selected.exchanged ? swapInFate(state.receipts, selected.id) : null;
            return held ? { text: swapInFateText(held.fate), onOpen: () => dispatch({ type: 'open', id: held.swapIn.id }) } : null;
          })()}
          onKeep={() => dispatch({ type: 'keep', id: selected.id })}
          onUnkeep={() => dispatch({ type: 'unkeep', id: selected.id })}
          onSend={() => dispatch({ type: 'send', id: selected.id })}
          onUnsend={() => dispatch({ type: 'unsend', id: selected.id })}
          onArrived={() => dispatch({ type: 'arrived', id: selected.id })}
          onSetRefund={(pence) => dispatch({ type: 'set-refund', id: selected.id, pence })}
          onSetReturnRef={(ref) => dispatch({ type: 'set-return-ref', id: selected.id, ref })}
          onSetCredit={(credit) => dispatch({ type: 'set-credit', id: selected.id, credit })}
          onCreditSpent={(spent) => dispatch({ type: spent ? 'credit-spent' : 'credit-unspent', id: selected.id })}
          onFaultSent={(what) => dispatch({ type: 'fault-sent', id: selected.id, what })}
          onFaultUnsent={() => dispatch({ type: 'fault-unsent', id: selected.id })}
          onFinalRejectSent={(what) => dispatch({ type: 'final-reject-sent', id: selected.id, what })}
          onFinalRejectUnsent={() => dispatch({ type: 'final-reject-unsent', id: selected.id })}
          onCancelSent={() => dispatch({ type: 'cancel-sent', id: selected.id })}
          onCancelUnsent={() => dispatch({ type: 'cancel-unsent', id: selected.id })}
          onDelete={() => dispatch({ type: 'delete', id: selected.id })}
        />
      )}

      {screen === 'pack' && selected && (
        <Suspense fallback={<div style={{ flex: 1 }} />}><ClaimPack receipt={selected} today={today} onBack={() => dispatch({ type: 'go', screen: 'detail' })} /></Suspense>
      )}

      {screen === 'edit' && selected && (
        <Edit
          receipt={selected}
          today={today}
          onSave={(receipt) => dispatch({ type: 'update', receipt })}
          onCancel={() => dispatch({ type: 'go', screen: 'detail' })}
        />
      )}

      {screen === 'add' && (
        <Add
          // A new share while Add is open starts it afresh, so it is read.
          key={state.shareId ?? 0}
          today={today}
          sharedText={state.sharedText ?? undefined}
          sharedFile={state.sharedFile ?? undefined}
          waitingSince={state.openWaiting ? state.waiting?.find((w) => w.id === state.openWaiting)?.at ?? null : undefined}
          quotaFull={quotaFull(state)}
          trackedTotal={money(sumPence(state.receipts.filter(countsAsMoney(state.receipts)).map((r) => r.amount)))}
          updates={state.updates}
          onSave={(receipt, fromWaiting) => dispatch({ type: 'add', receipt, fromWaiting })}
          onUpgrade={upgrade}
          offer={offer}
          store={state.store}
          onRestorePurchase={appStore.restore}
          // A start asked for on Home, or by Siri and Shortcuts.
          start={addStart ?? state.intentStart}
          onStarted={() => {
            setAddStart(undefined);
            if (state.intentStart) dispatch({ type: 'intent-started' });
          }}
        />
      )}

      {screen === 'settings' && (
        <Suspense fallback={<div style={{ flex: 1 }} />}><Settings
          settings={settings}
          receipts={state.receipts}
          embedded={state.embedded}
          onExport={exportNow}
          onRestore={(backup) => dispatch({ type: 'restore', backup })}
          restored={state.restored}
          storageKept={storageKept}
          onClearSamples={() => dispatch({ type: 'clear-samples' })}
          onWipe={() => {
            // Cleared from disk as well as from state: leaving the old blob
            // behind would mean "erase everything" removed it from the screen
            // and nowhere else. In the landing page's demo the disk half
            // touches nothing, because every store `wipe` reaches refuses the
            // demo itself; this used to erase the visitor's real library.
            wipe();
            dispatch({ type: 'wipe' });
          }}
          onUpgrade={upgrade}
          onChange={(patch) => dispatch({ type: 'settings', patch })}
          offer={offer}
          store={state.store}
          onRestorePurchase={appStore.restore}
        /></Suspense>
      )}

      {screen === 'celebrate' && state.celebrating && (
        <Celebrate
          amount={state.celebrating.amount}
          cost={state.celebrating.cost}
          store={state.celebrating.store}
          inTime={state.celebrating.inTime}
          recovered={recovered}
          shared={state.shared}
          line={winLine}
          onShare={shareWin}
          onSetRefund={(pence) => state.celebrating && dispatch({ type: 'set-refund', id: state.celebrating.id, pence })}
          onDone={() => dispatch({ type: 'go', screen: 'home' })}
          undoShowing={!!state.justReturned}
        />
      )}
      </LetterNameContext.Provider>

      </main>

      {state.justReturned && (
        <UndoBar
          key={`returned:${state.justReturned.id}`}
          label={`Marked ${state.receipts.find((r) => r.id === state.justReturned?.id)?.item ?? 'it'} returned`}
          onUndo={() => dispatch({ type: 'undo-return' })}
          onDismiss={() => dispatch({ type: 'dismiss-undo' })}
        />
      )}

      {state.justSent && (
        <UndoBar
          key={`sent:${state.justSent}`}
          label={`Marked ${state.receipts.find((r) => r.id === state.justSent)?.item ?? 'it'} sent back`}
          onUndo={() => dispatch({ type: 'undo-send' })}
          onDismiss={() => dispatch({ type: 'dismiss-undo' })}
        />
      )}

      {state.justAdded && (() => {
        // Where it went, in the words the list uses for it: the deadline it is
        // now counting to. Found by id, so an undo that raced a sync says nothing.
        const added = state.receipts.find((r) => r.id === state.justAdded);
        if (!added) return null;
        return (
          <UndoBar
            key={`added:${added.id}`}
            label={`Saved ${added.item} · return by ${fmtDateNear(derive(added, today).deadline, today)}`}
            onUndo={() => dispatch({ type: 'undo-add' })}
            onDismiss={() => dispatch({ type: 'dismiss-undo' })}
          />
        );
      })()}

      {state.justKept && (
        <UndoBar
          key={state.justKept.join()}
          label={state.justKept.length === 1 ? 'Moved to Keeping it' : `Moved ${state.justKept.length} to Keeping it`}
          onUndo={() => dispatch({ type: 'undo-keep' })}
          onDismiss={() => dispatch({ type: 'dismiss-undo' })}
        />
      )}

      {state.justSwapped && (
        <UndoBar
          key={`swapped:${state.justSwapped}`}
          label={`Marked ${state.receipts.find((r) => r.id === state.justSwapped)?.item ?? 'it'} swapped`}
          onUndo={() => dispatch({ type: 'undo-swap' })}
          onDismiss={() => dispatch({ type: 'dismiss-undo' })}
        />
      )}

      {state.justUnswapped && (
        <UndoBar
          key={`unswapped:${state.justUnswapped.id}`}
          label={`Marked ${state.receipts.find((r) => r.id === state.justUnswapped?.id)?.item ?? 'it'} not swapped`}
          onUndo={() => dispatch({ type: 'undo-unswap' })}
          onDismiss={() => dispatch({ type: 'dismiss-undo' })}
        />
      )}

      {state.justRemoved && (
        <UndoBar
          key={state.justRemoved.map((w) => w.id).join()}
          label={state.justRemoved.length === 1 ? 'Removed from your list' : `Removed ${state.justRemoved.length} from your list`}
          onUndo={() => dispatch({ type: 'undo-remove-waiting' })}
          onDismiss={() => dispatch({ type: 'dismiss-undo' })}
        />
      )}

      {state.justDeleted && (
        <UndoBar
          key={state.justDeleted.id}
          label={`Deleted ${state.justDeleted.item}`}
          onUndo={() => dispatch({ type: 'undo-delete' })}
          onDismiss={() => dispatch({ type: 'dismiss-undo' })}
        />
      )}

      {/* The web's sheet only: on iPhone the App Store shows its own. */}
      {state.upgrading && offer.kind === 'web' && (
        <UpgradeNotice
          onUnlock={() => dispatch({ type: 'settings', patch: { plan: 'pro' } })}
          onCancel={() => dispatch({ type: 'upgrade-cancel' })}
        />
      )}

      {!onboarding && (
        <TabBar
          screen={screen}
          alert={changedIds.size > 0}
          onGo={(s) => dispatch({ type: 'go', screen: s })}
        />
      )}
    </div>
  );
}
