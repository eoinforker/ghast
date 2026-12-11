import Foundation
import UIKit
import UniformTypeIdentifiers

/// iOS Share Extension view controller for Ghast.
///
/// Receives photos, videos, web links, and plain text from Safari, Instagram,
/// Photos, X, Pinterest, and Files, writes media payloads into the shared
/// App Group container (`group.app.ghast.mobile`), and launches the containing
/// Ghast app via `ghast://share?...` so Ghast opens its calm capture sheet.
///
/// Setup:
///   1. Add a Share Extension target named `GhastShareExtension` in Xcode
///      (bundle ID: `app.ghast.mobile.ShareExtension`).
///   2. Enable the App Group capability `group.app.ghast.mobile` on BOTH the
///      host `App` target and `GhastShareExtension`.
///   3. Replace the generated `ShareViewController.swift` with this file and
///      merge `Info-share-snippet.plist`.
final class ShareViewController: UIViewController {

    private static let appGroupID = "group.app.ghast.mobile"
    private static let inboxFolderName = "SharedInbox"
    private static let maxSharedMedia = 12
    private static let maxTextLength = 4000

    private struct StagedMediaItem: Codable {
        let filename: String
        let mimeType: String
        let relativePath: String
        let byteSize: Int64
    }

    private struct SharedBatchManifest: Codable {
        let batchId: String
        let createdAt: TimeInterval
        let title: String?
        let url: String?
        let text: String?
        let files: [StagedMediaItem]
    }

