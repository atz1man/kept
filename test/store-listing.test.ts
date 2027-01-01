import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COOLING_OFF_DAYS, REJECT_DAYS, RETURN_AFTER_CANCEL_DAYS } from '../src/lib/legal';
import { WARRANTY_NOTICE_DAYS } from '../src/lib/alerts';
import { CHECKED_ON, STORE_POLICIES, TABLE_CHECKED_ON } from '../src/lib/stores';
import { FREE_TIER_LIMIT } from '../src/lib/quota';
import { PLAN_ORDER, PLAN_PRODUCTS } from '../src/lib/app-store';
import { FAMILY_SIZE, PLAN_PRICES, TERMS_OF_USE_URL } from '../src/lib/pricing';
import { feedOrigin, feedRefreshes } from '../src/lib/feed-origin';
import { loadEnv } from 'vite';
import { addSubtitle } from '../src/lib/receipt-scan';
import { COMPANY } from '../src/lib/brand';

/** The shops whose window was read off their own page: the listing claims these, not the whole table. */
const CHECKED_SHOPS = STORE_POLICIES.filter((p) => CHECKED_ON[p.name]).length;

/**
 * The App Store listing, held to the app it describes.
 *
 * The landing page's social proof was "illustrative" copy from the design
 * handoff — figures nothing measured, sitting in the repository behind a flag
 * until someone noticed. The listing is the same kind of text in a place with
 * far less forgiveness: Apple reviews it, and a UK consumer reads it as a
 * promise. So every figure in it is checked against the constant it restates,
 * the privacy answers against the manifest that ships in the binary, and the
 * privacy sentence against the one the app itself shows — APN-26 asked for
 * them to match "word for word", and a request is not a guard.
 */
const ROOT = join(__dirname, '..');
const listing = JSON.parse(readFileSync(join(ROOT, 'store', 'listing.json'), 'utf8')) as {
  name: string; subtitle: string; promotionalText: string; description: string; keywords: string;
  reviewNotes: string; price: string; copyright: string;
  privacy: { tracking: boolean; dataCollected: boolean; statement: string };
  urls: Record<string, string>;
};

describe('Apple’s field limits', () => {
  it.each([
    ['name', 30], ['subtitle', 30], ['promotionalText', 170], ['description', 4000], ['keywords', 100],
  ] as const)('%s fits in %i characters', (field, max) => {
    expect(listing[field].length).toBeGreaterThan(0);
    expect([...listing[field]].length).toBeLessThanOrEqual(max);
  });

  it('keywords are comma-separated with no wasted spaces', () => {
    // App Store Connect counts the spaces against the hundred.
    expect(listing.keywords).not.toMatch(/,\s|\s,/);
  });
});

describe('what the listing claims', () => {
  /** Every number in the prose, with the word after it. */
  const figures = (text: string) =>
    [...text.matchAll(/\b(\d+)\s+(?:more\s+)?(days?|UK)\b/g)].map((m) => ({ n: Number(m[1]), unit: m[2] }));

  it('finds the figures it is meant to be checking', () => {
    // A check over no figures passes silently.
    expect(figures(listing.description).length).toBeGreaterThanOrEqual(4);
  });

  it('states no period or count the app does not hold', () => {
    /*
     * Negative on purpose: a sixth sentence quoting a seventh number is covered
     * the day it is written. Thirty days appears twice for two reasons — the
     * short-term right to reject, and the app's own "next 30 days" horizon —
     * and both are the same constant only by coincidence, so each is named.
     */
    const known = new Set([REJECT_DAYS, COOLING_OFF_DAYS, RETURN_AFTER_CANCEL_DAYS, 30]);
    const strays = figures(listing.description)
      .filter((f) => (f.unit === 'UK' ? f.n !== CHECKED_SHOPS : !known.has(f.n)));
    expect(strays).toEqual([]);
  });

  it('says "a month" about the guarantee reminder only while it is one', () => {
    // In words, so the figures above never see it. Pinned to the constant the
    // reminder is lodged from, so shortening that to a week makes this fail
    // rather than the listing quietly promising three more weeks of notice.
    expect(listing.description).toMatch(/a month before a guarantee runs out/);
    expect(WARRANTY_NOTICE_DAYS).toBeGreaterThanOrEqual(28);
    expect(WARRANTY_NOTICE_DAYS).toBeLessThanOrEqual(31);
  });

  it('counts only the shops whose window has been checked', () => {
    expect(listing.description).toContain(`${CHECKED_SHOPS} UK retailers`);
  });

  it('does not call the windows verified until someone has verified them', () => {
    // The Settings screen was cured of "20 verified today" for the same reason.
    if (TABLE_CHECKED_ON === null) {
      for (const text of [listing.name, listing.subtitle, listing.promotionalText, listing.description]) {
        expect(text).not.toMatch(/verif|accurate|up.to.date|always right|real (return )?window/i);
      }
    }
  });
});

