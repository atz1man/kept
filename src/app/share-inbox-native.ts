import { registerPlugin } from '@capacitor/core';
import { isNative } from '../lib/mirror';
import {
  incomingFrom, intentStart, readWaitingText,
  type InboxItem, type Incoming, type IntentStart, type WaitingOrder, type WaitingRead,
} from '../lib/share-inbox';

/**
 * The orders waiting on the phone (src/lib/share-inbox.ts).
 *
 * Listing and reading leave them where they are. One is removed only when the
 * receipt made from it has been written, or the person has said to: reading
 * used to delete, and an order opened and not saved was gone.
 */
export type InboxEntry = Omit<WaitingOrder, 'read'>;

interface ShareInboxPlugin {
  list(options: { notify: boolean }): Promise<{ items: { id: string; name: string; mime: string; from: string; at: string }[]; open?: string | null }>;
  read(options: { id: string }): Promise<{ base64: string | null }>;
  /** `failed`: the ones still on the phone afterwards. */
  remove(options: { ids: string[] }): Promise<{ failed?: string[] } | void>;
}

const ShareInbox = registerPlugin<ShareInboxPlugin>('ShareInbox');

/** What is waiting, and whether a Siri or Shortcuts action asked for Add or the camera. */
export async function listInbox(notify: boolean): Promise<{ items: InboxEntry[]; start: IntentStart | null } | null> {
  if (!isNative()) return null;
  try {
    const { items, open } = await ShareInbox.list({ notify });
    return {
      items: items.map((i) => ({
        id: i.id, name: i.name, mime: i.mime, from: i.from === 'mail' ? 'mail' : 'share', at: Number(i.at) || null,
      })),
      start: intentStart(open),
    };
  } catch (e) {
    console.warn('waiting orders not listed', e);
    return null;
  }
}

/** One waiting order as Add wants it, or null where it cannot be read. */
export async function readInbox(entry: InboxEntry): Promise<Incoming | null> {
  try {
    const { base64 } = await ShareInbox.read({ id: entry.id });
    return base64 ? incomingFrom({ name: entry.name, mime: entry.mime, base64 } satisfies InboxItem) : null;
  } catch (e) {
    console.warn('waiting order not read', e);
    return null;
  }
}

/** Read once each: a file here never changes, and the list is asked for every time the app comes to the front. */
const known = new Map<string, WaitingRead>();

async function summarise(entry: InboxEntry, today: Date): Promise<WaitingRead> {
  if (entry.mime === 'application/pdf') return { kind: 'document', what: 'PDF' };
  if (entry.mime.startsWith('image/')) return { kind: 'document', what: 'picture' };
  const incoming = await readInbox(entry);
  if (!incoming) return { kind: 'unreadable' };
  if ('text' in incoming) return readWaitingText(incoming.text, today);
  try {
    const { readDocument } = await import('./documents');
    const doc = await readDocument(incoming.file, today);
    return doc.kind === 'text' ? readWaitingText(doc.text, today) : { kind: 'document', what: 'picture' };
  } catch {
    return { kind: 'unreadable' };
  }
}

export async function readAllWaiting(entries: readonly InboxEntry[], today: Date): Promise<WaitingOrder[]> {
  const out: WaitingOrder[] = [];
  for (const entry of entries) {
    const read = known.get(entry.id) ?? (await summarise(entry, today));
    // A read that failed once is asked again next time: kept, a good order sat
    // under "couldn’t read it" until the app was closed, one tap from deletion.
    if (read.kind !== 'unreadable') known.set(entry.id, read);
    out.push({ ...entry, read });
  }
  return out;
}

const removed = new Set<string>();

/** Take these off the phone. Answers with any it still holds; asked again for ones that went, it does nothing. */
export async function removeWaiting(ids: readonly string[]): Promise<string[]> {
  const owed = ids.filter((id) => !removed.has(id));
  if (!isNative() || owed.length === 0) return [];
  owed.forEach((id) => removed.add(id));
  try {
    const failed = (await ShareInbox.remove({ ids: owed }))?.failed ?? [];
    failed.forEach((id) => removed.delete(id));
    if (failed.length) console.warn('waiting orders not removed', failed.length);
    return failed;
  } catch (e) {
    owed.forEach((id) => removed.delete(id));
    console.warn('waiting orders not removed', e);
    return owed;
  }
}
