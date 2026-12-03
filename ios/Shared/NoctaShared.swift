// Code partagé entre l'app et le widget : App Group, snapshot, niveaux de couleur.
import Foundation
import SwiftUI

enum NoctaShared {
    /// Identifiant de l'App Group, défini une seule fois dans le projet (réglage NOCTA_BUNDLE_ID).
    static var appGroup: String {
        Bundle.main.object(forInfoDictionaryKey: "NoctaAppGroup") as? String ?? "group.com.olascarl1.nocta"
    }

    static let snapshotKey = "nocta.widget"
    static let widgetKind = "NoctaSleep"

    static var defaults: UserDefaults? { UserDefaults(suiteName: appGroup) }

    static func loadSnapshot() -> WidgetSnapshot? {
        guard let data = defaults?.data(forKey: snapshotKey) else { return nil }
        return try? JSONDecoder().decode(WidgetSnapshot.self, from: data)
    }

    /// Enregistre le JSON envoyé par la web app (après validation du format).
    @discardableResult
    static func saveSnapshot(_ data: Data) -> Bool {
        guard (try? JSONDecoder().decode(WidgetSnapshot.self, from: data)) != nil else { return false }
        defaults?.set(data, forKey: snapshotKey)
        return true
    }
}

/// Même format que `widgetSnapshot()` dans js/storage.js
struct WidgetSnapshot: Codable {
    struct Night: Codable {
        let key: String
        let min: Double
        let bed: Double   // ms depuis 1970
        let wake: Double
        let level: String
    }
    struct Day: Codable {
        let key: String
        let min: Double?
        let level: String?
    }

    let updatedAt: String
    let last: Night?
    let week: [Day]
    let avg7: Double?
    let quality7: Double?
    let streak: Int
    let streakMin: Double

    static let placeholder = WidgetSnapshot(
        updatedAt: "",
        last: Night(key: "2026-11-30", min: 452, bed: 0, wake: 0, level: "blue"),
        week: [400, 375, 432, 445, 470, 425, 452].enumerated().map { i, m in
            Day(key: "2026-11-2\(4 + i)", min: Double(m), level: Level.forMinutes(Double(m)).id)
        },
        avg7: 428, quality7: 70, streak: 4, streakMin: 420
    )

    static let empty = WidgetSnapshot(updatedAt: "", last: nil, week: [], avg7: nil, quality7: nil, streak: 0, streakMin: 420)
}

struct Level {
    let id: String
    let name: String
    let label: String
    let color: Color

    /// Noms dans la langue de l'app (recalculés à chaque affichage du widget)
    static var all: [Level] {
        [
            Level(id: "red", name: L("Rouge"), label: L("Insuffisante"), color: Color(hex: 0xFF4D5E)),
            Level(id: "orange", name: L("Orange"), label: L("Courte"), color: Color(hex: 0xFF9F43)),
            Level(id: "yellow", name: L("Jaune"), label: L("Moyenne"), color: Color(hex: 0xFFD84D)),
            Level(id: "green", name: L("Vert"), label: L("Bonne"), color: Color(hex: 0x00C7BE)),
            Level(id: "blue", name: L("Bleu"), label: L("Excellente"), color: Color(hex: 0x2F6BFF)),
        ]
    }

    static func byId(_ id: String?) -> Level? { all.first { $0.id == id } }

    /// Barème « Méthode couleurs » (utilisé seulement pour l'aperçu du widget)
    static func forMinutes(_ m: Double) -> Level {
        let cuts: [Double] = [390, 405, 420, 435]
        return all[cuts.filter { m >= $0 }.count]
    }
}

enum NoctaColor {
    static let blue = Color(hex: 0x2F6BFF)
    static let violet = Color(hex: 0x8B5CF6)
    static let mint = Color(hex: 0x00C7BE)
    static let surface = Color(hex: 0x0B0B12)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

enum NoctaFormat {
    /// 437 → « 7h17 »
    static func duration(_ min: Double) -> String {
        var h = Int(min) / 60
        var m = Int((min - Double(h * 60)).rounded())
        if m == 60 { h += 1; m = 0 }
        return "\(h)h" + String(format: "%02d", m)
    }

    static func clock(_ ms: Double) -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        return f.string(from: Date(timeIntervalSince1970: ms / 1000))
    }

    /// Initiale du jour pour une clé « yyyy-MM-dd »
    static func dayLetter(_ key: String) -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        guard let d = f.date(from: key) else { return "·" }
        let letters = NoctaLang.isEnglish ? ["S", "M", "T", "W", "T", "F", "S"] : ["D", "L", "M", "M", "J", "V", "S"]
        return letters[Calendar.current.component(.weekday, from: d) - 1]
    }
}
