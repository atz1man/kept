import UIKit
import UniformTypeIdentifiers

// The share extension: "Quids In" in the share sheet of Mail, Files, Photos
// and Safari.
//
// It takes ONE thing — a PDF of an order, a screenshot or photo of a receipt,
// a saved email, or the selected text of an order email — and puts it in the
// App Group container's Inbox for the app to collect the next time it is
// opened (packages/share-inbox). Apple does not let a share extension open
// its app, so it says what happens next and gets out of the way. It reads
// nothing and uploads nothing. Each share waits beside the ones before it
// (OrderInbox.swift) until the app has saved it.

final class ShareViewController: UIViewController {
    /// What is accepted, in the order it is preferred when one share carries several.
    static let accepted: [(type: UTType, mime: String, ext: String)] = [
        (.pdf, "application/pdf", "pdf"),
        (.emailMessage, "message/rfc822", "eml"),
        (.html, "text/html", "html"),
        (.jpeg, "image/jpeg", "jpg"),
        (.png, "image/png", "png"),
        (.heic, "image/heic", "heic"),
        (.plainText, "text/plain", "txt"),
    ]

    private let titleLabel = UILabel()
    private let bodyLabel = UILabel()
    private let doneButton = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        titleLabel.font = .preferredFont(forTextStyle: .title2)
        titleLabel.adjustsFontForContentSizeCategory = true
        titleLabel.numberOfLines = 0
        bodyLabel.font = .preferredFont(forTextStyle: .body)
        bodyLabel.adjustsFontForContentSizeCategory = true
        bodyLabel.textColor = .secondaryLabel
        bodyLabel.numberOfLines = 0
        doneButton.setTitle("Done", for: .normal)
        doneButton.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        doneButton.addTarget(self, action: #selector(done), for: .touchUpInside)
        doneButton.isHidden = true
        let stack = UIStackView(arrangedSubviews: [titleLabel, bodyLabel, doneButton])
        stack.axis = .vertical
        stack.spacing = 12
        stack.alignment = .leading
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        show("Saving for Quids In…", nil, finished: false)
        receive()
    }

    private func show(_ title: String, _ body: String?, finished: Bool) {
        titleLabel.text = title
        bodyLabel.text = body
        bodyLabel.isHidden = body == nil
        doneButton.isHidden = !finished
    }

    @objc private func done() {
        extensionContext?.completeRequest(returningItems: nil)
    }

    private func receive() {
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        for kind in Self.accepted {
            guard let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(kind.type.identifier) }) else { continue }
            if kind.type == .plainText {
                provider.loadItem(forTypeIdentifier: kind.type.identifier, options: nil) { item, _ in
                    let text: String? = (item as? String) ?? (item as? Data).flatMap { String(data: $0, encoding: .utf8) }
                        ?? (item as? URL).flatMap { try? String(contentsOf: $0, encoding: .utf8) }
                    self.finish(text?.data(using: .utf8), kind: kind, name: "order.txt")
                }
            } else {
                provider.loadDataRepresentation(forTypeIdentifier: kind.type.identifier) { data, _ in
                    self.finish(data, kind: kind, name: provider.suggestedName.map { "\($0).\(kind.ext)" } ?? "shared.\(kind.ext)")
                }
            }
            return
        }
        DispatchQueue.main.async {
            self.show("Quids In can’t read this", "Share a PDF, a picture of a receipt, or the text of an order email.", finished: true)
        }
    }

    private func finish(_ data: Data?, kind: (type: UTType, mime: String, ext: String), name: String) {
        let container = OrderInbox.appGroup().flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
        let outcome: (String, String)
        switch OrderInbox.save(data, name: name, mime: kind.mime, from: "share", in: container) {
        case .saved:
            outcome = ("Saved for Quids In", "Open Quids In to finish adding it. It reads it on your phone; nothing is uploaded.")
        case .empty:
            outcome = ("Nothing to save", "That share arrived empty. Try sharing it again, or paste the order into Quids In.")
        case .tooBig:
            outcome = ("That’s too big to read", "Quids In reads files up to 15 MB. Share the order confirmation page, or a screenshot of it.")
        case .full:
            outcome = ("Too many orders waiting", "Open Quids In and save or remove some of the ones already there, then share this again.")
        case .failed:
            outcome = ("Couldn’t save it", "Something went wrong keeping it for Quids In. Paste the order into the app instead.")
        }
        DispatchQueue.main.async { self.show(outcome.0, outcome.1, finished: true) }
    }
}
