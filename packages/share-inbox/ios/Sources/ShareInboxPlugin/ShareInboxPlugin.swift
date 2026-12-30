import Foundation
import Capacitor

/// Hands the app the orders waiting in the App Group container.
///
/// The share extension and the "Keep an order email" action each write a pair
/// of files per order into `Inbox/` (ios/App/App/OrderInbox.swift): the bytes,
/// and a small JSON note. The app lists them, reads one when it is needed, and
/// removes it only once its receipt is on the disk or the person has said it
/// is not wanted. Reading used to delete, so an order opened and not saved was
/// gone. Nothing here touches the network.
@objc(ShareInboxPlugin)
public class ShareInboxPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareInboxPlugin"
    public let jsName = "ShareInbox"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    /// The names OrderInbox.swift writes. Held to it by test/share-extension.test.ts.
    static let inboxFolder = "Inbox"
    static let noteExtension = "json"
    static let dataExtension = "data"
    static let notifyKey = "kept.inbox.notify"

    /// Where a Siri or Shortcuts action leaves what to open ("add" or "scan"). Held to QuidsInIntentsCore.swift by test/app-intents.test.ts.
    static let openKey = "kept.intent.open"

    private func group() -> String? {
        Bundle.main.object(forInfoDictionaryKey: "KeptAppGroup") as? String
    }

    private func inbox() -> URL? {
        guard let group = group() else { return nil }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent(ShareInboxPlugin.inboxFolder, isDirectory: true)
    }

    /// A name this folder could hold, and nothing that could leave it.
    private func file(_ id: String, _ ext: String) -> URL? {
        guard !id.isEmpty, id.range(of: "^[A-Za-z0-9-]+$", options: .regularExpression) != nil else { return nil }
        return inbox()?.appendingPathComponent(id).appendingPathExtension(ext)
    }

    /// Every order waiting, oldest first, without its bytes; and what a Siri action asked to open, once.
    /// "shared" is the single slot earlier versions wrote: the same pair of names, so it is listed like any other.
    @objc func list(_ call: CAPPluginCall) {
        let defaults = group().flatMap { UserDefaults(suiteName: $0) }
        if let notify = call.getBool("notify") { defaults?.set(notify, forKey: ShareInboxPlugin.notifyKey) }
        let open = defaults?.string(forKey: ShareInboxPlugin.openKey)
        defaults?.removeObject(forKey: ShareInboxPlugin.openKey)
        let files = inbox().flatMap { try? FileManager.default.contentsOfDirectory(at: $0, includingPropertiesForKeys: nil) } ?? []
        var items: [[String: Any]] = []
        for url in files.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) where url.pathExtension == ShareInboxPlugin.noteExtension {
            guard let data = try? Data(contentsOf: url),
                  let note = (try? JSONSerialization.jsonObject(with: data)) as? [String: String],
                  let name = note["name"], let mime = note["mime"] else { continue }
            items.append([
                "id": url.deletingPathExtension().lastPathComponent,
                "name": name,
                "mime": mime,
                "from": note["from"] ?? "share",
                "at": note["at"] ?? ""
            ])
        }
        call.resolve(["items": items, "open": open ?? NSNull()])
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let id = call.getString("id"),
              let url = file(id, ShareInboxPlugin.dataExtension),
              let data = try? Data(contentsOf: url) else {
            call.resolve(["base64": NSNull()])
            return
        }
        call.resolve(["base64": data.base64EncodedString()])
    }

    @objc func remove(_ call: CAPPluginCall) {
        for id in call.getArray("ids", String.self) ?? [] {
            // The note first: without it the bytes are not an order, so a stop between the two re-offers nothing.
            for ext in [ShareInboxPlugin.noteExtension, ShareInboxPlugin.dataExtension] {
                if let url = file(id, ext) { try? FileManager.default.removeItem(at: url) }
            }
        }
        call.resolve()
    }
}
