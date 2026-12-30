import Foundation

// Orders waiting to be added, kept in the App Group container until the app
// has saved them or the person has removed them.
//
// Written by the share extension (QuidsInShare) and by the "Keep an order
// email" action (QuidsInIntents.swift), and read by packages/share-inbox. One
// file compiled into both targets, so the two cannot come to write different
// things. It imports only Foundation, so it can be compiled and run on Linux.
// Nothing here reaches the network.
//
// A QUEUE, one pair of files per order. It was one slot, and a second share
// before the app was next opened silently replaced the first.

enum OrderInbox {
    /// The names packages/share-inbox reads. Held together by test/share-extension.test.ts.
    static let inboxFolder = "Inbox"
    static let noteExtension = "json"
    static let dataExtension = "data"
    /// Set by the app: whether to say an order is waiting. Follows its Deadline alerts switch.
    static let notifyKey = "kept.inbox.notify"
    /// A file bigger than this is not an order confirmation; it also has to cross the app's bridge as base64.
    static let maxBytes = 15 * 1024 * 1024
    /// An automation set to match every email must not fill the phone. Refused past this, never dropped.
    static let maxWaiting = 100

    enum Outcome: Equatable { case saved, empty, tooBig, full, failed }

    static func appGroup() -> String? {
        Bundle.main.object(forInfoDictionaryKey: "KeptAppGroup") as? String
    }

    /// `from` is "share" or "mail": who put it here, which decides what the app makes of one that is not an order.
    static func save(_ data: Data?, name: String, mime: String, from: String, now: Date = Date(), in container: URL?) -> Outcome {
        guard let data, !data.isEmpty else { return .empty }
        guard data.count <= maxBytes else { return .tooBig }
        guard let container else { return .failed }
        let inbox = container.appendingPathComponent(inboxFolder, isDirectory: true)
        guard waiting(in: container) < maxWaiting else { return .full }
        let at = Int64(now.timeIntervalSince1970 * 1000)
        // The time first, so the names sort oldest first; the rest so two in one moment are two.
        let id = "\(at)-\(UUID().uuidString)"
        let dataURL = inbox.appendingPathComponent(id).appendingPathExtension(dataExtension)
        let noteURL = inbox.appendingPathComponent(id).appendingPathExtension(noteExtension)
        do {
            try FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
            // The bytes first, then the note that says they are complete: the
            // app reads nothing without the note, so it never takes half a file.
            try data.write(to: dataURL, options: .atomic)
            let note = try JSONSerialization.data(withJSONObject: ["name": name, "mime": mime, "from": from, "at": String(at)])
            try note.write(to: noteURL, options: .atomic)
            return .saved
        } catch {
            try? FileManager.default.removeItem(at: dataURL)
            return .failed
        }
    }

    static func waiting(in container: URL?) -> Int {
        guard let inbox = container?.appendingPathComponent(inboxFolder, isDirectory: true),
              let files = try? FileManager.default.contentsOfDirectory(at: inbox, includingPropertiesForKeys: nil) else { return 0 }
        return files.filter { $0.pathExtension == noteExtension }.count
    }
}
