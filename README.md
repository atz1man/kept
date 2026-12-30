# Quids In

Renamed from **kept** in October 2026: two apps called "Kept" were already on
the App Store. Only the name a person sees changed — storage keys (`kept.v1`),
the in-app purchase id (`kept.unlimited`), the bundle-id placeholder, the iOS
mirror file (`kept-receipts.json`), package and file names, and the label
inside a backup are unchanged, so nothing anyone saved is lost on update. The
history below is left as it was written, under the old name.

A local-first UK return-deadline tracker. It remembers every receipt, knows
each shop's real return window and the statutory clock running alongside it,
and says which one closes first.

Built from the `Kept Mobile v7` / `Kept Landing v2` design handoff.

This was built inside another repository — a directory beside an unrelated
product, deliberately outside that repo's workspace globs, sharing no
dependencies, no build and no CI with it. The claim written here from the
first day was that it would lift out into its own repository cleanly. It has,
with its history intact: `git subtree split` over the 121 commits that touched
it, so every commit message survives the move. Nothing had to be untangled,
which is the only real test that claim ever had.

## Running it

```bash
npm install
npm run dev        # landing page at /, app at /app/
npm test           # the unit tests over the decision logic (2,600+)
npm run typecheck  # strict, noUnusedLocals
npm run build      # both entries
```

The browser checks need a built preview server:

```bash
npm run build && npx vite preview --port 5183 &
npm run smoke      # the end-to-end checks (150+), including a midnight rollover
npm run contrast   # WCAG AA sweep over every rendered text node, every screen on a light device and on a dark one
npm run a11y       # axe-core audit of every screen, plus focus management and the focus ring
npm run layout     # 320px and 402px, adversarial content, empty states, covered buttons, crushed names,
                   #   every screen again with the webfont blocked, and again with a browser
                   #   minimum font size applied
npm run agreement  # the same fact, on more than one screen, has to match
npm run perf       # diagnostic, not a gate: how it behaves as the list grows
npm run budget     # a gate: what each page downloads before it paints, gzipped, against a ceiling
npm run freshness  # starts and stops its OWN server — see below, no preview needed
npm run ios        # boots dist-ios, the bundle that ships — also its own server
```

In a sandbox whose Chromium is not the build Playwright expects, point it at
the installed binary: `CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome npm run smoke`.

And the iOS app:

```bash
npm run build:ios  # builds to dist-ios with the APP as the entry; the landing page is left out
npx cap sync ios   # copies it into the Xcode project and updates the plugins
```

The rest needs macOS — `pod install`, signing, and the build itself. Everything
above this line runs anywhere.

**Setting the real bundle identifier takes two edits, not one.** `appId` in
`capacitor.config.ts` is `uk.co.kept.REPLACE_ME`, and the same string is in
`ios/App/App.xcodeproj/project.pbxproj` twice, once for Debug and once for
Release. `npx cap sync ios` will NOT bring them into line — the CLI writes
`PRODUCT_BUNDLE_IDENTIFIER` and `CFBundleDisplayName` from
`editProjectSettingsIOS`, and that runs from `cap add` only, once, when the
project is first created. Change the config and the pbxproj together, by hand.

Do NOT re-create the project to get it done for you. `ios/` is not purely
generated any more: it carries the three camera usage descriptions and kept's
own icon and launch screen, none of which `cap add` would write.

`test/ios-identity.test.ts` is what says so: it compares all three and fails
naming the mismatch, which is the first thing that will happen if only one is
edited. That is the point of it — the check exists for the day this is done for
real, and it does not care what the identifier is, only that the three agree.

## Hosting

The website is the static build and nothing else — there is no server of
Quids In's own. It is hosted on **Vercel**:

1. **vercel.com → Add New → Project → Import Git Repository**, and pick this
   repository (it is still called `kept`).
2. Change nothing on the configure screen. `vercel.json` sets it: no framework
   preset, build command `npm run build`, output directory `dist`, and every
   page served at its own directory with a trailing slash. Node is 22, from
   `engines` in `package.json` — the version CI builds with. Deploy.
3. Check the `*.vercel.app` address, then **Settings → Domains → Add** your
   domain. Vercel shows the DNS records to add at the registrar: an `A` record
   for the bare domain and a `CNAME` for `www`. Keep the registrar's own DNS,
   so its free email forwarding still works for the work address `store/SUBMISSION.md` asks for.

