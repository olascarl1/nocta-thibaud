// Écran affiché par iOS quand on ouvre une app bloquée par une règle Nocta.
import ManagedSettings
import ManagedSettingsUI
import UIKit

class ShieldConfigurationExtension: ShieldConfigurationDataSource {
    override func configuration(shielding application: Application) -> ShieldConfiguration {
        make(FilterEngine.rule(application: application.token), appName: application.localizedDisplayName)
    }

    override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration {
        make(FilterEngine.rule(application: application.token, category: category.token), appName: application.localizedDisplayName)
    }

    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
        make(FilterEngine.rule(webDomain: webDomain.token), appName: webDomain.domain)
    }

    override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration {
        make(FilterEngine.rule(category: category.token, webDomain: webDomain.token), appName: webDomain.domain)
    }

    private static let mint = UIColor(red: 0, green: 0.78, blue: 0.75, alpha: 1)
    private static let violet = UIColor(red: 0.55, green: 0.36, blue: 0.96, alpha: 1)

    private func make(_ f: FilterConfig?, appName: String?) -> ShieldConfiguration {
        let strict = f?.mode == "strict"
        let what = appName ?? L("Cette app")
        var detail = LF("%@ est bloquée.", what)
        var primary = L("Fermer")
        // Toujours proposé : ferme l'app bloquée et envoie une notification qui ouvre Nocta
        // (iOS ne permet pas à l'écran de blocage d'ouvrir une app directement).
        let secondary = L("Ouvrir Nocta")
        var canOpen = false
        switch f?.kind {
        case "limit":
            detail = LF("Limite de %d min atteinte pour aujourd’hui. %@ est bloquée jusqu’à minuit.", f?.limitMin ?? 0, what)
        case "opens":
            let left = f.map(FilterEngine.opensLeft) ?? 0
            if left > 0 {
                detail = LF(left > 1 ? "%d ouvertures de %d min restantes aujourd’hui." : "%d ouverture de %d min restante aujourd’hui.",
                            left, FilterEngine.openMinutes)
                primary = LF("Ouvrir %@", what)
                canOpen = true
            } else {
                detail = LF("Plus d’ouvertures aujourd’hui. %@ est bloquée jusqu’à minuit.", what)
            }
        case "session":
            let until = f.map { Date(timeIntervalSince1970: FilterStore.state($0.id).sessionUntil) }
            let fmt = DateFormatter(); fmt.dateFormat = "HH:mm"
            detail = until.map { LF("Session de focus en cours jusqu’à %@.", fmt.string(from: $0)) } ?? L("Session de focus en cours.")
        default:
            detail = f.map { LF("%@ est bloquée jusqu’à %@.", what, $0.end) } ?? LF("%@ est bloquée.", what)
        }
        if !canOpen {
            detail += "\n" + (strict ? L("Mode strict : seules tes exceptions de la semaine peuvent la débloquer, depuis Nocta.")
                                      : L("Tu peux te débloquer depuis Nocta (ça comptera dans ta sobriété)."))
        }
        return ShieldConfiguration(
            backgroundBlurStyle: .systemUltraThinMaterial,
            backgroundColor: UIColor.systemBackground.withAlphaComponent(0.9),
            icon: UIImage(systemName: strict ? "lock.fill" : "moon.stars.fill")?
                .withTintColor(strict ? Self.violet : Self.mint, renderingMode: .alwaysOriginal),
            title: ShieldConfiguration.Label(text: f?.name ?? "Nocta", color: .label),
            subtitle: ShieldConfiguration.Label(text: detail, color: .secondaryLabel),
            primaryButtonLabel: ShieldConfiguration.Label(text: primary, color: .white),
            primaryButtonBackgroundColor: Self.mint,
            secondaryButtonLabel: ShieldConfiguration.Label(text: secondary, color: .secondaryLabel)
        )
    }
}
