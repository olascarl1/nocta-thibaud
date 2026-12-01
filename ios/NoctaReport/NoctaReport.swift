// Extension DeviceActivityReport : la seule à pouvoir lire le temps d'écran par app,
// le nombre d'ouvertures (pick-ups) et de notifications. iOS l'affiche dans Nocta,
// mais les données ne peuvent pas en sortir : tout l'affichage se fait ici.
//   « top5 »    : carte de la page Nuit (5 apps les plus utilisées aujourd'hui)
//   « details » : écran Temps d'écran (par temps, par notifications, par ouvertures)
import DeviceActivity
import ManagedSettings
import FamilyControls
import SwiftUI

@main
struct NoctaReport: DeviceActivityReportExtension {
    var body: some DeviceActivityReportScene {
        TopAppsReport { TopAppsView(data: $0) }
        DetailsReport { DetailsView(data: $0) }
    }
}

extension DeviceActivityReport.Context {
    static let top5 = Self("top5")
    static let details = Self("details")
}

// MARK: - Données

struct AppUsage: Identifiable {
    let id: String
    let token: ApplicationToken?
    let name: String
    var duration: TimeInterval
    var pickups: Int
    var notifications: Int
}

struct UsageData {
    var apps: [AppUsage] = []
    var total: TimeInterval = 0
    var pickups: Int = 0
    var notifications: Int = 0
    var days: Int = 1
}

/// Regroupe les segments (heures ou jours) par app
func collect(_ results: DeviceActivityResults<DeviceActivityData>) async -> UsageData {
    var byApp: [String: AppUsage] = [:]
    var out = UsageData()
    var segments = 0
    for await device in results {
        for await segment in device.activitySegments {
            segments += 1
            out.pickups += segment.totalPickupsWithoutApplicationActivity
            for await category in segment.categories {
                for await activity in category.applications {
                    let app = activity.application
                    let key = app.bundleIdentifier ?? app.localizedDisplayName ?? UUID().uuidString
                    var u = byApp[key] ?? AppUsage(id: key, token: app.token, name: app.localizedDisplayName ?? "App", duration: 0, pickups: 0, notifications: 0)
                    u.duration += activity.totalActivityDuration
                    u.pickups += activity.numberOfPickups
                    u.notifications += activity.numberOfNotifications
                    byApp[key] = u
                }
            }
        }
    }
    out.apps = Array(byApp.values)
    out.total = out.apps.reduce(0) { $0 + $1.duration }
    out.pickups += out.apps.reduce(0) { $0 + $1.pickups }
    out.notifications = out.apps.reduce(0) { $0 + $1.notifications }
    out.days = max(1, segments) // filtre en segments quotidiens : 1 = aujourd'hui, 7 = semaine
    return out
}

struct TopAppsReport: DeviceActivityReportScene {
    let context: DeviceActivityReport.Context = .top5
    let content: (UsageData) -> TopAppsView
    func makeConfiguration(representing data: DeviceActivityResults<DeviceActivityData>) async -> UsageData { await collect(data) }
}

struct DetailsReport: DeviceActivityReportScene {
    let context: DeviceActivityReport.Context = .details
    let content: (UsageData) -> DetailsView
    func makeConfiguration(representing data: DeviceActivityResults<DeviceActivityData>) async -> UsageData { await collect(data) }
}

// MARK: - Affichage

enum Palette {
    static let mint = Color(red: 0, green: 0.78, blue: 0.75)
    static let orange = Color(red: 1, green: 0.62, blue: 0.26)
    static let red = Color(red: 1, green: 0.30, blue: 0.37)
    static let blue = Color(red: 0.18, green: 0.42, blue: 1)
    static let violet = Color(red: 0.55, green: 0.36, blue: 0.96)

    /// Couleur d'une app selon son temps d'écran : orange > 1 h, rouge > 1 h 30
    static func forDuration(_ d: TimeInterval) -> Color {
        d > 90 * 60 ? red : d > 60 * 60 ? orange : mint
    }
}

func formatDuration(_ d: TimeInterval) -> String {
    let m = Int(d / 60)
    return m >= 60 ? "\(m / 60) h \(String(format: "%02d", m % 60))" : "\(m) min"
}

