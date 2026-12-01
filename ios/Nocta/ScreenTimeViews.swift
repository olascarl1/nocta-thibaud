// Vues natives qui affichent le rapport de temps d'écran (extension NoctaReport).
import SwiftUI
#if os(iOS)
import DeviceActivity

enum ScreenTimeFilter {
    static func today() -> DeviceActivityFilter {
        DeviceActivityFilter(segment: .daily(during: Calendar.current.dateInterval(of: .day, for: .now)!),
                             users: .all, devices: .init([.iPhone]))
    }

    static func lastDays(_ n: Int) -> DeviceActivityFilter {
        let cal = Calendar.current
        let end = cal.dateInterval(of: .day, for: .now)!.end
        let start = cal.date(byAdding: .day, value: -n, to: end)!
        return DeviceActivityFilter(segment: .daily(during: DateInterval(start: start, end: end)),
                                    users: .all, devices: .init([.iPhone]))
    }
}

/// Top 5 du jour, posé dans la carte « Temps d'écran » de la page Nuit.
struct TopAppsSlot: View {
    var refresh: Date
    let onTap: () -> Void

    var body: some View {
        DeviceActivityReport(.init("top5"), filter: ScreenTimeFilter.today())
            .id(refresh) // recharge les chiffres à chaque affichage de la page
            .overlay(Color.clear.contentShape(Rectangle()).onTapGesture(perform: onTap))
    }
}

/// Écran « Temps d'écran » : analyse des apps les plus chronophages.
struct ScreenTimeScreen: View {
    @State private var period = 0
    let onClose: () -> Void

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                Picker("Période", selection: $period) {
                    Text("Aujourd’hui").tag(0)
                    Text("7 jours").tag(1)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)

                DeviceActivityReport(.init("details"), filter: period == 0 ? ScreenTimeFilter.today() : ScreenTimeFilter.lastDays(7))
                    .id(period)
            }
            .navigationTitle("Temps d’écran")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { onClose() } label: { Label("Nuit", systemImage: "chevron.left") }
                        .labelStyle(.titleAndIcon)
                }
            }
        }
        .tint(Color(red: 0, green: 0.78, blue: 0.75))
    }
}
#endif