describe('what it says a paste does', () => {
  it('claims no more than the add screen does', () => {
    /*
     * The parser reads the shop, the total and the date — never the item, which
     * the person types. The first draft of this listing said "the shop, the
     * item, the total and the date", and it was the screenshot of an empty
     * "What is it?" field that caught it. The add screen states what it reads,
     * so the listing is held to that sentence rather than to anyone's memory.
     * The sentence is the header's answer for a paste, which the screen draws
     * from `addSubtitle` (test/receipt-scan.test.ts holds it to that).
     */
    expect(addSubtitle('paste')).toContain('Quids In reads the store, total and date');
    const claim = listing.description.match(/Quids In reads ([^—\n]+)/)?.[1] ?? '';
    expect(claim.length).toBeGreaterThan(0);
    expect(claim).not.toMatch(/\bitem|name|product|what (?:it|you)/i);
  });
});

describe('the privacy answers', () => {
  it('match the manifest that ships in the binary', () => {
    const manifest = readFileSync(join(ROOT, 'ios', 'App', 'App', 'PrivacyInfo.xcprivacy'), 'utf8');
    const trackingDeclared = /<key>NSPrivacyTracking<\/key>\s*<true\/>/.test(manifest);
    const collected = /<key>NSPrivacyCollectedDataTypes<\/key>\s*<array>\s*<dict>/.test(manifest);
    expect(listing.privacy.tracking).toBe(trackingDeclared);
    expect(listing.privacy.dataCollected).toBe(collected);
  });

  it('say, word for word, what the app says about itself', () => {
    const settings = readFileSync(join(ROOT, 'src', 'app', 'screens', 'Settings.tsx'), 'utf8');
    expect(settings.replace(/\s+/g, ' ')).toContain(listing.privacy.statement);
    expect(listing.description).toContain(listing.privacy.statement);
  });
});

describe('the keywords', () => {
  it('name no retailer', () => {
    /*
     * Guideline 2.3.7: other companies' names do not belong in keywords. The
     * table is walked rather than listed so a twenty-first shop is covered.
     */
    const words = listing.keywords.toLowerCase().split(',');
    const brands = STORE_POLICIES.flatMap((s) => [s.name.toLowerCase(), ...s.aliases]);
    expect(words.filter((w) => brands.some((b) => w.includes(b)))).toEqual([]);
  });

  it('do not spend characters on the app’s own name, which is indexed already', () => {
    const words = listing.keywords.toLowerCase().split(',');
    for (const own of ['quids in', 'quids', 'quidsin']) expect(words).not.toContain(own);
  });
});

describe('the addresses', () => {
  it('point at pages this build serves', () => {
    // A privacy policy URL is mandatory in App Store Connect. The domain is
    // yours to fill in; the PATH has to be one the build actually produces.
    expect(new URL(listing.urls.privacyPolicy).pathname).toBe('/privacy/');
    expect(new URL(listing.urls.support).pathname).toBe('/privacy/');
    expect(new URL(listing.urls.support).hash).toBe('#contact');
  });
});

