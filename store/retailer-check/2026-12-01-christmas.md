# Christmas returns — 1 December 2026, third pass

The second pass (`2026-11-22-christmas.md`) was nine days before this one, and
shops go on announcing through November. This pass read the own returns page
of every shop in the table that `src/lib/christmas.ts` did not already cover —
89 shops — in a browser (Chromium, en-GB, Europe/London), for sentences about
a Christmas, festive or holiday-season period that name a date. 84 pages gave
text; Zara (404), Boots (empty), Decathlon and The Works (403) and Tesco (503)
did not, and are no further on. Fourteen named a date; eight went in.

Every row that went into `src/lib/christmas.ts` was read twice, independently:

- **First read**, for all of them: the browser pass above.
- **Second read**: through a web fetch tool, which returned each sentence
  character for character for Blacks, Millets, Matalan, Mint Velvet, Office,
  and Samsung. For Go Outdoors that tool got only the page's menus,
  and for Apple it reported no Christmas sentence at all; for those two the
  second read is a separately launched browser with a different user agent,
  which found the exact quote both in the rendered text and in the HTML as
  served. The fetch tool's reading of Apple is recorded here because it
  disagrees; Apple's row is conditional in any case (below), so it states the
  date and does not move a deadline.

Left out, and why:
- Coast and Debenhams — "can be returned for a full refund until 5 January
  2027", and then on both pages now: "items must be received by us on or
  before 5 January". The last day to SEND it is earlier than the date the app
  would show. Unchanged from 22 November, and Debenhams has gained the line.
- Bonmarché — "can be returned for an exchange until the 9th of January 2027":
  an exchange, not a refund.
- Cotswold Outdoor — still a credit note in store for sale items, and two
  policies.
- Nike — "an extended 60-day return policy (some exceptions apply)": a length,
  with exceptions it does not state, and not a date.
- Trespass — "may be returned any time before 14th January 2027 (or 21 days
  from receipt, whichever is longer)" (https://www.trespass.com/help/returns-and-refunds,
  read twice, both reads agree). "Before the 14th" makes the last day the
  13th, a date the page never writes, and the table's rule is that a row's
  date is one the shop's own page states. Showing the 14th could be a day
  late; showing the 13th is ours, not theirs. Left out until it says "until".
- Overclockers UK — the return has to be REQUESTED between 25 December and 22
  January and arrive by the 29th: two dates and a step, where the table has
  room for one date.

## Apple — Christmas
- https://www.apple.com/uk/shop/help/returns_refund — read twice by browser, the second with another user agent; found in text and served HTML (the fetch tool reported no such sentence)
  - > Eligible products at the Apple Store Online that are received between 6 November 2026 and 25 December 2026 may be returned until 8 January 2027.
  - > Purchases made with consumer financing are not eligible and are subject to the standard returns policy
  - The dates are of RECEIPT, the Apple Store Online only, and not on finance — none of which a receipt shows. The row carries that as its condition, so the date is said beside the receipt's own and does not replace it. An order bought from 6 November that arrived by 25 December was received between those days, so the row's purchase dates never claim more than the page does.

## Blacks — Christmas
- https://www.blacks.co.uk/policies/refund-policy — read twice, both reads agree (one by web fetch)
  - > From Sunday 1st November 2026 we are happy to accept returns* for any merchandise up to Sunday 24th January 2027, when returned in an unused and saleable condition with proof of purchase.
  - > *Normal exclusions apply, see below for details

## Millets — Christmas
- https://www.millets.co.uk/policies/refund-policy — read twice, both reads agree (one by web fetch)
  - > From Sunday 1st November 2026 we are happy to accept returns* for any merchandise up to Sunday 24th January 2027, when returned in an unused and saleable condition with proof of purchase.
  - > *Normal exclusions apply, see below for details

## Go Outdoors — Christmas
- https://www.gooutdoors.co.uk/policies/refund-policy — read twice by browser, the second with another user agent (the fetch tool got only the page's menus); found in text and served HTML
  - > From Sunday 1st November 2026 we are happy to accept returns* for any merchandise up to Sunday 24th January 2027, when returned in an unused and saleable condition with proof of purchase.

## Matalan — Christmas
- https://www.matalan.co.uk/c/customer-services/returns-cancellations/ — read twice, both reads agree (one by web fetch)
  - > Matalan-branded items purchased between 1 October and 31 December can be returned with proof of purchase until 31 January 2027 for a refund or exchange. Third-party branded items are excluded.
  - "Matalan-branded" is not on a receipt, so the row carries it as its condition.

## Mint Velvet — Christmas
- https://mintvelvet.com/pages/returns — read twice, both reads agree (one by web fetch)
  - > Any purchases made between the 10th November and 24th December 2026 can be returned for a full refund until the 31st January 2027.

## Office — Christmas
- https://www.office.co.uk/view/content/returnsinfo-page — read twice, both reads agree (one by web fetch)
  - > ONLINE: Any items purchased on our website between 9th of November 2026 and 7th of December 2026 will have up to and including the 5th of January 2027 to be returned to us.
  - > We will be happy to offer a refund, exchange or gift card on full price items. Should the item purchased be a sale item, we are happy to offer an exchange or gift card.
  - The second quote is from the STORES line, same dates: a sale item bought in a shop gets an exchange or gift card, not a refund. So the row is for online orders only.

## Samsung — Christmas
- https://www.samsung.com/uk/shop-faq/returns-and-cancellations/what-is-the-returns-period/ — read twice, both reads agree (one by web fetch)
  - > Any product bought on Samsung.com/uk between 4 November and 23 December 2026 can be returned for an exchange or refund until 14 January 2027.
