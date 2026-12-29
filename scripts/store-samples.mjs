/**
 * The receipts in the App Store pictures.
 *
 * Not the app's first-run samples. Those include Currys and Zara, whose
 * windows nobody has been able to read off their own pages, and a store
 * listing is no place for an unchecked claim about a named company. Every
 * shop here must be in CHECKED_ON; `pictureReceipts` refuses one that is not,
 * and `uncheckedOnScreen` is asked about every picture before it is taken.
 *
 * The window, the terms and the warning are the shop table's own, never typed
 * here. The items are plain descriptions, not other companies' product names.
 */
export const SAMPLES = [
  { store: 'John Lewis', item: 'Wireless headphones', cat: 'audio', amount: 8900, bought: 28, distance: false },
  { store: 'Argos', item: 'Stand mixer', cat: 'kitchen', amount: 6499, bought: 21, distance: false },
  // Ordered online and delivered two days later: the shop's clock and both
  // legal rights at once, which is what the second picture is of.
  { store: 'ASOS', item: 'Wool-blend overcoat', cat: 'clothing', amount: 3499, bought: 8, arrived: 6, distance: true },
  { store: 'Boots', item: 'Skincare set', cat: 'beauty', amount: 2498, bought: 14, distance: false },
  { store: 'IKEA', item: 'Chest of 6 drawers', cat: 'furniture', amount: 19900, bought: 195, distance: false },
];

/** @param isoDaysAgo turns "8 days ago" into the ISO day in the UK */
export function pictureReceipts({ STORE_POLICIES, CHECKED_ON }, isoDaysAgo) {
  return SAMPLES.map(({ store, item, cat, amount, bought, arrived, distance }, i) => {
    const shop = STORE_POLICIES.find((p) => p.name === store);
    if (!shop || !CHECKED_ON[store]) throw new Error(`${store}’s window has not been read off its own page, so it cannot be in an App Store picture`);
    return {
      id: `picture_${i}`, store, item, cat, amount, distance, status: 'active',
      purchasedOn: isoDaysAgo(bought),
      ...(arrived === undefined ? {} : { arrivedOn: isoDaysAgo(arrived) }),
      // The shop's own clock, where it starts on arrival rather than purchase.
      ...(arrived !== undefined && (shop.onlineClockStart ?? shop.clockStart) === 'delivery' ? { windowStartsOn: isoDaysAgo(arrived) } : {}),
      windowDays: shop.windowDays, policy: shop.policy,
      ...(shop.gotcha ? { gotcha: shop.gotcha } : {}),
    };
  });
}

/** Shops named in `text` whose window nobody has checked. */
export function uncheckedOnScreen({ STORE_POLICIES, CHECKED_ON }, text) {
  return STORE_POLICIES.map((p) => p.name).filter((n) => !CHECKED_ON[n] && new RegExp(`\\b${n}\\b`, 'i').test(text));
}
