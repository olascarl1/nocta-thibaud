// Moteur des règles de temps d'écran, partagé par l'app et ses extensions
// (DeviceActivityMonitor, ShieldConfiguration, ShieldAction).
//
// 4 types de règles, chacune avec son propre ManagedSettingsStore :
//   schedule : bloque sur une plage horaire (activité « filter-<id> »)
//   limit    : X min par jour ; seuils toutes les 5 min (activité « limit-<id> », 00:00 → 23:59)
//   opens    : X ouvertures par jour ; bloqué hors ouvertures (activité « opens-<id> ») ;
//              une ouverture se fait depuis l'écran de blocage (extension ShieldAction)
//   session  : minuteur de focus démarré depuis l'app (activité « session-<id> »)
// Déblocages temporaires : « pause-<id> » (pause, +15 min, exception), « grant-<id> » (ouverture).
// Mesures : « night-usage » (temps d'écran autour du coucher) et « day-usage » (journée).
import Foundation
import FamilyControls
import ManagedSettings
import DeviceActivity

struct FilterConfig: Codable, Identifiable {
    let id: String
    var type: String?          // schedule | limit | opens | session (nil = schedule, anciens filtres)
    var name: String
    var start: String          // « HH:mm » (planning)
    var end: String
    var days: [Int]            // 0 = lundi … 6 = dimanche
    var mode: String           // normal | strict
    var exceptionsPerWeek: Int
    var enabled: Bool
    var limitMin: Int?
    var maxOpens: Int?
    var durationMin: Int?
    var allApps: Bool?

    var kind: String { type ?? "schedule" }
}

/// État du jour d'une règle (remis à zéro à minuit pour limit/opens)
struct RuleState: Codable {
    var day: String = ""
    var usedMin: Int = 0
    var limitReached: Bool = false
    var opens: Int = 0
    var grantUntil: Double = 0     // secondes depuis 1970
    var sessionUntil: Double = 0
}

enum FilterStore {
    /// App Group partagé (sans dépendre de SwiftUI : l'extension moniteur est limitée en mémoire)
    static var defaults: UserDefaults? {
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

    /// État du jour (les compteurs repartent de zéro quand la date change)
    static func state(_ id: String, now: Date = Date()) -> RuleState {
        var rs = (defaults?.data(forKey: "nocta.rs.\(id)")).flatMap { try? JSONDecoder().decode(RuleState.self, from: $0) } ?? RuleState()
        let today = DayKey.of(now)
        if rs.day != today { rs.day = today; rs.usedMin = 0; rs.limitReached = false; rs.opens = 0 }
        return rs
    }

    static func setState(_ rs: RuleState, for id: String) {
        if let data = try? JSONEncoder().encode(rs) { defaults?.set(data, forKey: "nocta.rs.\(id)") }
    }

    static func updateState(_ id: String, _ change: (inout RuleState) -> Void) {
        var rs = state(id)
        change(&rs)
        setState(rs, for: id)
    }

    /// Identifiants des règles connues (pour lever les blocages des règles supprimées)
    static var knownIds: [String] {
        get { defaults?.stringArray(forKey: "nocta.knownFilterIds") ?? [] }
        set { defaults?.set(newValue, forKey: "nocta.knownFilterIds") }
    }

    // --- Mesures de temps d'écran -------------------------------------------------

    /// Temps d'écran nocturne par nuit : { "2026-11-30": { "minutes": 25, "last": ms } }
    static func usage() -> [String: [String: Double]] {
        guard let data = defaults?.data(forKey: "nocta.usage"),
              let u = try? JSONDecoder().decode([String: [String: Double]].self, from: data) else { return [:] }
        return u
    }

    static func recordUsage(minutes: Int, at date: Date) {
        let key = NightKey.of(date)
        var u = usage()
        guard Double(minutes) > (u[key]?["minutes"] ?? 0) else { return }
        u[key] = ["minutes": Double(minutes), "last": date.timeIntervalSince1970 * 1000]
        if u.count > 120 { for k in u.keys.sorted().prefix(u.count - 120) { u.removeValue(forKey: k) } }
        if let data = try? JSONEncoder().encode(u) { defaults?.set(data, forKey: "nocta.usage") }
    }

    /// Temps d'écran par journée : { "2026-12-01": 185 }
    static func dayUsage() -> [String: Int] {
        guard let data = defaults?.data(forKey: "nocta.dayUsage"),
              let u = try? JSONDecoder().decode([String: Int].self, from: data) else { return [:] }
        return u
    }

    static func recordDayUsage(minutes: Int, at date: Date) {
        let key = DayKey.of(date)
        var u = dayUsage()
        guard minutes > (u[key] ?? 0) else { return }
        u[key] = minutes
        if u.count > 120 { for k in u.keys.sorted().prefix(u.count - 120) { u.removeValue(forKey: k) } }
        if let data = try? JSONEncoder().encode(u) { defaults?.set(data, forKey: "nocta.dayUsage") }
    }
}

enum DayKey {
    static func of(_ date: Date, calendar: Calendar = .current) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}

enum NightKey {
    /// Même règle que js/filters.js : avant midi → nuit de la veille
    static func of(_ date: Date, calendar: Calendar = .current) -> String {
        let day = calendar.component(.hour, from: date) < 12 ? calendar.date(byAdding: .day, value: -1, to: date)! : date
        return DayKey.of(day, calendar: calendar)
    }
}

enum FilterEngine {
    static let center = DeviceActivityCenter()
    static let nightActivity = DeviceActivityName("night-usage")
    static let dayActivity = DeviceActivityName("day-usage")
    static let openMinutes = 10