/// Icône + nom de l'app (fournis par iOS à partir du jeton)
struct AppTitle: View {
    let app: AppUsage
    var body: some View {
        HStack(spacing: 10) {
            if let token = app.token {
                Label(token).labelStyle(.iconOnly).frame(width: 28, height: 28)
            } else {
                RoundedRectangle(cornerRadius: 7).fill(.secondary.opacity(0.3)).frame(width: 28, height: 28)
            }
            Text(app.name).font(.system(size: 15, weight: .medium)).lineLimit(1)
        }
    }
}

struct UsageRow: View {
    let app: AppUsage
    let value: Double
    let maxValue: Double
    let label: String
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                AppTitle(app: app)
                Spacer(minLength: 8)
                Text(label).font(.system(size: 14, weight: .semibold)).monospacedDigit()
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(.secondary.opacity(0.15))
                    Capsule().fill(color).frame(width: max(6, geo.size.width * value / max(maxValue, 1)))
                }
            }
            .frame(height: 6)
        }
    }
}

/// Carte de la page Nuit : top 5 du jour
struct TopAppsView: View {
    let data: UsageData
    var body: some View {
        let top = data.apps.sorted { $0.duration > $1.duration }.prefix(5)
        let maxD = top.first?.duration ?? 1
        VStack(alignment: .leading, spacing: 12) {
            if top.isEmpty {
                Text("Pas encore de temps d’écran aujourd’hui.").font(.subheadline).foregroundStyle(.secondary)
            }
            ForEach(Array(top)) { app in
                UsageRow(app: app, value: app.duration, maxValue: maxD, label: formatDuration(app.duration), color: Palette.forDuration(app.duration))
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 2)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

/// Écran Temps d'écran : totaux + classements par temps, notifications, ouvertures
struct DetailsView: View {
    let data: UsageData

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 10) {
                    Tile(title: "Temps d’écran", value: formatDuration(data.total / Double(data.days)), sub: data.days > 1 ? "par jour" : "aujourd’hui", color: Palette.mint)
                    Tile(title: "Ouvertures", value: "\(data.pickups / data.days)", sub: data.days > 1 ? "par jour" : "aujourd’hui", color: Palette.blue)
                    Tile(title: "Notifs", value: "\(data.notifications / data.days)", sub: data.days > 1 ? "par jour" : "aujourd’hui", color: Palette.violet)
                }
                Ranking(title: "Les plus chronophages", icon: "hourglass", apps: data.apps, value: { $0.duration },
                        label: { formatDuration($0.duration) }, color: { Palette.forDuration($0.duration / Double(data.days)) })
                Ranking(title: "Le plus de notifications", icon: "bell.badge", apps: data.apps, value: { Double($0.notifications) },
                        label: { "\($0.notifications)" }, color: { _ in Palette.violet.opacity(0.4) }) // atténué : moins vif
                Ranking(title: "Les plus ouvertes", icon: "hand.tap", apps: data.apps, value: { Double($0.pickups) },
                        label: { "\($0.pickups)×" }, color: { _ in Palette.blue })
                Text("Données de Temps d’écran, lues sur ton iPhone. Elles ne quittent jamais l’appareil.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 30)
        }
    }
}

struct Tile: View {
    let title: String, value: String, sub: String, color: Color
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title.uppercased()).font(.system(size: 10, weight: .semibold)).foregroundStyle(.secondary)
            Text(value).font(.system(size: 20, weight: .bold, design: .rounded)).monospacedDigit().minimumScaleFactor(0.7).lineLimit(1)
            Text(sub).font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 16).fill(color.opacity(0.14)))
    }
}

struct Ranking: View {
    let title: String
    let icon: String
    let apps: [AppUsage]
    let value: (AppUsage) -> Double
    let label: (AppUsage) -> String
    let color: (AppUsage) -> Color

    var body: some View {
        let top = apps.filter { value($0) > 0 }.sorted { value($0) > value($1) }.prefix(5)
        let maxV = top.first.map(value) ?? 1
        VStack(alignment: .leading, spacing: 12) {
            Label(title, systemImage: icon).font(.system(size: 16, weight: .semibold))
            if top.isEmpty { Text("Aucune donnée").font(.subheadline).foregroundStyle(.secondary) }
            ForEach(Array(top)) { app in
                UsageRow(app: app, value: value(app), maxValue: maxV, label: label(app), color: color(app))
            }
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 20).fill(.secondary.opacity(0.08)))
    }
}
