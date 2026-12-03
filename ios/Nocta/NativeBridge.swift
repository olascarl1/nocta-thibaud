// Pont JavaScript ↔ Swift. Côté web : js/native.js
//   window.webkit.messageHandlers.nocta.postMessage({ action, ... }) → Promise
import Foundation
import WebKit
import HealthKit
import WidgetKit
import FamilyControls
import UserNotifications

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

        case "slot":
            // Emplacement réservé par la page pour le top 5 natif (coordonnées du document)
            let n = { (k: String) in (body[k] as? NSNumber)?.doubleValue ?? 0 }
            coordinator?.updateSlot(visible: body["visible"] as? Bool ?? false,
                                    frame: CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h")),
                                    tabbar: n("tabbar"))
            replyHandler(true, nil)

        case "openScreenTime":
            coordinator?.presentScreenTime()
            replyHandler(true, nil)

        case "systemScheme":
            replyHandler(coordinator?.systemScheme() ?? "dark", nil)

        case "setLang":
            // Langue retenue par la web app : le widget et l'écran de blocage la suivent
            NoctaLang.save(body["lang"] as? String ?? "fr")
            WidgetCenter.shared.reloadAllTimelines()
            replyHandler(true, nil)

        case "setTheme":
            coordinator?.setTheme(body["theme"] as? String ?? "dark")
            replyHandler(true, nil)

        case "widgetInfo":
            // Widgets Nocta actuellement installés (écran d'accueil ou verrouillé)
            WidgetCenter.shared.getCurrentConfigurations { result in
                let families = ((try? result.get()) ?? [])
                    .filter { $0.kind == NoctaShared.widgetKind }
                    .map { String(describing: $0.family) }
                DispatchQueue.main.async { replyHandler(families, nil) }
            }

        // --- Temps d'écran : filtres de blocage ---------------------------------
        case "stStatus":
            // Au lancement, iOS renvoie « notDetermined » le temps de charger le vrai statut :
            // on patiente jusqu'à 2 s avant de répondre.
            Task { @MainActor in
                for _ in 0..<20 where AuthorizationCenter.shared.authorizationStatus == .notDetermined {
                    try? await Task.sleep(nanoseconds: 100_000_000)
                }
                replyHandler(Self.statusString(AuthorizationCenter.shared.authorizationStatus), nil)
            }

        case "stAuthorize":
            Task { @MainActor in
                do {
                    try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
                } catch {
                    // Refus ou annulation : on renvoie simplement le statut
                }
                if AuthorizationCenter.shared.authorizationStatus == .approved { await Self.askNotifications() }
                replyHandler(Self.statusString(AuthorizationCenter.shared.authorizationStatus), nil)
            }

        case "pickApps":
            guard let id = body["id"] as? String else { return replyHandler(nil, "id manquant") }
            let title = body["title"] as? String ?? "Apps"
            guard let coordinator else { return replyHandler(nil, "Fenêtre indisponible") }
            coordinator.presentPicker(id: id, title: title) { sel in
                guard let sel else { return replyHandler(nil, nil) } // annulé
                replyHandler([
                    "apps": sel.applicationTokens.count,
                    "categories": sel.categoryTokens.count,
                    "domains": sel.webDomainTokens.count,
                ], nil)
            }

        case "saveFilters":
            guard let json = body["json"] as? String else { return replyHandler(nil, "filtres manquants") }
            do {
                let previous = FilterStore.knownIds // avant reconcile(), qui met cette liste à jour
                let list = try FilterStore.setFilters(Data(json.utf8))
                if !list.isEmpty { Task { await Self.askNotifications() } }
                if AuthorizationCenter.shared.authorizationStatus == .approved {
                    try FilterEngine.reschedule()
                    try FilterEngine.scheduleUsage(bed: body["bed"] as? String ?? "23:00", wake: body["wake"] as? String ?? "07:00")
                } else {
                    FilterEngine.reconcile()
                }
                // Nettoie les sélections des filtres supprimés
                let ids = Set(list.map(\.id))
                for old in previous where !ids.contains(old) { FilterStore.removeSelection(old) }
                replyHandler(true, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }

        case "pauseFilter":
            guard let id = body["id"] as? String else { return replyHandler(nil, "id manquant") }
            do {
                try FilterEngine.pause(id, minutes: (body["minutes"] as? NSNumber)?.intValue ?? 15)
                replyHandler(true, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }

        case "usage":
            replyHandler(FilterStore.usage(), nil)

        case "dayUsage":
            replyHandler(FilterStore.dayUsage(), nil)

        case "ruleStates":
            replyHandler(FilterEngine.states(), nil)

        case "startSession":
            guard let id = body["id"] as? String else { return replyHandler(nil, "id manquant") }
            do {
                try FilterEngine.startSession(id, minutes: (body["minutes"] as? NSNumber)?.intValue ?? 25)
                replyHandler(true, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }

        case "stopSession":
            guard let id = body["id"] as? String else { return replyHandler(nil, "id manquant") }
            FilterEngine.stopSession(id)
            replyHandler(true, nil)

        case "pauses":
            var out: [String: Double] = [:]
            for f in FilterStore.filters() {
                if let until = FilterStore.pauseUntil(f.id), until > Date() { out[f.id] = until.timeIntervalSince1970 * 1000 }
            }
            replyHandler(out, nil)

        default:
            replyHandler(nil, "Action inconnue : \(action)")
        }
    }
}

extension NativeBridge {
    /// Notifications : utilisées par le bouton « Ouvrir Nocta » de l'écran de blocage.
    /// iOS ne pose la question qu'une fois ; ensuite l'appel ne fait rien.
    static func askNotifications() async {
        let center = UNUserNotificationCenter.current()
        guard await center.notificationSettings().authorizationStatus == .notDetermined else { return }
        _ = try? await center.requestAuthorization(options: [.alert, .sound])
    }

    static func statusString(_ s: AuthorizationStatus) -> String {
        switch s {
        case .approved: return "approved"
        case .denied: return "denied"
        default: return "notDetermined"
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