    static func name(_ prefix: String, _ id: String) -> DeviceActivityName { DeviceActivityName("\(prefix)-\(id)") }
    static func store(_ id: String) -> ManagedSettingsStore { ManagedSettingsStore(named: ManagedSettingsStore.Name("filter-\(id)")) }
    static func idFrom(_ activity: DeviceActivityName) -> String {
        String(activity.rawValue.split(separator: "-", maxSplits: 1).last ?? "")
    }

    static func minutes(_ hhmm: String) -> Int {
        let p = hhmm.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 ? p[0] * 60 + p[1] : 0
    }

    static func components(_ m: Int) -> DateComponents {
        let x = ((m % 1440) + 1440) % 1440
        return DateComponents(hour: x / 60, minute: x % 60)
    }

    static func weekday(_ date: Date, calendar: Calendar = .current) -> Int {
        (calendar.component(.weekday, from: date) + 5) % 7 // dimanche=1 → 6, lundi=2 → 0
    }

    /// Plage Planning en cours ? (gère les plages qui passent minuit)
    static func isInWindow(_ f: FilterConfig, at date: Date = Date(), calendar: Calendar = .current) -> Bool {
        guard f.enabled, f.kind == "schedule" else { return false }
        let now = calendar.component(.hour, from: date) * 60 + calendar.component(.minute, from: date)
        let s = minutes(f.start), e = minutes(f.end)
        var startDay: Date?
        if e > s { if now >= s && now < e { startDay = date } }
        else if now >= s { startDay = date }
        else if now < e { startDay = calendar.date(byAdding: .day, value: -1, to: date) }
        guard let startDay else { return false }
        return f.days.contains(weekday(startDay, calendar: calendar))
    }

    static func dayActive(_ f: FilterConfig, at date: Date = Date()) -> Bool {
        f.enabled && f.days.contains(weekday(date))
    }

    /// La règle doit-elle bloquer maintenant ?
    static func shouldShield(_ f: FilterConfig, now: Date = Date()) -> Bool {
        guard f.enabled else { return false }
        if (FilterStore.pauseUntil(f.id) ?? .distantPast) > now { return false }
        let rs = FilterStore.state(f.id, now: now)
        switch f.kind {
        case "limit": return dayActive(f, at: now) && rs.limitReached
        case "opens": return dayActive(f, at: now) && rs.grantUntil <= now.timeIntervalSince1970
        case "session": return rs.sessionUntil > now.timeIntervalSince1970
        default: return isInWindow(f, at: now)
        }
    }

    /// Applique ou lève le blocage de chaque règle. `ending` : règle dont la plage vient de finir.
    static func reconcile(now: Date = Date(), ending: String? = nil) {
        let list = FilterStore.filters()
        for f in list {
            if f.id != ending && shouldShield(f, now: now) { shield(f) } else { store(f.id).clearAllSettings() }
        }
        let ids = Set(list.map(\.id))
        for old in FilterStore.knownIds where !ids.contains(old) {
            store(old).clearAllSettings()
            FilterStore.setPause(old, until: nil)
        }
        FilterStore.knownIds = Array(ids)
    }

