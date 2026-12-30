import { color } from '../tokens';
import { Fine, ProsePage, Section } from '../pages/Prose';
import { COMPANY, CONTACT_EMAIL, REGISTERED_OFFICE } from '../lib/brand';
import { isNative } from '../lib/mirror';
import { FEED_ORIGIN, feedRefreshes } from '../lib/feed-origin';

/**
 * The privacy policy.
 *
 * App Store Connect will not accept a submission without a privacy policy URL,
 * and guideline 5.1.1 wants it reachable inside the app as well — so this is
 * its own entry in the build, which puts it in the iOS bundle too and lets the
 * Settings link work with no network.
 *
 * Every sentence below is a claim about code in this repository, and
 * `test/privacy-page.test.ts` holds the ones that name a control to the
 * control: a policy that says "switch it off in Settings" about a switch that
 * has been renamed is telling someone where to look for nothing.
 */


/** Moves whenever what this page says moves. */
export const UPDATED_ON = '19 October 2026';

export function Privacy() {
  return (
    <ProsePage
      title="Privacy"
      lede="Everything lives on this device. No account, nothing uploaded, no one reading your purchases. This page says exactly what that means."
    >
        {/* A policy has to say whose it is. The company is named from
            lib/brand.ts, like the footer under this page. "Controller" is
            said carefully: UK GDPR gives that role to whoever decides how
            personal data is used, and the company receives none — so the page
            names who is responsible, and says plainly what there is to be
            responsible for. */}
        <Section id="who" title="Who runs Quids In">
          Quids In is made and published by {COMPANY.name}, a company registered in {COMPANY.jurisdiction} (company
          no. {COMPANY.number}), whose registered office is {REGISTERED_OFFICE}. The company is responsible for the
          app and for what this page says. Under UK data protection law it would be the controller of any personal
          data Quids In collected — but, as the rest of this page explains, Quids In collects none: the company never
          receives your receipts, your photographs or anything else about you.
        </Section>

        <Section title="What Quids In collects">
          Nothing. There is no account, no sign-in and no server that receives your receipts. Quids In has no analytics,
          no advertising and no crash-reporting service, and it shares nothing with anyone, because it holds nothing
          about you to share.
        </Section>

        <Section title="What stays on your device">
          Your receipts — the shop, the item, the amount and the dates — any photographs of receipts you take, your
          settings, the name you sign letters to shops with, if you give one, and a note of which reminders have
          already been shown. On iPhone a second copy is kept in the app’s
          own Documents folder, so a damaged store can be recovered. Deleting the app deletes everything inside it.
        </Section>

        <Section title="Where your iPhone keeps it">
          That Documents folder, with the receipt photographs in it, appears in the Files app under On My iPhone, so a
          backup you save can be found and opened — which also means anyone using your unlocked phone can see it there.
          It is also part of your iPhone’s own backup, to iCloud or to a computer, if you have that turned on: your
          phone copies it along with everything else on the device. Quids In itself sends it nowhere, and that backup is
          between you and Apple.
        </Section>

        {/* Read inside the iPhone app too, where — until its build names a
            feed host (lib/feed-origin.ts) — nothing is downloaded and there is
            no Policy watch switch to point at. The same answer every other
            screen reads. */}
        {feedRefreshes(isNative(), FEED_ORIGIN) ? (
          <Section title="The one thing Quids In downloads">
            Quids In may download an updated list of retailer return policies, so that a shop changing its window can be
            shown to you. That download is the same for everyone: it asks for every change, never for the shops you
            use, and it carries nothing about you or your receipts. You can turn it off in Settings with the Policy
            watch switch.
          </Section>
        ) : (
          <Section title="What Quids In downloads">
            Nothing. The list of policy changes comes with app updates, so Quids In never asks anyone for it, and nothing
            about you or your receipts goes anywhere.
          </Section>
        )}

        {isNative() && (
          <Section title="Order emails you pass on">
            Quids In cannot read your email. If you share an order with it, or set up an automation in Apple’s Shortcuts
            app that passes order emails on, the text or file you passed on is kept on this phone until you save it as a
            receipt or remove it. It is read here and sent nowhere.
          </Section>
        )}

        <Section title="Links to shops">
          Each receipt links to its shop's own returns page. Quids In opens it only when you tap it, in your browser, and
          sends nothing with it: no receipt, no amount, not even that you came from Quids In. What happens on the shop's
          site is between you and the shop.
        </Section>

        <Section title="Reminders">
          Deadline reminders are notifications your phone schedules for itself. No push service is involved and
          nothing leaves the device to make them happen. You can turn them off in Settings with the Deadline alerts
          switch, or in your phone’s own settings.
        </Section>

        <Section title="Camera and photos">
          Quids In uses the camera only when you choose to photograph a receipt. A picture taken to scan a receipt is read
          on this phone — the text is worked out here, not by a server. In the iPhone app it is then kept with the
          receipt as proof of purchase, unless you untick that before saving; in a browser it is discarded. A picture
          kept with a receipt is stored with it in the app’s Documents folder on this phone, and Quids In never uploads
          it.
        </Section>

        <Section title="Buying the unlock">
          On iPhone, unlimited receipts is bought through the App Store, and the payment is between you and Apple: Quids In
          never sees your card, your name or your Apple ID. All Quids In learns, from the App Store on this phone, is whether
          this Apple ID has bought the unlock, so it can stop counting receipts, and it keeps that answer here with your
          settings. Restore purchase in Settings asks the App Store again.
        </Section>

        <Section title="Backups">
          When you export a backup, Quids In writes a file and hands it to you: your receipts, your settings and the name
          you sign letters with, if you gave one. Where it goes next is your choice, and Quids In keeps no record of where
          it went.
        </Section>

        <Section title="If you write to us">
          The app sends nothing, but you can. Send feedback in Settings, and “Read it wrong? Send it to us” when you add
          a receipt, each open an email in your own mail app, and nothing goes unless you send it. The second one
          carries the text you added and what Quids In read from it, shown to you in full first, with email addresses,
          phone numbers, postcodes and the name in a greeting taken out; you can change or delete any of it before
          sending. If you do send it, we receive that email like any other, and use it only to fix how Quids In reads
          receipts. Ask and we will delete it.
        </Section>

        <Section title="Your rights">
          Because the app sends us nothing about you, the only thing we can hold is an email you chose to send — and
          you can ask us for a copy of it, or to delete it, at the address below. Everything else is on your phone,
          where you can export it, and Erase everything in Settings removes it from the app.
        </Section>

        <Section title="Changes">
          If this ever changes — if Quids In ever sends anything anywhere — this page will say so before the app does.
        </Section>

        <Section id="contact" title="Contact">
          {CONTACT_EMAIL ? (
            <>
              Questions about privacy, or about anything else in Quids In:{' '}
              <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: color.ink, fontWeight: 600 }}>{CONTACT_EMAIL}</a>.
            </>
          ) : (
            <span style={{ color: color.danger, fontWeight: 600 }}>
              No contact address has been set yet. One is required before this page is published.
            </span>
          )}
        </Section>

        <Fine>Last updated {UPDATED_ON}.</Fine>
    </ProsePage>
  );
}
