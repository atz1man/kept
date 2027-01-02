import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INBOX_TYPES, incomingFrom } from '../src/lib/share-inbox';
import { reducer, type AppState } from '../src/app/state';

/*
 * The iPhone share extension (ios/App/QuidsInShare) and the app collecting what
 * it leaves (packages/share-inbox). The Swift cannot be built here (no Mac),
 * so this holds what can go wrong without a compiler: the two halves naming
 * the same files and kinds, what the app makes of each, and the target being
 * in the project the way it must be to ship.
 */
const ROOT = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');

describe('what the app makes of a shared item', () => {
  it('puts shared text in the paste box', () => {
    expect(incomingFrom({ name: 'order.txt', mime: 'text/plain', base64: b64('  Thanks for your ASOS order £32.00 ') })).toEqual({
      text: 'Thanks for your ASOS order £32.00',
    });
  });

  it('hands a PDF, a picture or a saved email to the file reader, bytes intact', async () => {
    const out = incomingFrom({ name: 'order.pdf', mime: 'application/pdf', base64: b64('%PDF-1.4 hello') });
    expect(out && 'file' in out).toBe(true);
    const file = (out as { file: File }).file;
    expect(file.name).toBe('order.pdf');
    expect(file.type).toBe('application/pdf');
    expect(await file.text()).toBe('%PDF-1.4 hello');
  });

  it('refuses what it cannot read rather than offering an empty Add screen', () => {
    expect(incomingFrom(null)).toBeNull();
    expect(incomingFrom({ name: 'x.zip', mime: 'application/zip', base64: b64('zip') })).toBeNull();
    expect(incomingFrom({ name: 'x.txt', mime: 'text/plain', base64: b64('   ') })).toBeNull();
    expect(incomingFrom({ name: 'x.pdf', mime: 'application/pdf', base64: '' })).toBeNull();
    expect(incomingFrom({ name: 'x.pdf', mime: 'application/pdf', base64: '%%%not base64' })).toBeNull();
  });

  it('opens Add with it, and a second share starts Add afresh', () => {
    const base = { screen: 'home', sharedText: null, receipts: [] } as unknown as AppState;
    const one = reducer(base, { type: 'incoming', text: 'order one' }, new Date());
    expect(one.screen).toBe('add');
    expect(one.sharedText).toBe('order one');
    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    const two = reducer(one, { type: 'incoming', file }, new Date());
    expect(two.sharedFile).toBe(file);
    expect(two.sharedText).toBeNull();
    expect(two.shareId).toBe((one.shareId ?? 0) + 1);
  });
});

