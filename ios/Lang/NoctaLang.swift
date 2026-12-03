// Langue de l'app côté natif (app, widget, écran de blocage, rapport Temps d'écran).
//
// La langue est choisie dans la web app (Réglages › Langue, ou automatique = langue
// de l'iPhone) puis enregistrée dans l'App Group : le widget et l'écran de blocage
// suivent ainsi le même choix. Le rapport Temps d'écran n'a pas accès à l'App Group :
// l'app lui passe la langue dans le nom du rapport (voir ScreenTimeViews).
//
// Comme pour la web app, le code écrit les textes en français et L() donne l'anglais.
import Foundation

enum NoctaLang {
    static let key = "nocta.lang"

    private static var defaults: UserDefaults? {
        UserDefaults(suiteName: Bundle.main.object(forInfoDictionaryKey: "NoctaAppGroup") as? String ?? "group.com.olascarl1.nocta")
    }

    /// Langue de l'iPhone (ou celle choisie pour Nocta dans Réglages iOS)
    static var systemIsFrench: Bool { (Locale.preferredLanguages.first ?? "fr").lowercased().hasPrefix("fr") }

    /// Anglais ? Choix enregistré par l'app, sinon langue de l'iPhone.
    static var isEnglish: Bool {
        if let v = defaults?.string(forKey: key) { return v == "en" }
        return !systemIsFrench
    }

    static func save(_ lang: String) { defaults?.set(lang == "en" ? "en" : "fr", forKey: key) }

    static let english: [String: String] = [
        // App
        "Annuler": "Cancel",
        "Valider": "Done",
        "Confirmer": "Confirm",
        "Période": "Period",
        "Aujourd’hui": "Today",
        "7 jours": "7 days",
        "Temps d’écran": "Screen Time",
        "Nuit": "Night",
        // Niveaux
        "Rouge": "Red", "Orange": "Orange", "Jaune": "Yellow", "Vert": "Green", "Bleu": "Blue",
        "Insuffisante": "Too short", "Courte": "Short", "Moyenne": "Average", "Bonne": "Good", "Excellente": "Excellent",
        // Widget
        "Ma nuit": "My night",
        "Durée, couleur et série de ta dernière nuit.": "Duration, colour and streak of your last night.",
        "Ouvre Nocta pour synchroniser ta nuit": "Open Nocta to sync your night",
        "CETTE NUIT": "LAST NIGHT",
        "%d nuit": "%d night",
        "%d nuits": "%d nights",
        "%d nuit d’affilée": "%d night in a row",
        "%d nuits d’affilée": "%d nights in a row",
        "Moy. 7 j": "7-day avg",
        "Qualité": "Quality",
        "Nocta : aucune nuit": "Nocta: no nights",
        // Écran de blocage
        "Cette app": "This app",
        "%@ est bloquée.": "%@ is blocked.",
        "Fermer": "Close",
        "Ouvrir Nocta": "Open Nocta",
        "Limite de %d min atteinte pour aujourd’hui. %@ est bloquée jusqu’à minuit.": "%d-min limit reached for today. %@ is blocked until midnight.",
        "%d ouverture de %d min restante aujourd’hui.": "%d open of %d min left today.",
        "%d ouvertures de %d min restantes aujourd’hui.": "%d opens of %d min left today.",
        "Ouvrir %@": "Open %@",
        "Plus d’ouvertures aujourd’hui. %@ est bloquée jusqu’à minuit.": "No opens left today. %@ is blocked until midnight.",
        "Session de focus en cours.": "Focus session in progress.",
        "Session de focus en cours jusqu’à %@.": "Focus session in progress until %@.",
        "%@ est bloquée jusqu’à %@.": "%@ is blocked until %@.",
        "Mode strict : seules tes exceptions de la semaine peuvent la débloquer, depuis Nocta.": "Strict mode: only your weekly exceptions can unlock it, from Nocta.",
        "Tu peux te débloquer depuis Nocta (ça comptera dans ta sobriété).": "You can unlock it from Nocta (it will count against your wellbeing).",
        // Notification « Ouvrir Nocta »
        "Touche ici pour gérer la règle « %@ ».": "Tap here to manage the rule “%@”.",
        "Touche ici pour ouvrir Nocta.": "Tap here to open Nocta.",
        // Rapport Temps d'écran
        "Pas encore de temps d’écran aujourd’hui.": "No screen time yet today.",
        "Ouvertures": "Pickups",
        "Notifs": "Notifs",
        "par jour": "per day",
        "aujourd’hui": "today",
        "Les plus chronophages": "Most time spent",
        "Le plus de notifications": "Most notifications",
        "Les plus ouvertes": "Most opened",
        "Données de Temps d’écran, lues sur ton iPhone. Elles ne quittent jamais l’appareil.": "Screen Time data, read on your iPhone. It never leaves the device.",
        "Aucune donnée": "No data",
    ]
}

/// Texte dans la langue de l'app (`en` forcé pour le rapport Temps d'écran)
func L(_ fr: String, en: Bool = NoctaLang.isEnglish) -> String {
    en ? (NoctaLang.english[fr] ?? fr) : fr
}

/// Texte avec des valeurs (« %@ », « %d »)
func LF(_ fr: String, _ args: CVarArg..., en: Bool = NoctaLang.isEnglish) -> String {
    String(format: L(fr, en: en), arguments: args)
}
