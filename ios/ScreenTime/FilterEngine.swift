// Moteur de blocage partagé par l'app, l'extension DeviceActivityMonitor
// et l'extension d'écran de blocage (ShieldConfiguration).
//
// - Les filtres (nom, plage, jours, mode) sont écrits par la web app via le pont.
// - La sélection d'apps de chaque filtre (jetons opaques Apple) est stockée ici.
// - Chaque filtre a son propre ManagedSettingsStore et sa propre activité DeviceActivity.
import Foundation
import FamilyControls
import ManagedSettings
import DeviceActivity

struct FilterConfig: Codable, Identifiable {
    let id: String
    var name: String
    var start: String          // « HH:mm »
    var end: String
    var days: [Int]            // 0 = lundi … 6 = dimanche (jour du DÉBUT de la plage)
    var mode: String           // normal | strict
    var exceptionsPerWeek: Int
    var enabled: Bool
}

enum FilterStore {
    /// App Group partagé (sans dépendre de SwiftUI : l'extension moniteur est limitée en mémoire)
    private static var defaults: UserDefaults? {
        UserDefaults(suiteName: Bundle.main.object(forInfoDictionaryKey: "NoctaAppGroup") as? String ?? "group.com.olascarl1.nocta")
    }

    static func filters() -> [FilterConfig] {
        guard let data = defaults?.data(forKey: "nocta.filters") else { return [] }
        return (try? JSONDecoder().decode([FilterConfig].self, from: data)) ?? []
    }

    static func setFilters(_ data: Data) throws -> [FilterConfig] {
        let list = try JSONDecoder().decode([FilterConfig].self, from: data)
        defaults?.set(data, forKey: "nocta.filters")
        return list
    }

    static func selection(_ id: String) -> FamilyActivitySelection {
        guard let data = defaults?.data(forKey: "nocta.sel.\(id)"),
              let sel = try? JSONDecoder().decode(FamilyActivitySelection.self, from: data) else {
            return FamilyActivitySelection()
        }
        return sel
    }

    static func setSelection(_ sel: FamilyActivitySelection, for id: String) {
        if let data = try? JSONEncoder().encode(sel) { defaults?.set(data, forKey: "nocta.sel.\(id)") }
    }

    static func removeSelection(_ id: String) { defaults?.removeObject(forKey: "nocta.sel.\(id)") }

    static func pauseUntil(_ id: String) -> Date? {
        let t = defaults?.double(forKey: "nocta.pause.\(id)") ?? 0
        return t > 0 ? Date(timeIntervalSince1970: t) : nil
    }

    static func setPause(_ id: String, until: Date?) {
        if let until { defaults?.set(until.timeIntervalSince1970, forKey: "nocta.pause.\(id)") }
        else { defaults?.removeObject(forKey: "nocta.pause.\(id)") }
    }

    /// Identifiants des filtres connus (pour nettoyer les blocages des filtres supprimés)
    static var knownIds: [String] {
        get { defaults?.stringArray(forKey: "nocta.knownFilterIds") ?? [] }
        set { defaults?.set(newValue, forKey: "nocta.knownFilterIds") }
    }

    /// Temps d'écran nocturne par nuit : { "2026-11-30": { "minutes": 25, "last": ms } }
    static func usage() -> [String: [String: Double]] {
        guard let data = defaults?.data(forKey: "nocta.usage"),
              let u = try? JSONDecoder().decode([String: [String: Double]].self, from: data) else { return [:] }
        return u
    }

    static func recordUsage(minutes: Int, at date: Date) {
        let key = NightKey.of(date)
        var u = usage()
        let prev = u[key]?["minutes"] ?? 0
        guard Double(minutes) > prev else { return }
        u[key] = ["minutes": Double(minutes), "last": date.timeIntervalSince1970 * 1000]
        // On garde 120 nuits au maximum
        if u.count > 120 { for k in u.keys.sorted().prefix(u.count - 120) { u.removeValue(forKey: k) } }
        if let data = try? JSONEncoder().encode(u) { defaults?.set(data, forKey: "nocta.usage") }
    }
}

enum NightKey {
    /// Même règle que js/filters.js : avant midi → nuit de la veille
    static func of(_ date: Date, calendar: Calendar = .current) -> String {
        let day = calendar.component(.hour, from: date) < 12 ? calendar.date(byAdding: .day, value: -1, to: date)! : date
        let c = calendar.dateComponents([.year, .month, .day], from: day)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}

enum FilterEngine {
    static let center = DeviceActivityCenter()
    static let nightActivity = DeviceActivityName("night-usage")

    static func activity(_ id: String) -> DeviceActivityName { DeviceActivityName("filter-\(id)") }
    static func pauseActivity(_ id: String) -> DeviceActivityName { DeviceActivityName("pause-\(id)") }
    static func store(_ id: String) -> ManagedSettingsStore { ManagedSettingsStore(named: ManagedSettingsStore.Name("filter-\(id)")) }

    static func minutes(_ hhmm: String) -> Int {
        let p = hhmm.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 ? p[0] * 60 + p[1] : 0
    }

    static func components(_ m: Int) -> DateComponents {
        let x = ((m % 1440) + 1440) % 1440
        return DateComponents(hour: x / 60, minute: x % 60)
    }

