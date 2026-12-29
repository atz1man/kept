import Foundation
import Capacitor
import StoreKit
import UIKit

/// What kept sells — Quids In Plus, an auto-renewable subscription by the
/// month or the year, and Family by the year — through the App Store, with
/// StoreKit 2.
///
/// StoreKit 2 checks each transaction's signature on the device and hands it
/// over as `.verified` or `.unverified`. Only a verified transaction unlocks
/// anything, so there is no server to run and nothing a person types, or a
/// proxy rewrites, can unlock the app.
///
/// StoreKit 2 needs iOS 15, which is where the app starts too. Below it every call
/// answers `UNAVAILABLE`, and the JavaScript treats the unlock as not for sale
/// there. That also lifts the free tier's cap: a limit with no way past it is
/// a wall, not a tier (`lib/pricing.ts`).
///
/// What the JavaScript decides from these answers, and every outcome's words,
/// are in `lib/app-store.ts`, which is tested; this file only asks StoreKit
/// and says what it was told.
@objc(PurchasesPlugin)
public class PurchasesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PurchasesPlugin"
    public let jsName = "Purchases"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlement", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestReview", returnType: CAPPluginReturnPromise)
    ]

    /// Transactions that arrive outside a purchase call:
    /// - an Ask to Buy approval;
    /// - a purchase made on another device;
    /// - a refund;
    /// - a purchase a bank's check interrupted and that finished later;
    /// - anything left unfinished when the app last closed, which StoreKit
    ///   hands over once at launch.
    ///
    /// This listens for the app's whole life, from `load()`, which Capacitor
    /// calls as the app starts, so none of them is missed.
    private var updates: Task<Void, Never>?

    override public func load() {
        guard #available(iOS 15.0, *) else { return }
        updates = Task.detached(priority: .background) { [weak self] in
            for await result in Transaction.updates {
                // Finished only once verified. An unverified transaction is left
                // unfinished, so StoreKit offers it again, rather than being
                // acknowledged as if it counted.
                if case .verified(let transaction) = result {
                    await transaction.finish()
                }
                // The JavaScript asks `entitlement` again rather than being told
                // the answer here: there is one place that reads ownership.
                self?.notifyListeners("entitlementChanged", data: [:])
            }
        }
    }

    deinit {
        updates?.cancel()
    }

    /// What the App Store sells under these ids, priced for this person's
    /// storefront. `displayPrice` is Apple's own string ("£9.99", "9,99 €"),
    /// shown as it is: the app never formats a price it did not set.
    @objc func products(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.unavailable("StoreKit 2 needs iOS 15.")
            return
        }
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let found = try await Product.products(for: ids)
                call.resolve([
                    "products": found.map { product in
                        [
                            "id": product.id,
                            "displayName": product.displayName,
                            "displayPrice": product.displayPrice
                        ]
                    },
                    // Purchases can be switched off by Screen Time or by whoever
                    // manages the phone. The App Store's sheet would then refuse,
                    // so the app says so before anyone presses anything.
                    "canPay": AppStore.canMakePayments
                ])
            } catch {
                call.reject(error.localizedDescription, PurchasesPlugin.reason(error))
            }
        }
    }

    /// Buys a product. The App Store shows its own sheet, with the price, the
    /// Apple ID and Face ID, and that sheet is the confirmation; kept adds none.
    @objc func purchase(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.unavailable("StoreKit 2 needs iOS 15.")
            return
        }
        guard let id = call.getString("id") else {
            call.reject("No product was named.", "INVALID")
            return
        }
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    call.resolve(["outcome": "failed", "reason": "not-for-sale"])
                    return
                }
                switch try await product.purchase() {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        await transaction.finish()
                        call.resolve(["outcome": "purchased"])
                    case .unverified:
                        // Paid for, perhaps, but not provably. Nothing unlocks
                        // on a signature that does not check, and the
                        // transaction is left unfinished so StoreKit offers it
                        // again.
                        call.resolve(["outcome": "unverified"])
                    }
                case .pending:
                    // Ask to Buy, or a bank's check. The answer arrives later,
                    // through `Transaction.updates`.
                    call.resolve(["outcome": "pending"])
                case .userCancelled:
                    call.resolve(["outcome": "cancelled"])
                @unknown default:
                    call.resolve(["outcome": "failed", "reason": "unknown"])
                }
            } catch {
                let why = PurchasesPlugin.reason(error)
                call.resolve(["outcome": why == "cancelled" ? "cancelled" : "failed", "reason": why])
            }
        }
    }

    /// Whether this Apple ID holds any of these products, as StoreKit knows
    /// it on this iPhone. The answer is one of:
    /// - `owned`: a current entitlement. For a subscription that includes a
    ///   billing grace period, which StoreKit counts as entitled;
    /// - `unverified`: a record whose signature does not check, which decides
    ///   nothing either way;
    /// - `revoked`: refunded, or no longer shared by the family;
    /// - `expired`: a verified subscription whose period ended unrenewed;
    /// - `none`: no record of any of them here.
    ///
    /// `none` is not proof nothing was bought. On a new phone the record can
    /// arrive later, which is what `restore` is for. So the app relocks only
    /// on `revoked` or `expired`, both verified answers, and a paying customer
    /// is never locked out because a record was slow to arrive.
    @objc func entitlement(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.unavailable("StoreKit 2 needs iOS 15.")
            return
        }
        let ids = Set(call.getArray("ids", String.self) ?? [])
        guard !ids.isEmpty else {
            call.reject("No product was named.", "INVALID")
            return
        }
        Task {
            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result, ids.contains(transaction.productID), transaction.revocationDate == nil {
                    call.resolve(["state": "owned"])
                    return
                }
            }
            var unverified = false, revoked = false, expired = false
            for id in ids {
                switch await Transaction.latest(for: id) {
                case .verified(let transaction):
                    if transaction.revocationDate != nil {
                        revoked = true
                    } else if let ends = transaction.expirationDate, ends < Date() {
                        expired = true
                    }
                case .unverified:
                    unverified = true
                case nil:
                    break
                }
            }
            // An unverified record outranks the others: it might be the one
            // that is current, and nothing relocks on a maybe.
            if unverified {
                call.resolve(["state": "unverified"])
            } else if revoked {
                call.resolve(["state": "revoked"])
            } else if expired {
                call.resolve(["state": "expired"])
            } else {
                call.resolve(["state": "none"])
            }
        }
    }

    /// Restore purchase. This asks the App Store for this Apple ID's purchases
    /// now, and may ask the person to sign in, which is why it runs only when
    /// they press the button. App Review expects that button for a
    /// subscription, and expects it never to run by itself.
    @objc func restore(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.unavailable("StoreKit 2 needs iOS 15.")
            return
        }
        Task {
            do {
                try await AppStore.sync()
                call.resolve(["outcome": "synced"])
            } catch {
                let why = PurchasesPlugin.reason(error)
                call.resolve(["outcome": why == "cancelled" ? "cancelled" : "failed", "reason": why])
            }
        }
    }

    /// Asks iOS for the App Store's rating prompt, in the app's own window.
    /// When to ask is decided in `lib/review-prompt.ts`. Apple decides whether
    /// the dialog appears (at most three times a year, and perhaps never) and
    /// does not say, so this always answers with nothing. On iOS 13 there is no
    /// way to ask for a particular window, and it does not ask.
    @objc func requestReview(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let scene = self.bridge?.viewController?.view.window?.windowScene {
                if #available(iOS 16.0, *) {
                    AppStore.requestReview(in: scene)
                } else if #available(iOS 14.0, *) {
                    SKStoreReviewController.requestReview(in: scene)
                }
            }
            call.resolve()
        }
    }

    /// The failures the app words differently. Anything else is "unknown", and
    /// gets the careful sentence: if it went through after all, the app unlocks
    /// when StoreKit says so.
    @available(iOS 15.0, *)
    private static func reason(_ error: Error) -> String {
        if let error = error as? StoreKitError {
            switch error {
            case .userCancelled:
                return "cancelled"
            case .networkError:
                return "network"
            case .notAvailableInStorefront:
                return "not-for-sale"
            default:
                return "unknown"
            }
        }
        if let error = error as? Product.PurchaseError {
            switch error {
            case .purchaseNotAllowed:
                return "not-allowed"
            case .productUnavailable:
                return "not-for-sale"
            default:
                return "unknown"
            }
        }
        return "unknown"
    }
}
