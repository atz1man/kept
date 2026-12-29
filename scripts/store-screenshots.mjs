/**
 * App Store screenshots, from the bundle that actually ships to a phone.
 *
 *   npm run build:ios && CHROMIUM_PATH=/path/to/chrome node scripts/store-screenshots.mjs
 *
 * Writes store/screenshots/iphone-6.9/*.png at 1290 × 2796 — the 6.9" slot,
 * which App Store Connect scales down for every smaller iPhone. iPhone only,
 * because the target is (see test/ios-device-family.test.ts).
 *
 * Why the iOS bundle and not the web one: they are not the same app. The
 * iOS build shows no prices and no free-tier cap (see lib/pricing.ts), so a
 * screenshot of the web build would show £ tiers the phone does not have —
 * and a screenshot that misrepresents the app is a rejection under 2.3.3. The
 * bundle is booted believing it is native, through the same message-bridge
 * emulation `npm run ios` uses, so `isNative()` is answered by Capacitor's own
 * detection rather than by a stub that says what we want.
 *
 * What this cannot give you is the iOS status bar and the real safe-area
 * insets. These are correct-size, correct-content screenshots of the real UI;
 * the final set is worth retaking in the Simulator once the app builds there
 * (`xcrun simctl io booted screenshot`), and these are the storyboard for it.
 *
 * The receipts are not the app's first-run samples but scripts/store-samples.mjs,
 * which holds only shops whose window has been read off their own page. The
 * terms come from the app's shop table, and every deadline and right on screen
 * is computed by the app.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { runnerImport } from 'vite';
import { answeringBridge } from './answering-bridge.mjs';
import { pictureReceipts, uncheckedOnScreen } from './store-samples.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const VITE_BIN = `${ROOT}node_modules/vite/bin/vite.js`;
const PORT = Number(process.env.KEPT_SHOTS_PORT ?? 4189);
const ORIGIN = `http://localhost:${PORT}`;
const OUT = `${ROOT}store/screenshots/iphone-6.9`;
/** 430 × 932 CSS pixels at 3× is 1290 × 2796, an accepted 6.9" size. */
const VIEWPORT = { width: 430, height: 932 };
const SCALE = 3;

if (!existsSync(`${ROOT}dist-ios/index.html`)) {
  console.error('✗ dist-ios is not built — run `npm run build:ios` first');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const { module: table } = await runnerImport(`${ROOT}src/lib/stores.ts`, { configFile: false, logLevel: 'error' });

const server = spawn(
  process.execPath,
  [VITE_BIN, 'preview', '--outDir', 'dist-ios', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, detached: true, stdio: 'ignore' },
);
const stop = () => { try { process.kill(-server.pid, 'SIGKILL'); } catch { /* gone */ } };
process.on('exit', stop);
for (let i = 0; i < 60; i += 1) {
  try { if ((await fetch(ORIGIN)).ok) break; } catch { /* not yet */ }
  await new Promise((r) => setTimeout(r, 250));
}

// --lang, not only the context locale: Chromium draws a native date field
// from the BROWSER's language, and left alone it printed mm/dd/yyyy.
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ['--lang=en-GB'],
  env: { ...process.env, LANG: 'en_GB.UTF-8', LANGUAGE: 'en_GB:en', LC_ALL: 'en_GB.UTF-8' },
});
// A UK phone. Left to the default, Chromium is en-US, and the add screen's
// date field printed mm/dd/yyyy in a UK app's own screenshots.
const ctx = await browser.newContext({
  viewport: VIEWPORT, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true,
  locale: 'en-GB', timezoneId: 'Europe/London',
});
// The same bridge emulation as scripts/ios-bundle.mjs — see its comment for
// why a WKWebView message handler and not a stubbed `isNativePlatform`.
await ctx.addInitScript(() => {
  const w = window;
  w.webkit = w.webkit ?? {};
  w.webkit.messageHandlers = w.webkit.messageHandlers ?? {};
  w.webkit.messageHandlers.bridge = { postMessage: () => {} };
  w.Capacitor = w.Capacitor ?? { isNativePlatform: () => true, getPlatform: () => 'ios' };
});
const page = await ctx.newPage();
const settle = (ms = 600) => page.waitForTimeout(ms);

await page.goto(`${ORIGIN}/`, { waitUntil: 'networkidle' });
await settle(4500); // outlasts MIRROR_READ_BUDGET_MS; the bridge never answers
await page.getByRole('button', { name: 'Skip' }).click().catch(() => {});
await settle();
const native = await page.evaluate(() => window.Capacitor?.isNativePlatform?.() === true);
if (!native) {
  console.error('✗ the bundle did not boot as native — these would be screenshots of the web app');
  await browser.close();
  process.exit(1);
}
// en-CA writes a date the ISO way round.
const isoDaysAgo = (n) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
await page.evaluate((receipts) => {
  const s = JSON.parse(localStorage.getItem('kept.v1'));
  localStorage.setItem('kept.v1', JSON.stringify({ ...s, receipts }));
}, pictureReceipts(table, isoDaysAgo));
await page.reload({ waitUntil: 'networkidle' });
await settle(4500);

/*
 * A purchase a few days old, whenever this is run. The two receipts typed here
 * once carried September dates, and by December the shots selling the reader
 * said "has closed" in red under their own headline.
 */