    private var hasStartedProcessing = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !hasStartedProcessing else { return }
        hasStartedProcessing = true
        processIncomingAttachments()
    }

    private func processIncomingAttachments() {
        guard let items = extensionContext?.inputItems as? [NSExtensionItem], !items.isEmpty else {
            finishExtension()
            return
        }

        let batchId = UUID().uuidString
        let group = DispatchGroup()
        let lock = NSLock()

        var titleText: String?
        var sharedURL: String?
        var plainTextParts: [String] = []
        var stagedFiles: [StagedMediaItem] = []

        for item in items {
            if titleText == nil, let attributed = item.attributedTitle?.string.trimmingCharacters(in: .whitespacesAndNewlines), !attributed.isEmpty {
                titleText = String(attributed.prefix(300))
            }
            if let contentText = item.attributedContentText?.string.trimmingCharacters(in: .whitespacesAndNewlines), !contentText.isEmpty {
                lock.lock()
                plainTextParts.append(contentText)
                lock.unlock()
            }

            let providers = item.attachments ?? []
            for (index, provider) in providers.enumerated() {
                if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
                    group.enter()
                    loadMedia(from: provider, type: .image, batchId: batchId, index: index) { staged in
                        if let staged {
                            lock.lock()
                            if stagedFiles.count < Self.maxSharedMedia {
                                stagedFiles.append(staged)
                            }
                            lock.unlock()
                        }
                        group.leave()
                    }
                } else if provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier) {
                    group.enter()
                    loadMedia(from: provider, type: .movie, batchId: batchId, index: index) { staged in
                        if let staged {
                            lock.lock()
                            if stagedFiles.count < Self.maxSharedMedia {
                                stagedFiles.append(staged)
                            }
                            lock.unlock()
                        }
                        group.leave()
                    }
                } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                    group.enter()
                    provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { raw, _ in
                        if let url = raw as? URL, !url.isFileURL {
                            lock.lock()
                            if sharedURL == nil { sharedURL = url.absoluteString }
                            lock.unlock()
                        } else if let str = raw as? String, let url = URL(string: str), !url.isFileURL {
                            lock.lock()
                            if sharedURL == nil { sharedURL = url.absoluteString }
                            lock.unlock()
                        }
                        group.leave()
                    }
                } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                    group.enter()
                    provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { raw, _ in
                        if let text = raw as? String {
                            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
                            if !trimmed.isEmpty {
                                lock.lock()
                                plainTextParts.append(trimmed)
                                lock.unlock()
                            }
                        }
                        group.leave()
                    }
                }
            }
        }

        group.notify(queue: .main) { [weak self] in
            guard let self else { return }
            let combinedText = Self.deduplicatedText(plainTextParts)
            let resolvedURL = sharedURL ?? Self.extractFirstURL(in: combinedText)
            let cleanedText = Self.stripURL(resolvedURL, from: combinedText)

            if !stagedFiles.isEmpty {
                self.writeManifest(
                    SharedBatchManifest(
                        batchId: batchId,
                        createdAt: Date().timeIntervalSince1970,
                        title: titleText,
                        url: resolvedURL,
                        text: cleanedText,
                        files: stagedFiles
                    )
                )
            }

            if let deepLink = self.buildDeepLink(
                batchId: stagedFiles.isEmpty ? nil : batchId,
                title: titleText,
                url: resolvedURL,
                text: cleanedText,
                fileCount: stagedFiles.count
            ) {
                self.openContainingApp(url: deepLink) {
                    self.finishExtension()
                }
            } else {
                self.finishExtension()
            }
        }
    }

    private func loadMedia(
        from provider: NSItemProvider,
        type: UTType,
        batchId: String,
        index: Int,
        completion: @escaping (StagedMediaItem?) -> Void
    ) {
        provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { tempURL, _ in
            if let tempURL {
                let staged = self.copyToAppGroup(sourceURL: tempURL, fallbackType: type, batchId: batchId, index: index)
                completion(staged)
                return
            }

            // Fallback for in-memory UIImage shares (e.g., screenshots or copied images).
            guard type == .image else {
                completion(nil)
                return
            }
            provider.loadItem(forTypeIdentifier: UTType.image.identifier, options: nil) { raw, _ in
                if let image = raw as? UIImage, let data = image.jpegData(compressionQuality: 0.92) {
                    let staged = self.writeDataToAppGroup(data: data, ext: "jpg", mimeType: "image/jpeg", batchId: batchId, index: index)
                    completion(staged)
                } else if let data = raw as? Data {
                    let staged = self.writeDataToAppGroup(data: data, ext: "jpg", mimeType: "image/jpeg", batchId: batchId, index: index)
                    completion(staged)
                } else {
                    completion(nil)
                }
            }
        }
    }

    private func batchDirectory(batchId: String) -> URL? {
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroupID) else {
            return nil
        }
        let dir = container
            .appendingPathComponent(Self.inboxFolderName, isDirectory: true)
            .appendingPathComponent(batchId, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private func copyToAppGroup(sourceURL: URL, fallbackType: UTType, batchId: String, index: Int) -> StagedMediaItem? {
        guard let dir = batchDirectory(batchId: batchId) else { return nil }
        let ext = sourceURL.pathExtension.isEmpty
            ? (fallbackType == .movie ? "mp4" : "jpg")
            : sourceURL.pathExtension.lowercased()
        let filename = "shared_\(index).\(ext)"
        let destination = dir.appendingPathComponent(filename)

        do {
            if FileManager.default.fileExists(atPath: destination.path) {
                try FileManager.default.removeItem(at: destination)
            }
            try FileManager.default.copyItem(at: sourceURL, to: destination)
            let attrs = try FileManager.default.attributesOfItem(atPath: destination.path)
            let byteSize = (attrs[.size] as? NSNumber)?.int64Value ?? 0
            let uti = UTType(filenameExtension: ext) ?? fallbackType
            let mime = uti.preferredMIMEType ?? (fallbackType == .movie ? "video/mp4" : "image/jpeg")
            return StagedMediaItem(
                filename: filename,
                mimeType: mime,
                relativePath: "\(Self.inboxFolderName)/\(batchId)/\(filename)",
                byteSize: byteSize
            )
        } catch {
            return nil
        }
    }

    private func writeDataToAppGroup(data: Data, ext: String, mimeType: String, batchId: String, index: Int) -> StagedMediaItem? {
        guard let dir = batchDirectory(batchId: batchId) else { return nil }
        let filename = "shared_\(index).\(ext)"
        let destination = dir.appendingPathComponent(filename)
        do {
            try data.write(to: destination, options: .atomic)
            return StagedMediaItem(
                filename: filename,
                mimeType: mimeType,
                relativePath: "\(Self.inboxFolderName)/\(batchId)/\(filename)",
                byteSize: Int64(data.count)
            )
        } catch {
            return nil
        }
    }

    private func writeManifest(_ manifest: SharedBatchManifest) {
        guard let dir = batchDirectory(batchId: manifest.batchId) else { return }
        let manifestURL = dir.appendingPathComponent("manifest.json")
        if let encoded = try? JSONEncoder().encode(manifest) {
            try? encoded.write(to: manifestURL, options: .atomic)
        }
    }

    private func buildDeepLink(
        batchId: String?,
        title: String?,
        url: String?,
        text: String?,
        fileCount: Int
    ) -> URL? {
        var components = URLComponents()
        components.scheme = "ghast"
        components.host = "share"

        var queryItems: [URLQueryItem] = [
            URLQueryItem(name: "share", value: "1"),
            URLQueryItem(name: "source", value: "ios-share-extension")
        ]
        if let title, !title.isEmpty {
            queryItems.append(URLQueryItem(name: "title", value: title))
        }
        if let url, !url.isEmpty {
            queryItems.append(URLQueryItem(name: "url", value: url))
        }
        if let text, !text.isEmpty {
            queryItems.append(URLQueryItem(name: "text", value: String(text.prefix(Self.maxTextLength))))
        }
        if let batchId, fileCount > 0 {
            queryItems.append(URLQueryItem(name: "batch", value: batchId))
            queryItems.append(URLQueryItem(name: "files", value: String(fileCount)))
        }

        // Only launch if we actually captured something shareable.
        guard queryItems.count > 2 else { return nil }
        components.queryItems = queryItems
        return components.url
    }

    /// Walks the UIResponder chain to open `ghast://share?...` on iOS 16–18+
    /// without invoking private selectors.
    private func openContainingApp(url: URL, completion: @escaping () -> Void) {
        var responder: UIResponder? = self
        while let current = responder {
            if let application = current as? UIApplication {
                application.open(url, options: [:]) { _ in
                    completion()
                }
                return
            }
            responder = current.next
        }

        // Fallback if UIApplication is not reachable on the responder chain.
        extensionContext?.open(url) { _ in
            completion()
        }
    }

    private func finishExtension() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }

    private static func deduplicatedText(_ parts: [String]) -> String {
        var seen = Set<String>()
        var ordered: [String] = []
        for part in parts where !part.isEmpty {
            if seen.insert(part).inserted {
                ordered.append(part)
            }
        }
        return ordered.joined(separator: "\n")
    }

    private static func extractFirstURL(in text: String) -> String? {
        guard !text.isEmpty,
              let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else {
            return nil
        }
        let range = NSRange(text.startIndex..<text.endIndex, in: text)
        return detector.firstMatch(in: text, options: [], range: range)?.url?.absoluteString
    }

    private static func stripURL(_ url: String?, from text: String) -> String? {
        guard !text.isEmpty else { return nil }
        let cleaned = url.map { text.replacingOccurrences(of: $0, with: "") } ?? text
        let trimmed = cleaned.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }
}