describe('both halves agree', () => {
  const ext = read('ios/App/QuidsInShare/ShareViewController.swift');
  const queue = read('ios/App/App/OrderInbox.swift');
  const plugin = read('packages/share-inbox/ios/Sources/ShareInboxPlugin/ShareInboxPlugin.swift');
  const name = (src: string, key: string) => new RegExp(`static let ${key} = "([^"]+)"`).exec(src)?.[1];

  it('on the inbox folder, the two kinds of file and the notice switch', () => {
    for (const key of ['inboxFolder', 'noteExtension', 'dataExtension', 'notifyKey']) {
      expect(name(plugin, key), key).toBeTruthy();
      expect(name(queue, key), key).toBe(name(plugin, key));
    }
  });

  it('on the kinds: every one the extension writes, the app reads', () => {
    const written = [...ext.matchAll(/\(\.\w+, "([^"]+)", "\w+"\)/g)].map((m) => m[1]);
    expect(written.length).toBeGreaterThan(5);
    expect([...written].sort()).toEqual([...INBOX_TYPES].sort());
  });

  it('on the plugin name the app calls', () => {
    expect(plugin).toContain('jsName = "ShareInbox"');
    expect(read('src/app/share-inbox-native.ts')).toContain("registerPlugin<ShareInboxPlugin>('ShareInbox')");
  });

  it('writes the note last, so an order is never half-read', () => {
    const data = queue.indexOf('data.write(to: dataURL');
    expect(data).toBeGreaterThan(0);
    expect(data).toBeLessThan(queue.indexOf('note.write(to: noteURL'));
  });

  it('counts and adds under one lock, so writers at the same moment cannot pass the limit', () => {
    // That it holds is test/swift/order-inbox-race.swift, run in CI; this is that it stays round both halves.
    const locked = /alone\(in: inbox\) \{([\s\S]*?)\n            \}/.exec(queue)![1];
    expect(locked).toMatch(/waiting\(in: container\) < maxWaiting[\s\S]*note\.write\(/);
    // The bytes are written before it: iOS ends an app suspended holding a shared lock.
    expect(locked).not.toContain('data.write(');
    expect(queue.match(/note\.write\(/g)).toHaveLength(1);
  });

  it('gives each order files of its own, so a second share does not replace the first', () => {
    expect(queue).toMatch(/let id = "\\\(at\)-\\\(UUID\(\)\.uuidString\)"/);
    expect(ext).toContain('OrderInbox.save(');
    expect(ext).not.toContain('.write(to:');
  });

  it('deletes only when told to: listing and reading leave the order where it is', () => {
    const method = (n: string) => new RegExp(`@objc func ${n}\\([\\s\\S]*?\\n    \\}`).exec(plugin)![0];
    // One delete in the whole plugin, in `gone`, and only `remove` calls it.
    expect(plugin.match(/removeItem\(/g)).toHaveLength(1);
    expect(/private func gone\([\s\S]*?\n    \}/.exec(plugin)![0]).toContain('removeItem(');
    expect(method('remove').match(/gone\(/g)).toHaveLength(2);
    expect(plugin.match(/(?<!func )gone\(/g)).toHaveLength(2);
    for (const n of ['list', 'read']) expect(method(n), n).not.toMatch(/removeItem|gone\(/);
  });

  it('keeps the note of an order whose bytes would not go, and says so', () => {
    const remove = /@objc func remove\([\s\S]*?\n    \}/.exec(plugin)![0];
    expect(remove).toMatch(/gone\(id, ShareInboxPlugin\.dataExtension\) && gone\(id, ShareInboxPlugin\.noteExtension\)/);
    expect(remove).toContain('call.resolve(["failed": failed])');
  });

  it('and the app’s calls are the ones the plugin lists', () => {
    // The app's calls and the plugin's list of them.
    for (const n of ['list', 'read', 'remove']) expect(plugin).toContain(`CAPPluginMethod(name: "${n}"`);
  });

  it('and none reaches the network', () => {
    for (const src of [ext, plugin, queue]) expect(src).not.toMatch(/URLSession|URLRequest|https?:/);
  });
});

describe('the share extension is in the app', () => {
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
  const plist = read('ios/App/QuidsInShare/Info.plist');

  it('as a share-services extension, embedded in the app', () => {
    expect(pbx).toMatch(/\/\* QuidsInShare \*\/ = \{\s*isa = PBXNativeTarget;[\s\S]*?productType = "com\.apple\.product-type\.app-extension";/);
    expect(pbx).toContain('ShareViewController.swift in Sources');
    expect(pbx).toContain('QuidsInShare.appex in Embed App Extensions');
    expect(plist).toContain('<string>com.apple.share-services</string>');
    expect(plist).toContain('<string>$(PRODUCT_MODULE_NAME).ShareViewController</string>');
  });

  it('offered for one item at a time: a file, a picture or text', () => {
    expect(plist).toMatch(/NSExtensionActivationSupportsFileWithMaxCount<\/key>\s*<integer>1<\/integer>/);
    expect(plist).toMatch(/NSExtensionActivationSupportsImageWithMaxCount<\/key>\s*<integer>1<\/integer>/);
    expect(plist).toMatch(/NSExtensionActivationSupportsText<\/key>\s*<true\/>/);
  });

  it('in the same App Group as the app, with its own privacy manifest', () => {
    expect(plist).toMatch(/<key>KeptAppGroup<\/key>\s*<string>\$\(KEPT_APP_GROUP\)<\/string>/);
    expect(read('ios/App/QuidsInShare/QuidsInShare.entitlements')).toContain('<string>$(KEPT_APP_GROUP)</string>');
    expect(pbx).toContain('CODE_SIGN_ENTITLEMENTS = QuidsInShare/QuidsInShare.entitlements;');
    expect(read('ios/App/QuidsInShare/PrivacyInfo.xcprivacy')).toMatch(/NSPrivacyCollectedDataTypes<\/key>\s*<array\/>/);
  });
});
