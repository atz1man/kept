import { useEffect, useState } from 'react';
import type { ReturnsPage } from '../lib/returns-pages';

/**
 * The shop's own returns page, without its address book on the first load.
 *
 * One address per shop, needed on one screen, and it grows with every shop
 * added: held in the entry bundle it was weight every launch paid for a link
 * most launches never show (scripts/budget.mjs). The app fetches it once it
 * has painted (`loadReturnsPages`, from App), so by the time a receipt is
 * opened the link is there on the first frame rather than arriving under a
 * finger. If it could not be fetched there is no link, which offline is a page
 * nobody could have opened, and the next receipt opened asks again.
 */
type Find = (store: string) => ReturnsPage | null;

let find: Find | null = null;
let loading: Promise<void> | null = null;

export function loadReturnsPages(): Promise<void> {
  loading ??= import('../lib/returns-pages')
    .then((m) => { find = m.returnsPageFor; })
    .catch(() => { loading = null; });
  return loading;
}

export function useReturnsPage(store: string): ReturnsPage | null {
  const [, ready] = useState(find !== null);
  useEffect(() => {
    if (find) return;
    let here = true;
    void loadReturnsPages().then(() => { if (here && find) ready(true); });
    return () => { here = false; };
  }, []);
  return find ? find(store) : null;
}