    /// La plage du filtre contient-elle `date` ? (gère les plages qui passent minuit)
    static func isInWindow(_ f: FilterConfig, at date: Date = Date(), calendar: Calendar = .current) -> Bool {
        guard f.enabled else { return false }
        let now = calendar.component(.hour, from: date) * 60 + calendar.component(.minute, from: date)
        let s = minutes(f.start), e = minutes(f.end)
        var startDay: Date?
        if e > s { if now >= s && now < e { startDay = date } }
        else if now >= s { startDay = date }
        else if now < e { startDay = calendar.date(byAdding: .day, value: -1, to: date) }
        guard let startDay else { return false }
        let dow = (calendar.component(.weekday, from: startDay) + 5) % 7 // dimanche=1 → 6, lundi=2 → 0
        return f.days.contains(dow)
    }

    /// Applique ou lève le blocage de chaque filtre selon l'heure, les jours et les pauses.
    /// `ending` : filtre dont la plage vient de se terminer (on force la levée).
    static func reconcile(now: Date = Date(), ending: String? = nil) {
        let list = FilterStore.filters()
        for f in list {
            let paused = (FilterStore.pauseUntil(f.id) ?? .distantPast) > now
            if f.id != ending && isInWindow(f, at: now) && !paused { shield(f) }
            else { store(f.id).clearAllSettings() }
        }
        // Filtres supprimés : on lève leur blocage
        let ids = Set(list.map(\.id))
        for old in FilterStore.knownIds where !ids.contains(old) {
            store(old).clearAllSettings()
            FilterStore.setPause(old, until: nil)
        }
        FilterStore.knownIds = Array(ids)
    }

    static func shield(_ f: FilterConfig) {
        let sel = FilterStore.selection(f.id)
        let st = store(f.id)
        st.shield.applications = sel.applicationTokens.isEmpty ? nil : sel.applicationTokens
        st.shield.applicationCategories = sel.categoryTokens.isEmpty ? nil : .specific(sel.categoryTokens)
        st.shield.webDomains = sel.webDomainTokens.isEmpty ? nil : sel.webDomainTokens
        st.shield.webDomainCategories = sel.categoryTokens.isEmpty ? nil : .specific(sel.categoryTokens)
    }

    /// (Re)planifie toutes les plages auprès d'iOS, puis applique l'état courant.
    static func reschedule() throws {
        let list = FilterStore.filters()
        let wanted = Set(list.filter(\.enabled).map { activity($0.id) })
        let stale = center.activities.filter { $0.rawValue.hasPrefix("filter-") && !wanted.contains($0) }
        if !stale.isEmpty { center.stopMonitoring(stale) }
        for f in list where f.enabled {
            let schedule = DeviceActivitySchedule(
                intervalStart: components(minutes(f.start)),
                intervalEnd: components(minutes(f.end)),
                repeats: true
            )
            center.stopMonitoring([activity(f.id)])
            try center.startMonitoring(activity(f.id), during: schedule)
        }
        reconcile()
    }

    /// Pause de `minutes` (15 min minimum imposé par iOS) : blocage levé puis remis par l'extension.
    static func pause(_ id: String, minutes: Int) throws {
        let start = Date()
        let until = start.addingTimeInterval(Double(max(15, minutes)) * 60)
        FilterStore.setPause(id, until: until)
        store(id).clearAllSettings()
        let cal = Calendar.current
        let fields: Set<Calendar.Component> = [.year, .month, .day, .hour, .minute, .second]
        center.stopMonitoring([pauseActivity(id)])
        try center.startMonitoring(pauseActivity(id), during: DeviceActivitySchedule(
            intervalStart: cal.dateComponents(fields, from: start),
            intervalEnd: cal.dateComponents(fields, from: until),
            repeats: false
        ))
    }

    /// Mesure du temps d'écran nocturne : seuils toutes les 5 min, d'une heure avant le coucher au réveil.
    static func scheduleNightUsage(bed: String, wake: String) throws {
        center.stopMonitoring([nightActivity])
        let sel = FilterStore.selection("night")
        guard !(sel.applicationTokens.isEmpty && sel.categoryTokens.isEmpty && sel.webDomainTokens.isEmpty) else { return }
        var events: [DeviceActivityEvent.Name: DeviceActivityEvent] = [:]
        for m in stride(from: 5, through: 180, by: 5) {
            events[DeviceActivityEvent.Name("usage-\(m)")] = DeviceActivityEvent(
                applications: sel.applicationTokens,
                categories: sel.categoryTokens,
                webDomains: sel.webDomainTokens,
                threshold: DateComponents(minute: m)
            )
        }
        let schedule = DeviceActivitySchedule(
            intervalStart: components(minutes(bed) - 60),
            intervalEnd: components(minutes(wake)),
            repeats: true
        )
        try center.startMonitoring(nightActivity, during: schedule, events: events)
    }

    /// Fin de pause : appelée par l'extension quand l'activité « pause-<id> » se termine.
    static func endPause(_ activity: DeviceActivityName) {
        let id = String(activity.rawValue.dropFirst("pause-".count))
        FilterStore.setPause(id, until: nil)
        center.stopMonitoring([activity])
        reconcile()
    }

    /// Filtre actif qui bloque actuellement (pour l'écran de blocage)
    static func activeFilter(now: Date = Date()) -> FilterConfig? {
        FilterStore.filters().first { isInWindow($0, at: now) && (FilterStore.pauseUntil($0.id) ?? .distantPast) <= now }
    }
}
