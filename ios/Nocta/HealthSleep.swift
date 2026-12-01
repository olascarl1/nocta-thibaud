// Lecture des nuits dans Apple Santé (HKCategoryTypeIdentifier.sleepAnalysis).
// Sources possibles : programme Sommeil de l'iPhone (« Au lit »), Apple Watch
// (phases Endormi : base, profond, paradoxal), apps tierces.
import Foundation
import HealthKit

struct HealthNight {
    let key: String          // date du soir, « yyyy-MM-dd »
    let bed: Date
    let sleep: Date
    let wake: Date
    let duration: Int        // minutes de sommeil
    let interruptions: [(t: Date, dur: TimeInterval)]
    let confidence: Double

    /// Format attendu par la web app (timestamps en ms, comme Date.now())
    var dictionary: [String: Any] {
        [
            "key": key,
            "bed": bed.timeIntervalSince1970 * 1000,
            "sleep": sleep.timeIntervalSince1970 * 1000,
            "wake": wake.timeIntervalSince1970 * 1000,
            "duration": duration,
            "interruptions": interruptions.map { ["t": $0.t.timeIntervalSince1970 * 1000, "dur": $0.dur.rounded()] },
            "confidence": confidence,
            "source": "health",
        ]
    }
}

typealias Interval = (start: Date, end: Date)

/// Fusionne des intervalles qui se chevauchent (plusieurs sources : iPhone + Watch).
func unionIntervals(_ list: [Interval]) -> [Interval] {
    var out: [Interval] = []
    for iv in list.sorted(by: { $0.start < $1.start }) where iv.end > iv.start {
        if let last = out.last, iv.start <= last.end {
            out[out.count - 1].end = max(last.end, iv.end)
        } else {
            out.append(iv)
        }
    }
    return out
}

func totalSeconds(_ list: [Interval]) -> TimeInterval {
    list.reduce(0) { $0 + $1.end.timeIntervalSince($1.start) }
}

/// Trous de plus de 2 min entre intervalles = micro-réveils
func gaps(_ list: [Interval]) -> [(t: Date, dur: TimeInterval)] {
    zip(list, list.dropFirst()).compactMap { a, b in
        let d = b.start.timeIntervalSince(a.end)
        return d >= 120 ? (a.end, d) : nil
    }
}

final class HealthSleepStore {
    private let store = HKHealthStore()
    private let sleepType = HKCategoryType(.sleepAnalysis)

    func requestAuthorization() async throws {
        guard HKHealthStore.isHealthDataAvailable() else {
            throw NSError(domain: "Nocta", code: 1, userInfo: [NSLocalizedDescriptionKey: "Santé n’est pas disponible sur cet appareil."])
        }
        try await store.requestAuthorization(toShare: [], read: [sleepType])
    }

    /// Nuits des `days` derniers jours. Apple ne dit pas si la lecture est refusée :
    /// dans ce cas, la liste est simplement vide.
    func nights(days: Int, latencyMin: Double) async throws -> [HealthNight] {
        let end = Date()
        let start = Calendar.current.date(byAdding: .day, value: -(days + 1), to: end)!
        let descriptor = HKSampleQueryDescriptor(
            predicates: [.categorySample(type: sleepType, predicate: HKQuery.predicateForSamples(withStart: start, end: end))],
            sortDescriptors: [SortDescriptor(\.startDate)]
        )
        let samples = try await descriptor.result(for: store)
        return Self.group(samples.map { ($0.startDate, $0.endDate, $0.value) }, latencyMin: latencyMin)
    }

    private static let asleepValues: Set<Int> = [
        HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue,
        HKCategoryValueSleepAnalysis.asleepCore.rawValue,
        HKCategoryValueSleepAnalysis.asleepDeep.rawValue,
        HKCategoryValueSleepAnalysis.asleepREM.rawValue,
    ]

    /// Une nuit = échantillons commençant entre 18:00 et 12:00 le lendemain.
    /// Les siestes de l'après-midi (12:00–18:00) sont ignorées.
    static func nightKey(for date: Date, calendar: Calendar = .current) -> String? {
        let hour = calendar.component(.hour, from: date)
        if hour >= 12 && hour < 18 { return nil }
        let day = hour < 12 ? calendar.date(byAdding: .day, value: -1, to: date)! : date
        let c = calendar.dateComponents([.year, .month, .day], from: day)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    static func group(_ samples: [(start: Date, end: Date, value: Int)], latencyMin: Double) -> [HealthNight] {
        var byNight: [String: [(start: Date, end: Date, value: Int)]] = [:]
        for s in samples {
            guard let key = nightKey(for: s.start) else { continue }
            byNight[key, default: []].append(s)
        }

        return byNight.compactMap { key, list -> HealthNight? in
            let asleep = unionIntervals(list.filter { asleepValues.contains($0.value) }.map { ($0.start, $0.end) })
            let inBed = unionIntervals(list.filter { $0.value == HKCategoryValueSleepAnalysis.inBed.rawValue }.map { ($0.start, $0.end) })

            if let first = asleep.first, let last = asleep.last {
                // Phases de sommeil mesurées (Apple Watch ou app dédiée)
                let duration = Int((totalSeconds(asleep) / 60).rounded())
                guard duration >= 90 else { return nil }
                let bed = min(inBed.first?.start ?? first.start.addingTimeInterval(-latencyMin * 60), first.start)
                return HealthNight(key: key, bed: bed, sleep: first.start, wake: last.end, duration: duration,
                                   interruptions: gaps(asleep), confidence: 0.95)
            }
            if let first = inBed.first, let last = inBed.last {
                // Seulement « Au lit » (programme Sommeil de l'iPhone) : on applique le délai d'endormissement
                let duration = Int((totalSeconds(inBed) / 60 - latencyMin).rounded())
                guard duration >= 90 else { return nil }
                return HealthNight(key: key, bed: first.start, sleep: first.start.addingTimeInterval(latencyMin * 60),
                                   wake: last.end, duration: duration, interruptions: gaps(inBed), confidence: 0.75)
            }
            return nil
        }
        .sorted { $0.key < $1.key }
    }
}