    static func shield(_ f: FilterConfig) {
        let st = store(f.id)
        if f.kind == "session" && f.allApps == true {
            st.shield.applicationCategories = .all()
            st.shield.webDomainCategories = .all()
            return
        }
        let sel = FilterStore.selection(f.id)
        st.shield.applications = sel.applicationTokens.isEmpty ? nil : sel.applicationTokens
        st.shield.applicationCategories = sel.categoryTokens.isEmpty ? nil : .specific(sel.categoryTokens)
        st.shield.webDomains = sel.webDomainTokens.isEmpty ? nil : sel.webDomainTokens
        st.shield.webDomainCategories = sel.categoryTokens.isEmpty ? nil : .specific(sel.categoryTokens)
    }

    private static let allDay = DeviceActivitySchedule(intervalStart: DateComponents(hour: 0, minute: 0),
                                                       intervalEnd: DateComponents(hour: 23, minute: 59), repeats: true)

    /// (Re)planifie toutes les règles auprès d'iOS, puis applique l'état courant.
    static func reschedule() throws {
        let list = FilterStore.filters()
        let prefixes = ["filter-", "limit-", "opens-"]
        var wanted = Set<DeviceActivityName>()
        for f in list where f.enabled {
            switch f.kind {
            case "schedule": wanted.insert(name("filter", f.id))
            case "limit": wanted.insert(name("limit", f.id))
            case "opens": wanted.insert(name("opens", f.id))
            default: break
            }
        }
        let stale = center.activities.filter { a in prefixes.contains { a.rawValue.hasPrefix($0) } && !wanted.contains(a) }
        if !stale.isEmpty { center.stopMonitoring(stale) }

        for f in list where f.enabled {
            switch f.kind {
            case "schedule":
                center.stopMonitoring([name("filter", f.id)])
                try center.startMonitoring(name("filter", f.id), during: DeviceActivitySchedule(
                    intervalStart: components(minutes(f.start)), intervalEnd: components(minutes(f.end)), repeats: true))
            case "limit":
                // Seuils toutes les 5 min jusqu'à la limite : progression + blocage quand atteinte
                let sel = FilterStore.selection(f.id)
                let limit = max(5, f.limitMin ?? 30)
                var events: [DeviceActivityEvent.Name: DeviceActivityEvent] = [:]
                for m in stride(from: 5, through: limit, by: 5) {
                    events[DeviceActivityEvent.Name("used-\(m)")] = DeviceActivityEvent(
                        applications: sel.applicationTokens, categories: sel.categoryTokens,
                        webDomains: sel.webDomainTokens, threshold: DateComponents(minute: m))
                }
                if limit % 5 != 0 {
                    events[DeviceActivityEvent.Name("used-\(limit)")] = DeviceActivityEvent(
                        applications: sel.applicationTokens, categories: sel.categoryTokens,
                        webDomains: sel.webDomainTokens, threshold: DateComponents(minute: limit))
                }
                center.stopMonitoring([name("limit", f.id)])
                try center.startMonitoring(name("limit", f.id), during: allDay, events: events)
            case "opens":
                center.stopMonitoring([name("opens", f.id)])
                try center.startMonitoring(name("opens", f.id), during: allDay)
            default:
                break // les sessions démarrent à la demande
            }
        }
        reconcile()
    }

    /// Plage ponctuelle de `minutes` à partir de maintenant. iOS impose 15 min minimum :
    /// pour plus court, la plage commence dans le passé et finit bien à l'heure voulue.
    static func scheduleOneOff(_ activity: DeviceActivityName, minutes: Int) throws -> Date {
        let now = Date()
        let until = now.addingTimeInterval(Double(max(1, minutes)) * 60)
        let start = minutes < 15 ? until.addingTimeInterval(-15 * 60) : now
        let cal = Calendar.current
        let fields: Set<Calendar.Component> = [.year, .month, .day, .hour, .minute, .second]
        center.stopMonitoring([activity])
        try center.startMonitoring(activity, during: DeviceActivitySchedule(
            intervalStart: cal.dateComponents(fields, from: start),
            intervalEnd: cal.dateComponents(fields, from: until),
            repeats: false
        ))
        return until
    }

    /// Déblocage temporaire (pause, +15 min, ouverture en plus, exception)
    static func pause(_ id: String, minutes: Int) throws {
        let until = try scheduleOneOff(name("pause", id), minutes: minutes)
        FilterStore.setPause(id, until: until)
        store(id).clearAllSettings()
    }

    static func endPause(_ activity: DeviceActivityName) {
        FilterStore.setPause(idFrom(activity), until: nil)
        center.stopMonitoring([activity])
        reconcile()
    }

    // --- Sessions ------------------------------------------------------------------

    static func startSession(_ id: String, minutes: Int) throws {
        let until = try scheduleOneOff(name("session", id), minutes: minutes)
        FilterStore.updateState(id) { $0.sessionUntil = until.timeIntervalSince1970 }
        FilterStore.setPause(id, until: nil)
        reconcile()
    }

