/**
 * The orders waiting on the phone, walked in the bundle that ships.
 *
 * What it holds is that no order is lost: one opened and left is still there
 * after a restart, one is removed only when its own receipt is saved, and what
 * an automation brings in by mistake is set aside with a reason rather than
 * dropped or saved. Called by ios-bundle.mjs; the files are the bridge's.
 */
import { answeringBridge } from './answering-bridge.mjs';
import { ukIsoDay } from './uk-day.mjs';

const mail = (id, text, over = {}) => ({ id, name: 'order.txt', mime: 'text/plain', from: 'mail', at: String(Date.now() - 5000), text, ...over });
const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export async function checkInbox(browser, origin, failures, { axe, picture = async () => {} } = {}) {
  const say = (what, saw) => failures.push({ what: `waiting orders: ${what}`, saw: String(saw).slice(0, 900) });
  const expect = (ok, what, saw) => ok || say(what, saw);
  const open = async (inbox, viewport = { width: 390, height: 844 }) => {
    const c = await browser.newContext({ viewport });
    await answeringBridge(c, { inbox });
    const p = await c.newPage();
    p.on('pageerror', (e) => say('the page raised an error', e.message));
    p.setDefaultTimeout(8000);
    await p.goto(`${origin}/`, { waitUntil: 'networkidle' });
    return { c, p };
  };
  const skip = async (p) => {
    const b = p.getByRole('button', { name: /^Skip/ });
    if (await b.count()) await b.first().click();
  };
  const ids = (p) => p.evaluate(() => window.__keptInbox().map((i) => i.id));
  const listed = (p) => p.locator('[data-waiting]').evaluateAll((els) => els.map((e) => e.dataset.waiting));

  const automation = async () => {
    const { c, p } = await open([
      mail('1-a', `Thanks for your ASOS order\nOrder number: 123456789\nOrder date: ${day}\nBlack jeans £32.00\nTotal £32.00`),
      mail('2-b', `ASOS\nYour order 123456789 is on its way\nOrder number: 123456789\nTotal £32.00`),
      mail('3-c', `<html><body><p>Thanks for your order from Boots</p><p>Order date: ${day}</p><p>Total £18.50</p></body></html>`),
      mail('4-d', 'In order to join the call, press 1'),
    ]);
    await skip(p);
    await p.getByRole('heading', { name: '2 orders to check' }).waitFor();
    expect((await listed(p)).join() === '1-a,3-c', 'the two orders are not the two listed first', await listed(p));
    await picture(p, 'home');
    if (axe) {
      await p.evaluate(axe);
      const bad = await p.evaluate(async () => (await window.axe.run('[data-waiting-orders]')).violations.map((v) => v.id));
      expect(bad.length === 0, 'accessibility faults', bad);
    }
    const aside = p.getByRole('button', { name: /^Show 2 that/ });
    await aside.click();
    const text = await p.locator('[data-waiting-orders]').innerText();
    expect(/Another email about an order above/.test(text) && /No total found/.test(text), 'the ones set aside do not say why', text);
    await picture(p, 'aside');

    // Opened, then left: still waiting, and still there after a restart.
    await p.locator('[data-waiting="1-a"] button').first().click();
    await p.locator('#add-found').waitFor();
    await p.reload({ waitUntil: 'networkidle' });
    await p.getByRole('heading', { name: '2 orders to check' }).waitFor();
    expect((await ids(p)).length === 4, 'an order opened and not saved was lost', await ids(p));

    // Opened, then a different receipt typed in and saved: the order stays.
    await p.locator('[data-waiting="1-a"] button').first().click();
    await p.locator('#add-found').waitFor();
    await p.getByRole('button', { name: 'Start again' }).click();
    await p.getByRole('button', { name: /Type it in yourself/ }).click();
    await p.locator('#add-item').fill('Something else');
    await p.locator('#add-store').fill('Argos');
    await p.locator('#add-total').fill('10.00');
    await p.getByText('In a shop', { exact: true }).click();
    await p.getByRole('button', { name: 'Save receipt' }).click();
    await p.getByRole('heading', { name: '2 orders to check' }).waitFor();
    expect((await ids(p)).includes('1-a'), 'saving another receipt used the order up', await ids(p));

    // Saved: gone from the list and the phone, with the receipt in the library
    // and the later email about it now known to be the same order.
    await p.locator('[data-waiting="1-a"] button').first().click();
    await p.locator('#add-found').waitFor();
    await picture(p, 'add');
    await p.getByRole('button', { name: 'Save receipt' }).click();
    await p.getByRole('heading', { name: '1 order to check' }).waitFor();
    // Undone: the receipt goes and the order is waiting again, still on the phone.
    await p.getByRole('button', { name: 'Undo', exact: true }).click();
    await p.getByRole('heading', { name: '2 orders to check' }).waitFor();
    expect((await ids(p)).includes('1-a'), 'undoing a save lost the order it was made from', await ids(p));
    await p.locator('[data-waiting="1-a"] button').first().click();
    await p.locator('#add-found').waitFor();
    await p.getByRole('button', { name: 'Save receipt' }).click();
    await p.getByRole('heading', { name: '1 order to check' }).waitFor();
    await p.waitForFunction(() => !window.__keptInbox().some((i) => i.id === '1-a'), null, { timeout: 15000 });
    expect((await ids(p)).join() === '2-b,3-c,4-d', 'saving removed the wrong ones', await ids(p));
    await p.getByRole('button', { name: /^Show 2 that/ }).click();
    expect(/receipt you’ve saved/.test(await p.locator('[data-waiting-orders]').innerText()), 'the saved order’s next email is not recognised', '');

    // Removing: focus is not dropped, Undo brings them back, and until the
    // offer has gone they are still on the phone.
    await p.getByRole('button', { name: 'Remove these 2' }).click();
    await p.getByText('Removed 2 from your list').waitFor();
    expect((await p.evaluate(() => document.activeElement?.id)) === 'waiting-title', 'removing lost the keyboard’s place', await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
    expect((await ids(p)).length === 3, 'removing deleted from the phone while Undo was on offer', await ids(p));
    await picture(p, 'removed');
    await p.getByRole('button', { name: 'Undo', exact: true }).click();
    await p.getByRole('button', { name: /^(Show|Hide) 2 that/ }).waitFor();
    expect((await ids(p)).join() === '2-b,3-c,4-d', 'Undo did not bring back what was removed', await ids(p));
    // The phone refuses one: it is back on the list, and that is said.
    await p.evaluate(() => { window.__stuck = ['2-b']; });
    await p.getByRole('button', { name: 'Remove these 2' }).click();
    await p.getByRole('button', { name: 'Receipts', exact: true }).click();
    await p.getByRole('alert').filter({ hasText: 'wouldn’t delete one of these' }).waitFor();
    await p.getByRole('button', { name: /^(Show|Hide) 1 that/ }).waitFor();
    expect((await ids(p)).join() === '2-b,3-c', 'the phone kept the wrong ones', await ids(p));
    await picture(p, 'refused');
    await p.evaluate(() => { window.__stuck = []; });
    await p.getByRole('button', { name: /^Remove Boots/ }).click();
    await p.getByRole('button', { name: /^Remove ASOS/ }).click();
    await p.getByText('Removed 2 from your list').waitFor();
    // Left alone, the offer goes and the phone lets go of them: 8 seconds.
    await p.waitForFunction(() => window.__keptInbox().length === 0, null, { timeout: 15000 });
    expect((await p.locator('[data-waiting-orders]').count()) === 0, 'the list stays when nothing is waiting', '');
    await c.close();
  };

  const shared = async () => {
    // One shared by hand opens at once; a second while the app is open does not lose the first.
    const { c, p } = await open([mail('1-s', `ASOS order\nOrder date: ${day}\nTotal £32.00`, { from: 'share' })]);
    await p.locator('#add-found').waitFor();
    await p.evaluate((d) => window.__arrive({ id: '2-s', name: 'order.txt', mime: 'text/plain', from: 'share', at: String(Date.now()), text: `Boots order\nOrder date: ${d}\nTotal £18.50` }), day);
    await p.waitForFunction(() => /Boots/.test(document.querySelector('main')?.innerText ?? ''));
    expect((await ids(p)).length === 2, 'a second share replaced the first', await ids(p));
    await p.getByRole('button', { name: 'Save receipt' }).click();
    await p.getByRole('heading', { name: '1 order to check' }).waitFor();
    expect((await listed(p)).join() === '1-s', 'the first share is not waiting', await listed(p));
    await c.close();
  };

  const small = async () => {
    const { c, p } = await open([...[1, 2, 3, 4, 5].map((n) => mail(`${n}-v`, `Thanks for your order from Victorian Plumbing\nTotal £1,23${n}.00`))], { width: 320, height: 568 });
    await skip(p);
    await p.getByRole('button', { name: 'Show all 5' }).waitFor();
    expect((await listed(p)).length === 3, 'a backlog is not cut short', await listed(p));
    await picture(p, 'small');
    await p.getByRole('button', { name: 'Show all 5' }).click();
    expect((await listed(p)).length === 5, 'Show all does not', await listed(p));
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= 320), 'the list is wider than a small phone', '');
    await p.getByRole('button', { name: /^Settings/ }).first().click();
    await p.getByRole('button', { name: 'Collect them automatically' }).click();
    await p.getByRole('link', { name: 'Open Shortcuts' }).waitFor();
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= 320), 'the set-up steps are wider than a small phone', '');
    await picture(p, 'setup');
    await c.close();
  };

  const undated = async () => {
    // It waited nine days and does not say when it was bought. Today is not an
    // answer: no deadline and no saving until somebody gives the date.
    const { c, p } = await open([mail('1-u', 'Thanks for your order from Boots\nOrder number: 123456\nZebra lamp £45.00\nTotal £45.00', { at: String(Date.now() - 9 * 86_400_000) })]);
    await skip(p);
    await p.locator('[data-waiting="1-u"] button').first().click();
    await p.locator('#add-found').waitFor();
    await picture(p, 'undated');
    const date = p.locator('#add-bought');
    expect((await date.inputValue()) === '', 'a date nobody gave was filled in', await date.inputValue());
    const answer = await p.locator('[data-add-answer]').innerText();
    expect(/Add the day you bought it/.test(answer), 'a deadline is shown with no purchase date', answer);
    const bar = p.locator('[data-save-bar] button');
    expect((await bar.isDisabled()) && (await bar.innerText()) === 'Add the purchase date to save', 'an order with no date can be saved', await bar.innerText());
    const bought = ukIsoDay(new Date(Date.now() - 10 * 86_400_000));
    await date.fill(bought);
    await p.getByRole('button', { name: 'Save receipt' }).click();
    await p.waitForFunction(() => window.__keptInbox().length === 0, null, { timeout: 15000 });
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('kept.v1')).receipts.filter((r) => /Zebra lamp/.test(r.item)).map((r) => r.purchasedOn));
    expect(saved.join() === bought, 'the date given is not the one saved', saved);
    await c.close();
  };

  const unread = async () => {
    // One the phone could not hand over is never swept up with the rest.
    const { c, p } = await open([mail('1-j', 'In order to join the call, press 1'), mail('2-k', 'In order to leave, press 2'), mail('3-l', ' ')]);
    await skip(p);
    await p.getByRole('button', { name: /^Show 3 that/ }).click();
    await p.getByText('Quids In couldn’t read it').waitFor();
    await p.getByRole('button', { name: 'Remove these 2' }).click();
    await p.getByText('Removed 2 from your list').waitFor();
    expect((await listed(p)).join() === '3-l', 'one that could not be read went with the rest', await listed(p));
    // Closed with Undo still on offer: nothing was lost.
    await p.reload({ waitUntil: 'networkidle' });
    await p.getByRole('button', { name: /^Show 3 that/ }).waitFor();
    await c.close();
  };

  const untotalled = async () => {
    // The only email about an order gave no total: it is listed, says so, and
    // cannot be saved until somebody gives one. An advert is still set aside.
    const { c, p } = await open([
      mail('1-t', `ASOS\nYour order is on its way\nOrder number: 777777\nOrder date: ${day}`),
      mail('2-t', 'ASOS\nOrder now: new season in'),
    ]);
    await skip(p);
    await p.getByRole('heading', { name: '1 order to check' }).waitFor();
    expect((await listed(p)).join() === '1-t', 'an order with a number and no total is not listed', await listed(p));
    const row = await p.locator('[data-waiting="1-t"]').innerText();
    expect(/No total found in it/.test(row), 'its row does not say the total is missing', row);
    await picture(p, 'untotalled');
    await p.locator('[data-waiting="1-t"] button').first().click();
    await p.locator('#add-found').waitFor();
    const bar = p.locator('[data-save-bar] button');
    expect((await bar.isDisabled()) && (await bar.innerText()) === 'Add the total to save', 'an order with no total can be saved', await bar.innerText());
    await p.locator('#add-total').fill('32.00');
    await p.getByRole('button', { name: 'Save receipt' }).click();
    await p.waitForFunction(() => !window.__keptInbox().some((i) => i.id === '1-t'), null, { timeout: 15000 });
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('kept.v1')).receipts.filter((r) => r.orderRef === '777777').map((r) => r.amount));
    expect(saved.join() === '3200', 'the total given is not the one saved', saved);
    await c.close();
  };

  await Promise.all([automation, shared, small, undated, unread, untotalled].map((f) => f().catch((e) => say(`${f.name} stopped`, e.message))));
}
