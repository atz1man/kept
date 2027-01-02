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
    /// Held while counting and adding, by whichever process is writing. Never deleted: a lock on a deleted file holds nobody out.
    static let lockFile = "waiting.lock"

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
        // Asked early so a full list costs no writing, and again under the lock, where the answer holds.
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
            // Only the count and the small note are inside the lock. iOS ends an
            // app suspended while it holds one in a shared folder, so it is
            // never held while an order's bytes are being written.
            let added = try alone(in: inbox) { () throws -> Bool in
                guard waiting(in: container) < maxWaiting else { return false }
                try note.write(to: noteURL, options: .atomic)
                return true
            }
            if added { return .saved }
            try? FileManager.default.removeItem(at: dataURL)
            return .full
        } catch {
            try? FileManager.default.removeItem(at: dataURL)
            return .failed
        }
    }

    /// Run `work` with every other writer held out, here or in another process.
    ///
    /// The share extension and the app are two processes, and two automations
    /// can overlap inside one, so a lock in memory is not enough. Each call
    /// opens the file for itself, which is what makes `flock` hold out a second
    /// thread as well; the system lets go of it if the process dies. It waits
    /// about five seconds at most, then the order is refused and that is said.
    private static func alone<T>(in inbox: URL, _ work: () throws -> T) throws -> T {
        let fd = open(inbox.appendingPathComponent(lockFile).path, O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
        guard fd >= 0 else { throw CocoaError(.fileWriteUnknown) }
        defer { close(fd) }
        var tries = 0
        while flock(fd, LOCK_EX | LOCK_NB) != 0 {
            guard errno == EWOULDBLOCK || errno == EINTR, tries < 500 else { throw CocoaError(.fileWriteUnknown) }
            tries += 1
            usleep(10_000)
        }
        return try work()
    }

    static func waiting(in container: URL?) -> Int {
        guard let inbox = container?.appendingPathComponent(inboxFolder, isDirectory: true),
              let files = try? FileManager.default.contentsOfDirectory(at: inbox, includingPropertiesForKeys: nil) else { return 0 }
        return files.filter { $0.pathExtension == noteExtension }.count
    }
}