    static func stopSession(_ id: String) {
        FilterStore.updateState(id) { $0.sessionUntil = 0 }
        center.stopMonitoring([name("session", id)])
        reconcile()
    }

    // --- Limite d'ouvertures -------------------------------------------------------

    static func opensLeft(_ f: FilterConfig) -> Int {
        max(0, (f.maxOpens ?? 0) - FilterStore.state(f.id).opens)
    }

    /// Ouverture demandée depuis l'écran de blocage : accès de 10 min si le quota le permet.
    @discardableResult
    static func grantOpen(_ id: String) -> Bool {
        guard let f = FilterStore.filters().first(where: { $0.id == id }), f.kind == "opens", opensLeft(f) > 0 else { return false }
        guard let until = try? scheduleOneOff(name("grant", id), minutes: openMinutes) else { return false }
        FilterStore.updateState(id) { rs in
            rs.opens += 1
            rs.grantUntil = until.timeIntervalSince1970
        }
        store(id).clearAllSettings()
        return true
    }

    static func endGrant(_ activity: DeviceActivityName) {
        FilterStore.updateState(idFrom(activity)) { $0.grantUntil = 0 }
        center.stopMonitoring([activity])
        reconcile()
    }

    // --- Mesures ---------------------------------------------------------------------

    /// Temps d'écran : seuils toutes les 5 min autour du coucher, toutes les 15 min sur la journée.
    static func scheduleUsage(bed: String, wake: String) throws {
        center.stopMonitoring([nightActivity, dayActivity])
        let sel = FilterStore.selection("night")
        guard !(sel.applicationTokens.isEmpty && sel.categoryTokens.isEmpty && sel.webDomainTokens.isEmpty) else { return }
        func events(_ prefix: String, every: Int, upTo: Int) -> [DeviceActivityEvent.Name: DeviceActivityEvent] {
            var out: [DeviceActivityEvent.Name: DeviceActivityEvent] = [:]
            for m in stride(from: every, through: upTo, by: every) {
                out[DeviceActivityEvent.Name("\(prefix)-\(m)")] = DeviceActivityEvent(
                    applications: sel.applicationTokens, categories: sel.categoryTokens,
                    webDomains: sel.webDomainTokens, threshold: DateComponents(minute: m))
            }
            return out
        }
        try center.startMonitoring(nightActivity, during: DeviceActivitySchedule(
            intervalStart: components(minutes(bed) - 60), intervalEnd: components(minutes(wake)), repeats: true),
            events: events("usage", every: 5, upTo: 180))
        try center.startMonitoring(dayActivity, during: allDay, events: events("day", every: 15, upTo: 720))
    }

    /// Seuil de la limite de temps atteint (extension moniteur)
    static func recordLimitProgress(_ id: String, minutes m: Int) {
        guard let f = FilterStore.filters().first(where: { $0.id == id }) else { return }
        FilterStore.updateState(id) { rs in
            rs.usedMin = max(rs.usedMin, m)
            if m >= (f.limitMin ?? 30) { rs.limitReached = true }
        }
        reconcile()
    }

    /// Règle qui bloque actuellement cette app (écran de blocage, bouton « Ouvrir »)
    static func rule(application: ApplicationToken? = nil, category: ActivityCategoryToken? = nil,
                     webDomain: WebDomainToken? = nil, now: Date = Date()) -> FilterConfig? {
        let active = FilterStore.filters().filter { shouldShield($0, now: now) }
        let direct = active.first { f in
            let sel = FilterStore.selection(f.id)
            if let application, sel.applicationTokens.contains(application) { return true }
            if let category, sel.categoryTokens.contains(category) { return true }
            if let webDomain, sel.webDomainTokens.contains(webDomain) { return true }
            return false
        }
        // App bloquée via sa catégorie : on prend une règle active (en priorité une limite d'ouvertures)
        return direct ?? active.first { $0.kind == "opens" } ?? active.first
    }

    /// État de chaque règle pour l'app (ms, comme en JavaScript)
    static func states() -> [String: [String: Any]] {
        var out: [String: [String: Any]] = [:]
        for f in FilterStore.filters() {
            let rs = FilterStore.state(f.id)
            out[f.id] = ["day": rs.day, "usedMin": rs.usedMin, "limitReached": rs.limitReached, "opens": rs.opens,
                         "grantUntil": rs.grantUntil * 1000, "sessionUntil": rs.sessionUntil * 1000]
        }
        return out
    }
}