describe('the review notes', () => {
  /*
   * The reviewer opens the app and, the first time they photograph a receipt,
   * is asked for the camera. The notes said nothing about it: they described
   * a device-only app with no server, and then the app asked for a camera the
   * notes never mentioned — the one permission a reviewer is sure to ask
   * about, with scanning now reading text off whatever it photographs. So the
   * notes are held to the code: every file that opens the camera is found by
   * walking the source, and while one exists the notes must say what it is
   * for and that the photo stays on the phone.
   */
  const sources = sourceFiles(join(ROOT, 'src')).map((f) => readFileSync(f, 'utf8'));
  const opensCamera = sources.some((s) => /\bgetPhoto\(|capture=["']environment["']/.test(s));
  const readsText = sources.some((s) => /from ['"]tesseract\.js['"]|import\(['"]tesseract\.js['"]\)/.test(s));

  it('finds the camera it is meant to be checking for', () => {
    // Both are true today; a matcher that stopped matching would make every
    // assertion below conditional on nothing and pass.
    expect(opensCamera).toBe(true);
    expect(readsText).toBe(true);
  });

  it('explain the camera the app will ask for', () => {
    if (!opensCamera) return;
    expect(listing.reviewNotes).toMatch(/\bcamera\b/i);
    expect(listing.reviewNotes).toMatch(/never uploaded|stays? on the (?:device|phone)/i);
  });

  it('say the receipt is read on the device when the app reads one', () => {
    if (!readsText) return;
    expect(listing.reviewNotes).toMatch(/read on the (?:device|phone)/i);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.tsx?$/.test(name) ? [p] : [];
  });
}

describe('what it costs', () => {
  /*
   * The listing said "no in-app purchases in this version" once the build
   * sold one. Guideline 2.3.2 asks a listing to say what costs extra, and a
   * reviewer who reads "none" and then finds a price has found the listing
   * untrue. So each claim about the purchase is held to the constant it
   * restates.
   */
  it('says there is an in-app purchase, and nowhere that there is none', () => {
    expect(listing.price).toMatch(/in-app purchase/i);
    for (const field of [listing.price, listing.description, listing.reviewNotes]) {
      expect(field).not.toMatch(/no in-app purchases|no paid features/i);
    }
  });

  it('states the free tier the app enforces', () => {
    expect(listing.description).toContain(`up to ${FREE_TIER_LIMIT} open receipts`);
    expect(listing.reviewNotes).toContain(`${FREE_TIER_LIMIT} open receipts`);
    expect(listing.reviewNotes).toContain(`once ${FREE_TIER_LIMIT} are open`);
  });

  it('gives the reviewer every product id the app asks for, and where Restore is', () => {
    for (const id of PLAN_ORDER) expect(listing.reviewNotes).toContain(PLAN_PRODUCTS[id]);
    expect(listing.reviewNotes).toContain('Restore purchase');
  });

  it('says what a subscription costs and how it renews, with the terms and privacy links Apple requires (3.1.2)', () => {
    expect(listing.description).toContain(`${PLAN_PRICES.monthly} a month or ${PLAN_PRICES.yearly} a year`);
    expect(listing.description).toContain(`${PLAN_PRICES.family} a year`);
    expect(listing.description).toContain(`up to ${FAMILY_SIZE} people`);
    expect(listing.description).toMatch(/renews automatically unless it is cancelled at least 24 hours before/);
    expect(listing.description).toContain(TERMS_OF_USE_URL);
    expect(listing.description).toContain(listing.urls.privacyPolicy);
    // The one-off unlock is gone; nothing may still promise it.
    for (const field of [listing.price, listing.description, listing.reviewNotes]) {
      expect(field).not.toMatch(/paid once|no subscription|non-consumable|kept\.unlimited/i);
    }
  });
});

describe('what the review notes say about the policy list', () => {
  /*
   * They said "the app may download an updated list". The iPhone app fetched
   * its feed by a relative path, which inside the app is the bundle, so the
   * "update" was always the copy that shipped. Whether it downloads anything
   * is now decided by the build (lib/feed-origin.ts), and the notes are held
   * to what THE iPHONE BUILD decides: its feed origin, read the way `npm run
   * build:ios` reads it — the `ios` mode's env files and the environment.
   */
  const iosOrigin = feedOrigin(loadEnv('ios', ROOT, 'VITE_').VITE_FEED_ORIGIN);

  it('say the list comes with app updates while the iPhone build fetches none, and a download only once it does', () => {
    if (feedRefreshes(true, iosOrigin)) {
      expect(listing.reviewNotes).toMatch(/download/i);
      expect(listing.reviewNotes).not.toMatch(/comes with app updates/i);
    } else {
      expect(listing.reviewNotes).toMatch(/comes with app updates/i);
      expect(listing.reviewNotes).not.toMatch(/may download|downloads? an updated/i);
    }
  });
});

describe('what the review notes say about the parts outside the app', () => {
  /*
   * The build carries a widget, a share extension and Siri actions. A
   * reviewer meets each of them outside the app, and the notes said nothing
   * of any: not where to find them, and not that none of them goes online.
   * Each is checked here only if it is in the project, read off the
   * extension points and the intents file rather than kept as a list.
   */
  const pbx = readFileSync(join(ROOT, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj'), 'utf8');
  const plists = readdirSync(join(ROOT, 'ios', 'App'))
    .map((d) => join(ROOT, 'ios', 'App', d, 'Info.plist'))
    .filter((f) => { try { return statSync(f).isFile(); } catch { return false; } })
    .map((f) => readFileSync(f, 'utf8'));
  const point = (id: string) => plists.some((p) => p.includes(`<string>${id}</string>`));
  const intents = pbx.includes('QuidsInIntents.swift in Sources')
    ? readFileSync(join(ROOT, 'ios', 'App', 'App', 'QuidsInIntents.swift'), 'utf8')
    : '';

  it('finds the extensions it is meant to check', () => {
    expect(point('com.apple.widgetkit-extension')).toBe(true);
    expect(point('com.apple.share-services')).toBe(true);
    expect(intents).not.toBe('');
  });

  it('name the widget, and say where it goes', () => {
    if (point('com.apple.widgetkit-extension')) expect(listing.reviewNotes).toMatch(/widget[^.]*Home Screen/i);
  });

  it('name the share extension, and say what is shared is read on the phone', () => {
    if (point('com.apple.share-services')) expect(listing.reviewNotes).toMatch(/\bShare\b[^.]*read on the (?:device|phone)/);
  });

  it('give one phrase Siri answers to, word for word', () => {
    if (!intents) return;
    // Siri says the app's name as the Home Screen shows it.
    const displayName = /<key>CFBundleDisplayName<\/key>\s*<string>([^<]+)<\/string>/.exec(readFileSync(join(ROOT, 'ios', 'App', 'App', 'Info.plist'), 'utf8'))![1];
    const phrases = [...intents.matchAll(/"([^"]*)\\\(\.applicationName\)([^"]*)"/g)].map((m) => `${m[1]}${displayName}${m[2]}`);
    expect(phrases.length).toBeGreaterThan(0);
    expect(phrases.some((p) => listing.reviewNotes.includes(`“${p}”`))).toBe(true);
  });

  it('and say none of them goes online', () => {
    expect(listing.reviewNotes).toMatch(/none of (?:them|which|these) (?:reaches|uses|goes to) the (?:network|internet)/i);
  });
});

describe('the summary of the review notes in SUBMISSION.md', () => {
  /*
   * It said the one purchase was "Unlimited receipts", paid once, and that
   * the iPhone app downloads nothing: both true once, both false since the
   * subscriptions and the feed host. Nothing read it, so it was the person
   * filling in App Store Connect who would have found out.
   */
  const faq = readFileSync(join(ROOT, 'store', 'SUBMISSION.md'), 'utf8').split('### Questions the review team may ask')[1] ?? '';

  it('is there to be read', () => {
    expect(faq.length).toBeGreaterThan(100);
  });

  it('names every product the app sells, and no purchase it no longer does', () => {
    for (const id of PLAN_ORDER) expect(faq).toContain(PLAN_PRODUCTS[id]);
    expect(faq).not.toMatch(/paid once|Unlimited receipts|Unlock unlimited|kept\.unlimited/i);
  });

  it('says the policy list is downloaded when the iPhone build fetches one, as the notes do', () => {
    const fetches = feedRefreshes(true, feedOrigin(loadEnv('ios', ROOT, 'VITE_').VITE_FEED_ORIGIN));
    if (fetches) {
      expect(faq).toMatch(/downloads/i);
      expect(faq).not.toMatch(/downloads nothing|comes with app updates/i);
    }
  });
});

describe('the copyright line', () => {
  /*
   * App Store Connect asks for one, and it is the seller's name a customer
   * reads under the app. Apple matches the seller to the enrolled
   * organisation, so the holder is the company exactly as `COMPANY` names it —
   * not "Quids In", which is a product, and not a person.
   */
  it('names the company that publishes the app, as the register has it', () => {
    expect(listing.copyright).toBe(`© ${listing.copyright.match(/\d{4}/)?.[0]} ${COMPANY.name}`);
  });

  it('carries a year no later than this one', () => {
    const year = Number(listing.copyright.match(/^© (\d{4}) /)?.[1]);
    expect(year).toBeGreaterThanOrEqual(2026);
    expect(year).toBeLessThanOrEqual(new Date().getFullYear() + 1);
  });
});
