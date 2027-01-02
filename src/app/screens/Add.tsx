import { useEffect, useRef, useState } from 'react';
import { color, font, radius, shadow } from '../../tokens';
import { addDays, daysBetween, fmtDate, fmtDateLong, fmtDateNear, fromISODate, toISODate } from '../../lib/dates';
import { money } from '../../lib/money';
import { parseReceiptText, UNKNOWN_STORE_WINDOW_DAYS, type ParsedReceipt } from '../../lib/parse';
import { SAVE_LABEL, saveBlock } from '../../lib/save-block';
import { addSubtitle, boxSource, readScan, scanFailure, type Misread, type UnsureWord } from '../../lib/receipt-scan';
import { checkCount, checkWords, toCheck } from '../../lib/confidence';
import { arrivalProblem, MAX_WINDOW_DAYS, purchaseProblem, readAmount, windowStartFor } from '../../lib/draft';
import { deadlineIsFloor, makeReceiptId } from '../../lib/receipts';
import { answerLeft, passedDeadline } from '../../lib/passed-deadline';
import { findStore, policyFor, windowFor } from '../../lib/stores';
import { windowInForceFor } from '../../lib/policy-feed';
import type { Offer } from '../../lib/pricing';
import type { PlanId, StoreView } from '../../lib/app-store';
import { FREE_TIER_LIMIT } from '../../lib/quota';
import { isNative } from '../../lib/mirror';
import { savePhoto, scannedPhotoToKeep } from '../../lib/photos';
import { shareRoute } from '../../lib/share';
import { undatedNote } from '../../lib/share-inbox';
import type { PolicyUpdate, Receipt } from '../../lib/types';
import { ArrowRight, CameraGlyph, LogoMark, MailGlyph, ShareGlyph, Warning, ReceiptGlyph } from '../components/Icons';
import { HowBought } from '../components/HowBought';
import { PREFIXED_PAD, Prefixed } from '../components/Field';
import { Pressable } from '../components/Pressable';
import { MisreadReport } from '../components/MisreadReport';
import { Note, UnlockOffer } from '../components/UnlockOffer';
import { SCROLL_PAD_TOP } from '../scroll-pad';

interface Props {
  today: Date;
  /**
   * An order email shared in from another app. Arriving with text already in
   * hand, the screen reads it immediately — a share that lands on an empty box
   * and waits to be told to try is not the flow the three-step strip promises.
   */
  sharedText?: string;
  /** A PDF or picture shared in from another app on iPhone (src/lib/share-inbox.ts), read as a picked file is. */
  sharedFile?: File;
  /**
   * Set when the order came off the waiting list: when this phone stored it,
   * or null where that is not known. Undefined for everything else. It may
   * have waited for days, so "today" is not a fair guess at when it was bought.
   */
  waitingSince?: number | null;
  quotaFull: boolean;
  trackedTotal: string;
  /** The policy feed, so a new purchase gets the window in force today. */
  updates: readonly PolicyUpdate[];
  /** `fromShare`: made from the shared order this screen was opened with, not from something added since. */
  onSave: (r: Receipt, fromShare: boolean) => void;
  onUpgrade: (plan: PlanId) => void;
  /** What this build sells at the cap (lib/pricing.ts). */
  offer: Offer;
  /** The App Store on iPhone: its answers and anything in flight. */
  store: StoreView;
  onRestorePurchase: () => void;
  /** A way in chosen on the home screen, started as the screen opens. */
  start?: AddStart;
  /** Told once `start` has been acted on, so coming back here later does not start it again. */
  onStarted?: () => void;
}

/** A way in, drawn as a money app draws "Add money" options: a round icon, the words, a chevron. */
const wayIn = {
  display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', textAlign: 'left' as const,
  background: color.surfaceAlt, border: 0, borderRadius: radius.card, fontWeight: 600, fontSize: 15.5, color: color.ink,
};
const wayInIcon = { width: 42, height: 42, borderRadius: '50%', background: color.accentSoft, display: 'grid', placeItems: 'center', flexShrink: 0 } as const;
const wayInChevron = { fontSize: 22, lineHeight: 1, color: color.muted, flexShrink: 0 } as const;
/** The way in this phone uses most, drawn as the thing to press: the accent, white on it. */
const wayInFirst = { background: color.accent, color: color.white, padding: '17px 16px', fontSize: 16.5, boxShadow: shadow.raised } as const;
const wayInFirstIcon = { ...wayInIcon, background: color.onHeroGlass } as const;

/*
 * The tab bar’s height above the home indicator (62px, measured), which
 * the save bar rides on, and the save bar's own. The scroller's scroll-padding
 * grows by the second while the bar is there, so a field focused near the
 * bottom is scrolled clear of both bars rather than behind the one this
 * screen added.
 */
const TAB_BAR_PX = 62;
const SAVE_BAR_PX = 72;

/** A pencil, for typing a receipt in by hand. */
function PencilGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 16l1-4 8.5-8.5a2.1 2.1 0 013 3L8 15l-4 1z" fill="none" stroke={color.accentInk} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M12 5l3 3" fill="none" stroke={color.accentInk} strokeWidth="1.6" />
    </svg>
  );
}

/** How the Add screen can be opened already doing something: the camera, the file picker, the paste box. */
export type AddStart = 'scan' | 'file' | 'paste';