const daysAgo = (n, options) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-GB', { timeZone: 'Europe/London', ...options });
const fitToShow = async (p, what) => {
  const text = await p.evaluate(() => document.body.innerText);
  const gone = /has closed|has passed|window closed/i.test(text);
  const unchecked = uncheckedOnScreen(table, text);
  if (!gone && !unchecked.length) return;
  if (gone) console.error(`✗ the ${what} shows a deadline that has gone — not a picture that sells a deadline tracker`);
  if (unchecked.length) console.error(`✗ the ${what} names ${unchecked.join(', ')}, whose window nobody has checked`);
  await browser.close();
  stop();
  process.exit(1);
};

const shots = [];
const shoot = async (name) => {
  await fitToShow(page, name);
  const path = `${OUT}/${String(shots.length + 1).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path });
  shots.push(path);
};

await shoot('deadlines');

await page.getByRole('button', { name: /Wool-blend.*?, ASOS, / }).click();
await settle();
await shoot('shop-clock-and-your-rights');
await page.getByRole('button', { name: 'Back', exact: true }).click();
await settle();

await page.getByRole('button', { name: 'Add a receipt' }).click();
await settle();
await page.fill('#paste', `Your Argos order is confirmed\nOrder placed ${daysAgo(3, { day: 'numeric', month: 'long', year: 'numeric' })}\nTotal £59.99`);
await page.getByRole('button', { name: 'Read it' }).click();
await settle();
// kept reads the shop, total and date; what the thing IS, the person types.
// Shown filled in, because that is the moment before Save.
await page.fill('#add-item', 'Hand mixer');
await settle(300);
await shoot('paste-an-order-email');

/*
 * A till receipt, photographed and read on the phone.
 *
 * Its own context, because the camera has to answer: the bridge above answers
 * nothing, which is right for the other shots and would leave this one
 * waiting on a camera that never opens. The receipt is rendered, as the
 * pasted email above is typed; what kept does with it is the app's own work,
 * read by the same on-device OCR a phone runs.
 */
{
  const slip = await browser.newPage({ viewport: { width: 420, height: 640 } });
  await slip.setContent(`<body style="margin:0;background:#fff">
    <div id="r" style="width:360px;padding:28px 24px;font:22px/1.5 'DejaVu Sans Mono',monospace;color:#111;background:#fff">
      <div style="text-align:center;font-weight:bold;font-size:30px">ARGOS</div>
      <div>STAND MIXER&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;199.99</div>
      <div>TOTAL&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;199.99</div>
      <div>VISA&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;199.99</div>
      <div>${daysAgo(2, { day: '2-digit', month: '2-digit', year: 'numeric' })} 14:32</div>
    </div></body>`);
  const photo = (await slip.locator('#r').screenshot({ type: 'png' })).toString('base64');
  await slip.close();

  const sctx = await browser.newContext({
    viewport: VIEWPORT, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true,
    locale: 'en-GB', timezoneId: 'Europe/London',
  });
  await answeringBridge(sctx, { shot: photo });
  const sp = await sctx.newPage();
  await sp.goto(`${ORIGIN}/`, { waitUntil: 'networkidle' });
  await sp.getByRole('button', { name: 'Skip' }).click().catch(() => {});
  await sp.getByRole('button', { name: 'Add a receipt' }).click();
  await sp.getByRole('button', { name: /Scan a paper receipt/ }).click();
  const read = await sp.getByText('Read from your photo', { exact: true }).waitFor({ timeout: 90_000 }).then(() => true).catch(() => false);
  if (!read) {
    console.error('✗ the scan never produced a card, so there is no scan screenshot to take');
    await browser.close();
    stop();
    process.exit(1);
  }
  /*
   * From the top: the header, the text the camera read, and the card it
   * filled — the moment before Save. This used to scroll to the card with
   * `window.scrollBy`, which moved nothing (the screen scrolls inside its own
   * element, not the window), and the header it left in view still said
   * "Paste an order email" above a photo's read. The header now says where
   * the text came from; the shot is refused if it does not, rather than
   * selling the scan under the paste's sentence.
   */
  const header = (await sp.locator('h1 + p').first().innerText()).trim();
  if (!/^Read from your photo/.test(header)) {
    console.error(`✗ the scan's header reads "${header}", not a photo's read — the screenshot would contradict its own card`);
    await browser.close();
    stop();
    process.exit(1);
  }
  await sp.waitForTimeout(400);
  await fitToShow(sp, 'scanned receipt');
  const path = `${OUT}/${String(shots.length + 1).padStart(2, '0')}-scan-a-till-receipt.png`;
  await sp.screenshot({ path });
  shots.push(path);
  await sctx.close();
}

/*
 * Four, deliberately. Settings is left out because its Deadline alerts row
 * asks the notification plugin, the emulated bridge has none, and the row
 * correctly says "Not available here" — true of this harness, false of a
 * phone. The Watch tab is left out because its entries are the SEED feed:
 * sample policy changes about named retailers. The app labels them as samples
 * now (APN-84), but a screenshot is marketing, and an unchecked claim about a
 * real company does not become fit for it by being labelled.
 */

await page.getByRole('button', { name: 'Settings', exact: true }).click();
await settle();
const priced = await page.evaluate(() => /£\d/.test(document.body.innerText) && /Unlock unlimited|\bonce\b/i.test(document.body.innerText));
await browser.close();
stop();
if (priced) {
  console.error('✗ a price is on screen in the iOS bundle — these screenshots would show tiers the app does not sell');
  process.exit(1);
}
for (const p of shots) console.log(`✓ ${p.replace(ROOT, '')}`);
