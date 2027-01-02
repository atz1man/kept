import Foundation

// Runs ios/App/App/OrderInbox.swift itself, with many writers at once: the
// share extension is another process, and two automations can overlap inside
// the app, so both are tried. Foundation only, so it runs on Linux or a Mac:
//
//   swiftc -parse-as-library ios/App/App/OrderInbox.swift test/swift/order-inbox-race.swift -o /tmp/race && /tmp/race
//
// Given a folder, it is one of those other processes.

@main
enum Race {
    static let writers = 8
    static let processes = 4
    static let start = OrderInbox.maxWaiting - 3

    static func save(_ container: URL) -> OrderInbox.Outcome {
        OrderInbox.save(Data("Total £1.00".utf8), name: "order.txt", mime: "text/plain", from: "mail", in: container)
    }

    /// `writers` at once in this process, held until all are ready.
    static func burst(_ container: URL) -> [OrderInbox.Outcome] {
        let guarded = NSLock()
        let go = DispatchSemaphore(value: 0)
        let done = DispatchGroup()
        nonisolated(unsafe) var outcomes: [OrderInbox.Outcome] = []
        for _ in 0..<writers {
            done.enter()
            Thread.detachNewThread {
                go.wait()
                let outcome = save(container)
                guarded.lock()
                outcomes.append(outcome)
                guarded.unlock()
                done.leave()
            }
        }
        for _ in 0..<writers { go.signal() }
        done.wait()
        return outcomes
    }

    static func files(_ container: URL, _ ext: String) -> Int {
        let inbox = container.appendingPathComponent(OrderInbox.inboxFolder)
        return ((try? FileManager.default.contentsOfDirectory(at: inbox, includingPropertiesForKeys: nil)) ?? [])
            .filter { $0.pathExtension == ext }.count
    }

    static func main() throws {
        if CommandLine.arguments.count > 1 {
            let outcomes = burst(URL(fileURLWithPath: CommandLine.arguments[1]))
            print(outcomes.filter { $0 == .saved }.count, outcomes.filter { $0 == .full }.count)
            return
        }
        var faults: [String] = []
        func check(_ ok: Bool, _ what: String) { if !ok { faults.append(what) } }

        for round in 1...15 {
            let container = FileManager.default.temporaryDirectory.appendingPathComponent("race-\(UUID().uuidString)")
            try FileManager.default.createDirectory(at: container, withIntermediateDirectories: true)
            defer { try? FileManager.default.removeItem(at: container) }
            for _ in 0..<start { check(save(container) == .saved, "round \(round): one under the limit was refused") }

            let others = try (0..<processes).map { _ -> (Process, Pipe) in
                let p = Process(), out = Pipe()
                p.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
                p.arguments = [container.path]
                p.standardOutput = out
                try p.run()
                return (p, out)
            }
            var saved = 0, full = 0
            for (p, out) in others {
                let words = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self).split(whereSeparator: \.isWhitespace)
                p.waitUntilExit()
                saved += Int(words.first ?? "") ?? 0
                full += Int(words.last ?? "") ?? 0
            }
            let notes = files(container, OrderInbox.noteExtension)
            check(notes == OrderInbox.maxWaiting, "round \(round): \(notes) waiting, not \(OrderInbox.maxWaiting)")
            // Exactly the room there was is used, and everyone else is told it is full.
            check(saved == OrderInbox.maxWaiting - start, "round \(round): \(saved) told saved")
            check(full == writers * processes - saved, "round \(round): \(full) told full")
            check(files(container, OrderInbox.dataExtension) == notes, "round \(round): an order refused left its bytes behind")

            // Room made is room that can be used again.
            let inbox = container.appendingPathComponent(OrderInbox.inboxFolder)
            let one = try FileManager.default.contentsOfDirectory(at: inbox, includingPropertiesForKeys: nil).first { $0.pathExtension == OrderInbox.noteExtension }!
            try FileManager.default.removeItem(at: one)
            check(save(container) == .saved, "round \(round): no room after one was removed")
            check(save(container) == .full, "round \(round): a full list took one more")
        }
        // A lock nobody lets go of: refused and said, with nothing left behind, and fine again afterwards.
        let container = FileManager.default.temporaryDirectory.appendingPathComponent("race-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: container) }
        check(save(container) == .saved, "the first order was refused")
        let fd = open(container.appendingPathComponent(OrderInbox.inboxFolder).appendingPathComponent(OrderInbox.lockFile).path, O_RDWR)
        check(fd >= 0 && flock(fd, LOCK_EX) == 0, "the lock could not be taken")
        check(save(container) == .failed, "an order was added past a held lock")
        check(files(container, OrderInbox.dataExtension) == 1, "an order refused for the lock left its bytes behind")
        close(fd)
        check(save(container) == .saved, "a lock let go of still held")

        faults.prefix(12).forEach { print("FAIL", $0) }
        print(faults.isEmpty ? "order inbox: the limit held with \(processes) processes of \(writers) writers, 15 times" : "\(faults.count) faults")
        exit(faults.isEmpty ? 0 : 1)
    }
}