export function Add({ today, sharedText, sharedFile, waitingSince, quotaFull, trackedTotal, updates, onSave, onUpgrade, offer, store, onRestorePurchase, start, onStarted }: Props) {
  const route = shareRoute(isNative());
  const [text, setText] = useState(sharedText ?? '');
  const [parsed, setParsed] = useState<ParsedReceipt | null>(null);
  const [error, setError] = useState(false);
  // The parser can read a shop and a total, but nothing in an order email
  // reliably says what the thing WAS. Asking here is why the list stops
  // filling up with rows called "From pasted email".
  const [item, setItem] = useState('');
  /**
   * This screen's input is a pasted order email, so a distance purchase is the
   * likelier answer and is offered first — but it is ASKED rather than assumed.
   * It used to be hardcoded true, which told every receipt anyone added by hand
   * that they had a 14-day right to cancel for any reason. Someone who bought
   * it over a counter has no such right, and finds that out at the counter.
   * A card typed in by hand has no paste to go on, so it starts UNANSWERED
   * (null) and cannot be saved until it is (`saveBlock`).
   */
  const [distance, setDistance] = useState<boolean | null>(true);
  const online = distance === true;
  /**
   * The shop, when the paste did not name one Kept knows.
   *
   * The parser deliberately says nothing rather than guessing — "walking
   * boots" is not a Boots order — so this is where the person supplies what it
   * would have been guessing at. Typing a shop Kept does know adopts its real
   * window and wording, which is the whole product; typing anything else
   * leaves the assumed window it already shows.
   */
  const [storeName, setStoreName] = useState('');
  /**
   * The day it arrived, when the person knows it. Both statutory clocks start
   * there, and without it the receipt can only say "at least until" — so it is
   * worth one optional field, and stays optional: an order that has not landed
   * yet genuinely has no such date.
   */
  const [arrivedOn, setArrivedOn] = useState('');
  /**
   * The total, when the paste did not say it. A card reading "Total: Not
   * found" above a live Save stored a £0.00 receipt — which then understated
   * the returnable total, the alerts and the celebration, with nothing ever
   * asking for the figure.
   */
  const [totalText, setTotalText] = useState('');
  /*
   * The purchase date, when the paste did not carry one. It used to be set to
   * today and shown read-only as "(assumed today)": a delivery email says
   * "Arriving Tuesday" and nothing about the order, so the clock started days
   * late — the deadline later than the shop will honour, the direction the
   * parser's own comments call dangerous — and the only way to correct it was
   * to save and then find Edit. Now it is a field, still starting at today,
   * saying it is a guess.
   */
  const [boughtOn, setBoughtOn] = useState('');
  /*
   * A waiting order that does not say when it was bought. Today was filled in,
   * as for a paste, and nine days later that saved a deadline nine days late,
   * as a plain fact. Here the date is left empty, no deadline is shown, and it
   * cannot be saved until somebody says. It stays on the waiting list meanwhile.
   */
  const [askDate, setAskDate] = useState(false);
  /** Whether the empty date has been filled and cleared: only then is it a mistake rather than a question. */
  const [dateTouched, setDateTouched] = useState(false);
  /*
   * A photographed paper receipt, read on this device. `scanning` is the
   * progress while it reads, null otherwise; `scanFailed` says it could not.
   */
  const photoInput = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState<number | null>(null);
  const [scanFailed, setScanFailed] = useState<'offline' | 'unreadable' | null>(null);
  // True during the second read, when the first missed the shop, total or date.
  const [lookingAgain, setLookingAgain] = useState(false);
  /*
   * On a phone, the photo the scan took and the text it read from it, so the
   * picture can be kept with the receipt as proof of purchase — see
   * `scannedPhotoToKeep`. Null on the web, where there is nowhere to keep it.
   */
  const [scanShot, setScanShot] = useState<{ base64: string; text: string } | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(true);
  /*
   * What the camera read, on either platform, so the card can say where its
   * findings came from. It said "Found in your paste" after a scan, of text
   * the person never pasted. Edit the text and it is a paste again.
   */
  const [scannedText, setScannedText] = useState<string | null>(null);
  /** The words the photo reader was unsure of, for the text in `scannedText`. */
  const [scanUnsure, setScanUnsure] = useState<readonly UnsureWord[]>([]);
  /** What the camera printed that was read as something else, for the text in `scannedText`. */
  const [scanMisread, setScanMisread] = useState<readonly Misread[]>([]);
  /*
   * A receipt that came as a file — a PDF e-receipt or invoice, a saved order
   * email or page. Read on this device, into the same box as everything else.
   * `readFrom` says which kind of read filled the box, for the card's label.
   */
  const fileInput = useRef<HTMLInputElement>(null);
  const [readingFile, setReadingFile] = useState(false);
  const [fileFailed, setFileFailed] = useState<'too-big' | 'not-a-receipt' | 'unreadable' | null>(null);
  const [readFrom, setReadFrom] = useState<'photo' | 'file'>('photo');
  const [saving, setSaving] = useState(false);
  /*
   * Whether the card was typed in rather than read, and whether a READ card
   * has been opened for correction. The rows it found were facts with no way
   * to change them short of editing the raw text and reading it again, or
   * saving and then finding Edit — and a camera will misread a total. Correct
   * it turns the same rows into the same fields, holding what was read.
   */
  const [typedIn, setTypedIn] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  // The window follows the shop until the person types one: a blank card
  // seeded with 28 would have saved 28 for a Boots receipt, which gives 35.
  const [windowText, setWindowText] = useState('');
  const [windowEdited, setWindowEdited] = useState(false);
  // Read once, on arrival. A later keystroke must not re-trigger it.
  const [readShare, setReadShare] = useState(false);

  /*
   * Whether what is on the card came from the shared order this screen was
   * opened with. Only then does saving use that order up: somebody who opens a
   * waiting order, starts again and scans a different receipt has saved the
   * other one. When it cannot be told, the order stays waiting — listed twice
   * can be removed, and lost cannot be got back.
   */
  const origin = useRef<'share' | 'own'>('own');
  const shareText = useRef<string | null>(null);

  const readText = (source: string) => {
    if (origin.current === 'share') shareText.current = source;
    const outcome = parseReceiptText(source, today);
    if (!outcome.ok) {
      setParsed(null);
      setError(true);
      return;
    }
    setParsed(outcome.value);
    setError(false);
    setTypedIn(false);
    setCorrecting(false);
    // Pre-filled when the paste says what it was, and still the person's to
    // change: it names the receipt on every screen after this one.
    setItem(outcome.value.item ?? '');
    setDistance(true);
    setStoreName('');
    setTotalText('');
    const ask = origin.current === 'share' && waitingSince !== undefined && !outcome.value.dateFound;
    setAskDate(ask);
    setDateTouched(false);
    setBoughtOn(ask ? '' : outcome.value.purchasedOn);
    // The paste often says "Delivered 27 August" three lines above the total,
    // and this screen was asking the person to read it back out by hand.
    // Still a field they can clear or correct — it is pre-filled, not decided.
    setArrivedOn(outcome.value.arrivedOn ?? '');
  };

  const read = () => {
    origin.current = shareText.current !== null && text === shareText.current ? 'share' : 'own';
    readText(text);
  };

  /*
   * The blank card renders ABOVE the button that opens it, and focus stayed
   * on the button: the next Tab went to the tab bar, then the page, and only
   * then wrapped round to "What is it?". Walked keyboard-only, the card was
   * the last thing reached. Focus goes to its first field once it is there.
   */
  const focusFirstField = useRef(false);
  useEffect(() => {
    if (!focusFirstField.current) return;
    focusFirstField.current = false;
    document.getElementById('add-item')?.focus();
  });

  /** The same card, blank: every field is one the person fills in. */
  const typeItIn = () => {
    origin.current = 'own';
    focusFirstField.current = true;
    setParsed({
      store: null, policy: null, amount: null, purchasedOn: toISODate(today), dateFound: false, emailSentOn: null,
      arrivedOn: null, dispatchedOn: null, windowDays: UNKNOWN_STORE_WINDOW_DAYS, item: null, orderRef: null, lines: [], refund: false, foreignTotal: false, notGoods: null,
      how: { amount: null, purchasedOn: null, store: null },
    });
    setError(false);
    setTypedIn(true);
    setCorrecting(false);
    setScannedText(null);
    setScanShot(null);
    setItem('');
    setDistance(null);
    setStoreName('');
    setTotalText('');
    setBoughtOn(toISODate(today));
    setAskDate(false);
    setArrivedOn('');
    setWindowText('');
    setWindowEdited(false);
  };

  /** Every row the read found, as the field that sets it, holding the value it read. */
  const startCorrecting = () => {
    if (!parsed) return;
    if (parsed.store !== null) setStoreName(parsed.store);
    if (parsed.amount !== null) setTotalText((parsed.amount / 100).toFixed(2));
    if (parsed.dateFound) setBoughtOn(parsed.purchasedOn);
    setWindowText('');
    setWindowEdited(false);
    setCorrecting(true);
  };

  /*
   * Once something is on the card, the ways in step aside. They used to stay
   * round it — the camera above, the paste box, the file and type-in rows and
   * the share note below — so a read ended in a long scroll with the card
   * somewhere in the middle and Save under the fold, and nothing said which of
   * the dozen things on screen was next. The card is the next thing, so it is
   * the only thing; "Start again" puts the ways back.
   */
  const collapsed = parsed !== null;
  const scroller = useRef<HTMLDivElement>(null);
  const wasCollapsed = useRef(collapsed);

  /**
   * Back to the ways in, the card gone. The box keeps what it held, as it
   * always has after a read: a scan's text is there to be put right and read
   * again, which is also why the photo stays on offer until that text changes.
   */
  const startAgain = () => {
    setParsed(null);
    setError(false);
    setTypedIn(false);
    setCorrecting(false);
  };

  /*
   * The control pressed to get here has just gone — with the ways in, or with
   * the card — and focus went with it. The card's own label takes it after a
   * read (a typed-in card has already put it in "What is it?"), so a screen
   * reader hears where the findings came from. Start again hands it to the
   * paste box on the web, and to the heading on a phone, where focusing the
   * box would put the keyboard over the camera button. The screen goes back
   * to its top either way, which is where the card or the first way in is.
   */
  useEffect(() => {
    if (wasCollapsed.current === collapsed) return;
    wasCollapsed.current = collapsed;
    if (scroller.current) scroller.current.scrollTop = 0;
    if (document.activeElement !== document.body && document.activeElement !== null) return;
    const target = collapsed ? 'add-found' : isNative() ? null : 'paste';
    (target ? document.getElementById(target) : document.querySelector<HTMLElement>('main h1'))?.focus({ preventScroll: true });
  }, [collapsed]);

  /**
   * Read a photo of a till receipt into the paste box, then read that as a
   * paste. The text goes into the box on purpose: OCR is never perfect, and
   * the person can see and correct what the camera read before anything is
   * saved. A till receipt is a purchase made in person, so it starts as one.
   */
  const scanPhoto = async (file: Blob, base64?: string, from: 'photo' | 'file' = 'photo') => {
    setReadFrom(from);
    setScanFailed(null);
    setScanning(0);
    setLookingAgain(false);
    setScanShot(null);
    setScannedText(null);
    setScanUnsure([]);
    setScanMisread([]);
    try {
      const { readReceiptPhoto } = await import('../scan');
      const reading = await readReceiptPhoto(file, today, (p, again) => {
        setScanning(p);
        setLookingAgain(again);
      });
      const { text: readable, misread } = readScan(reading.text);
      setText(readable);
      setScannedText(readable);
      setScanUnsure(reading.unsure);
      setScanMisread(misread);
      readText(readable);
      setDistance(false);
      if (base64) {
        setScanShot({ base64, text: readable });
        setKeepPhoto(true);
      }
    } catch {
      // A reader module that will not even load is a connection problem too.
      const reachable = isNative() || (await import('../scan').then((m) => m.readerReachable()).catch(() => false));
      setScanFailed(scanFailure(reachable, isNative()));
    } finally {
      setScanning(null);
    }
  };

  /**
   * What the iPhone's document camera read, into the box as a scan is: a
   * till receipt, so a purchase made in person, with its page offered to be
   * kept as proof of purchase.
   */
  const readDocumentScan = (raw: string, base64: string) => {
    setScanFailed(null);
    setReadFrom('photo');
    if (!raw.trim()) {
      setScanFailed('unreadable');
      return;
    }
    const { text: readable, misread } = readScan(raw);
    setText(readable);
    setScannedText(readable);
    // Vision gives no per-word score here yet; only the parser's own doubt applies.
    setScanUnsure([]);
    setScanMisread(misread);
    readText(readable);
    setDistance(false);
    setScanShot(base64 ? { base64, text: readable } : null);
    if (base64) setKeepPhoto(true);
  };

  /**
   * A file, read into the box. Text comes back ready for the parser; a photo,
   * or a PDF that is only a picture of a receipt, goes to the photo reader.
   * An emailed or downloaded receipt is usually an online order, so the card
   * starts as one, as a paste does; a scan starts as a counter purchase.
   */
  const readFile = async (file: File) => {
    setFileFailed(null);
    setScanFailed(null);
    setReadingFile(true);
    try {
      const { readDocument } = await import('../documents');
      const doc = await readDocument(file, today);
      if (doc.kind === 'image') {
        await scanPhoto(doc.image, undefined, 'file');
        return;
      }
      setReadFrom('file');
      setScanShot(null);
      setText(doc.text);
      setScannedText(doc.text);
      setScanUnsure([]);
      setScanMisread([]);
      readText(doc.text);
    } catch (e) {
      const why = (e as { why?: 'too-big' | 'not-a-receipt' | 'unreadable' }).why;
      setFileFailed(why ?? 'unreadable');
    } finally {
      setReadingFile(false);
    }
  };

  /** The camera itself in the iOS app, never the library; a file picker (or the phone's camera) on the web. */
  const startScan = () => {
    origin.current = 'own';
    if (!isNative()) {
      photoInput.current?.click();
      return;
    }
    void (async () => {
      try {
        // Apple's document camera first: it finds the slip's edges and
        // flattens it as it is taken, and Vision reads it on the phone.
        // Where this build or this phone has none, the camera as before.
        const { scanWithDocumentCamera } = await import('../native-scanner');
        const doc = await scanWithDocumentCamera();
        if (doc.kind === 'cancelled') return;
        if (doc.kind === 'read') {
          readDocumentScan(doc.text, doc.base64);
          return;
        }
        const { takeReceiptPhoto } = await import('../scan');
        const shot = await takeReceiptPhoto();
        if (shot) await scanPhoto(shot.blob, shot.base64);
      } catch {
        setScanFailed('unreadable');
      }
    })();
  };

  /*
   * A way in chosen on the home screen, started once as the screen opens.
   * Within the tap that brought the person here, so a browser still counts
   * the file picker as something they asked for. The ref, not a flag in
   * state: a development remount runs this twice, and the picker must open
   * once.
   */
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    onStarted?.();
    if (start === 'scan') startScan();
    else if (start === 'file') fileInput.current?.click();
    else document.getElementById('paste')?.focus();
    // Once, on arrival: the screen's own buttons do the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!sharedFile || readShare) return;
    setReadShare(true);
    origin.current = 'share';
    void readFile(sharedFile);
    // One-shot, gated on the same flag as a shared text below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedFile, readShare]);

  useEffect(() => {
    if (!sharedText || readShare) return;
    setReadShare(true);
    origin.current = 'share';
    readText(sharedText);
    // readText is stable enough for this one-shot: the effect is gated on a
    // flag, so a changing identity cannot make it fire twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedText, readShare]);

  /**
   * What the receipt will actually be saved with — the paste's shop, or the
   * one typed in when it found none. Computed once and read by both the save
   * and the deadline preview below, because a preview that disagreed with what
   * lands is a bug this codebase has already had once.
   */
  const typed = storeName.trim();
  // The typed shop wins wherever there is a field for it: when the read found
  // none, and when the person has opened the card to correct it.
  const storeTyped = !!parsed && (parsed.store === null || correcting);
  const knownFromTyped = storeTyped && typed ? findStore(typed) : undefined;
  const policy = storeTyped ? knownFromTyped ?? null : parsed?.policy ?? null;
  const effectiveStore = storeTyped ? policy?.name ?? typed : parsed?.store ?? '';
  /*
   * The feed first, then the table. A shop's window can have moved since this
   * build shipped, and the Watch tab was already saying so on the screen next
   * door while this one handed out the old number.
   *
   * One binding, read by both the save and the deadline preview below, because
   * a preview that disagreed with what lands is a bug this codebase has had
   * once already.
   */
  // The date the person has confirmed where the paste gave none; the parsed
  // one otherwise, and while the typed one is not yet a date.
  const dateTyped = !!parsed && (!parsed.dateFound || correcting);
  // What the read was unsure of, while the card still shows what it read:
  // nothing once the fields are open for correcting, and the reader's own
  // scores and the camera's corrections only while the box still holds the
  // text the reader produced.
  const source = boxSource(text, scannedText, readFrom);
  const asScanned = source !== 'paste';
  const checks = parsed && !typedIn && !correcting ? toCheck(parsed, asScanned ? scanUnsure : [], asScanned ? scanMisread : []) : {};
  const needsDate = askDate && dateTyped && !boughtOn && !dateTouched;
  const boughtError = dateTyped && !needsDate ? purchaseProblem(boughtOn, today) : undefined;
  // No date to count from: no deadline, and nothing to check an arrival against.
  const dateUnknown = askDate && (needsDate || !!boughtError);
  const purchasedOn = parsed ? (!dateTyped || boughtError ? parsed.purchasedOn : boughtOn) : '';
  const inForce = policy && parsed ? windowInForceFor(policy.name, purchasedOn, updates) : undefined;
  const knownWindow = inForce?.days ?? (policy ? windowFor(policy, online) : undefined) ?? (storeTyped ? UNKNOWN_STORE_WINDOW_DAYS : parsed?.windowDays ?? 0);
  /*
   * The window, as a field, when the card is typed in or being corrected. A
   * shop Kept has not checked gets 28 days as a guess, and until now that
   * guess could not be changed before saving.
   */
  const windowTyped = typedIn || correcting;
  const windowDaysRead = /^\d{1,4}$/.test(windowText.trim()) ? Number(windowText.trim()) : NaN;
  const windowError = windowTyped && windowEdited
    ? !Number.isInteger(windowDaysRead) || windowDaysRead < 1
      ? 'Enter the number of days the shop gives'
      : windowDaysRead > MAX_WINDOW_DAYS
        ? 'Longer than any return window'
        : undefined
    : undefined;
  const effectiveWindow = windowTyped && windowEdited && !windowError ? windowDaysRead : knownWindow;

  /**
   * The same rule the edit screen applies, from the same function. This screen
   * had none: the browser marked the field invalid for a date before the order
   * and the app saved it anyway, which starts both statutory clocks early and
   * reports a live right as expired.
   */
  const arrivalError = parsed && online && arrivedOn ? arrivalProblem(arrivedOn, dateUnknown ? arrivedOn : purchasedOn, today) : undefined;

  const totalTyped = !!parsed && (parsed.amount === null || correcting);
  const typedTotal = totalTyped && totalText.trim() ? readAmount(totalText) : null;
  const amount = totalTyped ? (typedTotal?.ok ? typedTotal.pence : null) : parsed?.amount ?? null;
  const totalError = typedTotal && !typedTotal.ok ? typedTotal.error : undefined;
  const needsTotal = !!parsed && amount === null;
  const needsStore = !!parsed && storeTyped && !typed;
  const block = parsed ? saveBlock({ quotaFull, arrivalError, boughtError, distance, needsStore, needsTotal, needsDate, windowError }) : null;
  const cannotSave = block !== null;

  /*
   * Where the clock starts, once, for the save AND the deadline preview. The
   * preview counted from the purchase date while the save stored the arrival
   * (Apple, Amazon, ASOS) or dispatch (Zara) date: an Amazon paste delivered
   * on the 10th previewed 1 October and saved 10 October — a date nine days
   * early on the card, changing the moment it was saved.
   */
  const savedStore = effectiveStore || 'Unknown store';
  const windowStart = parsed
    ? windowStartFor(savedStore, {
        dispatchedOn: parsed.dispatchedOn ?? undefined,
        arrivedOn: online ? arrivedOn : undefined,
        distance: online,
      })
    : undefined;

  const photoToKeep = scannedPhotoToKeep(scanShot, text, keepPhoto);

  const save = async () => {
    if (!parsed || cannotSave || amount === null || saving) return;
    const store = savedStore;
    const id = makeReceiptId(today);
    /*
     * The photo is written BEFORE the receipt is added, so the receipt's own
     * screen finds it on the disk the first time it looks (it asks the disk,
     * never a flag; see photos.ts). A photo that could not be written leaves
     * the receipt saved without one, and that screen then offers to take it,
     * which is the truth. A receipt that then fails to save leaves an orphan
     * photo, which `cleanupPhotos` removes.
     */
    if (photoToKeep) {
      setSaving(true);
      await savePhoto(id, photoToKeep);
    }
    onSave({
      id,
      store,
      // A generic fallback, not a dead end: it is editable from the receipt
      // itself the moment this saves.
      item: item.trim() || `${store} purchase`,
      cat: policy?.cat ?? 'other',
      amount,
      purchasedOn,
      /*
       * A dispatch-clocked retailer starts counting when the parcel leaves,
       * and until now nothing here could know that date — so every Zara
       * receipt anyone added counted from the order instead. That is the safe
       * direction (dispatch is later, so the order gives the earlier
       * deadline) but it is not the right one: it can say "window closed" on
       * a day the shop would still take the thing back, which is the failure
       * legal.ts calls the one this app must not have.
       *
       * Dispatch confirmations say the date outright, and `pickDispatch` now
       * reads it. Only for a shop whose entry says it counts from dispatch —
       * `clockStart` had been declared on all twenty and read by nothing, and
       * an Argos receipt carrying Zara's clock would be worse than one
       * carrying none.
       */
      ...(windowStart ? { windowStartsOn: windowStart } : {}),
      windowDays: effectiveWindow,
      ...(online && arrivedOn ? { arrivedOn } : {}),
      ...(parsed.orderRef ? { orderRef: parsed.orderRef } : {}),
      ...(!typedIn && parsed.lines.length ? { lines: parsed.lines } : {}),
      policy: policyFor(store, effectiveWindow, inForce?.changedOn, online),
      distance: online,
      gotcha: policy?.gotcha,
      status: 'active',
    }, origin.current === 'share');
    setSaving(false);
  };

  const deadlineDay = addDays(fromISODate(windowStart ?? purchasedOn), effectiveWindow);
  const deadline = parsed ? fmtDateNear(deadlineDay, today) : '';
  const deadlineFloor = deadlineIsFloor({ store: savedStore, distance: online, windowStartsOn: windowStart });
  const deadlineGone = parsed && !dateUnknown ? passedDeadline(deadlineDay, today, deadlineFloor) : null;
  // Past for certain, as against past a date that is only the earliest the
  // window could have closed: the headline says "has closed" of the first only.
  const deadlineShut = deadlineGone !== null && !deadlineFloor;

  /*
   * The ways in, in the order this phone is likeliest to use them. In the
   * iPhone app the receipt is usually paper in a hand, and the document
   * camera reads it — but the paste box sat on top, taking the screen, and
   * the camera was the second thing offered, below an "or". Walked as a
   * shopper at a till, the first thing to do was scroll. On the web the
   * receipt is usually an order email in another tab, so paste stays first
   * there. Once something is read the ways all step aside and the card
   * takes their place under the heading (see `collapsed`).
   */
  const scanFirst = isNative();
  const pasteWay = (
    <>
          <label htmlFor="paste" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
            Paste your order email
          </label>
          <textarea
            id="paste"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setParsed(null);
              setError(false);
            }}
            placeholder="Paste your order email here… e.g. 'Your Apple order · Total £129.00 · 25 Aug'"
            style={{
              width: '100%', boxSizing: 'border-box', height: 120, border: '1px solid transparent',
              borderRadius: radius.card, background: color.surfaceAlt, padding: '14px 16px',
              fontFamily: font.figures, fontSize: 14, color: color.ink, resize: 'none',
            }}
          />

          {/* One thing to press first: where the camera leads, reading a
              paste is the quieter second button rather than a rival. */}
          <Pressable
            className={scanFirst ? 'k-row-white' : 'k-primary'}
            onClick={read}
            style={scanFirst
              ? { marginTop: 12, padding: 14, textAlign: 'center', background: color.surface, color: color.accentInk, border: `1px solid ${color.borderSoft}`, borderRadius: radius.control, fontWeight: 650, fontSize: 15.5 }
              : { marginTop: 12, padding: 15, textAlign: 'center', background: color.accent, color: color.white, border: 0, borderRadius: radius.control, fontWeight: 650, fontSize: 16, boxShadow: shadow.raised }}
          >
            Read it
          </Pressable>
    </>
  );
  const scanWay = (
    <>
          <Pressable
            className={scanFirst ? 'k-primary' : 'k-row-white'}
            onClick={startScan}
            disabled={scanning !== null}
            style={{ ...wayIn, ...(scanFirst ? wayInFirst : {}), cursor: scanning !== null ? 'progress' : 'pointer' }}
          >
            <span style={scanFirst ? wayInFirstIcon : wayInIcon}><CameraGlyph size={20} stroke={scanFirst ? color.white : color.accentInk} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              {scanning === null
                ? 'Scan a paper receipt'
                : `${lookingAgain ? 'Having another look' : 'Reading your receipt'}… ${Math.round(scanning * 100)}%`}
            </span>
            <span aria-hidden="true" style={scanFirst ? { ...wayInChevron, color: color.onHeroSoft } : wayInChevron}>›</span>
          </Pressable>
          <div role="status" aria-live="polite" style={{ fontSize: 12.5, color: scanFailed ? color.danger : color.muted, textAlign: 'center', marginTop: 8, lineHeight: 1.5 }}>
            {scanFailed === 'offline'
              ? 'Scanning in a browser needs a connection, to fetch the reader. Paste or type the details, or scan again when you are back online.'
              : scanFailed
              ? 'Quids In couldn’t read that photo. Try again flat, straight and in good light — or paste or type the details.'
              : scanning !== null
                ? 'Reading it on this phone. Nothing is uploaded.'
                : 'Read on this phone — the photo is never uploaded. Check what it read before you save.'}
          </div>
    </>
  );

  return (
    /*
     * The room under the last thing is a spacer at the end rather than the
     * scroller's own bottom padding, as on the other screens: a sticky box is
     * held inside the scroller's padding, so with 120px of it the save bar
     * stopped 120px short of the tab bar and floated mid-card.
     */
    <div ref={scroller} className="k-fade" style={{ flex: 1, overflow: 'auto', padding: '6px 16px 0', scrollPaddingTop: SCROLL_PAD_TOP, scrollPaddingBottom: collapsed ? 120 + SAVE_BAR_PX : 120 }}>
      <h1 tabIndex={-1} style={{ fontSize: 24, fontWeight: 600, padding: '10px 2px 4px', margin: 0 }}>Add a receipt</h1>
      <p style={{ fontSize: 13, color: color.muted, padding: '0 2px 14px', margin: 0 }}>
        {/* "Read from your photo — check … below" only while there is a card
            below to check; after Start again the ways in are back, and the
            header introduces them. */}
        {addSubtitle(collapsed ? source : 'paste', scanFirst)}
      </p>

      {/* Mounted whatever is showing: they are how a way chosen on the home
          screen starts, and they are never seen. */}
      {/* Opens the camera on a phone, the file picker elsewhere. */}
      <input
        ref={photoInput}
        id="add-photo"
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          // Cleared so choosing the same photo again still fires.
          e.target.value = '';
          if (f) {
            origin.current = 'own';
            void scanPhoto(f);
          }
        }}
      />
      {/* The receipt that came as a file: a PDF e-receipt or invoice, an
          order email saved from the mail app, an order page saved from the
          browser. The picker shows files on a phone and a computer alike. */}
      <input
        ref={fileInput}
        id="add-file"
        type="file"
        accept="application/pdf,.pdf,message/rfc822,.eml,text/html,.html,.htm,text/plain,.txt,image/*"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            origin.current = 'own';
            void readFile(f);
          }
        }}
      />

      {!collapsed && (scanFirst ? scanWay : pasteWay)}
      {error && (
        <div className="k-fade" role="alert" style={{ display: 'flex', gap: 10, background: color.surface, border: `1px solid ${color.dangerBorder}`, borderRadius: 12, padding: '14px 16px', marginTop: 14 }}>
          <Warning stroke={color.danger} />
          <div style={{ fontSize: 13, color: color.danger, lineHeight: 1.5, fontWeight: 600 }}>
            Couldn’t find a store or amount in that. Make sure the paste includes the shop’s name and a £ total — or scan the paper receipt, or type it in yourself below.
          </div>
        </div>
      )}

      {quotaFull && offer.kind !== 'none' && (
        <div style={{ background: color.surfaceAlt, borderRadius: radius.cardLg, padding: 18, marginTop: 14, boxShadow: shadow.raised }}>
          <div style={{ fontWeight: 600, fontSize: 15 }}>That’s {FREE_TIER_LIMIT} receipts open, the free plan’s limit</div>
          <div style={{ fontSize: 13, color: color.body, lineHeight: 1.55, marginTop: 6 }}>
            Quids In has tracked {trackedTotal} for free. Return something you are already tracking, or mark one you are keeping, and a slot frees up —
            or go unlimited with Quids In Plus.
          </div>
          <UnlockOffer
            offer={offer}
            store={store}
            onUnlock={onUpgrade}
            onRestore={onRestorePurchase}
            buttonStyle={{ marginTop: 12, padding: 13, fontSize: 14 }}
          />
        </div>
      )}
      {/* Bought here, at the cap: the block above goes with the cap, so the
          thank-you is said where the person is, above the receipt they were
          saving, which they can now save. Always present on iPhone so it is
          announced when it fills. */}
      {offer.kind === 'app-store' && (
        <div role="status">{!quotaFull && store.note?.tone === 'ok' && <Note note={store.note} />}</div>
      )}

      {parsed && (
        <div className="k-fade" style={{ background: color.surfaceAlt, borderRadius: radius.cardLg, padding: 18, marginTop: quotaFull && offer.kind !== 'none' ? 14 : 4, boxShadow: shadow.raised }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '-12px 0 -10px' }}>
            {/* Takes focus when the card arrives, since the control that
                brought it has gone with the ways in. */}
            <div id="add-found" tabIndex={-1} style={{ fontFamily: font.figures, fontSize: 11, letterSpacing: 0, color: color.accentInk, fontWeight: 600, minWidth: 0 }}>
              {/* Its own element: where the card's findings came from is one
                  fact, how many of them to check is another. */}
              <span>{typedIn ? 'Type it in' : source === 'file' ? 'Read from your file' : source === 'photo' ? 'Read from your photo' : 'Found in your paste'}</span>
              {checkCount(checks) > 0 && <span style={{ color: color.cautionInk }}>{` · ${checkCount(checks)} to check`}</span>}
            </div>
            {/* Small and quiet: the card is the thing to finish, and this is
                the way out of it, back to the ways in. */}
            <Pressable
              onClick={startAgain}
              style={{ display: 'inline-flex', width: 'auto', minHeight: 44, alignItems: 'center', flexShrink: 0, fontSize: 13.5, fontWeight: 500, color: color.accentInk }}
            >
              Start again
            </Pressable>
          </div>
          {/* The answer first. What a person adds a receipt to find out is
              when it has to go back by, and that was the last row of the
              card, under the order number: "Deadline  11 Dec" in the same
              size as "Store". Said here once, big, with how long that
              leaves; the row below stays beside the window it is worked out
              from. The same value as that row, so the two cannot disagree. */}
          <div data-add-answer style={{ marginTop: 14, padding: '13px 15px', background: color.surface, borderRadius: radius.card, boxShadow: shadow.raised }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: color.muted }}>
              {deadlineShut ? 'Its return window' : deadlineGone ? 'Earliest it could have closed' : 'Send it back by'}
            </div>
            {dateUnknown ? (
              <div style={{ fontSize: 16, fontWeight: 600, color: color.ink, marginTop: 4 }}>Add the day you bought it to see this</div>
            ) : (
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
              <span className="k-display" style={{ fontFamily: font.figures, fontVariantNumeric: 'proportional-nums', fontSize: 28, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1, color: deadlineShut ? color.danger : deadlineGone ? color.ink : color.accentInk }}>
                {deadlineShut ? 'has closed' : deadline}
              </span>
              {!deadlineGone && (
                <span style={{ fontSize: 13.5, fontWeight: 600, color: color.bodyStrong, whiteSpace: 'nowrap' }}>
                  {answerLeft(daysBetween(today, deadlineDay))}
                </span>
              )}
            </div>
            )}
          </div>
          <div style={{ marginTop: 12 }}>
            <label htmlFor="add-item" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: color.bodyStrong, marginBottom: 6 }}>
              What is it?
            </label>
            <input
              id="add-item"
              value={item}
              onChange={(e) => setItem(e.target.value)}
              placeholder="e.g. Running shoes"
              style={{
                width: '100%', boxSizing: 'border-box', padding: '11px 13px', borderRadius: radius.control,
                border: `1px solid ${color.border}`, background: color.surface,
                fontFamily: font.ui, fontSize: 14.5, color: color.ink,
              }}
            />
          </div>
          {storeTyped && (
            <div style={{ marginTop: 12 }}>
              <label htmlFor="add-store" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: color.bodyStrong, marginBottom: 6 }}>
                Which shop?
              </label>
              <input
                id="add-store"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. Vinted"
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '11px 13px', borderRadius: radius.control,
                  border: `1px solid ${color.border}`, background: color.surface,
                  fontFamily: font.ui, fontSize: 14.5, color: color.ink,
                }}
              />
              {/* The number this line quotes is the number the receipt gets.
                  It quoted the TABLE's window while the "Return window" row a
                  few lines down quoted `effectiveWindow`, which prefers the
                  policy feed — so on a shop whose window the feed has moved,
                  one card stated two different windows about one purchase,
                  and the one read first was the stale one.

                  Where the number came from is part of the fact, which is the
                  rule `policyFor` already applies to the receipt's own
                  sentence: the table's wording while the table's number still
                  holds, and the change named otherwise. "From Kept's list",
                  said of a number the app took from its own policy watch, is
                  simply untrue. */}
              <div style={{ fontSize: 12.5, color: color.muted, marginTop: 5 }}>
                {knownFromTyped
                  ? inForce && effectiveWindow !== knownFromTyped.windowDays
                    ? `${knownFromTyped.name} — ${effectiveWindow} days, from a policy change on ${fmtDateLong(fromISODate(inForce.changedOn))}.`
                    : `${knownFromTyped.name} — ${effectiveWindow} days, from Quids In’s list.`
                  : typedIn || correcting
                    ? 'Name the shop. If it is one Quids In has checked, its real window is used.'
                    : 'We could not find a shop we know in that paste. Name it and we will use its real window if we have it.'}
              </div>
            </div>
          )}
          {!typedIn && !correcting && <Row label="Store" value={effectiveStore || 'Not recognised'} mono={false} check={checks.store && checkWords('store', checks.store)} />}
          {totalTyped ? (
            <div style={{ margin: '4px 0 10px' }}>
              <label htmlFor="add-total" style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                {typedIn || correcting ? 'Total' : 'Total — the email didn’t say'}
              </label>
              {/* The same "£" the edit screen's Amount carries, so the one
                  figure reads the same way in both places it can be typed. */}
              <Prefixed prefix="£">
                <input
                  id="add-total"
                  inputMode="decimal"
                  value={totalText}
                  placeholder="e.g. 24.99"
                  aria-invalid={!!totalError}
                  aria-describedby={totalError ? 'add-total-note' : undefined}
                  onChange={(e) => setTotalText(e.target.value)}
                  style={{
                    width: '100%', boxSizing: 'border-box', padding: '11px 13px', paddingLeft: PREFIXED_PAD, borderRadius: radius.control,
                    border: `1px solid ${totalError ? color.danger : color.border}`, background: color.surface,
                    fontFamily: font.figures, fontSize: 14.5, color: color.ink,
                  }}
                />
              </Prefixed>
              {totalError && (
                <div id="add-total-note" role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: color.danger, marginTop: 5 }}>
                  {totalError}
                </div>
              )}
            </div>
          ) : (
            <Row label="Total" value={money(parsed.amount ?? 0)} mono check={checks.amount && checkWords('amount', checks.amount)} />
          )}
          {!dateTyped ? (
            <Row label="Bought" value={fmtDate(fromISODate(parsed.purchasedOn))} mono check={checks.purchasedOn && checkWords('purchasedOn', checks.purchasedOn)} />
          ) : (
            <div style={{ margin: '4px 0 10px' }}>
              <label htmlFor="add-bought" style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                {typedIn || correcting
                  ? 'Bought on'
                  : `Bought on — ${asScanned ? 'not on the photo' : 'the email didn’t say'}${askDate ? ', so add it here' : ''}`}
              </label>
              <input
                id="add-bought"
                type="date"
                value={boughtOn}
                max={toISODate(today)}
                aria-invalid={!!boughtError}
                aria-describedby="add-bought-note"
                required={askDate}
                onChange={(e) => {
                  setBoughtOn(e.target.value);
                  setDateTouched(true);
                }}
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '11px 13px', borderRadius: radius.control,
                  border: `1px solid ${boughtError ? color.danger : color.border}`, background: color.surface,
                  fontFamily: font.figures, fontSize: 14.5, color: color.ink,
                }}
              />
              {boughtError ? (
                <div id="add-bought-note" role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: color.danger, marginTop: 5 }}>
                  {boughtError}
                </div>
              ) : (
                <div id="add-bought-note" style={{ fontSize: 12.5, color: color.muted, marginTop: 5 }}>
                  {typedIn || correcting
                    ? 'Every deadline counts from this day.'
                    : askDate
                      ? undatedNote(parsed.emailSentOn, waitingSince ?? null, today)
                    : parsed.emailSentOn !== null
                      ? 'Set to the day the email was sent. Every deadline counts from this day, so change it if you bought it earlier.'
                      : 'Set to today as a guess. Every deadline counts from this day, so change it if you bought it earlier.'}
                </div>
              )}
            </div>
          )}
          {/* Asked after what was bought and when: "Arrived on" came before the
              purchase date it is checked against and before the total, so the
              blank card read out of order — the arrival hint ("your rights start
              the day it lands") above the day it was bought. */}
          <HowBought id="add-how" value={distance} onChange={setDistance} />
          {online && (
            <div style={{ marginTop: 12 }}>
              <label htmlFor="add-arrived" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: color.bodyStrong, marginBottom: 6 }}>
                Arrived on
              </label>
              {/* No `min`. Chromium fills in the invariant parts of a narrow
                  range, so an EMPTY optional field rendered as "08/dd/2026"
                  whenever the purchase was recent — which is most of the time
                  on this screen — and an optional field that looks partly
                  filled reads as one that is set. Measured against the same
                  input with a wide range and with none, which both show
                  mm/dd/yyyy. The rule is enforced below, with a reason, which
                  is better feedback than a picker that silently refuses. */}
              <input
                id="add-arrived"
                type="date"
                value={arrivedOn}
                max={toISODate(today)}
                aria-invalid={!!arrivalError}
                aria-describedby="add-arrived-note"
                onChange={(e) => setArrivedOn(e.target.value)}
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '11px 13px', borderRadius: radius.control,
                  border: `1px solid ${arrivalError ? color.danger : color.border}`, background: color.surface,
                  fontFamily: font.figures, fontSize: 14.5, color: color.ink,
                }}
              />
              {arrivalError ? (
                <div id="add-arrived-note" role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: color.danger, marginTop: 5 }}>
                  {arrivalError}
                </div>
              ) : (
                <div id="add-arrived-note" style={{ fontSize: 12.5, color: color.muted, marginTop: 5 }}>
                  Optional. Your legal rights start the day it lands, so this makes those dates exact instead of the
                  earliest they could be.
                </div>
              )}
            </div>
          )}
          {parsed.orderRef && <Row label="Order number" value={parsed.orderRef} mono />}
          {/* A basket: what it listed, so the person sees the parts are known
              and where to take one out — the receipt's own screen, once saved. */}
          {!typedIn && parsed.lines.length > 0 && (
            <div data-lines style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${color.borderHair}` }}>
              <div style={{ fontSize: 13, color: color.muted }}>
                {parsed.lines.length} things on this receipt — split any of them out later to return it on its own.
              </div>
              {parsed.lines.map((l, i) => (
                <Row key={`${l.item}-${i}`} label={l.item} value={money(l.pence)} mono />
              ))}
            </div>
          )}
          {windowTyped ? (
            <div style={{ margin: '4px 0 10px' }}>
              <label htmlFor="add-window" style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                Return window, in days
              </label>
              <input
                id="add-window"
                inputMode="numeric"
                value={windowEdited ? windowText : String(knownWindow)}
                aria-invalid={!!windowError}
                aria-describedby="add-window-note"
                onChange={(e) => {
                  setWindowText(e.target.value);
                  setWindowEdited(true);
                }}
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '11px 13px', borderRadius: radius.control,
                  border: `1px solid ${windowError ? color.danger : color.border}`, background: color.surface,
                  fontFamily: font.figures, fontSize: 14.5, color: color.ink,
                }}
              />
              {windowError ? (
                <div id="add-window-note" role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: color.danger, marginTop: 5 }}>
                  {windowError}
                </div>
              ) : (
                <div id="add-window-note" style={{ fontSize: 12.5, color: color.muted, marginTop: 5 }}>
                  {windowEdited && effectiveWindow !== knownWindow
                    ? `Your number, not ${policy ? `${policy.name}’s ${knownWindow}` : 'Quids In’s guess'}. The receipt keeps it.`
                    : policy
                    ? `${policy.name} gives ${knownWindow} days${inForce ? `, since a policy change on ${fmtDateLong(fromISODate(inForce.changedOn))}` : ''}.`
                    : `Not a shop Quids In has checked, so ${UNKNOWN_STORE_WINDOW_DAYS} days is a guess — check the receipt or the shop’s site.`}
                </div>
              )}
            </div>
          ) : (
            <Row label="Return window" value={`${effectiveWindow} days`} mono={false} />
          )}
          <Row label="Deadline" value={dateUnknown ? 'Needs the purchase date' : deadline} mono={!dateUnknown} accent={!deadlineGone && !dateUnknown} />
          {deadlineGone && (
            <div data-deadline-gone style={{ fontSize: 12.5, fontWeight: 600, color: color.danger, marginTop: 4, textAlign: 'right' }}>
              {deadlineGone}
            </div>
          )}
          {/* A camera misreads a total; a paste can carry two shops' names.
              What was read is offered back as fields, holding the values it
              read, rather than left as facts that can only be fixed after
              saving. */}
          {!typedIn && !correcting && (
            <Pressable
              onClick={startCorrecting}
              style={{ display: 'inline-flex', width: 'auto', minHeight: 44, alignItems: 'center', marginTop: 4, fontSize: 13.5, fontWeight: 500, color: color.accentInk }}
            >
              Something wrong? Correct it
            </Pressable>
          )}
          {/* And the way a real misread gets back to the reader: the text and
              what was read from it, in an email the person sends themselves
              (`MisreadReport`). Not for a receipt typed in by hand — nothing
              was read. */}
          {!typedIn && text.trim() !== '' && <MisreadReport text={text} parsed={parsed} from={source === 'paste' ? 'paste' : readFrom} />}
          {scanShot && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, minHeight: 44, fontSize: 14, color: photoToKeep || !keepPhoto ? color.ink : color.muted }}>
              <input
                type="checkbox"
                checked={keepPhoto && scanShot.text === text}
                disabled={scanShot.text !== text}
                onChange={(e) => setKeepPhoto(e.target.checked)}
                style={{ width: 22, height: 22, accentColor: color.accent, margin: 0 }}
              />
              {scanShot.text === text
                ? 'Keep the photo as proof of purchase'
                : 'The photo is not kept: this is no longer what it read'}
            </label>
          )}
        </div>
      )}
      {parsed && (
        /*
         * Save rides above the tab bar while the card is longer than the
         * screen, and comes to rest under the card once its end is in view.
         * Under the card it was the last thing on a long card, below the fold
         * on a phone. The page's own ground, opaque, so nothing of the card
         * shows through it while it passes underneath.
         */
        <div
          data-save-bar
          style={{
            position: 'sticky', bottom: `calc(${TAB_BAR_PX}px + env(safe-area-inset-bottom, 0px))`, zIndex: 20,
            margin: '14px -16px 0', padding: '10px 16px 12px',
            background: color.canvas,
            borderTop: `1px solid ${color.borderHair}`,
          }}
        >
          {/* The cap is claimed on the pricing page, in Settings and on the
              card above; a Save that quietly ignored it would make all three
              of those decorative. */}
          {/* Greyed for every reason it cannot save, not only the quota: a
              disabled button drawn as a live one invites the tap it ignores. */}
          <Pressable
            className={cannotSave ? undefined : 'k-primary'}
            onClick={() => void save()}
            disabled={cannotSave || saving}
            style={{
              padding: 13, textAlign: 'center',
              background: cannotSave ? color.surfaceAlt : color.accent,
              color: cannotSave ? color.muted : color.white, border: 0,
              borderRadius: radius.control, fontWeight: 600, fontSize: 14,
              cursor: cannotSave ? 'not-allowed' : 'pointer',
            }}
          >
            {SAVE_LABEL[block ?? 'none']}
          </Pressable>
        </div>
      )}

      {!collapsed && (
        <>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0' }}>
        <div style={{ flex: 1, height: 1.5, background: color.border }} />
        <span style={{ fontSize: 12, color: color.muted }}>or</span>
        <div style={{ flex: 1, height: 1.5, background: color.border }} />
      </div>

      {scanFirst ? pasteWay : scanWay}

      <Pressable
        className="k-row-white"
        onClick={() => fileInput.current?.click()}
        disabled={readingFile || scanning !== null}
        style={{ ...wayIn, marginTop: scanFirst ? 22 : 12, cursor: readingFile ? 'progress' : 'pointer' }}
      >
        <span style={wayInIcon}><ReceiptGlyph size={20} stroke={color.accentInk} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>{readingFile ? 'Reading your file…' : 'Open a PDF or saved email'}</span>
        <span aria-hidden="true" style={wayInChevron}>›</span>
      </Pressable>
      <div role="status" aria-live="polite" style={{ fontSize: 12.5, color: fileFailed ? color.danger : color.muted, textAlign: 'center', marginTop: 8, lineHeight: 1.5 }}>
        {fileFailed === 'too-big'
          ? 'That file is far bigger than a receipt. Choose the receipt itself — a PDF, a saved email or a photo.'
          : fileFailed === 'not-a-receipt'
            ? 'Quids In can read PDFs, saved emails (.eml), web pages and photos. That file is none of those.'
            : fileFailed
              ? 'Quids In couldn’t read that file. Open it and paste its text above, or type the details in.'
              : 'E-receipts, invoices and saved order emails — read on this phone, never uploaded.'}
      </div>

      {/* No email and no paper — a market stall, a receipt that went in the
          bin, an order the inbox never kept. The same card, blank. */}
      <Pressable
        className="k-row-white"
        onClick={typeItIn}
        style={{ ...wayIn, marginTop: 12 }}
      >
        <span style={wayInIcon}><PencilGlyph /></span>
        <span style={{ flex: 1, minWidth: 0 }}>Type it in yourself</span>
        <span aria-hidden="true" style={wayInChevron}>›</span>
      </Pressable>

      {/* The three steps are a promise about the device holding them, and it
          was made everywhere: Web Share Target is Chromium's, so an iPhone
          following them adds an icon that appears in no share sheet, and the
          iOS app has no share extension to appear in one either. See
          `shareRoute` for why this is copy rather than a feature test. */}
      <div style={{ background: color.surfaceAlt, border: `1px solid ${color.borderHair}`, borderRadius: radius.card, padding: '16px 18px', marginTop: 20 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: color.muted }}>{route.heading}</div>
        <div style={{ fontSize: 12, color: color.muted, lineHeight: 1.5, marginTop: 6 }}>
          {route.body}
        </div>
        {route.steps && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
            <Step icon={<MailGlyph />} label="Open the order" />
            <ArrowRight stroke={color.fainter} />
            <Step icon={<ShareGlyph />} label="Tap share" />
            <ArrowRight stroke={color.fainter} />
            <Step icon={<LogoMark size={18} />} label="Pick Quids In — done" dark />
          </div>
        )}
      </div>
        </>
      )}
      <div aria-hidden="true" style={{ height: 120 }} />
    </div>
  );
}

/**
 * One figure on the card. `check`, when the read was unsure of it: a mark
 * beside the figure and the reason under it, so the person knows which of
 * the rows to look at — see lib/confidence.ts.
 */
function Row({ label, value, mono, accent, check }: { label: string; value: string; mono: boolean; accent?: boolean; check?: string }) {
  return (
    <div data-check={check ? label : undefined} style={{ marginTop: 9 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span style={{ color: color.muted, fontSize: 13 }}>{label}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {check && (
            <span style={{ fontSize: 11.5, fontWeight: 600, color: color.cautionInk, background: color.caution, borderRadius: radius.chip, padding: '2px 7px' }}>
              Check
            </span>
          )}
          <span
            style={{
              fontWeight: 600, fontSize: 14, textAlign: 'right',
              fontFamily: mono ? font.figures : undefined,
              color: accent ? color.accentInk : undefined,
            }}
          >
            {value}
          </span>
        </span>
      </div>
      {check && <div style={{ fontSize: 12.5, color: color.cautionInk, marginTop: 3, textAlign: 'right' }}>{check}</div>}
    </div>
  );
}

function Step({ icon, label, dark }: { icon: React.ReactNode; label: string; dark?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 }}>
      <div
        style={{
          width: 40, height: 40, borderRadius: 10,
          background: dark ? color.inkSurface : color.surface,
          border: dark ? undefined : `1px solid ${color.borderSoft}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        {icon}
      </div>
      <span style={{ fontSize: 10.5, fontWeight: 600, color: color.muted, textAlign: 'center' }}>{label}</span>
    </div>
  );
}
