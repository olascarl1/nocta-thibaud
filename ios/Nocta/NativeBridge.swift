// Pont JavaScript ↔ Swift. Côté web : js/native.js
//   window.webkit.messageHandlers.nocta.postMessage({ action, ... }) → Promise
import Foundation
import WebKit
import HealthKit
import WidgetKit

final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var coordinator: WebAppCoordinator?
    private let health = HealthSleepStore()

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let action = body["action"] as? String else {
            return replyHandler(nil, "Message invalide")
        }

        switch action {
        case "info":
            replyHandler(["platform": "ios", "health": HKHealthStore.isHealthDataAvailable()], nil)

        case "saveState":
            // Copie de sécurité de l'état complet (réglages + nuits)
            guard let state = body["state"] as? String else { return replyHandler(nil, "state manquant") }
            StateStore.save(state)
            replyHandler(true, nil)

        case "widgetSnapshot":
            guard let json = body["json"] as? String, let data = json.data(using: .utf8),
                  NoctaShared.saveSnapshot(data) else { return replyHandler(nil, "snapshot invalide") }
            WidgetCenter.shared.reloadTimelines(ofKind: NoctaShared.widgetKind)
            replyHandler(true, nil)

        case "healthAuthorize":
            Task { @MainActor in
                do {
                    try await self.health.requestAuthorization()
                    replyHandler(true, nil)
                } catch {
                    replyHandler(nil, error.localizedDescription)
                }
            }

        case "healthSleep":
            let days = (body["days"] as? NSNumber)?.intValue ?? 30
            let latency = (body["latencyMin"] as? NSNumber)?.doubleValue ?? 12
            Task { @MainActor in
                do {
                    let nights = try await self.health.nights(days: days, latencyMin: latency)
                    replyHandler(nights.map(\.dictionary), nil)
                } catch {
                    replyHandler(nil, error.localizedDescription)
                }
            }

        case "shareFile":
            guard let name = body["name"] as? String, let text = body["text"] as? String else {
                return replyHandler(nil, "fichier invalide")
            }
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            do {
                try text.write(to: url, atomically: true, encoding: .utf8)
                coordinator?.share(fileURL: url)
                replyHandler(true, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }

        default:
            replyHandler(nil, "Action inconnue : \(action)")
        }
    }
}

/// Copie JSON de l'état de la web app dans Application Support.
enum StateStore {
    private static var url: URL? {
        guard let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return nil }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("nocta-state.json")
    }

    static func save(_ json: String) {
        guard let url, (try? JSONSerialization.jsonObject(with: Data(json.utf8))) != nil else { return }
        try? json.write(to: url, atomically: true, encoding: .utf8)
    }

    /// Renvoie le JSON brut (déjà validé) ou nil.
    static func load() -> String? {
        guard let url, let data = try? Data(contentsOf: url),
              (try? JSONSerialization.jsonObject(with: data)) != nil else { return nil }
        return String(data: data, encoding: .utf8)
    }
}