The headers are in `vercel.json` — frame-ancestors (the one part of the
content security policy a `<meta>` cannot carry), nosniff, no referrer, HTTPS,
a permissions policy that allows the camera and nothing else it does not use,
the caching a deploy depends on (hashed files kept for a year, while the
pages, `sw.js`, the manifest and the feed are revalidated every time, or a
phone would open last deploy's shell after this one), and the feed readable
from the iPhone app's `capacitor://localhost`. Their reasons are written once,
in `public/_headers`, the same rules in the format Cloudflare Pages and Netlify
read; `test/hosting.test.ts` holds the two files to each other path by path,
so change a rule in both. There are no rewrites: every page is a real
directory with its own `index.html`, and there is nothing for a fallback to
catch.

Turn nothing on that writes into the page. **Web Analytics** and **Speed
Insights** stay off: the privacy policy says there are no analytics, and each
is a script the content security policy refuses anyway. So does the Vercel
**Toolbar** on preview deployments, and anything else that injects a script —
the policy allows only this build's own scripts.

Once it is up, `curl -sI https://your.domain/app/` should show the headers
above, with `cache-control: no-cache`. One request a static host cannot answer
is a share into an install whose worker has gone: see "A shared email stays on
the phone" below.

## iOS

Quids In is a native app by **wrapping** the web app, not by being rewritten.

The reason is where the risk lands. `src/lib` is the return windows, the two
statutory clocks and the parser, held by the unit suite and eight browser sweeps.
A SwiftUI rewrite would move exactly that into a language the web toolchain
cannot check, making the money-and-dates code this app exists to get right the
least verified part of it. Wrapping keeps every test applying to what ships.

Three things about the platform genuinely change the app, and each is written
where it happens rather than only here.

**The receipts need somewhere better than the web view.** WKWebView keeps its
storage under `Library/WebKit`, which the system may reclaim and which is not
in a device backup — and there is no server holding a copy, so that is a total
loss with no error and no signal. `lib/mirror.ts` keeps a second copy in the
app's Documents directory. One rule: it holds whatever `save` last committed.
That is what makes erasing safe, and it is why an empty library has to count as
a library rather than as an absence.

That rule had one gap, and it was the rescue itself. The launch-time read of
the mirror has a three-second budget, so a hung disk cannot leave a blank
screen. When it ran out, the app mounted on a fresh library, and that
library's first save was committed to the mirror, which holds whatever was
last committed. The receipts, seconds from arriving, were overwritten, and
the photo cleanup deleted every picture as orphaned. So once the budget runs
out, saves (to both copies) and photo cleanup are held until the read
answers. A library that arrives goes where it would have gone in time, and
the app starts again on it. An answer of nothing lets the held save through.
Holding the live store too matters for a read that never answers: a fresh
library saved there would make the next launch skip the mirror entirely. An
"Erase everything" in those seconds erases what was on screen, not the
library still on its way. Nobody chose to erase that one, and once it is back
they can.
`ios-bundle.mjs` drives it with a mirror read that answers after 4.5 seconds.
Against the old code it names all three losses: the library, the mirror file
and the photo.

**Alerts can be lodged in advance.** This is the reason to have a native app at
all: `lib/schedule.ts` works out what will be worth saying and when, and iOS
raises it with kept closed. The web cannot, which is why `notify.ts` says so and
Settings says so — and why Settings now says something different on iOS, since
leaving the web sentence up there would have the app understating itself.

One thing this leaves imperfect, on purpose. `alertsSent` is not only dedup —
the celebration reads it to decide whether to say "kept reminded me before the
window shut", a line that was once printed whether or not kept had said
anything. When iOS raises an alert with the app closed, nothing records it, so
a person who saw the warning, dismissed it, and returned the coat a day later
gets the plain celebration. A tap records it, because a tap is proof. The
clock is not proof: "its 9am has passed, so it was delivered" is false whenever
notifications are refused at the system level, and being wrong that way puts
the original defect back — claiming a warning that never arrived. Understating
is the direction to be wrong in.

**The service worker is a web mechanism, and stays there.** Its scope is
`/app/`, because that is where the app lives on the web. The native shell loads
the app from the ROOT, so in the iOS bundle the registration succeeded and the
page it exists to serve sat outside its scope — running on every launch, able
to control nothing. Measured, not guessed: `registrations: ["/app/"],
controlled: false`. Widening the scope would be the wrong fix, because a
Capacitor app's assets are already local files, so offline there is a property
of the bundle rather than of a cache. `npm run ios` boots `dist-ios` and
refuses if a worker registers, and it exists because every other sweep runs
against the web build and nothing had ever loaded the one that ships.

**The paper receipt can be photographed and kept.** What a shop asks for at
the counter is proof of purchase, and for a counter purchase that is the slip.
`lib/photos.ts` keeps it on the filesystem, because a photo is megabytes
against a `localStorage` quota in single figures — one snap would evict every
receipt the app had. A photo attached to a receipt is only kept, never read.
Reading one is the separate "Scan a paper receipt" on the Add screen, which
puts what it read in front of the person before anything is saved; see
*Receipt scanning* below. A backup file carries the receipts, not the photos,
and Settings says so beside the button.

Three decisions there are worth knowing. There is deliberately **no `photo`
field on `Receipt`** — the file is the truth, because a flag could not stay in
step with the disk at the one moment that matters, a backup restored onto a
different phone, where every flag would arrive set and every file be missing. A
receipt id is **not a filename**: `readReceipt` accepts any non-empty string as
an id and a backup file is untrusted input, so an id of `../kept-receipts.json`
would point a write at the mirror that holds every receipt — ids are reduced to
characters that cannot mean anything to a path. And orphaned pictures are
cleared **at launch, not at delete**, because deleting a receipt here is
undoable and the undo would otherwise restore a receipt whose picture had
already gone.

Erasing takes them with it. That needed saying in code as well as here: `wipe`
removed the localStorage key and nothing else, which was complete while
everything lived there.

**The bottom 34px belong to the home indicator.** Anything anchored to the
bottom edge has to account for `env(safe-area-inset-bottom)`, and no browser
check can see that it does not: the inset is 0 here, so the wrong layout looks
perfect. `test/safe-area.test.ts` reads the source instead.

**A missing purpose string does not crash — it goes quiet.** `Info.plist` had
none of the three usage descriptions, and `@capacitor/camera` checks all three
in `getPhoto` *before* it dispatches on source, even though kept only ever asks
for a new photograph and never opens the library. A missing key makes the call
**reject**. That would have been survivable if the rejection were visible, and
it was not: `take()` caught everything with a comment saying cancelling is the
ordinary case, so a build with no purpose strings, and a phone whose owner had
refused camera permission, both looked exactly like a tap on Cancel. A button
that does nothing, on every device, with nothing anywhere saying why.

Both halves are fixed. The strings are in `Info.plist`, and
`test/ios-usage-strings.test.ts` reads the required list out of the **plugin's
own Swift source** rather than a copy of it, so a key added by an upgrade is
caught the day the upgrade lands. It also holds the strings to the code: two of
them say kept never opens the photo library, which is true only while the source
is `CameraSource.Camera`, so changing that fails the test rather than quietly
making a sentence in a plist untrue. And `isCameraCancellation` is lifted out of
the component — the component cannot be exercised here, and the judgement can —
with anything unrecognised counting as a failure on purpose: wrong in that
direction shows a banner to someone who cancelled, wrong in the other hides a
broken camera. The banner itself split in two, because the existing one blamed a
full phone, which is right for a write that did not land and simply false for a
camera that never opened.

**The home screen carried Capacitor's logo.** `npx cap add ios` writes its own
blue mark as the app icon and again as the launch screen, and says nothing about
having done it. It sat there for eight commits. Nothing here could see it: every
browser sweep runs against the web build, which has kept's own icons and never
opens those files.

`scripts/make-icons.mjs` renders them now, from the same single SVG the web
icons come from, and iOS gets its own variant because it has two rules the web
does not — both silent. An app icon carrying an **alpha channel** is rejected at
submission, and every Playwright screenshot is RGBA, so the generator writes the
PNG itself with the channel dropped rather than merely unused. And a **rounded**
icon is masked twice, showing dark wedges inside the system's own curve, so the
iOS variant squares its corners off. `test/ios-assets.test.ts` decodes the files
and checks the corners are kept ink, the mark is actually on them, and the
launch screen is painted the colour `capacitor.config.ts` tells the shell to
paint — the same fact in two files, which is the pairing this codebase keeps
finding quietly disagreeing.

The first attempt at the launch screen was wrong and the generator called it a
success. A nested `<svg x y width height>` is the obvious way to place the mark,
and Chromium did not scale it by the inner viewBox: it rendered several times
too large and ran off the canvas. Only looking at the file caught it, which is
why the guard now also asserts the mark is *not* where it should not be.

**An erase could undo itself.** `wipe` removed the localStorage key and left
the emptied library to the save effect that follows a moment later. Between the
two, localStorage held nothing and the mirror still held everything — which
`chooseSource` reads, correctly for every other situation, as "the web view lost
the store, put it back". So erasing and then closing the app, which is exactly
what somebody does after erasing, brought every receipt back on the next launch.
Measured before it was changed: two receipts, restored. `wipe` writes the
emptied library synchronously now, so the window does not exist rather than
being made small, and it takes the mirror with it. Two smaller things came out
of the same reading: it returned early on a store that would not answer, which
on Safari in private mode meant the photographs survived an erase; and the
emptied blob it writes keeps settings and onboarding, because the reducer's own
`wipe` does, and two paths writing different post-erase states would be the same
fact disagreeing with itself. Both drop one setting: the name letters are signed
with, which is the person rather than a preference.

**Two of the three plugins were not in the app at all.** The Podfile listed
`CapacitorFilesystem` and nothing else, while the app had been importing
`@capacitor/camera` and `@capacitor/local-notifications` for several commits. A
Capacitor plugin is a JavaScript wrapper over a native pod: the wrapper arrives
with `npm install`, the pod does not, and the Podfile is regenerated by
`npx cap sync ios`. Add a plugin, forget the sync, and everything still builds —
the JS is there, the native half is missing, and the call fails on the device.
The mirror would have worked. The camera and every deadline alert — the whole
reason this app has a native build — would not.

Nothing here could see it either. The Podfile is read by CocoaPods, which needs
a Mac; nothing in this repository compiles anything, and `npm run ios` boots the
web bundle with the bridge stubbed, so a missing pod looks exactly like a
browser. `test/ios-plugins.test.ts` walks the real dependency list and the real
podspec names out of `node_modules` — a hand-kept list would have been written
on the day of the mistake and had the same gap in it.

That is the shape of the whole exercise. Six of the defects found building
this — the storage location, the home indicator, the purpose strings, the
vendor's logo on the home screen, the erase that undid itself, and two plugins
that were never in the build — are
invisible to every test that existed when they were introduced, because they
are facts about a device none of this runs on. They were found by reading for the platform, and the
guards against them are guards a reader can check rather than a runner.

**Not verified here, and it should not be claimed otherwise:** nothing has been
run on a device or a simulator. `appId` in `capacitor.config.ts` is
deliberately `uk.co.kept.REPLACE_ME` — it must match the bundle identifier on
the Apple developer account, cannot be guessed, and is obviously wrong rather
than plausibly wrong on purpose, the same choice as `TABLE_CHECKED_ON`.

## Stack, and why

React 18 + TypeScript + Vite, shipped as an installable PWA.

The handoff suggested SwiftUI or React Native. A web app was chosen because
nothing about this product needs the native shell — no camera yet, no push
that a web push cannot do, no data that leaves the device — and because it is
the only target that can be built, run, screenshotted and tested in one place,
so the design was verified against a real render rather than shipped on trust.
The service worker is what makes the deadline checkable with no signal.

## CI

`.github/workflows/ci.yml` runs on every push to `main` and every pull
request. A fast job (typecheck, unit tests, build), a Mac that compiles the
iPhone app, and the browser sweeps: five against the served app, plus three
that own their servers — `freshness`, which starts and stops one so it can cut
a service worker's network; `ios`, which boots the bundle that actually ships;
and `feed:wiring`, which builds the app twice, with a signing key and without.
Each of those found real defects the day it was written, which is why they are
gates rather than a ritual someone remembers to perform.

The sweeps run in three shards side by side (`journeys`, `screens`, `access`),
and one job named `browser` passes only when all three did. They were one job
until it stopped fitting: 9.8 minutes on 28 September, 16.4 on 3 October, 22.7
on 5 October, against a 25-minute backstop that was written to be a backstop
and not a budget. Split by measured step time, the slowest shard is about nine
minutes. Each step's `if: matrix.shard == '…'` is the new way to lose a gate —
a misspelt shard runs the step nowhere and reports green — so
`test/ci-shards.test.ts` holds every sweep to exactly one shard that exists,
every shard to at least one sweep, and the `browser` result to waiting on all
of them even when one fails.

Every job carries a timeout, and `feed:wiring` carries a deadline per case. From
reading rather than from an incident — nothing has hung. What is true is the default:
with no `timeout-minutes` a step that stops answering holds a runner until
GitHub's six-hour limit and reports nothing, so a pull request that is broken
reads as one still deciding, and silence is the failure this repository is
least equipped to notice. Inside `feed:wiring` every wait is already bounded by
Playwright's own default except two — `browser.close()`, which returns when the
browser process does, and the build it shells out to — so each case gets two
minutes against the five seconds it takes, and says which one stopped rather
than stopping.

One run per pull request at a time, and the newest is the one that matters.
The browser shards are over twenty minutes of runner time between them and
this repository is public, so the runners are the free ones; without a concurrency group a branch that takes four
pushes in an hour runs all four in full, three of them answering a question
about a commit nobody will merge. They do not delay the fourth — runs here
start within seconds of the push — so this is about the twenty minutes each
rather than about waiting. It applies to pull requests only. A push to `main` is the record of what that
branch does, and a later push must not delete it: two commits landing close
together would leave the first with no result at all, which is the state this
repository refuses everywhere else — a green tree that was never asked.

There are no path filters, and that is now simply because there is nothing
here to filter out. While this lived beside another product both workflows
carried them, and the lesson from that arrangement is worth keeping even
though the arrangement is gone: **on `pull_request`, GitHub evaluates a path
filter against the pull request's whole diff, not against the commit just
pushed.** A pull request that touches one file outside the filtered directory
runs the other product's suite on every later commit, whatever those commits
touch. It reads exactly like a broken filter and is not one.

## Layout

```
src/lib/          the decision logic — pure, tested, no React
  types.ts        the Receipt, and the shapes every other module agrees on
  dates.ts        whole-day arithmetic, and which day it is: the UK's, wherever the phone is
  money.ts        integer pence
  warranty-notice.ts  how long before a guarantee ends it is worth saying so
  receipt-scan.ts a till receipt, as the camera reads it, made readable by the parser
  confidence.ts   which figures a read was unsure of, so the Add card marks them to check
  support.ts      the version and the counts a person sends to support, never their purchases
  flatten.ts      finding the receipt in a photo and laying it flat before it is read
  passed-deadline.ts what the add card says under a return deadline that has already gone
  receipts.ts     days left, deadlines, bucketing, the 30-day timeline
  christmas.ts    each shop's Christmas returns date, quoted from its own page, and which purchases it covers
  widget-snapshot.ts the next deadlines the iPhone's Home Screen widget shows, handed to it as dates
  share-inbox.ts  the orders waiting on an iPhone, shared or passed on by a Shortcuts automation — which look new, which are set aside and why, and which opens at once
  text-size.ts    how much larger to set the text, from the size chosen in iOS Settings, capped at twice the default
  legal-terms.ts  the statute's numbers and the sentences that state them, needing no receipt or shop
  shop-colours.ts the main colour of each shop's own website icon, for its badge; the evidence is in store/brand-check/
  returns-pages.ts each shop's own returns page, read from store/retailer-sources.json
  urgency.ts      the red / yellow / neutral ladder
  alerts.ts       which deadlines are worth interrupting someone about
  coming-up.ts    every dated thing ahead, across every receipt, in one list
  schedule.ts     the same decisions, lodged with iOS days in advance
  words.ts        fitting a name someone typed into the middle of a sentence
  sign-off.ts     how every letter to a shop ends, signed with the name kept on the phone
  contrast.ts     WCAG luminance and ratio, used to hold the palette to AA
  focus-place.ts  whether the app has moved to a new screen, keyed on where it is, so focus moves once
  share.ts        reading an order email shared in from another app
  parse.ts        the paste parser (on-device, rule-based)
  documents.ts    PDF e-receipts, saved emails and pages, read into the parser's text
  draft.ts        the editable shape of a receipt, and what makes one valid
  search.ts       matching the library as someone types
  seed.ts         the sample set a fresh install opens on
  stores.ts       the verified UK retailer policy table
  policy-feed.ts  downloading policy changes, and what they mean for you
  feed-signature.ts  whether the feed that answered was the right thing
  feed-origin.ts  whether the feed is fetched at all, and from where: never from the iPhone app's own bundle
  legal.ts        Consumer Rights Act + distance-selling rights, cumulative
  protection.ts   every clock on a purchase — shop, legal, guarantee — in the order they run out
  fault-letter.ts which remedy today falls in, and the letter that asks the shop for it
  refund-chase.ts when a refund is late, the tracking number it rests on, and the letter that chases it
  year.ts         the last twelve months added up: money back, what is still covered, what ends next
  cancel-notice.ts the notice that cancels an online order in writing, and the fourteen days to send it back
  escalate.ts     when the shop will not pay: Section 75 and chargeback, each with its condition
  claim-pack.ts   one purchase's dates, rights and letters on one page, to share or keep
  split.ts        one thing out of a basket, as a receipt of its own on the same clocks
  persist.ts      asking the browser to keep the library, on the web
  stale-build.ts  when a tab older than the deploy reloads into it, and when it must not
  quota.ts        what the free tier counts, and when it is full
  pricing.ts      the one price, what each build offers, and what a tap on it is allowed to claim
  app-store.ts    the unlock on iPhone: what StoreKit's answers mean for the plan, and what each outcome says
  review-prompt.ts when the iPhone app asks iOS for the App Store rating prompt: the second real refund on, once a version, 120 days apart
  save-block.ts   what stops the Add card saving, and what its button says instead
  storage.ts      localStorage persistence, and the shape a stored state is
  backup.ts       reading a backup file back in, and merging it by id
  save-file.ts    where a backup actually lands — Files on iOS, a download on the web
  mirror.ts       the second copy, outside the web view, that survives a reclaim
  misread-report.ts  a receipt read wrong, as an email the person chooses to send: redacted, shown first
  photos.ts       the paper slip on the filesystem, never read
  embed.ts        whether this page is the landing page's demo, which every store turns away
  csp.ts          the content security policy every built page carries: this build's scripts, this origin, and a configured feed host, nothing else
  brand.ts        the tagline, and the company that publishes the app — each in the one place every surface reads
src/app/          the nine screens and their chrome
src/landing/      the marketing page
src/privacy/      the privacy policy — its own entry, so it ships inside the iOS bundle too
src/rights/       your rights when you take something back — the app's own legal constants and sentences, published
src/pages/        the shell both reading pages share, and the company's trading disclosure every public page ends on
src/tokens.ts     every colour, shadow and typeface in one place
store/            the App Store listing, held to the app by a test, and the route to submission
```

## What the prototype said, and what this does instead

The design was frozen in time; a shipped app is not. Each of these is a
deliberate departure, not an oversight:

- **Dates, not day counts.** The prototype stored `offset: 2` — "two days
  left", correct for exactly one day. Receipts store `purchasedOn` and the
  window; everything on screen is derived at read time.
- **Expired receipts have a state.** Frozen offsets could never reach zero.
  Real ones do, so there is a `window closed` rung on the urgency ladder, and
  an expired receipt stays at the top of *Go now or lose it* rather than
  quietly vanishing — the statutory rights may still be live.
- **The 14-day legal wording was inverted.** The prototype rendered a
  cooling-off period that was still running as "ended". Telling someone a
  right they still hold has expired is the one thing this screen must not do,
  and it has a test of its own.
- **The two statutory rights are cumulative, and were modelled as
  alternatives.** A `legalDays: 14 | 30` field made the screen pick one, and
  it is a property of how the thing was bought, not a number of days. The
  30-day right to reject faulty goods for a full refund (Consumer Rights Act
  2015, s.22) applies to every purchase. The 14-day right to cancel for any
  reason (Consumer Contracts Regulations 2013) applies *on top of it*, and only
  to a distance or off-premises purchase — not to something bought over a
  counter. So the app was wrong in both directions, and wrong for money: a
  receipt showing the cooling-off period never mentioned the 30-day refund it
  also had, and the add screen hardcoded 14 on everything, telling a shop
  purchase it could be cancelled for any reason within a fortnight. Someone
  acting on that is turned away at the counter; someone on day 20 of a faulty
  online order was told they had only a repair coming, when a full refund was
  still theirs. A receipt now records `distance`, both screens ask for it in
  one shared control so they cannot word it differently, and the detail screen
  states every right the purchase carries. Backups written before the split
  still import — `legalDays: 14` was only ever set where the app was treating
  the purchase as distance, so that is what it migrates to.
- **The countdown ring shows time remaining**, so it empties as the window
  closes.
- **Every control is a real `<button>`.** The design drew them as `<div
  onClick>`, which looks the same and is unreachable by keyboard or screen
  reader. Swipe-to-return keeps its gesture; *Got my money back* on the detail
  screen is the same action for anyone not using a pointer.
- **The paste parser read the estimated delivery date as the purchase date.**
  It picked "the most recent date that is not in the future", and an order
  confirmation is full of dates: the order, the dispatch, the estimated
  delivery, the return-by, a promotional footer. On an ordinary Currys email
  that rule landed on the delivery estimate six days after the order, and the
  app then promised six days the shop would not honour — the dangerous
  direction, on the one number it exists to get right. `pickAmount` had
  already been built to prefer a *labelled* total for exactly this reason;
  `pickDate` now does the same, with delivery, dispatch and return-by wording
  demoted beneath anything else, as a preference rather than a filter.
- **The paste parser named shops that were not there.** `pickStore` matched a
  bare substring, so "next day delivery" was a Next order, "walking boots" a
  Boots one, and "pineapple print tea towel" an Apple purchase. Four were live
  at once, and the first is on a large fraction of order emails ever sent. The
  cost is not cosmetic: a named shop brings its window and the policy sentence
  someone repeats at a counter, so a £12 tea towel from Etsy carried Apple's
  14 days. Matching is on word boundaries now, and a name that is also an
  ordinary word (`commonWord` in `stores.ts` — Apple, Boots, Next) has to sit
  beside something that makes it the shop: the possessive an order email uses
  about itself, or the shop's own domain. Failing that the parser names
  nothing, which the add screen shows as "Not recognised" against a window it
  says is assumed — an assumption someone can see and correct beats a
  confident lie.
- **The paste parser chose between several answers by taking the first.**
  An audit of 65 order emails, till slips, saved pages and .eml files
  (`test/fixtures/parse-audit.ts`) found 32 with a figure wrong and stated as
  plainly as a right one: the first of several totals ("Basket total", "Total
  Delivery", "Total (2 items)", a product called Total Care), the first shop
  name in the alias table (a maker on an item line, a marketplace seller, the
  footer's "your next order"), a dispatch notice's only date as the day of
  purchase, an estimated delivery prefilled as the day it came, and
  `£54<sup>98</sup>` as £5,498. Totals are now ranked by what their label
  says and the last of the surest kind taken; shop names by where they sit
  (the sender, the heading, named as the shop — never a price line, a "Sold
  by" line or a footer sentence); mail headers are never a purchase or
  dispatch date. Where a choice is still a choice, the card marks it — the
  shop included, which it never did. `test/parse-audit.test.ts` pins every
  field of every case as right, marked or blank, and none wrong unmarked.
- **The add screen had no way to name a shop.** It followed from the fix
  above: a parser that refuses to guess leaves the shop blank more often, and
  the only remedy was to save a receipt called "Unknown store" and edit it
  afterwards. When nothing is recognised the screen asks, and a shop Kept does
  know brings its real window and wording with it — 40 pounds of walking boots
  from Vinted stays on the assumed 28 days, the same paste with "Boots" typed
  in becomes a verified 35. The preview and what actually lands read one
  value, because two of them disagreeing is a bug this codebase has had.
- **Three retailers quoted a clock the app does not keep.** Apple, Amazon and
  ASOS all say "from delivery" in their own policy wording while the app
  counts from the order date, because it knows when nothing arrived. The
  direction is safe — an earlier deadline than the real one — but silence
  about it is how a receipt comes to look expired on a day it is not. Each now
  carries a gotcha saying the date shown is the earliest it can be, and
  `test/stores.test.ts` sweeps the real table for any other policy sentence
  that names a start the app does not keep.
- **The hero lowercased brand names.** "2 days left to return your jbl tune
  770nc headphones" — a `toLowerCase()` that is right for "Wool-blend
  overcoat" and wrong for every product name carrying a brand or a model
  number, which is the part the person has to recognise. `midSentence` folds
  only a first word that is plainly capitalised and otherwise lower case, so
  "JBL", "iPhone", "No7" and "kMix" are left as written. Found by taking a
  screenshot and reading it, which no sweep here does.
- **A receipt's window and the sentence quoting it drifted apart.** Edit a
  Boots receipt from 35 days to 20 and the detail screen showed RETURN BY
  counting 20, above a STORE POLICY card still reading "Boots · 35 days".
  Fifteen days apart on one screen — and the card is the wording someone
  repeats at a counter, so the number they would act on was the one that makes
  them late. The sentence is re-derived when the shop or the window changes,
  through one `policyFor` the add and edit screens share so they cannot phrase
  the same situation differently. Deliberately *not* on every save: a
  receipt's policy text is the terms it was bought under, and adopting the
  table's current wording because someone opened the edit screen would be the
  same silent rewriting `policy-feed.ts` refuses to do to a deadline.
- **Editing a shop's name to "boots" hid every Boots policy change.** A
  receipt's `store` is not only a label: `assess` matches an update's
  `affectsStores` against it exactly. `findStore` is case-insensitive, so such
  a receipt cheerfully carried Boots' verified 35-day policy while no change
  Boots published ever reached it — no banner, no flag on the Watch tab. The
  add screen already resolved the typed name to the shop's own; the edit
  screen did not, so the two ways into one field disagreed. Both use
  `canonicalStoreName` now, and so does the deadline preview, because a
  preview comparing raw text against a save comparing canonical names is the
  exact disagreement `effectiveWindowStart` exists to prevent. `readReceipt`
  resolves it too — one door for the app's own store and an imported backup
  alike — so a row saved before any of that agreed is repaired on the next
  launch rather than staying quietly unwatched forever.
- **A duplicated receipt id doubled the money.** The row reader validates one
  row at a time, so it cannot see a second row wearing the same id — and
  nothing else looked. One duplicate turns £89 still returnable into £178,
  which is the single thing this app must not do, and collides the React keys
  in three lists on the way. The restore path was already safe (the merge
  matches by id); the app's own store was not, and it is the store that
  produced the corrupt row `hydrate` exists to survive.
- **Settings were the one thing read off disk unchecked.** Receipts and policy
  updates have been validated on the way in since a single bad row blanked the
  app; the preferences beside them were spread straight over the defaults. An
  `urgentDays` that is a word, or a negative, makes every comparison against
  it false — so a receipt five days from its deadline renders *relaxed*, grey
  and unremarkable, and the week-ahead alert never fires for anything, ever.
  The app's whole job, switched off by a value nothing was looking at. Read
  field by field now, so one unreadable preference does not discard the three
  beside it that were fine.
- **Restoring a backup undid a refund taken since.** The merge kept every
  local row the file did not mention — that part was deliberate — but let the
  incoming copy win outright for a row on both sides. Export Monday, take the
  headphones back Tuesday, restore Monday's file Wednesday to recover a
  receipt deleted by mistake: the headphones silently revert to active, the
  refund date disappears, the money leaves the total, and the app starts
  telling you to return something you already returned. The first fix let the
  backup supply a row's *details* and the device keep its *state* — status and
  three dates — and that stopped four fields short, because here the details
  are the money. Measured: export Monday; on Tuesday split a £20 lamp off a
  £60 basket, take £30 of a £60 coat back as store credit, swap some shoes;
  restore Monday's file on Wednesday, and "still returnable" went from £140
  to £160 (the basket back to £60 beside its £20 part), "money back" from £30
  to £140 (the partial refund read as a full one, the swap as an £80 refund),
  and the credit's expiry was gone — under "Nothing already here was lost".
  Now a receipt already on the phone is left exactly as the phone has it,
  every field (`mergeBackup`). The device is the live copy and the file a
  snapshot of it taken earlier; every change since was made here, and the
  file has no timestamps that could show any one of its fields is newer. A
  row absent locally still comes in whole, state included; that is the case a
  restore exists for. The merge runs in the reducer against the receipts it
  lands on — the Settings screen used to merge a copy it had rendered with,
  after waiting for the file — and the note says what it did: "2 restored ·
  3 already here. Nothing already here was changed." What that costs: a file
  that genuinely is newer for a receipt, from a second phone that moved on,
  does not replace this phone's older copy of it. The file still holds it,
  and the note says how many it left alone.
- **"Not swapped after all" deleted a refund.** Taking a swap back removes the
  receipt the swap produced, and it removed it whatever had happened to it.
  Measured: swap size 8 for size 9, get £80 back for the 9s, and one tap on
  the 8s left the 8s alone and active — money back £80 to £0, with no undo; a
  swap of a swap (8 → 9 → 10) left two receipts in hand for one £80 purchase.
  It is refused now once the one that came home has gone back, been posted,
  kept, split, swapped again or written to the shop about (`swapInFate`), and
  the screen says which in place of the button, with a way to that receipt.
  When it does go through it is offered back from the bar for eight seconds,
  like every other tap that removes a receipt.
- **A render error blanked the whole app.** Measured before the fix: a throw
  on one screen unmounted the tree and left a page with no text and not one
  button, while the receipts sat intact in localStorage with no server holding
  a copy. A reload recovers only when the fault is on a screen you had to
  navigate to; a fault on the first screen, or one a particular stored receipt
  causes, lands back in the blank state on every launch — which is the exact
  shape of a bug this app has already had once and fixed at the data layer.
  `Recovery` is the same fix at the render layer, and its rescue deliberately
  does not run through the app's state, its loader or its receipt reader,
  since any of those may be what threw: it reads the store, copies it, and
  offers a file, keeping even the row that broke everything because that row
  is the one most worth having.
- **The policy badge is derived, not stored.** A "POLICY CHANGED" flag on the
  row and a banner counting affected shops were two sources for one fact. Both
  now read the same derivation, so they cannot disagree.
- **Amounts are integer pence.** Floats drift by a penny once you sum a list,
  on a screen whose whole promise is telling people what they are owed.
- **Typefaces are self-hosted.** The app has to render with no signal, and the
  privacy notice says nobody else sees your receipts — a font request on every
  launch is a request that says when you opened it. The smoke test fails the
  build if any page contacts a third party at all — every page, in every
  context it opens, having watched only the app until a Google Fonts link added
  to the landing page loaded and the check still passed.
- **Notification rows are switches.** The design drew them as static rows
  ending in a chevron; a setting you can read but not change is a setting in
  name only.
- **The onboarding and landing photo slots are drawn**, in the brand's own
  line-work, rather than shipped as empty "drop a photo" boxes. Replace
  `StepArt` and `ProblemArt` when the photography exists.
- **Receipts are editable.** Neither the prototype nor the first build had a
  way to correct one, so anything saved from a paste was called "From pasted
  email" forever — the parser can read a shop and a total, but nothing in an
  order email says what the thing *was*. The add flow now asks, and every
  field is editable afterwards from the receipt itself. Changing the shop
  brings the new shop's verified policy with it and drops the old one's
  dispatch clock, so a corrected receipt cannot keep quoting the wrong terms.
- **The alert switch does something.** "Deadline alerts" was a stored
  preference nothing read. Alerts now fire, and the rule is restraint: each
  receipt raises each rung of the ladder at most once ever, and a phone left
  in a drawer through several rungs yields one alert — the most urgent — with
  the rungs it skipped recorded silently. An app that says the same thing
  every morning gets muted, and then it cannot say the one thing that
  mattered. Turning the switch on asks the browser first, so it cannot read
  "on" while the browser is refusing to show anything.
- **Undo could have duplicated a receipt.** Introduced by the fix below: if
  another tab writes state that still contains the receipt you just deleted,
  the undo would add a second copy — two rows, and the money counted twice,
  which is the one thing this app must not do. In practice the other tab
  usually adopts the deletion first, so it takes a late or lost event to
  reach; the guard costs one comparison and the reducer is now unit-tested
  directly, which it was not before.
- **A second tab silently destroyed the first tab's receipts.** Two tabs of a
  local-first app both hold the whole library in memory and both write all of
  it, so whichever had older state overwrote the other — and a *setting toggle*
  in the stale tab was enough to do it. Verified: tab A added a receipt, tab B
  flipped an unrelated switch, and the receipt was gone. Tabs now adopt each
  other's writes through the `storage` event, which only fires in other
  documents so it cannot hear itself. If the receipt you are reading is deleted
  in another tab, this one falls back to the list rather than to a blank
  detail screen.
- **The offline cache could never be evicted.** The service worker's cache name
  was a fixed `kept-v1`, and `activate` deletes every cache *except* the
  current one — so with a name that never changed, it deleted nothing. Each
  deploy's hashed bundles accumulated forever, competing for the same storage
  quota the app keeps receipts in, which is the quota whose exhaustion raises
  the banner above. The name is stamped at build time from a hash of the
  emitted assets: it changes when they do and stays put when they do not, so an
  identical rebuild does not make anyone re-download a byte-identical app. The
  build fails loudly if the placeholder ever goes missing, because a worker
  that silently stops evicting looks exactly like one that works.
- **A failed save was completely silent.** `save()` caught the quota error and
  returned, on the reasoning that not throwing inside a render beats throwing.
  The first half of that is right and the second half was missing: with no
  server behind the app, a write that does not land means the data is gone at
  the next launch *while the screen still shows it*. Verified by making writes
  fail: the receipt appeared, nothing warned, and it was gone after a reload.
  A failed write now raises a standing banner that says what happened and
  offers the one action that preserves the data — an export — rather than an
  apology.
- **The app did not notice midnight.** `today` was computed once per session,
  and phones resume a PWA from the background rather than reloading it — so a
  deadline tracker left open overnight went on reporting yesterday's counts.
  Verified by walking a fake clock forward without reloading: it said "2 days
  left" three hours after midnight, and still said it two days later, on a
  receipt whose window had shut. It now re-checks when the app returns to the
  foreground and on a slow interval, and sets state only when the calendar day
  actually turns over.
- **One bad row on disk blanked the entire app.** The backup importer
  validates every row it reads, on the reasoning that a file off a disk is not
  trustworthy. The app's own storage got a single `Array.isArray` — and
  `localStorage` is no more trustworthy than that file: a truncated write, an
  interrupted save, a future migration, a hand-edit. A receipt with no purchase
  date threw inside date parsing during render, producing a blank screen on
  *every* launch thereafter, with no way out but clearing site data by hand.
  Loading now runs each row through the same reader the importer uses and drops
  what it cannot read. That loses one receipt instead of all of them plus the
  app, and the row was already unreadable.
- **Two screens disagreed about the same deadline.** The edit screen previewed
  it by counting from the purchase date; the receipt counted from dispatch. On
  the seeded Zara coat that is two days, on the one subject the app exists to
  be right about. Both now read `effectiveWindowStart`, which also encodes the
  rule that a dispatch date belongs to the shop that dispatched it — so
  changing the shop drops it, in the preview and in what gets saved, and a
  test pins the two together.
- **Your data can actually be taken back.** On a product whose whole promise
  is that the data is yours and lives here, there was no way to remove it.
  Uninstalling clears a native app; a web app's storage outlives a closed tab,
  and clearing it by hand means digging through browser settings. Settings now
  has an erase, behind a two-step confirm that names how many receipts will go
  and points at the backup first — not the eight-second undo, which is right
  for one receipt taken back by mistake and wrong for everything at once.
- **There is a way to find a receipt.** The list is grouped by urgency, which
  is right for "what must go back this week" and useless for "where did I put
  the headphones". A search box appears once the library outgrows a screenful
  — below that it is furniture in the way of the thing it would search — and
  filters *within* the urgency buckets, because that grouping is still the
  answer to the more important question. Substring matching over the shop and
  the item, every term required, no fuzzy matching: a near-miss in a list
  about money and deadlines invites acting on the wrong row.
- **The policy feed was unreachable by keyboard.** Every other screen holds
  buttons or inputs, so tabbing through them scrolls the region as a side
  effect. Watch holds nothing focusable, so its feed could not be scrolled by
  keyboard at all.
- **Delete can be undone.** It was one tap, immediate, and the only action in
  the app with no recovery — on a screen you reach by tapping a row, beside a
  button you might have been aiming for. A backup is not an undo. Deleting now
  offers the receipt back for eight seconds. A timed offer rather than a
  confirmation dialog: confirmations tax every deliberate delete to catch the
  rare accidental one, and this app's posture is getting out of the way. The
  held receipt is deliberately not persisted — close the app during the window
  and the delete stands, which is the safer reading of walking away.
- **A return can be undone.** Returned receipts were rendered as inert list
  items, and the detail screen's returned state — which existed in the code —
  could not be reached from anywhere. So a receipt marked returned by a stray
  swipe was permanent: not openable, not correctable, not even deletable. The
  swipe is a one-finger gesture on a row you might have meant to open, so it
  *will* fire by accident. Those rows open now, and offer "Not actually
  returned".
- **The marketing demo cannot touch your data.** The landing page embeds this
  same build at this same origin, so the "live demo" was reading and writing
  the real app's `localStorage` — swipe a receipt in the shop window and you
  had changed what the installed app shows. It runs entirely in memory now:
  fully working, resetting to the designed state on every page load, writing
  nothing.

  That held for what went through the reducer, and for nothing else. A demo
  screen that called the store directly went straight past it: *Erase
  everything*, pressed in the demo, wrote an empty library over the visitor's
  real one — measured, `[Sofa, Kettle, Coat]` became `[]` — under a
  confirmation counting the demo's five samples. The same demo showed the real
  set-aside copy and threw it away once saved, set one aside merely by opening
  over an unreadable store, handed the real library over as a file from its
  crash screen, installed the service worker from a single visit to the landing
  page, and, opened on its own outside the frame, raised the origin's
  notification prompt and notified about a receipt that existed only in the
  demo. The stores refuse it themselves now: `embed.ts` decides once which page
  this is, and localStorage, the iPhone's files, the notifications, the worker
  and the receipt reader's model cache each ask at their own door, so a screen
  nobody thought to check cannot reach them. `embedded-effects.test.ts` walks
  every file in `src` for anything that reaches the device and fails on one
  with nothing in front of it. In the demo, Erase clears the demo, and says so.
- **The add screen would save an arrival date from before the purchase.** The
  field it was added to has a rule on the edit screen and had none here: the
  browser marked the input invalid and the app read the value and saved it
  anyway, 19 days before the order in the case that found it. Both statutory
  clocks start on that date, so an arrival before the purchase reports a live
  right as expired — the direction this app exists not to get wrong, in the
  field added to stop exactly that. One `arrivalProblem` now, called by both
  screens, for the same reason `effectiveWindowStart` and `canonicalStoreName`
  exist. The narrow `min` came off the input while fixing it: Chromium fills
  in the invariant parts of a range that spans one month, so an *empty*
  optional field rendered as "08/dd/2026" whenever the purchase was recent —
  which is most of the time on that screen — and a rule with a reason is
  better feedback than a picker that silently refuses.
- **"Copied — paste it anywhere ✓" was shown when the copy had failed.** The
  reasoning written beside it was that a control which appears dead is worse
  than one that lies — half right, and the same half this codebase already got
  wrong once, when `save` swallowed a failed write for the identical reason.
  `writeText` fails on an insecure origin, which is every deployment of this
  over plain HTTP, and wherever the permission is refused; the person found
  out by pasting nothing into a message to a friend. It says which of the two
  happened now, and a failed copy puts the sentence on screen to be selected.
  The smoke check was asserting the lie — "is the button saying Copied" passed
  because it always did — so it drives both outcomes, in contexts that control
  the clipboard, because that is the only way to test what a screen says
  about it.
- **The statutory clocks are exact now, not a floor.** They legally start the
  day the goods reach you, which for a delivered order is not the day you
  paid — so without that date the app could only compute from the order and
  say "at least until". `Receipt.arrivedOn` is optional and asked for only on
  a delivered order, and the difference it makes is the app's central failure
  mode: the seeded Zara coat read "the 14-day cooling-off has run out" from
  its order date, and with the arrival date it reads "3 days left". Telling
  someone they are out of time when they are not is the one thing this app
  must never do. A counter purchase is not asked, because it arrives when it
  is bought — and changing a receipt to a shop purchase drops the date rather
  than leaving one that would then be wrong.
- **On the last day the countdown ring drew nothing.** `daysLeft` is 0 on the
  final day a thing can still go back, and the arc was `daysLeft / windowDays`
  — so the detail screen read *"0 days left · RETURN BY 29 Aug"* beside an
  empty grey track with no red anywhere on it, on the one day the ring matters
  most. There IS a day left on the last day: the arc counts inclusive of today
  now, and the number is coloured like the count on the home hero, which had
  always done that. A receipt whose window has actually gone still draws
  nothing, rather than sweeping backwards.
- **"Every return made it back in time" was said whether or not it had.** The
  screen shown once everything is returned made a claim about timing that
  nothing checked — and a return can be made after the shop's window shuts, by
  goodwill or the faulty-goods route, which is the harder one. The same fault
  as the celebrate card, one screen along; found by rendering the all-returned
  state, which nothing had. It is said only where the record supports it, and
  a return with no date recorded counts against the boast rather than for it.
  The money is true either way and is still said.

  The same screen also lost the `sample ·` marker: the money-back rows are
  hand-built rather than a `ReceiptRow`, so a demo receipt stopped saying what
  it was the moment it was ticked off — on the list where "which of these were
  mine" is the question being asked.
- **The Watch tab claimed a fetch that was switched off.** Its footer said
  "fetched each time you open the app" regardless — a sentence that became
  false the moment the Settings switch started actually stopping the fetch.
  It follows the switch now.
- **The hero contradicted itself twice on a library with a backlog.** `bucket`
  keeps an expired-but-unreturned receipt at the very top, deliberately: the
  money may still be recoverable under the statutory rights, and demoting the
  row would hide the one a person most needs to see. So on any list with one,
  the hero shows it — and the headline knew. It said *"Gone — the window
  closed on your Towels"* under a label reading NEXT WINDOW TO CLOSE, above a
  line reading *"£193.25 back if it goes back by 21 Mar"*, a date five months
  past. Three statements on one card, two of them false. The label and the
  line follow the state now.

  The rows had the same fault one level up: expired receipts sat inside
  `urgent`, under the heading "GO NOW OR LOSE IT" — the one thing that cannot
  be done about something already lost, leading a screen of rows all reading
  "window closed". They have their own section, in the same position, named
  for what they are and what is left to try.
- **Nothing said which palette the app is.** `color-scheme` was undeclared, so
  the native controls this app leans on — the date pickers, the scrollbars,
  the area a rubber-band scroll reveals — followed the operating system.
  Chromium happened to render them light; that was luck rather than a
  decision, and it is exactly the sort of thing that differs by engine. And
  nothing painted the canvas: the cream comes from an element inside the root,
  so `body` computed to *transparent* and an overscroll past the top of a phone
  showed the UA's white rather than the app's paper. Both belong in the
  stylesheet rather than a component, because both are about the surface under
  every component. `npm run contrast` now loads the app on a dark-mode device
  and requires the same page — measured, not declared.

  Since superseded by a dark palette of its own. Every token exists twice
  under one name (`palette.light`, `palette.dark` in `src/tokens.ts`);
  components paint with `var(--k-…)` and `styles.css` resolves those from
  `prefers-color-scheme`, declaring `color-scheme: light dark` so the native
  controls follow the same switch. `test/scheme.test.ts` holds the stylesheet's
  declarations to the palettes in both schemes, `test/contrast.test.ts`
  measures every pairing in both, and `npm run contrast` walks every screen
  and state twice — once per scheme — and checks that each page's root, canvas
  and text are the scheme it claims. The landing page, and its live demo,
  stay light by design (`data-scheme="light"`); the win card, the claim pack
  and the store frames are files that leave the phone, and are drawn from the
  light palette whatever the sender's phone is set to.
- **The focus ring was invisible on the paper the app is made of.** Yellow
  alone, measuring 1.72:1 against cream — WCAG 2.1 SC 1.4.11 asks 3:1 of a
  focus indicator, axe does not check it, and on a keyboard that ring is the
  only thing saying where you are. It is two colours now, because one cannot
  work everywhere: ink carries the light grounds at 15–18:1 and yellow carries
  the ink surfaces at 10:1, and `tokens.test.ts` checks every ground the app
  paints on — including that *neither* colour would do alone, since if one
  were enough the ring should be that colour.

  The browser then found what the tokens could not. The ink half is a
  `box-shadow`, and the CTAs carry the signature 3px hard offset as an INLINE
  `boxShadow`, which beats a stylesheet rule — so the ring was absent on
  exactly the buttons that matter most. `npm run a11y` now tabs through a
  screen and asks the browser what it actually computed for each focused
  element; with the `!important` removed it names "Got my money back". Tabbed
  rather than `.focus()`, because `:focus-visible` does not match a
  programmatic focus, so the rule never applies and the probe reports the
  element's own shadow — which reads exactly like the defect.
- **A link's hover colour was the shade the palette rejected.** `color.amber`
  was darkened from the handoff's `#B98A00` to `#896600` because the original
  measured 3.00:1 on cream — below AA wherever it was used. The stylesheet
  went on using `#B98A00` for `a:hover`, and the contrast sweep cannot see it:
  that state only exists under a pointer. Fixed, and `tokens.test.ts` now
  refuses any colour the palette does not contain, across the components *and*
  `styles.css` — which cannot import the tokens, which is exactly why it
  drifts. The rule is on the RGB, not the string: a dozen `rgba()` literals
  are one-off opacities of ink, danger and cream, and naming every step would
  be a token per shadow, but a colour nobody chose is refused. It strips
  comments first, so a rule can be explained by naming what it rejected.
- **Nothing used the typeface tokens, and the fallback was three different
  fonts.** `font` was exported from `tokens.ts` and used by no component:
  forty-eight `font-family` literals were spelled out across fourteen files
  instead, in three different stacks for Space Grotesk alone — 38 falling back
  to `monospace`, 9 to `sans-serif`, and the unused token to a third thing.
  That is not cosmetic on this app. The faces are self-hosted precisely so a
  screen renders with no signal, which makes the FALLBACK a state it actually
  ships in — and in it the same face fell back to a monospace in one element
  and a proportional sans in the next, on one screen. Nobody had looked,
  because nothing named it. Three roles now, one stack each, and `figures` is
  a real distinction rather than a synonym: money and day counts want digits
  that hold their column when the webfont is missing, and a heading does not.
  `tokens.test.ts` refuses a typeface named outside the tokens and a stack
  that does not end in a generic family; `npm run layout` sweeps every screen
  with the webfont blocked, which is wider than Space Grotesk and therefore
  the state where a row's chips stop fitting beside its shop name.
- **A fourth onboarding slide would have been unreachable.** The reducer
  finished the flow at `obStep >= 2` — the last index, typed as a literal —
  while `ONBOARDING_STEPS` sat exported from the file that owns the slides and
  used by nothing. Add a slide and it would have been written, rendered, and
  counted in "Step 4 of 4", and the flow would still have ended on the third.
  The count is derived now, and the test walks whatever number of slides there
  are: adding a fourth makes the old literal fail and the derived count pass.
- **Three icons nobody drew.** A clock, a padlock and an Apple logo, exported
  from `Icons.tsx` and referenced nowhere — shipped in the bundle of an app
  that has to work offline on a phone, one of them a trademark nothing had
  asked to render. `icons.test.ts` requires every icon the set exports to be
  drawn somewhere, because an icon set is written ahead of the screens that
  use it and that is where dead code collects.
- **The policy-watch switch switched nothing.** `settings.policyWatch` was a
  stored boolean read by the Settings row that draws it and by nothing else.
  The row said "Policy watch · Every launch · on", turning it off changed the
  word to "Off", and the feed downloaded on every launch regardless. On an app
  whose privacy card promises nothing is uploaded, and whose only outbound
  request this is, that is the worst switch to get wrong — the same defect the
  "Deadline alerts" row had, in the row directly beneath it. The smoke check
  counts the request at the network rather than reading the label.
- **A returned receipt never said when.** `returnedOn` was written on every
  return, persisted, and validated on import — and shown nowhere. "£89.00
  recovered ✓" reads the same whether the refund landed last week or last
  year, and it is the only fact a returned receipt carries that is not already
  on the row. It goes through `fmtDatesTogether` with the other two dates on
  that screen, so the three cannot end up a year apart in the same sentence.
- **Three shops said in prose what the field denied.** Apple, Amazon and ASOS
  each carried a `gotcha` explaining that they count their window from the day
  the parcel arrives and that Kept counted from the order, while `clockStart`
  on those same entries said `'purchase'`. Now that the arrival date is read
  from the paste and askable on the edit form, the app can do what the prose
  said it could not. `clockStart` gained a third value and `windowStartFor` is
  the one rule the add screen, `applyDraft` and the edit preview all ask —
  because those three disagreeing is the failure this file keeps having. Where
  the arrival is unknown it still falls back to the order, which is earlier
  than the truth and therefore cautious, and the detail screen says the date
  is a floor. A shop that counts from the till records the arrival without
  starting its window on it: the statutory clocks run from there and the
  retailer's does not, and conflating those two is the mistake `types.ts`
  warns about at length. `stores.test.ts` now holds the field and the prose
  together in both directions — an entry that says "from delivery" must count
  from delivery, and one that counts from delivery or dispatch must say so,
  because a clock the app runs and the wording never mentions is a deadline
  nobody can check at a counter. Proved four ways, including a vacuity guard
  that fails when the table stops containing an entry of any of the three
  kinds.
- **`clockStart` was declared on all twenty shops and read by nothing.** The
  gotcha the marketing leads with — *"Zara's clock starts at dispatch"* — was
  data on one seeded receipt and nothing else. Add a Zara receipt yourself and
  the app counted its 30 days from the order. That is the safe direction, since
  dispatch is later than the order and the earlier deadline is the cautious
  one, but it is not the right one: it can say "window closed" on a day Zara
  would still take the coat back, which is the failure `legal.ts` calls the one
  this app must not have. Dispatch confirmations state the date, so
  `pickDispatch` reads it under the same three conditions as the delivery date
  — labelled, already happened, not before the order — and takes the
  *earliest* where an arrival takes the latest, because a second dispatch is a
  second parcel and the clock the shop is running started when the first one
  left. Set only for a shop whose entry says it counts from dispatch: an Argos
  receipt carrying Zara's clock would be worse than one carrying none, and the
  smoke check adds both to say so.

  And when the paste does not say — most order confirmations are sent before
  the parcel leaves — the deadline is a floor and is now shown as one: *"Zara
  counts from dispatch, not from your order — and this receipt does not say
  when that was, so the date above is the earliest it can be, never the
  latest."* The same hedge the statutory clocks make about an unknown arrival,
  pointing the other way. Which clock a shop runs is read from the table
  rather than the receipt, deliberately: unlike the window, it is not a term
  that changes under a purchase — a shop either counts from dispatch or it
  does not.

  And then a way to say it, because a screen that tells you what it does not
  know and offers no way to tell it is an instruction to do the impossible.
  The edit form asks for the dispatch date, on a shop that counts from
  dispatch and nowhere else. The date now comes from the DRAFT rather than
  being carried forward from the receipt, which also settles the earlier
  five-day bug at its root: correcting the purchase date past the dispatch
  date is a stated error on the one screen showing both, rather than a silent
  drop; retyping the shop as one that counts from the till discards it
  silently, because there the field is not even shown.
- **"No server" was the loose word in the privacy claim.** Settings and the
  landing page both said "No account, no server, no one reading your
  purchases" — on an app that is served from a server and downloads the
  policy feed from it on every launch, which the Watch tab says out loud two
  taps away. "Nothing uploaded" is accurate and the stronger claim, and it is
  what the onboarding already said; the landing card now also names the one
  call and its direction, which is a better privacy claim than denying that a
  call happens. `e2e`'s third-party check proves the rest: no request leaves
  this origin at all.
- **The celebration congratulated you for something that had not happened.**
  Two unconditional claims on one screen. "Recovered from Currys before the
  window closed" was printed whether or not it had — the button that leads
  there is offered on any active receipt, and a refund won *after* the window,
  by goodwill or the faulty-goods route, is the harder one and the one most
  worth celebrating. And the shareable line read "kept. reminded me before the
  window shut" whether or not kept had said anything at all: a receipt marked
  returned the day it was added, or with alerts switched off, produced a claim
  about the product for the person to send to their friends. The return now
  records `inTime` and `warned` at the moment it happens, and each sentence is
  earned. Same reasoning as the clipboard fix above — a control that reports
  success whatever happened is not reporting anything.
- **The hero misspelled a brand.** Item names are placed mid-sentence — "9
  days left to return your …" — so the first word was lower-cased when it
  looked ordinary, leaving "JBL", "No7", "iPhone" and "kMix" alone because a
  word that is not simply Capitalised is carrying information in its case.
  Read on the screen, the hero said *"9 days left to return your kenwood kMix
  stand mixer"*. "Kenwood" is simply Capitalised and is also a brand, and no
  version of that rule can tell those apart: "Sony headphones", "Nike
  trainers" and "Wool-blend overcoat" are structurally identical. The
  transformation is gone, because the two mistakes are not the same size —
  a capital left standing mid-sentence is at worst inelegant and is the
  person's own text read back to them, while a lower-cased proper noun is
  wrong, on the one word the reader has to recognise. The old test asserted
  `'kenwood kMix stand mixer'`, which is how the defect was pinned rather
  than caught.
- **A notification is not a demonstration.** The sample receipts are labelled
  on the list and cost nothing against the free tier, and this was the last
  place they still behaved as real: grant permission on a fresh install and
  the phone said *"Go now or lose it — Currys · JBL Tune 770NC headphones — 2
  days left. £89.00 back if it goes back"*, on a lock screen, indistinguishable
  from a real alert, about £89 nobody spent. `dueAlerts` skips them. The
  urgency is still demonstrated where it can be seen for what it is — the home
  screen leads with that same receipt and its two days. The smoke check that
  covered this used to assert the sample alert; it now requires silence on a
  fresh install and exactly one alert on a receipt the person added.
- **Fixing a typo took five days off a return window.** The seeded Zara coat
  carries a dispatch date, because Zara counts its 30 days from dispatch
  rather than from the order. Correct "bought on" from the 13th to the 20th
  and `windowStartsOn` stayed at the 15th — a parcel dispatched five days
  before it was ordered, and a deadline still counted from the 15th, so the
  screen said 14 September when the receipt now said 19 September. `applyDraft`
  never set the field at all; the spread carried the stale one straight past
  the preview, which is the same preview-versus-save split that produced the
  two-day disagreement above. One `keptWindowStart` now answers it for both: a
  dispatch date belongs to the shop that dispatched it, and it cannot be
  earlier than the purchase.
- **An expired cooling-off is not always expired, and Scotland is not England.**
  Two things the record supports that the screen was not saying. Regulation 31
  of the 2013 Regulations: where the trader never gave the consumer the
  cancellation information the Regulations require, the period does not simply
  end — supply it late and it runs 14 days from then, never supply it and it
  ends twelve months after it otherwise would have. The app was closing the
  door on a refund the person may still be owed, so the expired case now says
  so, as something to check rather than a conclusion, since whether the shop
  told them is a fact only they have. And the repair line said "for up to six
  years in England and Wales", which gives a Scottish reader no number at all
  on an app sold UK-wide; it names the five-year Scottish period too. Both are
  stated only where they earn the words — the extension on an expired right,
  never on a live one, where it would read as a warning about the wrong thing.
- **The first screen of a new install promised a feature that is not built.**
  Onboarding said "Paste an order email or snap the paper slip" — scanning is
  deferred, the add screen shows it as a visibly disabled SOON button, and the
  landing page says outright that it "lands in a later release". This was the
  one surface promising it. The same screen's second step said "You get pinged
  before either runs out", when alerts are computed on opening kept and a web
  app cannot wake itself, which `notify.ts` and the Settings screen both say.
- **The landing page had no way into the app.** Its call to action was an App
  Store badge with `href="#"` — promising an iOS app that does not exist, and
  pointing at nothing — while the nav button beside it went to the pricing
  section. The page's only mention of `/app/` was the demo iframe's `src`, so
  a visitor who read the whole thing and wanted to use kept had nowhere to
  click. No other check here would notice: nothing overflows, nothing fails
  contrast, and a dead link is a perfectly valid one. Both now open the app,
  which is an installable PWA on the same origin — better than the promise
  they replaced, since there is nothing to download.
- **"Verified" was a process the app does not have, in five places.** The
  worst was the Watch tab's footer: "Policies verified daily by kept · last
  check today 06:00" — nothing verifies daily, nothing records a check time,
  and the hour was invented outright. Beside it, the Add hint said a shop's
  window was "verified", the Edit hint promised a "verified policy", the
  landing page offered "verified windows for 20 major UK retailers", and its
  policy-watch section claimed "verified policy updates" for a feed whose
  missing provenance is written up two sections below as not built. The
  constant behind the count was called `VERIFIED_STORE_COUNT`, which asserted
  it once more. All of it now says what is true and checkable instead: whose
  list it is, and when it is fetched.
- **Three more on the Settings screen, found the same way.** "Retailer
  policies — 20 verified today", where nothing records or could record a
  verification date and the README's own pre-ship task is to check every
  entry; claiming freshness for the data the product rests on, on the screen
  where someone goes to ask about it, is the worst place to be vague. It reads
  "20 shops" now, with a caption saying the list is Kept's own and not yet
  checked against published terms — the same shape as
  the landing page's social-proof flag (since cut), driven by a `TABLE_CHECKED_ON` that is `null`
  until someone does it. "Alerts that arrive while the app is closed need the
  App Store version" implied an App Store version exists; nothing arrives
  while kept is closed, because a web app cannot wake itself, which is what
  `notify.ts` has always said in its own comment. And "Policy watch — Daily"
  was a cadence nothing kept: the feed is fetched once per launch.
- **Two claims in the shipped copy that nothing behind them kept.** The Watch
  tab said "Warranty clocks added automatically" — and nothing sets a
  warranty: not the parser, not the store table, not the add flow. The clock
  itself is real and tracked (that half was fixed early, and `types.ts` still
  carries the note saying so); it was never automatic, and a manufacturer's
  warranty is not knowable from an order email, so the copy is what changed.
  The same card set said "Kept flags if that's you before you buy" about
  ASOS's frequent-returner window, with no purchase-frequency tracking and no
  moment before a purchase to say it in. What Kept actually does is assume the
  shorter window — `stores.ts` has ASOS at 28, not 45 — which is what it says
  now. Both were in three places: the landing page, the bundled seed and
  `public/policy-feed.json`, which is why `test/feed-agreement.test.ts` now
  holds those last two to each other. It caught a drift on its first run: the
  seed's comment claims its ids match the served feed exactly, and the bundle
  was carrying four of the five, so a first launch with no signal showed a
  Watch tab quietly missing one.
- **The free tier is enforced, and counts what you are still tracking.** The
  10-receipt cap is claimed on the pricing page, in the Settings meter and on
  the Add screen, and nothing stopped an eleventh — the upsell was theatre.
  Save now refuses, and says the way out. One judgement worth flagging:
  `quota.ts` counts *active* receipts, not every receipt ever added. Counting
  all of them would consume a slot permanently for a return the person already
  made, so someone using the app exactly as intended — tracking things, and
  getting their money back — would hit the wall in a month and find it
  refusing the one thing it is for. If the business wants the stricter
  reading, `countedAgainstQuota` is the only line that changes.
- **Policy updates arrive, and "re-calculates itself" was the wrong promise.**
  The Watch feed was frozen into the bundle; it is now fetched from the app's
  own origin, validated entry by entry, and merged by a stable id that names
  the *change* rather than its date, so a correction replaces an entry instead
  of appearing twice. The bundled copy stays as the offline fallback under the
  same ids. But the claim beside it — that every deadline re-calculates itself
  — was one the app should not keep: the terms a purchase was made under are
  the terms that govern it, and silently rewriting a receipt's window because
  a shop edited its page could tell someone they have less time than they
  actually do. What it does instead is what the design's own Zara card already
  said: *checks*. Each held receipt is compared against the change and told
  plainly — "deadline unchanged · drop off in store to keep it free", or "new
  purchases get 16 days less; yours keeps the 30 days it was bought under".
  The landing copy was corrected to match.

  The first of those two used to stop at "deadline unchanged, already
  checked". Read on the screen, that is the failure the whole tab is for:
  Zara's change was the postal-returns fee, its window stayed at 30 days, so
  the unchanged branch fired and the holder of a Zara coat was told nothing
  had moved while the sentence that would have saved them £1.95 sat unread in
  the same update. Currys the same — the price-match note is the entire point
  of that entry and its window did not move either. The reassurance still
  leads, because "has my deadline moved" is the question being asked; the
  advice now follows it. Where the window *did* move the note is still
  dropped, deliberately: "your window is the shorter one" is written for a
  reader of the news and is false of a receipt already held, which keeps the
  window it was bought under.
- **The scrolling bar quoted the table from memory.** Five hand-typed lines
  in `placeholder-content.ts` (since cut) — the module whose header said "nothing here is
  measured" — exempted from that warning on the grounds that they "restate
  published retailer policies". That is the reason they did not belong there:
  a restatement is true only while it matches what it restates, and nothing
  held these to `stores.ts`. One was already off. "IKEA: 365 days, still
  unbeaten" singles IKEA out, and Decathlon matches it at 365 in Kept's own
  list. `ticker.ts` computes them now — the longest window whichever shop
  holds it, worded so a tie is still true; ASOS's and Apple's numbers from the
  table; the newest change and its date from the feed; and the Uniqlo gotcha
  with its leading "Uniqlo" stripped, since the bar has already said it.
  `ticker.test.ts` breaks each derivation separately.
- **The shop window quoted the feed from memory.** The landing page's three
  policy-change cards were hand-typed strings beside a `seedUpdates` that
  already carried the same changes and is already held to
  `public/policy-feed.json` entry for entry. They had drifted: the page said
  Zara's "free ONLINE returns ended" where the feed says POSTAL — different
  things, and the difference is whether you can still walk it into a shop for
  nothing. The Zara card also still promised "your deadlines: unchanged,
  already checked", a sentence the app stopped saying when the unchanged case
  started passing on the advice that came with the change. The cards are
  derived now, newest three, with relative dates — the same argument as the
  store windows below, one file further along.
- **…and what they were derived from was samples (APN-84).** The five policy
  changes a fresh install carries had never been checked against a retailer,
  and the served feed published the same five under the note "Verified UK
  retailer policy changes". The receipts beside them said "sample"; these
  said "2d ago". They are samples now in every sense the code can hold: marked
  `demo` like the receipts, labelled on the Watch tab with no date, never
  setting a new purchase's window (`windowInForceFor` had ranked them above
  the table), speaking only to sample receipts (a real Zara coat was told Zara
  had changed its policy), and dropped by `mergeFeed` the moment a real change
  arrives. The served feed is empty until someone checks one. The landing
  cards show the table's small print instead, and the ticker says only what
  the table and the statute say. The list banner and row badges now come from
  `assess` like the Watch tab (`policyAlertFor`), which also ended "1 shops
  changed their returns policies". `test/sample-changes.test.ts`.
- **A warranty is a clock, not a sentence.** The landing page promises
  "warranty clocks added to your receipts automatically", and a warranty was a
  free-text string that could not answer the question that promise implies —
  is the repair still free today? It is now `{ months, note }`, and the detail
  screen shows when cover ends and how much is left, said the way a person
  would say it: "10 years", then "5 months", then "9 days" as the unit starts
  to matter. It runs from the purchase date, not the retailer's dispatch
  clock — a manufacturer's cover starts when the thing was bought, whatever
  the shop counts its own window from. Month arithmetic clamps to the end of
  short months, because the naive `setMonth` turns 31 January into 3 March and
  hands someone two days of cover they do not have. Backups written before the
  change still restore: the old string is kept as the note, with no clock
  invented from prose.
- **Dates carry a year when they need one.** IKEA's 365-day window put "bought
  14 Feb" and "return by 14 Feb" on the same card, twelve months apart.
- **The share sheet works.** The Add screen taught a three-step flow — open
  the order, tap share, pick kept — and nothing was listening. Kept is now a
  PWA share target: an order email shared from a mail app arrives already
  read, on the Add screen, with the shop, total, date and deadline filled in.
  A GET target was chosen over POST so no service worker sits in the path and
  a cold start still works. The payload is stripped from the address bar as
  soon as it is in hand — a reload must not silently re-add the same receipt,
  and an order email has no business sitting in browser history. (That GET
  turned out to send the email to the server before any of this ran; it is a
  POST answered by the service worker now — see "A shared email stays on the
  phone" below.)
- **The palette was darkened to meet WCAG AA.** A sweep over every rendered
  text node found ten failing colour pairings across 43 elements: the
  handoff's amber measured 3.0:1 on cream and 2.7:1 on the secondary surface
  and carries almost every small label in the product; muted body text fell to
  4.14:1; the tagline on the ink card sat at 3.13:1. Amber, muted and the
  on-ink faint tone all moved, and footnotes that were using a tone only
  legible on ink now use one legible on cream. The brand's energy is in the
  yellow *fills*, which are untouched — this is the ink that has to be read.
  The one exemption is the one WCAG itself grants: the wordmark's yellow full
  stop is a logotype (SC 1.4.3), and it claims that in the DOM via
  `data-logotype` rather than through an allowlist in the checker that would
  rot. Guarded twice — `npm test` holds the tokens to their ratios in a
  millisecond, `npm run contrast` proves the real screens still match.
- **A backup can come back.** "Export a backup" was a dead end. On a product
  with no account that file is the *only* way anything reaches a new phone, so
  restore reads it back — validating every row, dropping and counting what it
  cannot understand, and merging by id so a receipt added since the backup was
  taken is never silently discarded.

## How it is verified

Five suites, each asking a question the others cannot. Three of them found
real defects the day they were written, which is the argument for having
them at all.

### Accessibility is checked, not claimed

Three passes, because they catch different things:

- `npm test` holds the palette's tokens to their WCAG ratios in a millisecond.
- `npm run contrast` re-measures what is actually rendered, compositing
  through translucent layers, catching a component that reached for the wrong
  token.
- `npm run a11y` also asks where focus goes when the screen changes, which
  axe cannot: nothing about the markup is wrong. Every screen here is a swap
  inside one page, so the control that was clicked — a row, Edit, Skip —
  unmounts as the new screen arrives and the browser has nowhere to put focus
  but the document. Three of four transitions lost it. A keyboard user's next
  Tab then restarts at the top of the document rather than continuing where
  they just arrived, and a screen reader announces nothing at all.

  The rule is not "always move focus to the heading". That would take focus
  off the tab bar, which sits after `</main>`, and make the app's primary
  navigation reachable only by tabbing through a whole screen. Focus is
  *restored* where it was lost and left alone where it was not; a change that
  did not move focus is announced instead, in the same words the focus move
  would have read out. Both halves fail independently when removed.
- `npm run a11y` also asks the one motion question axe does not. The
  stylesheet has honoured `prefers-reduced-motion` since it was written — for
  the three animation *classes* it names. Five of this app's transitions are
  declared inline on the element, an inline style beats any stylesheet rule
  that is not `!important`, and one of them is the swipe row's
  `transform .25s`: with the setting on, the decorative marquee stopped and
  the motion that moves a whole row under someone's finger did not. Measured
  on the real screens, not read off the stylesheet — ten elements were still
  moving. The blanket rule that fixes it sits inside the media query and has
  zero specificity, so the two class rules still win where they apply and the
  ticker stays stopped outright rather than running once; the sweep checks
  that too, and checks that each screen rendered something before reporting a
  clean pass over it.
- `npm run a11y` runs axe-core over every screen for the questions contrast
  cannot ask — is every control named, is the heading order sane, are there
  landmarks, does anything rely on colour alone.

Both sweeps also open the *states* nothing navigates to — the unreadable-paste
error, a returned receipt's detail, the delete-undo offer, and the standing
warning shown when the device will not save. States are where audit coverage
quietly stops: a sweep that only walks screens reports a clean pass on
everything it never rendered. Each was confirmed reachable by making its text
unreadable and watching the sweep name that exact state before restoring it.

That last one found four real faults on its first run: the onboarding step
dots carried an `aria-label` on a bare `<div>`, which is prohibited and simply
discarded; there was no `<main>` on any screen, so all content sat outside
every landmark a screen reader navigates between; and Home and Celebrate had
no level-one heading at all. All fixed. axe-core is a devDependency injected
at audit time — the app never imports it and it never reaches a bundle.

### Which tab you are on

The active tab was a pale yellow fill and nothing else. `yellowLight` against
the bar's near-cream measures **1.28:1**, where WCAG 2.1 SC 1.4.11 asks 3:1 of
a state indicator — so the one thing telling you where you are in the app,
in the app's only navigation, had under half the contrast required of it.
Nothing here could have said so: axe does not check non-text contrast, and the
contrast sweep measures TEXT against its background, which on that tab is fine.

It failed worse in a state nothing had rendered. Windows high contrast replaces
backgrounds with the user's own palette and leaves borders alone, so the fill
stopped existing altogether and all four tabs became identical. The Watch tab's
alert dot — the only sign that a policy change touches a receipt you hold —
went with it.

Both are carried by something forced colours cannot erase now: an ink border on
the active tab (17.6:1) and a border on the dot, with the fill kept, because two
signals is the point. The first attempt gave the inactive tabs a TRANSPARENT
border so the geometry would not shift, which is the trap this now guards — a
transparent border is forced like any other, so all four came back outlined and
the state was *less* visible than before it was fixed. The 1.5px is paid back in
padding instead. `npm run a11y` renders the app with `forcedColors: 'active'`
and requires exactly the current tab to be outlined; both mutations, no border
and a transparent one, were confirmed to fail it by name.

Then the same bar failed a second way, in a state nothing had rendered either.
A browser's **minimum font size** is a floor, not a preference: it raises every
px size below it, and the smallest type in this app is the 10px on these
labels. At 20px the bar wants 333px, and it is centred with
`translateX(-50%)`, so on a 320px screen it hung off **both** edges — the R of
"Receipts" cut away at one end and "Settings" at the other. Nothing could see
it. The shell is `overflow: hidden`, so the document reported no sideways
scroll at all; no row overflowed, no text failed contrast, and the layout sweep
passed the whole time.

The bar is capped to the viewport now, which makes the shrink land on the
labels instead — and at the bar's ordinary padding it landed hard enough to
leave "Rec…", "W…" and "Set…", three tabs identifiable only by their icons.
Tightening the padding on a narrow screen buys about 20px a tab back. Measured
at 320px with the text at 20px: 87, 87 and 88 per cent of the three words with
it, and 61, 60 and 60 without.

`npm run layout` runs a second browser launched with the setting applied. Its
threshold is three quarters, which is *between* those two measurements rather
than picked from one side, and all three mutations fail it by name: the cap
removed ("the bar is 333px wide and runs from -7 to 327 on a 320px screen"),
the padding removed ("'Settings' shows 60% of its word"), and the setting
itself removed ("the biggest tab label computed to 10px, so the bar was
measured at its ordinary size"). 20 rather than 18 is deliberate: at 18 the bar
is 310px and still fits, so a sweep there would pass with the cap deleted and
pin nothing.

### The filter said nothing

Above six receipts the list gets a search box, and typing in it rewrites the
list under the cursor — nine rows become one. A sighted person watches that
happen. A screen-reader user heard the keystroke and nothing else: no count,
and on a query that matched nothing, not even the "Nothing matches …" the
screen was showing. WCAG 2.1 SC 4.1.3 asks that the result of an action like
this be conveyed without moving focus, and axe cannot tell that a live region
is *missing* — only that a present one is malformed.

A polite region beside the box says it now, after the typing pauses rather
than on every keystroke, since a region rewritten ten times in two seconds is
ten interruptions of the typing it is reporting on. The empty case repeats the
words already on the screen rather than inventing its own, so the two are one
message reaching two people. The sentence itself lives in `src/lib/search.ts`
with the rest of searching, where its boundaries — nothing typed, one match,
many, whitespace around the query — are unit tests rather than a screen.

`npm run a11y` reads whatever live regions the page has, not a selector for
the one this added, because the question is whether *anything* says it. Four
mutations fail it by name: the region deleted, the empty case silenced, the
filter no longer filtering ("the list did not narrow (9 rows before, 9 after),
so nothing was there to announce"), and the box never appearing at all ("was
not on the page, so nothing about searching was audited").

### Narrow screens and untidy data

Everything else here is driven at 402px with the seeded demo receipts — the
width the design was drawn at, and the content it was drawn with. Real phones
go down to 320px, and a real receipt can have a long shop name, a long item
name and an amount in the thousands, because the edit form accepts whatever
someone types. It also asks whether every button is the thing you actually hit when you tap
it. The handoff shipped a Celebrate screen whose "Back to receipts" sat
underneath the floating tab bar — fully visible, completely unclickable, and
invisible to every other check here, because nothing overflows and nothing
fails contrast when a control is merely covered. That was found by eye; this
is the mechanical form of it.

Getting it to mean anything took three goes, all the same mistake. It passed
against the reintroduced defect because none of these screens overflows at the
sweep's own viewport height, so it never put a button near the bar — so it now
shortens the viewport to 560px first, which is a phone with the keyboard up
and the state where a floating bar and the last button in a scroller actually
meet. The vacuity guard that catches that was then satisfied by the Watch
feed's inner region, which always has more content than it shows, so it
measures the screen's own container instead. And the guard was written below
the success path's `process.exit`, where it could never run at all.

`npm run layout` sweeps both widths across every screen, with
adversarial content and with the empty and all-returned states that never
appear in the seed data, and fails on any sideways scroll.

Its first run found the landing page scrolling 48px sideways on a 320px
phone: `minmax(340px, 1fr)` sets a *hard* floor, so the hero's track was wider
than the content box it sat in. Every grid there now uses
`minmax(min(Npx, 100%), 1fr)`, which lets the floor collapse to the space that
exists. It also turned up a receipt row whose untruncated shop name wrapped to
five lines while the item beneath it was still being clipped to one.

### Who reads this?

The question that has found more here than any other, asked by hand every
time. `npm test` asks it mechanically now, for the part of it that can be:
`test/reachable.test.ts` walks the real source with the TypeScript parser and
requires every export to be mentioned somewhere that is not its own
declaration.

The parser rather than a regex, because `export const a = 1, b = 2` and
`export { x as y }` are the forms a regex gets wrong, and a sweep that quietly
misses a form reports success for a question it never asked. All four shapes
were confirmed to fail it — a dead const, a dead function, a dead type, and the
aliased re-export — along with both of its own vacuity guards: a file list that
came back empty, and a namespace import, which would let a dead export hide
behind `import * as`.

The first draft of it asked for every export to be *imported*, and reported
thirty-six things when none was wrong: a type naming the return of an exported
function must itself be exported or a caller cannot write the type down, and a
helper used inside its own module and exported for a test is a shape this
codebase uses on purpose. A check that names thirty-six innocents gets an
exemption list and then gets ignored. The rule it settled on — nothing anywhere
reads it, not even its own file — has no honest exceptions, which is why it
carries none.

And it is worth exactly what it checks. It sees exports. It does not see a dead
*field* (`clockStart` sat on twenty shops unread and is a property), a switch
consulted only by the row that draws it (`settings.policyWatch`), or a constant
duplicated rather than imported (`ONBOARDING_STEPS`). Those still need the
question asked by hand, and the test says so where someone would otherwise
assume otherwise.

### And who reads this *field*?

The sweep above says at its top that it cannot ask the question of a field.
`test/fields-read.test.ts` asks it there, which is where two of the three worst
versions of this defect actually lived.

The trick is that a dead field does not look dead. `clockStart` was written by
hand on all twenty entries of the store table — three of them with prose beside
it explaining the limitation it was there to remove — and read by nothing, so
every Zara receipt anyone added counted its 30 days from the order rather than
from dispatch, which can say "window closed" on a day Zara would still take the
coat back. Grep for the name and you find twenty hits. So the parser
distinguishes: a key in an object literal or the left of an assignment is a
write; a property access or a destructuring is a read. Only reads count.

`returnedOn` needed one distinction further, and slipped through the first
version of this file. Its reads were real — `backup.ts` reads it to copy it
into an export and back out of one — but copying a value through a serialiser
is not looking at it, and a field written, saved, restored and never consulted
by anything that decides or displays is as dead as one with no reads at all. So
the persistence layer is counted separately and a field only it reads is
reported in its own words: *"saved and restored, and nothing decides or
displays anything with it"*.

Neither list has an entry today, and both were confirmed to fill by putting the
original defects back — `clockStart` unread, and `returnedOn` read only by the
saving of it. Three vacuity guards go with them: the models have to have been
found (this one fired immediately, on a model named `StorePolicy` rather than
`Store`), the read/write distinction is checked against source written in the
test rather than trusted, and the pattern naming the persistence layer has to
still match two files — rename `backup.ts` and every field it copies would
quietly start counting as used.

### It does not contradict itself

Unit tests check each calculation. Smoke checks each flow. Neither catches the
failure where two surfaces are each internally consistent and say different
things about the same fact — which is how the edit screen came to preview a
deadline two days from the one on the receipt it was editing. Both halves were
"correct"; they counted from different dates.

`npm run agreement` asks one question repeatedly: a fact that appears twice has
to match. Days left, across the hero, the row's chip, the countdown ring and
the alert that was sent. The deadline date, across the hero, the receipt and
its edit form. Money still returnable and money kept back, against the sum of
the rows. The free-tier meter, against the list it is counting.

It crosses into the landing page too, which for a long time it did not. The
three prices were literals in four places across both entry points, and the
free tier's size was written out as a bare "10" twice in the marketing copy
beside a `FREE_TIER_LIMIT` the app actually enforced: six statements of three
facts, nothing holding any of them together, and half of them on a page this
suite had never opened. A price that says one thing where someone bought and
another inside the product is not a cosmetic drift. `lib/pricing.ts` is the
one source now, and the suite reads both surfaces and requires them to match.

It also holds the two entry points to one tagline. That line was three
literals — the landing hero, the landing footer, the line under Settings —
and the words in it, "WORK HARD · PLAY HARD", were the only thing on the page
saying nothing about returns, money or privacy, in the most prominent
typographic slot the hero has. `lib/brand.ts` owns it now, the sweep reads the
export out of the source rather than pinning the wording (a fourth copy would
be the same bug again), and compares by containment, since Settings sets it
mid-sentence and the hero sets it in caps alone.

Four things about it are deliberate. It reads named elements rather than
regexing `textContent`: the first version did the latter and reported three
disagreements that were all its own, because "£89.00" followed by "2 days"
reads as "89.002 days" and a greedy `\d+` takes `002`. And the edit-form check
runs against the *dispatch-clocked* receipt, because on any other one the two
ways of computing the date agree by coincidence — aimed at the first row, it
would have missed the very bug it was written for. And the landing-page scrape
is scoped to the `#pricing` section rather than the whole page: reading every
£ amount in `document.innerText` picked up the £1.95 Zara postal fee quoted in
the policy-watch card, which is the same self-inflicted disagreement again. A
selector that matched nothing would let both halves "agree" over empty
strings, so the suite also requires that it found a pricing section and the
one price in each place.

### The same date, twice, a year apart

Read as source, `fmtDateNear` is right: carry the year only when the date is
not in this one. Read as a screen, the IKEA receipt said

    RETURN BY
    15 Feb 2027
    195 of 365 days used · bought 15 Feb

— the same day and month twice, six lines apart, on the screen whose whole job
is dates. The year on one and not the other is what invites reading them as the
same day, and it is not a quirk of the seed: a 365-day window always lands the
deadline on the purchase's day and month, so every receipt from a shop with a
year-long return window read this way.

The fix is `fmtDatesTogether`, which decides for a *group*: if any date in it
falls outside the current year, all of them carry theirs. `dates.test.ts` pins
the rule, and the smoke suite opens the IKEA receipt and requires the two dates
the detail screen prints together to differ and to agree about the year. Both
were proved by putting `fmtDateNear` back and watching each name the defect.

### A price you tap is not a price you paid

Tapping a price in Settings dispatched `plan: 'pro'` on the spot. No card box,
no confirmation, no word either way — press the price and the paywall
simply vanishes. The only reading available to someone doing that is that they
have just been charged it. Payments are not built (see *Not built yet*),
so nothing was, and an app that displays a price, takes a tap, and then behaves
as though money changed hands is making a claim about somebody's bank account.

A tap now opens a sheet that leads with the thing that costs money to get
wrong — nothing charged, no card taken, nothing to cancel — names the price
that was pressed, and then offers the unlock, which is real and free. Unlocking
used to remove the plan block and put nothing in its place, so the app went
quiet about it; where the prices were there is now a standing "Unlocked ·
nothing was charged", because someone returning a week later has no other way
to tell whether they are being billed.

Three sweeps grew a case for it, since a modal is reachable only by tapping and
so was invisible to all of them: smoke checks that a tap leaves the plan alone
and that the sheet says so, that "Not now" unlocks nothing, and that the
disclosure survives the unlock; a11y audits the dialog (proved by removing its
accessible name and watching axe name it); contrast sweeps its surface. The
layout sweep needed a change of its own — its covered-button check counted the
scrim over the tab bar as a defect, which is what a modal is *for*, so it now
narrows to the open dialog's own buttons and still fails when those are
covered.

### Quids In Plus on iPhone

The iPhone app sells unlimited receipts through In-App Purchase. Guideline
3.1.1 allows nothing else, and until StoreKit the iOS build sold nothing at all
(APN-18). Since PR #198 it is three auto-renewable subscriptions in one group:
Plus yearly (`kept.plus.yearly`, £29.99), Plus monthly (`kept.plus.monthly`,
£4.99) and Family (`kept.family.yearly`, £49.99, Family Sharing on). The old
one-off unlock, `kept.unlimited`, is no longer sold, but owning it still
counts. `packages/purchases` is
the native half, in StoreKit 2. It only asks StoreKit and reports what it was
told; every decision is in `lib/app-store.ts`, because the native half cannot
run here and an untested branch on this path costs someone money.

**Only a verified transaction unlocks.** StoreKit 2 checks the App Store's
signature on the phone. An answer that fails the check unlocks nothing and is
left unfinished, so StoreKit offers it again. There is no server to keep, and
nothing a proxy rewrites can unlock the app.

**Nothing relocks on silence.** A new phone reports "no purchase" until its
records arrive. Relocking on that would lock a paying customer out of their
own library, so only an explicit answer puts the cap back: a revocation (a
refund, or a family member no longer sharing) or a verified subscription whose
period ended unrenewed. Being wrong in that direction costs one month of
Plus. A transaction that arrives outside a purchase call, such as an
Ask to Buy approval, a purchase on another phone or a refund, comes through
StoreKit's `Transaction.updates`. The plugin listens from launch and the plan
follows, with a sentence saying why it moved.

**No wall without a door, and no way round it either.** The cap stands only
where the App Store sells Plus. But "offline lifts the cap" would make
airplane mode the way to unlimited, so the price the App Store last quoted is
remembered and the cap stands on it. On a first launch offline, before the App
Store has ever answered, there is no cap. Where Screen Time switches purchases
off, the button is replaced by where to switch them back on.

**The App Store's price, not ours.** Each plan's button shows StoreKit's
`displayPrice` for the person's storefront ("£29.99", "29,99 €"). A hard-coded
"£29.99" would be wrong in every other country, and could disagree with the
sheet Apple shows next. Beside the buttons are the renewal terms, Terms of use
and Privacy (Guideline 3.1.2), and a subscriber is shown where to cancel.

**Every ending has words, and none of them guesses about money.** A cancelled
sheet says nothing. A failure says "nothing was charged" only where that is
certain, which is when the App Store had nothing to sell. A dropped connection
mid-purchase can still end in a charge, so it says what happens if it did: the
App Store finishes the transaction and the app unlocks by itself. Restore
purchase sits directly under the buttons, which App Review expects for a
subscription.

`test/app-store.test.ts` pins each of those decisions. It also reads the Swift
and the TypeScript and checks they agree on every name that crosses the bridge:
methods, the event, outcomes, states and reasons. A rename on one side would
otherwise pass every test and fail on the first real purchase. `npm run ios`
walks it all on the bundle that ships, with StoreKit emulated in the bridge:
- buying at the cap, then saving the receipt that was waiting;
- another storefront's price;
- a cancelled sheet;
- an unverified purchase;
- a dropped connection;
- Screen Time;
- Ask to Buy, approved later;
- both kinds of restore;
- a refund while open, and one found at launch;
- a lapsed subscription while open, and one found at launch;
- each plan's button buying its own product;
- a slow record on a new phone;
- offline with a remembered price, and offline on a first launch;
- nothing on sale.
`ios/App/Kept.storekit` lets the same flows run in the Simulator without App
Store Connect (`store/SUBMISSION.md`, section 4b).

**A rating is asked for once the app has earned one.** The same plugin asks
iOS for Apple's own rating prompt (`requestReview`), as the person leaves the
celebration of their second real refund or a later one: never over the
celebration, never about a sample, never in the landing page's demo, and at
most once per app version with 120 days between asks
(`lib/review-prompt.ts`). Apple shows the dialog at most three times a year
and may show nothing; the app neither knows nor cares, and nothing is sent
anywhere. There is no web version of it. `npm run ios` refunds three
receipts in a row and counts exactly one ask, after the second.

### The date it was already holding

The Add screen asks for the day the parcel landed — both statutory clocks run
from delivery, and without it a receipt can only promise "at least until".
The order email pasted into the box two fields above it says *Delivered 27
August 2026*. The screen was asking someone to read that back out by hand.

`pickArrival` reads it, under conditions strict enough that a wrong answer is
harder to produce than no answer: the date must be introduced by a delivery
word, must already have happened, must not be an estimate ("Estimated delivery
12 August", read a fortnight late, is not a day anything landed), and must not
precede the purchase — the app refuses that pair when it is typed by hand and
must not put it there itself. Where an email names two deliveries the later
wins, because that is the redelivery whose clock is running. It stays a field
the person can clear or correct: pre-filled, not decided.

Every one of those conditions is a separate test, and each was checked by
deleting the condition and watching exactly one of them fail. The smoke check
follows it to disk rather than stopping at the field, since a pre-fill that
never reaches the saved receipt is decoration.

### An example is not a suggestion

The item box offered "Wool-blend overcoat" — which is the seeded Zara receipt,
three taps away on the same install. Greyed text in a form the app has just
filled in for you reads as something the app filled in, and on a fresh install
the person is looking at a placeholder and a receipt with the same name.
`placeholders.test.ts` walks the screens for `placeholder="…"` and refuses any
that borrows the wording of a receipt the seed creates — with a count check
first, because a sweep over an empty file list passes silently.

### Paying for the showroom

A fresh install arrives with five receipts so the first launch is a working
app rather than an empty list. They counted against the free tier. Settings
opened at "5 of 10 free receipts" before the person had done anything, and
the wall — with three prices on it — arrived after five receipts of their own.
Half the allowance went on data they never entered.

`demo: true` on the seeded rows, excluded from `countedAgainstQuota`, and
carried through an exported backup so a restore does not quietly start
charging for the sample set the file was holding (strictly `=== true`, so a
stray value is not a free receipt). Each half was proved by breaking it
separately: the flag ignored in the quota, dropped in the backup, widened to
any truthy value, and absent from the seed — four mutations, four different
failures.

That fix needed a visible half. "0 of 10 free receipts" beside five receipts
reads as a bug unless the receipts say what they are, so the rows carry a
`sample ·` marker — which also gives the agreement suite something to read
them by. Its meter check now adds two real receipts first, because a fresh
install is entirely sample rows and "0 versus 0" passes whatever the meter
renders.

### A name squeezed to nothing

The marker started as a chip beside the store name, and on a row that also
carries POLICY CHANGED the store rendered as "Cu…" and "Z…" — two characters
of the one word that says whose return it is. Every sweep stayed green: a
squeezed name neither overflows the page nor covers a button.

So `npm run layout` now measures it, and the first thing it found was not the
new chip but the old one — at 320px, POLICY CHANGED alone left "Zara" 4px of
the 32 it needs. The name keeps a 64px floor and the chip drops to its own
line when the two will not fit. The marker moved to the item line, and then
to the *front* of it, because that line truncates from the tail and at 320px
every row had been reading "Kenwood kMix stan…" with the marker gone on
exactly the phone with the least room to explain itself.

The check carries the same vacuity guard as its neighbours — remove the
`data-name` attribute it reads and it reports that it measured nothing,
rather than reporting a pass.

### The correction that stopped at one surface

The onboarding used to say "you get pinged before either runs out". It was
fixed, and the reasoning written down: a web app cannot wake itself,
Notification Triggers never shipped, Periodic Background Sync is one engine's
and at its discretion, so alerts are computed when kept is opened or brought
back to the foreground — and `notify.ts` and the Settings screen both say so.

The landing page went on making the claim word for word. Its hero said "pings
you before either clock runs out" and its features grid offered "a heads-up
when something must go back this week" — on the page someone reads *before*
installing, which is the one place the promise is load bearing. The fix had
been applied where it was noticed, not where it was true.

Both now name the trigger, and `alert-claims.test.ts` states the rule for
every screen and both entry points: copy may say the app tells you something,
as long as it says when. It reads the files rather than a list of known
strings, skips comment lines (they quote the banned copy to explain it), and
fails if it cannot read what it means to read.

Which then found the same correction stopping one layer short twice more.
Both `<meta name="description">` lines still said "pings you before either
clock runs out" — the copy a search result and a link preview show, read by
more people than either page. And the manifest, which is what an install
prompt shows, said *"get pinged before either clock runs out"*: the same
promise in the passive, which the active pattern walked straight past. The
guard reads all four files now and both voices, and each was proved by
putting its old sentence back.

The lesson is the one worth keeping: a correction gets applied where it was
noticed rather than where it is true. When a claim changes, grep for it —
every screen, both entry points' HTML, the manifest, and this file.

### A deploy reaches the app, and the app works without one

Two promises pull against each other. "Verified policy updates the day they
change" needs the network to win; "check a deadline on the train, with no
signal" needs the cache to. The service worker is where they meet, and where
either can stop being true without anything appearing on screen — a frozen feed
looks exactly like a quiet week.

Both had stopped being true, in different ways.

A service worker is consulted BEFORE the HTTP cache, so the app's
`fetch(FEED_URL, { cache: 'no-cache' })` was not the defence it read as, and the
worker's cache-first rule — written for hashed bundles, which really are
immutable per URL — swallowed the one file whose entire purpose is to change. An
installed app saw the feed that shipped on the day its worker installed and
never another. The Watch tab, and the product's central claim, quietly dead.

And the offline half was guarded by two checks that could not fail for the
reason they named. `setOffline` governs the PAGE's network; a service worker's
own fetches go on reaching the live server regardless. Measured after the fact:
both passed against a worker that intercepted every request and cached
**nothing at all** — an app that dies the instant it is really on a train. They
proved a worker was installed and read as proof of the app's headline feature.

So `npm run freshness` starts its own preview server on its own port, and then
stops it. That is the only way to cut a worker's network, and a script cannot
stop a server it did not start. With the server genuinely gone, the app has to
launch, render the library in its self-hosted typeface, navigate to a receipt,
and serve the feed from the copy it kept. Each check was confirmed to
discriminate by putting the defect back: cache-first for the feed, network-only
with no fallback, a network-only navigation, and the never-caching worker that
the old checks had passed.

And once more, a layer below that. The sweep stops the server by killing its
process group — and it started that server through `npx`. npm exec puts each
child in a NEW process group: measured, the `npm exec` at pgid 22995, the `sh`
it ran at 23011, and the node actually holding the port at 23012. The
negative-pid kill reached npm and nothing else. The offline half was putting
its questions to a machine that was still online, and every one of them passed.

What said so was the one check written to say so — `the server really is
unreachable` — which exists because nothing else can tell an app that works
offline apart from an app that was never offline. The server is now node
running vite's own entry, so the pid is the process holding the port, and the
stop does not return until the port has stopped answering. When it has not, the
three offline results are recorded as *not asked* rather than passed, because
that is what they are.

### The window in force when it was bought

The Watch tab tells the holder of a Currys receipt, in the app's own derived
sentence: *"new purchases get 16 days less; yours keeps the 30 days it was
bought under."* Add a new Currys receipt on the screen next door and the app
gave it the bundled table's 30 days — a deadline sixteen days later than the
shop will honour, on a receipt added minutes after the app said so, in the
overstating direction that is the one failure this app must not have.

`newWindowDays` was read for exactly one thing: comparing an existing
receipt's deadline. Carrying a change the bundled table does not know about yet
is the *whole purpose* of the feed, and nothing was doing anything with it.
Found by asking who reads a field — the same question the two sweeps above
now ask mechanically, and one they cannot answer, because this field was read;
it was read for the wrong half of its job.

`windowInForceFor` answers it properly, and dated rather than merely latest: a
change made *after* a purchase does not govern it, which is the same rule that
sentence states, applied to the purchase instead of to the reader. On two
changes sharing a date the shorter wins — arbitrary as arithmetic, not as
judgement, since the tie goes to the answer that cannot tell someone they have
longer than they do.

The first version of the end-to-end check dated its update in January and
failed, because the seeded feed already carries a Currys change from July and
the app correctly preferred it. That was the rule working, not failing; the
test data was wrong.

And it made a sentence newly checkable, which is the fourth pattern in this
file doing what it always does. `policyFor`'s fallback — *"as entered, not
verified. Check the receipt"* — was written when a window differing from the
table could only have been typed by a person. Said of a number the app took
from its own policy watch it is simply untrue, and it hides where the figure
came from on the screen whose job is explaining the deadline. There are three
provenances now and the receipt says which.

**Worth knowing before this ships**: this hands the feed the power to move a
computed deadline, where before it could only move words on a screen. That is
the point of the feature and also a wider blast radius. `mergeFeed` already
refuses a window that is not a positive integer; signing the feed is on the
list below for a reason.

### The third statement on the same card

The hero card had been corrected twice for saying two things at once. On a
library with a backlog the most urgent active receipt is an *expired* one —
`bucket` keeps it at the top deliberately, because the money may still be
recoverable and demoting it would hide the row a person most needs to see — and
the card's label and its sentence had both been made to say so.

Its footer was still summing every active receipt. So the card that reads
**WINDOW ALREADY CLOSED**, above a line saying the shop's window shut, ended
with "£412.96 still returnable" — a total that included the £193.25 attached to
that very window. A person reads that as money they can go and get.

`stillReturnablePence` counts the open windows only, and lives in
`receipts.ts` beside `bucket` so the judgement has one home and can be tested
at its edges: the last day of a window counts (`daysLeft === 0` is inside it),
a returned receipt does not, an expired one does not. What is left to try on a
closed window is still said, per receipt, in the section below — in the
language of rights rather than of refunds, which is the honest register for it.

The unit tests pin the rule; `npm run smoke` pins the wiring, since a screen
can always go back to summing the wrong list. It reads the rendered figure and
compares it against the two sums the page itself holds, so the check does not
carry a number that would go stale with the seed — and it requires the expired
receipt to be worth something, because if it were worth nothing the two totals
would be equal and the comparison would pass over a difference that was never
there. Both mutations fail it.

### Three states the layout sweep never rendered

`npm run layout` sweeps five state dimensions: the seeded library, long
content, no receipts, all returned, and the webfont blocked. Three of them had
never rendered their own data.

`seedAdversarial` and `wipeTo` return a **string** of a function expression,
and the call site was `page.evaluate(thatString)`. Playwright evaluates a
string as an *expression*: `() => { … }` evaluates to a function, which is then
thrown away. **The seed never ran.** Not intermittently — never. So "long
content", "no receipts" and "all returned" each swept the same five demo
receipts under a different label, and passed. Every check inside them was real;
the *state* was not, which is the version of this that is hardest to see,
because nothing about the output looks wrong.

Found by accident, and worth saying how: a new check had a mutation that should
have failed it and did not. Chasing that — rather than adjusting the check —
led to the seeding.

The first explanation for it was wrong, which is worth recording too. It looked
like a race with the app's own persistence, and that story fitted the evidence
right up until the evidence was taken properly: passing the same body as a
**function** runs, passing it as a **string** does not, and passing the string
with `()` after it does. The nearby `SEED_MORE` in `a11y.mjs` and
`contrast.mjs` is a real function and survives five runs out of five, so those
sweeps were never affected — checked rather than assumed. The parentheses are
the whole fix.

**And the guard for it was itself the same mistake, first time round.** It had
the seed record what it wrote and compared that against the state after boot —
which, with the seed removed, recorded the state that was already there and
agreed with itself about the wrong library. A guard derived from the thing it
guards is not a guard. What replaced it states each dimension's expectation in
the words of what the dimension is *for* — one receipt with a very long shop
name; no receipts at all; every receipt returned — so nothing the seeding does
can satisfy one by accident. Putting the race back now names all six seeded
passes and prints the demo library it found instead.

### A block of text narrower than its own longest word

What turned the above up. Big text and long words are two pressures and this
defect lived only in the combination: at 320px with a browser minimum font size
of 20px, the detail screen's item name rendered **one word per line**, eleven
lines of it. No sideways scroll, nothing past an edge, nothing clipped — every
existing check passed.

A price is one unbreakable token, so the min-content width of
`£1,299,999.99` is the whole string, and the name column beside it carries
`minWidth: 0` — which is exactly what permits a flex child to be squeezed
narrower than its own longest word. Wrapping the row is the whole fix: where
both fit they sit side by side as before, and where they do not the price drops
below instead of taking the room out of the name.

The rule is stated directly rather than by proxy — a block of text may wrap as
much as it likes, but may not be narrower than the longest word it has to
render — and it is measured against the real font, by rendering each word in a
hidden span with the element's computed type. Reintroducing the crush names it
with the numbers: *"has 57px to render 'Bournemouth', which needs 140px"*.

That check then had a fault of its own, found by pointing it at the landing
page, which had never been rendered with the text turned up at all. It compared
`clientWidth` against the word width, and `clientWidth` is **0** on a
non-replaced inline element — always, whatever the text says. Nothing had fired
only because the one screen it walked happens to have no inline element with
two words in it; the app has five under `main` elsewhere, and the landing page
has *"donating money"* and *"how it works"*. The first extension of that check
to any other screen would have produced a handful of confident nonsense, and
the natural response to that is to weaken the check.

An inline run's widest line box is the number that means what `clientWidth`
means for a block: how much room the text was actually given. Both halves are
pinned — remove the inline handling and the landing page's own spans are
reported as squeezed to nothing; remove the wrap on the detail card and the
real crush is named with its numbers.

### Seven boundaries nothing was holding

Mutation testing had been done here one fix at a time — reintroduce the defect,
watch the named check fail. That answers "does this guard work". It does not
answer "what else could change without anything noticing", so the operators in
the modules that decide money and time were flipped one at a time, mechanically,
and the suite run against each: `>=` for `>`, `<` for `<=`, `Math.max` for
`Math.min`, `.every` for `.some`. Anything that survived is either an
equivalent mutant or a boundary no test was holding.

Seven were the second kind, and all seven are the same shape — an edge case
that is ordinary in life and absent from the fixtures:

| flipped | what it would have done |
|---|---|
| `daysLeft <= urgentDays` → `<` | a receipt exactly a week out drops from the amber "soon" chip to the grey one — on the boundary the week-ahead alert is named after |
| `d > 31` → `>=` | **the thirty-first of any month stops parsing** — one purchase date in thirty-one |
| `daysBetween(today, hit.date) <= 0` → `<` | a purchase made *today* is no longer read from the email; the app falls back to today anyway, so only `dateFound` tells you it guessed |
| `d.daysLeft < 0` → `<=` | the policy-change line says "window closed" on the **last day** of a window |
| `.some` → `.every` on `affectsStores` | a policy change naming two shops at once applies to neither |
| arrival `< 0` → `<=` | a parcel that arrived the day it was ordered is refused as "before you ordered it" — which is click-and-collect |
| dispatch `< 0` → `<=` | same, for an order dispatched the afternoon it was placed |

The `.some`/`.every` one is in code written earlier the same day, and the tests
written with it could not have caught it: every one used an update naming a
single shop, where "some match" and "all match" are the same sentence.

Each new test was confirmed to kill its own mutant. One did not at first — the
purchase-made-today case — and the reason is worth keeping: when the parser
finds no date it uses today, so a receipt bought today gets the right date
either way. The difference is whether the app *read* it or *guessed* it, which
is `dateFound`, and which the screen tells the person. Asserting the date was
asserting the thing that could not change; asserting the flag is asserting the
thing that could.

Survivors that were left alone are equivalent mutants: `hit.date > best` versus
`>=` when reducing to a maximum picks the same date, and `next < windowDays`
versus `<=` sits below a branch that has already returned on equality.

A second pass swapped `&&` for `||` and `+ 1` for `- 1` across the same
modules, and turned up three more:

**The sentence that is left when everything else has run out.** `${shopStillOpen
|| ' You keep the rights above for anything that turns out to be faulty.'}` —
`shopStillOpen` is a *string*, so the `||` is choosing between two sentences:
the shop's own window is still open, or the faulty-goods route is what remains.
Flipping it to `&&` swaps them, and the case it empties is the one that needs
words most: the cooling-off has run out *and* the shop has shut. A person who
has just been told two clocks have expired is one sentence away from believing
there is nothing left to do. Both branches are pinned now, including that they
are not both said at once.

**A note with no clock behind it.** `DerivedWarranty` says at the top that
"zero means a note with no clock", and `readWarranty` is where zero comes from:
warranties were free text before they were a clock, so a backup written by that
version has a bare string, which becomes `{ months: 0, note }`. The screen
already handles it — the chip and the "cover runs out on…" line are both
guarded by `months > 0`, so a note shows as a note rather than as an expired
warranty. What nothing held was the *object* branch accepting zero, and it
matters a step further out than it looks: restore an old string-format backup,
export it again, and the note is written back as `{ months: 0 }`. Rejecting
zero there loses on the second restore exactly what the first was careful to
keep.

**A date shaped like a date that is not one.** `!shapeOK || notARealDate`
flipped to `&&` was invisible, because every fixture used either a well-formed
real date or obvious rubbish. The input that separates them is `2026-02-31`: it
passes the shape check, and `fromISODate` does not reject it — `new Date(2026,
1, 31)` is the 3rd of March. So an impossible date would not error, it would
silently become a different real one three days later, on the field that starts
both statutory clocks. Now refused, on arrival and on dispatch.

### What the feed is allowed to be

Widening what the policy feed can do made its input worth a second look.
`readFeed` checked what each field *was* and never how much of it there was.

That was survivable while a feed entry could only put words on a screen. It is
not now: `newWindowDays` sets a real receipt's window, and **the number the
edit form refuses from a person — anything past ten years — arrived from the
network unexamined**. A ceiling only one of the two paths respects is not a
ceiling, so `MAX_WINDOW_DAYS` is exported and both paths use it.

The lengths are the same argument one level down. The receipts and the feed
share one localStorage bucket, the feed is the half that comes from outside,
and this codebase has already had the version of this where the feed could only
ever grow. A policy note is a sentence and a shop is a name, so they are capped
at 2000 and 120 characters, and one update may name forty shops rather than ten
thousand.

An entry that breaks a limit is **dropped, not trimmed** — the text is advice
somebody may repeat at a counter, half of it is worse than none of it, and this
file's existing rule for a malformed entry is already to drop it. The one
exception is `affectNote`, which already falls back to empty when it is not a
usable string; too long is one more way of not being usable, and the update
itself is still news worth carrying.

Each limit was confirmed to fail when removed. There is no raw HTML anywhere in
the app — nothing reaches `innerHTML`, so the feed's text is escaped by React
and this is about size, not injection.

**Then the same question of the other door.** A backup file lands in the same
localStorage bucket, and `readReceipt` had the same gap: a *typed* amount is
refused past a million pounds and a *typed* window past ten years, and an
imported one was bounded only from below. Both ceilings are shared now, from
the one place that defines them.

The two kinds of excess get opposite treatment there, and the file already
argues for both. A **number** out of range drops the receipt, because this is
the money the app tells someone they are owed: it may not show a false figure
and it may not quietly change a real one — which is the reason a float amount
was already dropped rather than rounded. **Text** is trimmed and the receipt
kept, because dropping a row loses a purchase, and "saying less" is the choice
this file already makes about a warranty it cannot read.

Tested paired with a receipt that is fine, because a file whose every row is
refused is not a usable backup at all and `parseBackup` says so first — what
needed showing is the bad row going without taking the good one.

**And the first version of that was wrong in the dangerous direction.** It
applied the ceilings inside `readReceipt` unconditionally — and `hydrate` reads
the device's *own* store through that same function. So a receipt already
sitting on someone's phone, above a limit this build had only just invented,
would have been dropped on next launch. On an app whose receipts live in one
place, that is the expensive answer, and it is the very thing written two
commits earlier beside `SCHEMA_VERSION` as the mistake a future version must
not make.

CI caught it in nine minutes, through the guard added that morning: the layout
sweep's adversarial fixture is £1,299,999.99, and the report read *"expected
one receipt with a very long shop name, and got none"*. It was named, not
inferred from a stack trace, because that sweep now says what it found.

The rule it settled on: **the app never alters or discards what it already
holds — it bounds what comes in.** An absurd amount already on the device
renders visibly wrong and the edit screen refuses to save it, which is a
correction the person can make; a deleted row takes the shop, the item, the
dates and the deadline with it, and nobody can correct that. Both directions
are pinned: applying the ceilings to the store fails, and removing them from
the import path fails.

**And the date the cap sorts by.** `readFeed` checked a date's shape and
nothing more, so it took `2026-99-99` and `9999-12-31`. The cap keeps the
newest two hundred by date, so a feed of two hundred entries dated 9999-12-31
held every place for good: measured in a browser, a genuine signed feed
published afterwards was never stored, and Erase everything kept the poison
because it preserved the held news. A date now has to be a real one (the round
trip `backup.ts` already uses) and no later than tomorrow on the reader's
calendar: `feed:add` already refuses a future date when the feed is written,
and the one day is the most any clock runs behind London's. The bound is tight
on purpose, since whatever it allows is how long one bad feed can crowd out the
real ones; a phone whose clock is slow refuses a genuine change and takes it on
a later launch, which is the recoverable direction. `hydrate` reads the stored
news through the same function, so an install already holding such a feed is
cleaned at its next launch, and Erase everything now clears the held news back
to the samples — it is the same for everyone, but Erase was the way out a bad
feed was promised, and it is the only exit from a bad feed nobody has thought
of yet. The cost is the news until the next launch online.

**And two fields the backup's trimming never reached.** The rule above trims
text from a file and keeps the receipt, but the policy sentence and the
warranty note were passed through whole. A file with one receipt carrying a
6,000,000-character policy restored as "1 restored. Nothing already here was
lost.", then the banner said "This device isn't saving", and a receipt added
afterwards was gone after a reload. Both are trimmed to the note cap now, from
a file only. And a file larger than the store it lands in is refused before it
is read: localStorage holds 5,242,880 characters for the whole app (measured in
Chromium, which refused one more; Safari's is the same five megabytes), so
nothing bigger can be held whole, and the five sample receipts export in under
3 KB. Settings says "That file is too large to be a kept backup — nothing was
changed."

### The numbers that are facts, and the numbers that are judgements

A third pass asked something different of the same suite: move every named
numeric constant by one and see who notices. Thirteen constants, and the split
is the whole result.

**Three were caught**, and they are the three that are *facts* rather than
choices: `REJECT_DAYS = 30` and `COOLING_OFF_DAYS = 14` — the two statutory
periods — and `FREE_TIER_LIMIT = 10`, which the pricing promises on three
surfaces. Move any by one and the suite fails.

**Ten were not**, and they should not be. `URGENT_DAYS_MIN`, `SEARCH_APPEARS_
ABOVE`, `LABEL_REACH`, the caps on absurd input — each is a judgement about
how short a warning is useful, or how many receipts earn a search box, and the
code is self-consistent at any value: the Settings slider takes its own range
from the same constants it validates against. Their tests are *relational* —
`shouldOfferSearch` false at N and true at N + 1 — which stays true at any N
and is the right way to hold a judgement. Pinning the literal 6 would be a
change-detector test, and this file has already deleted one of those.

So the pass found nothing to fix, which is worth writing down: the numbers the
law fixes are held, and the numbers someone chose are free to be re-chosen. The
one thing it did surface is not a defect: `SCHEMA_VERSION` is written on every
save and compared with nothing, because there is one schema. The note is now
beside it, saying what the first version 2 has to decide — since on an app
whose receipts live in one place, a build reading a newer store as an older one
and saving it back is the expensive answer.

### A crash is a failure of the run, not of its findings

The mutation passes were extended to the reducer and to storage, and two of
the survivors turned out to be held by the browser suite rather than the unit
one — so they were not gaps. Confirming that is what found something else.

`smoke` collected every result into one object and printed the lot at the end.
A step that *threw* therefore printed nothing at all. Measured on a real
defect: breaking the returning-visitor screen — `onboardingSeen || embedded`
flipped to `&&`, so the welcome comes back every launch — brought onboarding up
over the receipts list, and the suite died eleven lines later on a row it could
no longer see. The entire output was:

```
locator.click: Timeout 30000ms exceeded.
  - waiting for getByRole('button', { name: /Currys, JBL.*returned/ })
    at scripts/smoke.mjs:250
```

Forty checks had already run. One of them had already failed, and it said
exactly what was wrong. None of it reached the screen — and the check written
for that defect, `onboarding is not shown again`, sat two hundred lines further
down, where it could only ever be reached in the world where it passed.

The report is a function now in **all eight** sweeps — fixed where it is true,
not only where it was noticed — installed on the way out however the run ends,
and the check has moved up to the first launch that reads `onboardingSeen` off
the disk. Two of them needed a small rearrangement to get there: `contrast` and
`a11y` grouped their findings into rows *after* the browser work, so a reporter
that read those rows could not run during the work. The grouping is
presentation and now lives inside the reporter, which leaves it depending on
nothing declared later.

That count said **six** for a long time, and it was six sweeps ago. It went
stale twice without anybody noticing, and the second time it went false:
`feed:wiring` was written later — by someone who did not know this file existed
— and became a CI gate with no reporter at all. So the failure most likely in a
sandbox, a Chromium the pinned Playwright does not have, would have printed a
bare stack trace and nothing else, which reads as the feature being broken
rather than the environment being wrong. Precisely the misdiagnosis this whole
mechanism was built to prevent, reintroduced by the person who had just read
about it.

`test/sweeps-report.test.ts` now walks the browser job's own `npm run` steps,
resolves them through `package.json` to the files they execute, keeps the ones
that drive a browser, and asks each for the reporter. A claim in a README with
nothing enforcing it is how this came to be false; a ninth sweep will be caught
on the day it is added. It also asks that the handler go in EARLY, because the
first fix installed it after two `build()` calls and left the likeliest failure
escaping it anyway. The same mutation now prints:

```
✗ onboarding is not shown again
✗ the return survives a reload
✗ the run did not finish: locator.click: Timeout 30000ms exceeded.
  (the checks above are what it managed to ask before it stopped)
```

Three real gaps came out of the same pass, in the reducer and in settings: the
selection is dropped on the trip from a receipt to its own edit form; a receipt
can be returned twice, overwriting the real date and celebrating again for
money that came back last week — a double tap on the swipe is all it takes; and
the two ends of the warning-distance range, which the settings screen offers,
were each one comparison away from being silently replaced by the default.

### It stays usable as the library grows

Every other suite runs against a small list — the free tier caps at ten active
receipts and the seed has five. `npm run perf` asks what happens to someone on
the paid tier two years in. On this container:

| receipts | to first row | to filter |
|---:|---:|---:|
| 25 | 625ms | 23ms |
| 60 | 647ms | 19ms |
| 150 | 708ms | 31ms |
| 500 | 904ms | 57ms |

Boot is about 620ms of that regardless; the list costs roughly 0.6ms per
receipt. The shape is linear and nothing needs virtualising.

Re-measured after a day of changes to the home and detail screens, which is
what this script is for. Time to first row is unchanged within the noise; the
filter times came in at roughly half the figures recorded before, consistently
across all four sizes. **No cause is claimed for that** — nothing in the day's
changes plausibly halves filtering, the four runs here share a machine and a
moment while the earlier four did not, and a number nobody can attribute is not
a result. It is written down as what was measured, which is all this table has
ever been. The shape is linear and nothing needs virtualising. It is deliberately
not a CI gate — wall-clock on a shared runner measures the runner as much as
the app, and a threshold drawn from it would fail for reasons nobody could act
on.

### Offline is verified, not asserted

"Works offline" is the app's central claim — a deadline you can check on the
train, in the shop, with no signal — and it is the one claim that cannot be
verified by reading the code. It is verified by `npm run freshness`, which
stops its own server and then requires the app to launch, render the library
in its self-hosted typeface, navigate to a receipt, and serve the policy feed
from the copy it kept. The service worker precaches, at install, the shell and
every file the app can load — the list is written into it by the build — and
takes over only once all of it has arrived; the feed and its signature are
network-first with the cached copy behind them.

### Offline after a first visit, after a deploy, and on a signal that lies

That sweep reloaded the page before going offline, which is the one order of
events that hides what the worker did not hold, and it passed while three
white screens stood behind it. Measured on main, in Chromium, against a real
second build:

- **A first visit, then the train.** The page loads its bundles before the
  worker exists, and the worker precached only the shell — so offline the
  shell opened and named files nobody held: `#root` empty, every script
  refused.
- **A deploy, one online launch, then the train.** The new build's bundles
  went through the OLD worker into the old cache, and the new worker deleted
  that cache as it took over. Same empty page.
- **A deploy whose download dropped one request.** The install swallowed the
  failure "to fill the rest at runtime", so the new worker activated with an
  empty cache and deleted the complete one. Offline: the browser's own error
  page.
- **A signal that connects and never answers.** Network first, with no limit:
  with every file cached, nothing on screen after a minute.
- **A tab left open across a deploy.** Its lazily loaded pieces — the PDF
  reader, the scanner — have names the server no longer has. The server
  answered them with its index page and a 200, the worker cached that page as
  the script, and choosing a file said "kept couldn't read that file" for as
  long as the tab lived.

So the build writes the app's whole file list into the worker (walked from the
bundle's own graph, lazy chunks included, and checked against what the shell
loads), the install fetches all of it or fails — leaving the worker already in
charge, and its cache, alone — a launch waits three seconds for the network and
then opens the held shell, nothing but the shell may be cached as HTML, and a
tab whose piece will not load reloads into the newer build when one can be
named (`lib/stale-build.ts` says when it must not: offline with nowhere to go,
or with receipts the store does not hold). The feed's signature joined the feed
as network-first, because the two are a pair and a cached signature would have
refused every genuine feed after the first once signing was on.

`npm run freshness` asks each of these in its own browser profile, against a
second build it makes itself, and each step was confirmed to fail on main and
to fail again when its fix is taken back out.

It was verified in the smoke suite before that, under a comment saying the
network was cut completely, and it was not — see the section above for what
that check was actually proving.

### A shared email stays on the phone

The share target was a GET, chosen so that no service worker sat in the path.
A GET puts what is shared in the address, so the browser opened
`/app/?title=…&text=…` and the order email — a name, a home address, an order
number, what was bought — went to the server in the request line before any of
the app's code ran. Measured with the worker in control, against a server that
logs what it receives: `GET /app/?title=Your John Lewis order 40012345&text=Hi
Jane Smith… 14 Elm Road, Leeds LS6 2AB…`. Stripping the address bar afterwards
changed history, not what had been sent. The privacy page says there is no
server that receives your receipts.

The target is a POST in `multipart/form-data` now, and the service worker
answers it without the network: it reads the form, holds the text in memory,
and answers `303` to `/app/#shared`. The page sees the mark, asks the worker
for the text over a message channel before it mounts, and opens Add with it
exactly as before; the worker hands it over once and keeps no copy, and lets
go of it after thirty seconds if nobody asks. The text is never in a request
(the redirected launch asks for plain `/app/`, and a fragment is not sent),
never in an address, never in a cache and never on disk. A GET carrying the old
parameters is answered the same way, because an app installed under the old
manifest goes on sharing by GET until the browser refreshes what it installed.

Without a worker in control the browser sends the POST to the server, and
nothing in a page can stop a request made before the page exists. The share
target exists only on an installed app and installing it is opening it, which
registers the worker, so that is the narrow case of a worker that registered
and has since gone (site data cleared under an icon left on the home screen, or
a first install that failed and has not been retried). The email then crosses
the network in a request body — not an address, and not history — and the page
reads nothing out of a POST, so the share is lost there rather than read.

On a static host that case is worse than a lost share: there is no page to
open at all. A static host serves files to GET and HEAD and has no code to
answer a POST with — `vite preview` answers it `404`, and Vercel serving only
static files will refuse it too (what status it sends is not something
its documentation states; `curl -si -X POST https://your.domain/app/` says).
So someone who shares into an install whose worker has gone sees the host's
error page instead of the app, and the share is lost. A redirect rule
cannot fix it, because redirects match a path and not a method, and `/app/`
redirected to itself is a loop for every ordinary launch. The fix, if that case
ever matters, is a Vercel Function on `/app/` that answers a POST with a `303`
to `/app/` and reads nothing — which means running code on the server, and is
not done here. With the worker in control, which is every share on a healthy
install, the POST never leaves the phone.

An older worker also kept the shared address: before the launch stopped being
written to the cache, the shell was kept with the URL it was fetched from, and
Erase everything never reached Cache Storage. Every cache but the current
worker's is deleted when it takes over, which clears those.

`npm run freshness` shares through the BUILT manifest's own target, the way the
browser does — a form POST in its enctype, or a GET to its action — against a
server of its own that records every request line and body, and requires Add to
open with the email, no line or body to carry any of it, no cache entry or
address to hold it, a second ask of the worker to get nothing, and the old GET
route to keep it off the server too. It also plants an older worker's cache
holding a shared address and requires it gone once the worker takes over. On
main, the server got the email by both routes.

### One question about a shop, asked in two places

Two functions decide what a policy update means for you, and they were
answering the same question differently.

`assess` decides whether the Watch tab tells you a change is yours. It asked
`update.affectsStores.includes(receipt.store)` — an exact string match.
`windowInForceFor`, written later, decides what window a *new* receipt from
that shop is given, and asked case-insensitively. `affectsStores` arrives over
the network and `readFeed` takes it verbatim, so the two answers parted company
on nothing more than how the feed happened to capitalise a name.

A feed entry writing `["currys"]` would then shorten every new Currys purchase
while the Watch tab showed that same change as **not affecting you** — the app
acting on a change it had just said was not yours, silently, in the direction
that takes days off a deadline. Both halves were internally consistent; the
question was one and the answer was two.

One predicate now, and lenient rather than strict, because the failure of
strictness here is silence: the receipt edited to "boots" that carried Boots'
policy with every Boots change invisible to it was exactly that, and the
casing of a shop's name in a hand-authored feed is not a distinction anybody
means. The test asserts the *agreement* rather than the two behaviours
separately, since the agreement is what has to hold.

### The same shop, spelled two ways

Fixing the exact-versus-lenient disagreement above raised the next question one
step out: `readFeed` takes `affectsStores` **verbatim**, and the retailer table
gives Currys the alias `pc world`, M&S `marks and spencer`, B&Q `b and q`,
Sports Direct `sportsdirect`.

So a feed entry written `["PC World"]` — which is how a person writes it —
matched no receipt at all. No banner on the Watch tab, no window in force for a
new purchase, nothing to see. The same silence the receipt edited to "boots"
produced, from the same cause: a shop compared as a string where the app
already knows it is one shop. Receipts are canonicalised at their own door,
which is why `canonicalStoreName` sits in `backup.ts`'s reader rather than at
its two call sites. The feed had no such door.

`updateNames` compares canonical names now. A name the table does not know
passes through untouched, so this can only ever join two spellings of a shop it
knows — Vinted still means Vinted and nothing else, which is asserted rather
than assumed.

That fixes the matching and cannot fix the **wording**: the Watch card prints
`update.store` beside a receipt that says "Currys", so an alias in the feed puts
two names for one shop on one screen. `feed-agreement.test.ts` now holds both
the served feed and the bundled fallback to the table's own spelling — and
leaves an unknown shop alone, because the feed may legitimately carry news
about a retailer this build has never heard of. Confirmed able to fail by
writing `["PC World"]` into `public/policy-feed.json`, with a vacuity guard
first, since a check that iterates an empty list reports success for a question
it never asked.

### The window a new purchase is given, and the line above it

On the same card, four lines apart, the add screen stated two different
windows about one purchase. The shop hint quoted the bundled table
(`knownFromTyped.windowDays`); the "Return window" row beneath it quoted
`effectiveWindow`, which prefers the policy feed. So for a shop whose window
the feed has moved, the number a person reads first was the stale one — and
"from Kept's list", said of a number the app took from its own policy watch, is
untrue besides. Both now come from the same binding, and the wording names the
change when the change is what moved it, which is the rule `policyFor` already
applies to the receipt's own sentence.

Behind that was the larger gap: **nothing exercised the feature at all.** No
unit test reaches the screen, and no state the app can arrive at on its own
does either — every entry in the shipped feed sets `newWindowDays` to the
number already in `stores.ts`, deliberately, so the app as it ships has no
moved window to demonstrate. Removing the feed from that line left every check
in this repository green.

`agreement` seeds one now: a change to seven days, dated before the purchase,
for a shop the shipped feed does not name. The seeded number is stated in the
sweep independently of anything the app derives from it, because a seed
compared against a value computed from the same seed only agrees with itself.
Both directions are pinned — putting the stale hint back reports `"35" vs
"7"`, and taking the feed back out of the window reports that the change never
reached the receipt.

The first version of that check used Currys and failed, and the app was right:
the shipped feed carries its own Currys entry dated *later* than the seed, and
a later change is the one in force. Seeding a shop nobody else names leaves
only the question being asked.

### Deleting a statement, one at a time

The earlier mutation passes flipped operators and moved constants. This one
deletes a whole statement from a function body and runs the suite against
each — a different question: not "is this comparison the right way round" but
"does anything observe that this line ran at all". Variable declarations are
excluded on purpose, since a used one is a `ReferenceError` that says nothing
and an unused one `noUnusedLocals` already refuses.

Ninety-three deletions across the modules that decide money and time in the
first run, and **three survived**. Two are equivalent — `matches` returning early on an empty
query is what `.every` on an empty list does anyway, and `search` taking the
same shortcut reaches the same array — and both are kept with the
reason written where they sit, one for the sentence it states and one for the
predicate call per row it skips. Neither got a test, because there is nothing
to pin.

The third was real and unobservable, which is the interesting shape. The
warranty label's `if (days < 0) return ''` is reached for every expired
warranty in the library — `derive` computes `label` whether or not anything
reads it — and the detail screen checks `expired` first and prints the word,
so the string is computed and rendered by nobody. Without the guard the field
reads `-638 days` under a heading calling it remaining cover. The guard was
right and nothing held it; it is held now.

A second run took the same operator to the feed, the backup reader, the draft
validator and the parser — a hundred and fifty-seven more deletions, twelve
survivors, and **five of them real**.

**Two rows that are not objects would have taken the receipts with them.**
`readFeed` and `readReceipt` each open with `typeof raw !== 'object' || raw ===
null`. Delete either and the next line reads `.id` off `null` and throws.
`hydrate` calls both, inside `load`'s try/catch, whose remedy is `freshState` —
so a single `null` in the stored updates or receipts array, which is valid JSON
and arrives from the network as readily as from disk, would have replaced
somebody's library with the demo set. Both guards are what make those functions
total, and nothing said so. They are pinned from both directions now: the row
is dropped, and the good row beside it still comes back.

**A malformed refund date was dropped, silently and untested.** `returnedOn`
goes on the detail screen's timeline and is compared against the deadline with
`daysBetween` on the home screen, so an unreadable one renders as an invalid
date and makes that comparison `NaN`. It is treated like the other dates on the
row; now it is asserted to be.

**The edit form's ten-year window ceiling had no test at all.** The five
rejections it did have — `0`, `-5`, `14.5`, empty, `soon` — all land on the
*lower* branch, so deleting the ceiling's error line left every one of them
passing and a typed window of 99999 days would have saved: a deadline two
hundred and seventy years out, on the field the whole app counts down from.
This is the ceiling `readFeed` borrowed a few hours earlier on the argument
that a limit only one path respects is not a limit — and the path it was
borrowed *from* was not held either.

**And the parser's month-first dates were implemented, commented, and unpinned.**
Deleting the entire `push` in the `Aug 25` / `August 25, 2026` loop broke
nothing. Only that loop handles the format — the day-first pattern needs digits
before letters — and losing it does not fail loudly: the parser falls back to
today and flags the date as assumed, so an order placed three weeks ago is
quietly filed as bought this afternoon, with three weeks of the window given
back.

The other seven are the operator's own limits, and worth stating so the number
is not read as coverage. Three are a trailing `return undefined`, which is what
a function does anyway. Three are guards subsumed by a check below them —
`new Date(y, 12, 1)` rolls into January, so the round-trip comparison rejects
everything the range check would have, and an unrecognised month arrives as
`undefined` and fails the same comparison. Those now say so where they sit. The
last was a test of mine from earlier the same day: "says nothing for a shop with
no name" passed with or without the guard it was named for, because the update
it used named a real shop, so nothing matched either way. It names a blank shop
too now.

One limit of the harness is worth recording rather than working around: it runs
`vitest` only, so for `state.ts` — where the interesting statements are inside
`useEffect` — every deletion "survives" and the verdict means nothing. The run
was stopped there rather than reported.

That is a statement about the harness, not about the reducer, and the
difference was measured rather than assumed. The reducer has four effects and
each has a named check in `smoke`: the day-rollover ticker ("the day count
follows the clock past midnight"), the share-parameter cleanup ("the shared
payload is stripped from the URL"), the save ("a failed save is not silent"),
and the cross-tab adoption ("a second tab does not destroy the first tab's
receipt"). The last is the one the vitest-only harness had reported as
surviving; deleted, rebuilt and run against `smoke`, it fails and is named
exactly. So the seam is thin rather than open — which is worth knowing before
spending minutes a mutation on it.

## How a receipt ends

Three ways, and the third was missing for a long time. *Got my money back*
files it under MONEY BACK and counts the refund. Delete removes it, with an
undo. And *I'm keeping it*, the commonest end to any purchase, files it under
KEEPING IT: no more return reminders, no "Start your return" link, out of the
free-tier count, and one tap from its warranty, its photo and the
faulty-goods rights that outlast the shop's window by years. Before it
existed a kept coat went on raising reminders, then sat in red under WINDOW
CLOSED for good, and the only way to quiet it was to delete the record the
rights depend on.

A library left alone still fills with windows that shut months ago, the
oldest of them on the hero card in place of the next deadline that can be
met. So WINDOW CLOSED carries *I'm keeping all N*: one tap settles every
receipt in the section, the hero moves on to a window that is still open,
and an undo bar offers it back for eight seconds. The reducer decides for
itself which of the ids it was handed are still active and closed, so a tap
cannot settle an open window or a refund made in another tab. A settled
receipt's own screen stops counting down: the ring closes in a quiet ink and
the deadline is stated as history, where it used to go on saying "RETURN BY"
in red above a panel saying the reminders had stopped. Both settled lists
show the most recent first (`latestFirst` in `src/lib/receipts.ts`). `smoke`
drives all of it, and against the code before it names each missing piece.

### After the window: the guarantee, and who has to prove a fault

A kept receipt's reason to exist is the clock after the shop's: the
guarantee, and the statutory rights. The end date of a guarantee was on the
receipt's screen and nothing ever mentioned it before it passed. Now one
alert, `WARRANTY_NOTICE_DAYS` before cover ends, goes out for any receipt
still on the phone, active or kept (`warrantyWatched` in `src/lib/alerts.ts`).
Not for a refund, a sample, or a free-text guarantee from an old backup with
no clock. It is the same alert on both paths to a lock screen: `dueAlerts`
when the app is open, `planAlerts` lodged with iOS at 9am on the morning.
Being years out, it is the alert most likely to sit behind iOS's 64-slot cap,
which is the right way round since every launch re-plans it.

And the detail screen now says who has to prove a fault. Once the 30 days to
reject have gone it used to offer "a free repair or replacement for up to
six years" as if those years were all alike. Under the Consumer Rights Act,
s.19(14), a fault in the first `PRESUMED_FAULT_MONTHS` after delivery is
taken to have been there from the start, so it is the shop's to disprove.
After that, the buyer has to prove it. The date and the days left are stated
while that is true, as a floor when the arrival date is unknown, and the
rights page states the rule in the same words (`PRESUMED_FAULT_RULE`).

### The 30 days to reject a fault, announced

kept said it counts both clocks down and, on iOS, "lodges each deadline", and
only the shop's was ever lodged. The statutory clock that matters on its own
is the 30-day short-term right to reject (Consumer Rights Act, s.22): on a
35-day or 365-day shop window, the right to a full refund for a fault, without
accepting a repair first, ran out with nothing said. It now gets one alert,
`REJECT_NOTICE_DAYS` before it ends (`rejectWatched` in `src/lib/alerts.ts`),
on both paths to a lock screen and in Coming up. The alert says what is lost
after that day, which is that the shop can offer a repair or replacement first
(s.23). It does not say the rights end.

It is restrained on purpose.
- An active receipt gets it only when the right ends at least
  `REJECT_GAP_DAYS` before the shop's window. Closer than that, the shop's
  ladder is already speaking about those days.
- A kept receipt always gets it, because it has left the ladder.
- It is never sent for a sample, or once a fault letter has gone.
- The date counts from the arrival day. For an online order with no arrival
  date it counts from the order date, and says "no earlier than".
- The 14-day right to cancel gets no alert. Where the shop's window is
  longer, the window covers a change of mind anyway.

## Receipt scanning

"Scan a paper receipt" on the Add screen reads a photographed till receipt on
the phone: tesseract compiled to WebAssembly, in a worker, with the worker,
the engine and the English model served from this app (`serveOcrFiles` in
vite.config.ts) — never a CDN, never a server, so it works in the iOS app
with no connection at all and nothing about the purchase leaves the phone. In
a browser, offline scanning depends on the browser: the reader's worker fetches
its engine itself, and only a browser that routes a dedicated worker's requests
through the service worker keeps them for next time. Measured in one Chromium
build: fetched every time, so an offline scan could not start. (The English
model is always kept, in tesseract's own IndexedDB store.) Where an offline scan cannot start, it says the connection is why,
rather than blaming the photo. It arrives only when
someone first scans: about 7 MB for the engine the device can run and 3 MB
for the model, cached after that.

It was deferred once, for a reason that still stands: how well it reads a
creased thermal receipt cannot be judged from a synthetic image. So it never
saves anything by itself. What it read goes into the paste box and through
the same parser and confirm card as a pasted email, and the person checks it
before saving. `src/lib/receipt-scan.ts` translates a till receipt into what
the parser reads — a £ where the till left it off, a shop name printed as the
heading, 29.09.26, an O where a 0 was — and is tested on OCR-shaped text with
every rule held by a mutant. `smoke` scans a rendered receipt image end to
end. Real-receipt accuracy is TestFlight question 3 in store/TESTFLIGHT.md.

A phone held over a receipt casts a shadow across it, and the first version
read nothing useful through one. It turned the photo black-and-white with a
single threshold for the whole image, so the shaded half fell below it.
Measured on three till receipts under six kinds of damage (33 photos, 99
fields: shop, total, date), it got 0 of the 36 fields on shadowed photos,
and in smoke it filled in one item's £29.99 as the total when the TOTAL line
was in shadow. Thresholding each neighbourhood instead (Sauvola) reads the
shadows, but alone it got four fields confidently wrong on faint thermal
print. So `readBestOf` reads with the single threshold first, keeps that when
it found all three fields, and otherwise reads again locally and keeps
whichever found more. Result: 95 of 99 fields instead of 63, with a second
read on 12 of the 33 photos. `smoke` scans a half-shaded receipt too.

On iPhone the photo a scan took is kept with the receipt as proof of purchase,
behind a checkbox that starts ticked. It used to be thrown away, so anyone who
wanted it had to open the receipt they had just saved and photograph the same
slip again. `scannedPhotoToKeep` in `src/lib/photos.ts` keeps it only while the
paste box still holds exactly what the camera read: edit that text, or paste an
email over it, and the receipt is no longer the one in the photo. The web build
has nowhere to keep a photo and does not try. `ios-bundle.mjs` drives the whole
flow: Capacitor's own core, a bridge that answers Camera and Filesystem, real
OCR from the iOS bundle's own `ocr/`, save, then the photo on the receipt's
screen, and an unticked second scan that leaves nothing on the disk.

## Not built yet

- **Background notifications, on the web.** Still not possible, and still
  stated rather than implied: Notification Triggers never shipped, and Periodic
  Background Sync is one engine's, for installed apps only, granted at the
  browser's discretion. So on the web alerts are computed whenever kept is
  opened or brought back to the foreground, and Settings says exactly that.

  **On iOS they are real.** The prediction this entry made — that a native
  shell replaces the delivery alone and the decision engine does not change —
  held: `lib/alerts.ts` was not touched. `lib/schedule.ts` works out what will
  be worth saying and when, and `app/schedule-native.ts` lodges it with the
  system, so a deadline arrives at 9am with kept closed. Both paths read the
  same `copyFor`, so the words cannot drift apart. Settings now tells whichever
  truth applies, because leaving the web sentence up on iOS would be the app
  understating itself, which is the same species of untruth as overstating.

  `ios-bundle.mjs` now drives this through Capacitor's own core on the bundle
  that ships, not a mocked module. After a real purchase is added, it checks
  what iOS is handed: one reminder per rung, each at 9am, under a unique id
  that fits in 32 bits, tied to that receipt and never to a sample. It also
  checks that a tapped reminder opens its receipt, that switching alerts off
  cancels what is waiting, that a first purchase asks for permission exactly
  once, and that a refusal lodges nothing while Settings says where to
  change it. Each of those has a broken version it names.
- **Payments on the web.** Choosing a plan on the web sets the local plan flag
  and says plainly that nothing was charged. No card, no billing, nothing to cancel. The
  iPhone app sells Quids In Plus through In-App Purchase; see *Quids In Plus on iPhone*.
- **Signing the policy feed.** The feed is fetched from the app's own origin,
  validated entry by entry and merged (`lib/policy-feed.ts`), and the download
  is of *all* changes — never a query naming the shops a particular user
  holds, which would be the leak the privacy notice rules out. Inside the
  iPhone app the app's own origin is its bundle, so there the feed is fetched
  only from a host the build names (`VITE_FEED_ORIGIN`, `lib/feed-origin.ts`);
  without one, nothing is fetched and every screen says the list comes with
  app updates. `.env.ios` names https://getquidsin.co.uk, so the iPhone build
  downloads the same feed the website serves, and `npm run ios` answers that
  host from `public/` rather than reaching the live site.

  What was missing was provenance, and this entry said so three times before
  anything was done about it. The limits on the feed bound the *damage* — a
  window must be a positive integer under ten years, a note is capped, the feed
  at `MAX_UPDATES` — but none of them asks whether the thing that answered was
  the right thing at all, and `windowInForceFor` hands a new purchase whatever
  the feed says. Anything able to respond to that URL could tell every
  installation that Currys now gives seven days, and the direction that costs
  money is the short one.

  So `lib/feed-signature.ts` verifies a detached ECDSA P-256 / SHA-256
  signature served beside the feed at `/policy-feed.sig`. Three things about it
  are deliberate:

  - **The signature covers the bytes that arrived**, not a re-serialised parse.
    `App.tsx` reads the response as text and hands those exact bytes to the
    verifier, because signing `JSON.stringify(JSON.parse(body))` would let two
    different documents share one signature anywhere serialisation normalised a
    difference away — key order, whitespace, `1.0` against `1`.
  - **The policy is separate from the cryptography.** `feedIsAcceptable` is a
    four-line function with its own tests, because the policy is where the
    mistake would be: with a key configured an *unsigned* feed is refused, so a
    server that quietly stopped signing cannot undo the feature. And "the
    environment has no WebCrypto" returns false — cannot check must never read
    as checked.
  - **`FEED_PUBLIC_KEY` is `null`, and that ships.** Not a placeholder that
    looks real: a fake key would fail every genuine feed and silently switch the
    policy watch off, and a security feature that breaks the product is one
    nobody keeps. While it is null the app behaves exactly as it did before —
    which is why no on-screen copy claims the feed is verified, and why the
    shipping build never even requests the signature. Turning it on is
    `npm run feed:keygen`, the public half into that constant or into
    `VITE_FEED_PUBLIC_KEY` at build time, the private half kept off this machine
    and out of this repository, and `npm run feed:sign` over each published
    feed. Neither script writes a key to disk. The override is build time only:
    a key a running page could set would be no key at all.

  `npm run feed:wiring` is the part that took the longest to get honest. The
  unit tests prove the verifier verifies and the policy is the policy; neither
  says whether `App.tsx` *calls* them, on the right bytes, and drops the feed
  when the answer is no — a check whose result is ignored passes every unit test
  it has. So that script builds the real app twice, with and without a key it
  generates, serves five feeds at it, and reads `localStorage` to see which ones
  reached the store. Its first draft could not tell the bytes-versus-parsed
  difference apart, because the probe it served was already canonical JSON and
  both readings hashed the same; it now serves the feed pretty-printed, the way
  the real file is, and fails itself if that ever stops being true.

  **The half that is deliberately not built: saying so.** A refused feed is
  silent. The app keeps the list it already holds, which is the right thing to
  do — the held copy was accepted under the same rule, and quietly taking an
  unproven one would defeat the check — but the Watch screen still reads *"Kept's
  own list of changes, fetched each time you open the app"*. Literally true: it
  is fetched. Misleading all the same, because the list on screen is not what
  came back, and a person looking at a stale one has nothing to tell them so.
  This codebase has removed a sentence for less — "Policies verified daily by
  kept · last check today 06:00" invented both the verification and the hour.

  It is not built because it cannot occur in the shipping build. With
  `FEED_PUBLIC_KEY` null nothing is ever refused, so the copy would render on no
  device and no sweep could check it — the exact blind spot that let
  `ReceiptPhoto` go unseen until `npm run ios` grew to open a receipt. The
  groundwork is done rather than guessed at: `feedIsAcceptable` already returns
  `reason: 'refused'` instead of a bare boolean, precisely so the caller can
  distinguish this from an ordinary offline failure. Whoever sets a real key
  should carry that reason into the state and give the Watch footer a second
  sentence — and extend `feed:wiring`, which already builds with a key, to
  assert it appears.

  Still wanted for production: a pipeline that verifies each retailer's
  published terms before publishing, and somewhere to hold the private key that
  is not a laptop.

## Before this ships

The step-by-step route to the App Store — who does what, and which items are
already done and held by a test — is in [`store/SUBMISSION.md`](store/SUBMISSION.md).
`npm run preflight` is the machine half of it: every placeholder the owner has to
fill (bundle identifier, privacy contact, the listing's domain, the date the
retailer table was checked) read out of the file it lives in, red until each is
done. Not in CI, because it is red by design; `test/preflight.test.ts` holds
each check to firing on today's tree and passing a filled-in one.

The landing page's social proof — figures and reviews from the handoff, marked
illustrative — was cut rather than filled. Before launch there is nothing about
kept's users to substantiate: no ratings, no recovered total, no customer who
said anything. `test/landing-claims.test.ts` refuses star ratings, figures about
kept's users and named reviewers anywhere on the page, so the section cannot
come back as copy. It comes back when there are real people to measure.

The retailer windows in `stores.ts` were written from the handoff and public
policy pages. Verify each one against the retailer's current published terms
before launch — the app's core claim is that these are right.
`npm run check:retailers` does the reading: each shop's own returns page
(`store/retailer-sources.json`), in a browser with a UK locale, every sentence
about returns that states a period quoted into `store/retailer-check/<date>.md`
with its URL. It reads the page's whole text, collapsed answers included —
M&S states its window inside a closed FAQ, and the first version of the reader,
taking only what was on screen, reported "no window found" on a page that said
it twice. It never edits the table, because "30 days" beside "for Members" is
not the window a person gets. The report is the evidence the table changes
from; `test/retailer-check.test.ts` holds the parts that decide what it says.

The first full run was on 3 October 2026, and it took three readings that day.
The first (`store/retailer-check/2026-10-03.md`, `2026-10-03-candidates.md`)
confirmed twenty-seven shops, moved M&S and Wickes to count an online order from
delivery, and added twenty-one candidates. The second and third gave each
candidate a `returns` list: its own help-centre pages, read directly, because
many shops wall their homepage against an automated browser and leave the help
pages open. Reading the page that holds the policy is not working round the one
that refuses; the test holds every listed page to the shop's own site, and the
reader now refuses a page a redirect has taken anywhere else. That rule cost a
row: Joules' returns URL lands on a help centre at zendesk.com, its 28 days had
been quoted from there, and it went back to the candidates. The same readings
reached six of the original twenty for the first time and corrected four:
Sainsbury's and Uniqlo count an online order from delivery, Sports Direct gives
a credit note rather than a refund in store, and Next an eVoucher after 28 days.

The table held ninety-two shops then, ninety-six once the online window let
four more in, and 101 after a fourth reading caught five pages that had
refused earlier in the day. On the closing run (`2026-10-03-2.md`)
eighty-two were read and confirmed from their own pages and ten were not:
Amazon, Argos, ASOS, Boots, Currys, H&M, John Lewis and Zara have refused or
moved on every run, and need a person in an ordinary browser. The other two,
Sports Direct and JD Williams, were read on an earlier run that day, and Monsoon,
Richer Sounds and Levi's refused once and read the next time: a bot wall that
comes and goes is reported each time it is met, never worked round.
On 28 October three of the eight read (`2026-10-28.md`), and two of them
corrected the table rather than confirming it. H&M's page gives 30 days, not
28, with 14 for sale items and designer collections, and counts an online
order from its arrival. Argos counts an order sent out from its delivery or
collection, not from the order. ASOS confirmed its 28 days from delivery.
Amazon and Currys answered with sentences that do not settle the window, and
Boots, Zara and John Lewis did not read, so five remain for a person.
`TABLE_CHECKED_ON` stays unset until they are done. Until then the app
says which shops are which: `CHECKED_ON` in `stores.ts` dates each shop read
off its own page, and `test/verified.test.ts` refuses any entry without a
quote from that shop's own site, in a report from that day, naming the row's
window. Settings counts them and names the rest, the receipt screen says under
the policy whether it was checked, and a reminder states a window as the
shop's only when it was — a Currys reminder says the 14 days are Kept's guess.

The eight are a person's job, and `npm run record:shop` makes it a short one. Run bare, it lists each unchecked shop with the table's window and the shop's own returns pages. Open one in an ordinary browser, copy the sentence that states the window, and pass it with the page's address: `npm run record:shop -- "Zara" "<address>" "<sentence>"`. It refuses a page off the shop's own site and a sentence that does not name the table's number — a different number means the shop changed, and the table changes by hand. Otherwise it writes the quote into `store/retailer-check/<date>-by-hand.md` and dates the shop in `CHECKED_ON`, in the exact form `test/verified.test.ts` reads back. `test/record-shop.test.ts` holds the two to the same rule.

`store/retailer-candidates.json` lists the UK retailers still waiting:
supermarkets, department stores, fashion, electronics, home and DIY, beauty,
books, outdoor. Listing a shop there claims nothing about its window.
`npm run check:candidates` reads each one's listed returns pages, or opens its
homepage and follows its own Returns or Refunds links (staying on its own site,
at most two clicks deep), and writes every sentence that states a period to
`store/retailer-check/<date>-candidates.md`. A shop moves into `stores.ts` by
hand, from those quotes, with its returns page added to `retailer-sources.json`
in the same change. A row holds one window and one clock, and an online
window and online clock where the shop's page gives them separately: Liberty
is 14 days in store and 30 from delivery online, and the Add screen offers
whichever "How did you buy it?" says, and saves that one. Liberty, New Look,
Snow+Rock and Fortnum & Mason were read and held until a row could say so.
Still held: pages that contradict each other (Phase Eight, Ted Baker,
Freemans), a window in months (Charles Tyrwhitt), a window per product
(Dyson), and Rixo, whose page answered in its US edition. Shops whose only window is the legal 14 days
are left to the legal clock kept already runs. Brands that other shops also sell
(Nike, Clarks, LEGO, Bose, Levi's and others) are marked `commonWord`, so a JD
order for Nike trainers is not read as a Nike order: the window is the seller's.
Marketplaces are left out for the same reason; on eBay, Etsy or Vinted the
window is the seller's.

**The iOS privacy manifest is written, and so are the four project edits that
make it more than a file.** It is the one place the App Store reads this app's
central claim mechanically, and it now says there what the Settings screen, the
onboarding and the landing page all say: nothing tracked, no tracking domains,
nothing collected. `NSPrivacyTracking` is false and both arrays are empty
because that is true, not because they are the defaults.

One required-reason category is declared: file timestamps, reason `C617.1` —
files inside the app container. Derived rather than recalled.
`@capacitor/filesystem` reads `.creationDate` and `.modificationDate` through
`FileManager.attributesOfItem` to answer `stat` and `readdir`, and kept reaches
that plugin for the mirror, for receipt photographs and for an exported backup,
all of them inside its own Documents directory and nowhere else. The other
three reasons in that category are for files outside the container, which this
app never touches.

The boundary is which code has to answer for itself. `@capacitor/ios` ships its
own manifest declaring that it accesses nothing. `@capacitor/camera`,
`@capacitor/filesystem` and `@capacitor/local-notifications` ship none at any
version installed here, so whatever they touch is the app's to declare — and
that is exactly where `test/ios-privacy-manifest.test.ts` walks. It re-derives
the declaration from the installed plugin sources on every run against Apple's
five required-reason categories and the symbols that give each away, so a
plugin upgrade that starts reaching a new one fails the suite instead of
failing review. It fails just as loudly on a category declared that nothing
reaches: declaring an API the app does not use is as wrong as omitting one it
does.

Registration is checked from the other end, because an unregistered manifest is
worse than none — it is not copied into the bundle, review never sees it, and
it looks finished. The same test asserts all four edits Xcode needs: the
`PBXFileReference`, the `PBXBuildFile` pointing at it, membership of the `App`
group so the file appears where it is on disk, and the entry in the target's
Resources build phase without which it ships nowhere. Then it asks whether the
project file is still a project file at all — balanced braces, every object id
unique, no build file pointing at a reference that does not exist, every
section closed. Those structural checks were written and run against the
UNTOUCHED template first, which is how two wrong drafts of them were caught: a
`fileRef` may legitimately point at a `PBXVariantGroup` rather than a file, and
pbxproj objects come in two forms — one line, or several with `isa` on the next
one. A structural check that only understood one of those would have failed the
template Apple ships.

What still cannot be settled from here is the compiled side: no pbxproj parser
is available, the project cannot be opened, and nothing here builds anything.
So the last step belongs on the Mac that can build it — confirm
`PrivacyInfo.xcprivacy` is present in the built `.app`, and read Apple's own
privacy report on the first upload against what this file claims. The static
derivation is the best answer available without that machine; it is not a
substitute for it.
