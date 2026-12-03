// Widget Nocta : écran d'accueil (petit, moyen) et écran verrouillé.
// Lit le snapshot JSON écrit par l'app dans l'App Group.
import WidgetKit
import SwiftUI

struct SleepEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
}

struct SleepProvider: TimelineProvider {
    func placeholder(in context: Context) -> SleepEntry {
        SleepEntry(date: .now, snapshot: .placeholder)
    }

    func getSnapshot(in context: Context, completion: @escaping (SleepEntry) -> Void) {
        let snap = NoctaShared.loadSnapshot()
        completion(SleepEntry(date: .now, snapshot: snap?.last == nil && context.isPreview ? .placeholder : snap ?? .placeholder))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<SleepEntry>) -> Void) {
        let entry = SleepEntry(date: .now, snapshot: NoctaShared.loadSnapshot() ?? .empty)
        // L'app recharge le widget à chaque nouvelle nuit ; ceci n'est qu'un filet de sécurité.
        let next = Calendar.current.date(byAdding: .hour, value: 2, to: .now)!
        completion(Timeline(entries: [entry], policy: .after(next)))
    }
}

@main
struct NoctaWidgetBundle: WidgetBundle {
    var body: some Widget { SleepWidget() }
}

struct SleepWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: NoctaShared.widgetKind, provider: SleepProvider()) { entry in
            SleepWidgetView(entry: entry)
                .containerBackground(for: .widget) { NoctaColor.surface }
        }
        .configurationDisplayName(L("Ma nuit"))
        .description(L("Durée, couleur et série de ta dernière nuit."))
        .supportedFamilies(Self.families)
    }

    static var families: [WidgetFamily] {
        #if os(iOS)
        [.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline]
        #else
        [.systemSmall, .systemMedium]
        #endif
    }
}

struct SleepWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: SleepEntry

    var body: some View {
        switch family {
        case .systemMedium: MediumView(snap: entry.snapshot)
        #if os(iOS)
        case .accessoryCircular: CircularView(snap: entry.snapshot)
        case .accessoryRectangular: RectangularView(snap: entry.snapshot)
        case .accessoryInline: InlineView(snap: entry.snapshot)
        #endif
        default: SmallView(snap: entry.snapshot)
        }
    }
}

// MARK: - Écran d'accueil

struct EmptyNightView: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: "moon.stars.fill").foregroundStyle(NoctaColor.violet)
            Text(L("Ouvre Nocta pour synchroniser ta nuit"))
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(.white.opacity(0.7))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct SmallView: View {
    let snap: WidgetSnapshot

    var body: some View {
        if let last = snap.last, let lv = Level.byId(last.level) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Circle().fill(lv.color).frame(width: 9, height: 9).shadow(color: lv.color, radius: 4)
                    Text(L("CETTE NUIT")).font(.system(size: 11, weight: .semibold)).foregroundStyle(.white.opacity(0.5))
                }
                Spacer(minLength: 0)
                Text(NoctaFormat.duration(last.min))
                    .font(.system(size: 34, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                    .minimumScaleFactor(0.7)
                Text(verbatim: "\(lv.name) · \(lv.label)")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(lv.color)
                HStack(spacing: 3) {
                    Image(systemName: "flame.fill").foregroundStyle(NoctaColor.mint)
                    Text(LF(snap.streak > 1 ? "%d nuits" : "%d nuit", snap.streak))
                }
                .font(.system(size: 12))
                .foregroundStyle(.white.opacity(0.65))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else {
            EmptyNightView()
        }
    }
}

struct MediumView: View {
    let snap: WidgetSnapshot

    var body: some View {
        HStack(spacing: 14) {
            SmallView(snap: snap)
            VStack(spacing: 8) {
                WeekBars(days: snap.week)
                HStack {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(L("Moy. 7 j")).foregroundStyle(.white.opacity(0.5))
                        Text(snap.avg7.map(NoctaFormat.duration) ?? "—").bold().foregroundStyle(.white)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(L("Qualité")).foregroundStyle(.white.opacity(0.5))
                        Text(snap.quality7.map { "\(Int($0)) %" } ?? "—").bold().foregroundStyle(.white)
                    }
                }
                .font(.system(size: 11))
                .monospacedDigit()
            }
        }
    }
}

struct WeekBars: View {
    let days: [WidgetSnapshot.Day]

    var body: some View {
        let maxMin = max(480, days.compactMap(\.min).max() ?? 0)
        HStack(alignment: .bottom, spacing: 5) {
            ForEach(Array(days.enumerated()), id: \.offset) { _, day in
                VStack(spacing: 3) {
                    GeometryReader { geo in
                        ZStack(alignment: .bottom) {
                            RoundedRectangle(cornerRadius: 4).fill(.white.opacity(0.06))
                            if let m = day.min, let lv = Level.byId(day.level) {
                                RoundedRectangle(cornerRadius: 4)
                                    .fill(lv.color)
                                    .frame(height: max(6, geo.size.height * m / maxMin))
                            }
                        }
                    }
                    Text(NoctaFormat.dayLetter(day.key))
                        .font(.system(size: 9, weight: .semibold))
                        .foregroundStyle(.white.opacity(0.45))
                }
            }
        }
    }
}

// MARK: - Écran verrouillé

#if os(iOS)
struct CircularView: View {
    let snap: WidgetSnapshot

    var body: some View {
        if let last = snap.last {
            Gauge(value: min(last.min, 480), in: 0...480) {
                Image(systemName: "moon.fill")
            } currentValueLabel: {
                Text(NoctaFormat.duration(last.min)).font(.system(size: 12, weight: .bold)).minimumScaleFactor(0.6)
            }
            .gaugeStyle(.accessoryCircularCapacity)
        } else {
            Image(systemName: "moon.zzz")
        }
    }
}

struct RectangularView: View {
    let snap: WidgetSnapshot

    var body: some View {
        if let last = snap.last, let lv = Level.byId(last.level) {
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: "\(NoctaFormat.duration(last.min)) · \(lv.name)").font(.headline)
                Text("\(NoctaFormat.clock(last.bed)) → \(NoctaFormat.clock(last.wake))")
                Text(LF(snap.streak > 1 ? "%d nuits d’affilée" : "%d nuit d’affilée", snap.streak))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            Text(L("Nocta : aucune nuit"))
        }
    }
}

struct InlineView: View {
    let snap: WidgetSnapshot

    var body: some View {
        if let last = snap.last, let lv = Level.byId(last.level) {
            Label("\(NoctaFormat.duration(last.min)) · \(lv.name)", systemImage: "moon.fill")
        } else {
            Label("Nocta", systemImage: "moon")
        }
    }
}
#endif
