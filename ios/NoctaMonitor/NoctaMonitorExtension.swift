// Extension DeviceActivityMonitor : iOS la réveille au début et à la fin de
// chaque plage, et à chaque seuil de temps d'écran, même quand Nocta est fermée.
import DeviceActivity
import Foundation

class NoctaMonitorExtension: DeviceActivityMonitor {
    override func intervalDidStart(for activity: DeviceActivityName) {
        super.intervalDidStart(for: activity)
        let a = activity.rawValue
        if a.hasPrefix("limit-") || a.hasPrefix("opens-") {
            // Nouveau jour : compteurs à zéro (FilterStore.state le fait au changement de date)
            let id = FilterEngine.idFrom(activity)
            FilterStore.setState(FilterStore.state(id), for: id)
        }
        if a.hasPrefix("filter-") || a.hasPrefix("limit-") || a.hasPrefix("opens-") || a.hasPrefix("session-") {
            FilterEngine.reconcile()
        }
    }

    override func intervalDidEnd(for activity: DeviceActivityName) {
        super.intervalDidEnd(for: activity)
        let a = activity.rawValue
        if a.hasPrefix("pause-") {
            FilterEngine.endPause(activity)
        } else if a.hasPrefix("grant-") {
            FilterEngine.endGrant(activity)
        } else if a.hasPrefix("session-") {
            FilterEngine.stopSession(FilterEngine.idFrom(activity))
        } else if a.hasPrefix("filter-") {
            FilterEngine.reconcile(ending: FilterEngine.idFrom(activity))
        } else {
            FilterEngine.reconcile()
        }
    }

    override func eventDidReachThreshold(_ event: DeviceActivityEvent.Name, activity: DeviceActivityName) {
        super.eventDidReachThreshold(event, activity: activity)
        guard let m = Int(event.rawValue.split(separator: "-").last ?? "") else { return }
        if activity == FilterEngine.nightActivity {
            FilterStore.recordUsage(minutes: m, at: Date())
        } else if activity == FilterEngine.dayActivity {
            FilterStore.recordDayUsage(minutes: m, at: Date())
        } else if activity.rawValue.hasPrefix("limit-") {
            FilterEngine.recordLimitProgress(FilterEngine.idFrom(activity), minutes: m)
        }
    }
}
