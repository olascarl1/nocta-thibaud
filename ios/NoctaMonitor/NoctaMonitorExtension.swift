// Extension DeviceActivityMonitor : iOS la réveille au début et à la fin de
// chaque plage, même quand Nocta est fermée.
//   filter-<id>  → applique / lève le blocage du filtre
//   pause-<id>   → fin d'une pause de 15 min : on rebloque
//   night-usage  → seuils de temps d'écran nocturne (5, 10, 15… min)
import DeviceActivity
import Foundation

class NoctaMonitorExtension: DeviceActivityMonitor {
    override func intervalDidStart(for activity: DeviceActivityName) {
        super.intervalDidStart(for: activity)
        if activity.rawValue.hasPrefix("filter-") { FilterEngine.reconcile() }
    }

    override func intervalDidEnd(for activity: DeviceActivityName) {
        super.intervalDidEnd(for: activity)
        if activity.rawValue.hasPrefix("pause-") {
            FilterEngine.endPause(activity)
        } else if activity.rawValue.hasPrefix("filter-") {
            FilterEngine.reconcile(ending: String(activity.rawValue.dropFirst("filter-".count)))
        }
    }

    override func eventDidReachThreshold(_ event: DeviceActivityEvent.Name, activity: DeviceActivityName) {
        super.eventDidReachThreshold(event, activity: activity)
        guard activity == FilterEngine.nightActivity,
              let m = Int(event.rawValue.dropFirst("usage-".count)) else { return }
        FilterStore.recordUsage(minutes: m, at: Date())
    }
}
