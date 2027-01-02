import AppIntents
import Foundation
import UniformTypeIdentifiers
import UserNotifications

// Siri, Shortcuts and Spotlight actions (iOS 16+). The words are
// QuidsInIntentsCore.swift's; this file only declares them to the system.
// Nothing here reaches the network: the answer comes from the snapshot the
// app keeps on the phone for the Home Screen widget.

@available(iOS 16.0, *)
struct WhatsDueIntent: AppIntent {
    static var title: LocalizedStringResource = "What’s due back"
    static var description = IntentDescription("The next things you can still return, and how long you have.")
    static var openAppWhenRun = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let words = DueSummary.sentence(DueSummary.read(from: DueSummary.appGroup()), today: Date())
        return .result(dialog: IntentDialog(stringLiteral: words))
    }
}

@available(iOS 16.0, *)
struct AddReceiptIntent: AppIntent {
    static var title: LocalizedStringResource = "Add a receipt"
    static var description = IntentDescription("Opens Quids In ready to paste an order email or pick a file.")
    static var openAppWhenRun = true

    func perform() async throws -> some IntentResult {
        DueSummary.request("add", in: DueSummary.appGroup())
        return .result()
    }
}

@available(iOS 16.0, *)
struct ScanReceiptIntent: AppIntent {
    static var title: LocalizedStringResource = "Scan a receipt"
    static var description = IntentDescription("Opens Quids In with the camera ready to scan a till receipt.")
    static var openAppWhenRun = true

    func perform() async throws -> some IntentResult {
        DueSummary.request("scan", in: DueSummary.appGroup())
        return .result()
    }
}

/// Why an order was not kept, in the words Shortcuts shows when it stops.
@available(iOS 16.0, *)
enum KeepOrderError: Error, CustomLocalizedStringResourceConvertible {
    case empty, tooBig, full, failed, unreadable

    var localizedStringResource: LocalizedStringResource {
        switch self {
        case .empty: return "There was no email text to keep. In the shortcut, set Email text to Shortcut Input."
        case .tooBig: return "That is too big to read. Quids In reads files up to 15 MB."
        case .full: return "Too many orders are waiting. Open Quids In and save or remove some."
        case .failed: return "Quids In couldn’t keep that order."
        case .unreadable: return "Quids In can keep a PDF, a picture, a saved email or text. That file is none of those."
        }
    }
}

/// What an Email automation in Shortcuts runs: the order waits in the app until
/// the person has checked it. It never saves a receipt itself, because nobody
/// has looked at what was read. Runs without opening the app, on a locked phone.
@available(iOS 16.0, *)
struct KeepOrderIntent: AppIntent {
    static var title: LocalizedStringResource = "Keep an order email"
    static var description = IntentDescription("Puts an order email in Quids In, waiting for you to check and save. It stays on this phone.")
    static var openAppWhenRun = false

    @Parameter(title: "Email text")
    var text: String?

    @Parameter(title: "File")
    var file: IntentFile?

    static var parameterSummary: some ParameterSummary {
        Summary("Keep \(\.$text) for Quids In") {
            \.$file
        }
    }

    /// The kinds the Add screen reads, as src/lib/share-inbox.ts names them.
    static func mime(of type: UTType?) -> String? {
        guard let type else { return nil }
        let kinds: [(UTType, String)] = [
            (.pdf, "application/pdf"), (.emailMessage, "message/rfc822"), (.html, "text/html"),
            (.jpeg, "image/jpeg"), (.png, "image/png"), (.heic, "image/heic"), (.plainText, "text/plain"),
        ]
        return kinds.first { type.conforms(to: $0.0) }?.1
    }

    func perform() async throws -> some IntentResult {
        let group = OrderInbox.appGroup()
        let container = group.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
        let outcome: OrderInbox.Outcome
        if let file {
            guard let mime = Self.mime(of: file.type) else { throw KeepOrderError.unreadable }
            outcome = OrderInbox.save(file.data, name: file.filename, mime: mime, from: "mail", in: container)
        } else {
            let trimmed = (text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            outcome = OrderInbox.save(trimmed.data(using: .utf8), name: "order.txt", mime: "text/plain", from: "mail", in: container)
        }
        switch outcome {
        case .saved: break
        case .empty: throw KeepOrderError.empty
        case .tooBig: throw KeepOrderError.tooBig
        case .full: throw KeepOrderError.full
        case .failed: throw KeepOrderError.failed
        }
        if let group, UserDefaults(suiteName: group)?.bool(forKey: OrderInbox.notifyKey) == true {
            await Self.sayWaiting(OrderInbox.waiting(in: container))
        }
        return .result()
    }

    /// One notice, replaced rather than added to, naming no shop: it can show on a locked phone.
    /// Only where the person has already allowed the app's notifications; this never asks.
    static func sayWaiting(_ count: Int) async {
        let center = UNUserNotificationCenter.current()
        guard await center.notificationSettings().authorizationStatus == .authorized else { return }
        let content = UNMutableNotificationContent()
        content.title = count == 1 ? "1 email waiting" : "\(count) emails waiting"
        content.body = "Open Quids In to check for new orders and save them."
        try? await center.add(UNNotificationRequest(identifier: "kept.inbox.waiting", content: content, trigger: nil))
    }
}

@available(iOS 16.0, *)
struct QuidsInShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: WhatsDueIntent(),
            phrases: [
                "What’s due back in \(.applicationName)",
                "What can I still return in \(.applicationName)",
                "Check my returns in \(.applicationName)",
            ],
            shortTitle: "What’s due back",
            systemImageName: "calendar.badge.clock"
        )
        AppShortcut(
            intent: AddReceiptIntent(),
            phrases: ["Add a receipt in \(.applicationName)", "Add a return to \(.applicationName)"],
            shortTitle: "Add a receipt",
            systemImageName: "plus.circle"
        )
        AppShortcut(
            intent: ScanReceiptIntent(),
            phrases: ["Scan a receipt in \(.applicationName)"],
            shortTitle: "Scan a receipt",
            systemImageName: "doc.viewfinder"
        )
    }
}
