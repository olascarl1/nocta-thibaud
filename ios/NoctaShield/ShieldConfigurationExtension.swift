// Écran affiché par iOS quand on ouvre une app bloquée par un filtre Nocta.
import ManagedSettings
import ManagedSettingsUI
import UIKit

class ShieldConfigurationExtension: ShieldConfigurationDataSource {
    override func configuration(shielding application: Application) -> ShieldConfiguration {
        make(appName: application.localizedDisplayName)
    }

    override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration {
        make(appName: application.localizedDisplayName)
    }

    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
        make(appName: webDomain.domain)
    }

    override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration {
        make(appName: webDomain.domain)
    }

    private func make(appName: String?) -> ShieldConfiguration {
        let f = FilterEngine.activeFilter()
        let strict = f?.mode == "strict"
        let what = appName.map { "\($0) est bloquée" } ?? "App bloquée"
        let until = f.map { " jusqu’à \($0.end)" } ?? ""
        let how = strict
            ? "Mode strict : seules tes exceptions de la semaine peuvent la débloquer, depuis Nocta."
            : "Ouvre Nocta pour une pause de 15 min (elle comptera dans ta sobriété)."
        return ShieldConfiguration(
            backgroundBlurStyle: .systemUltraThinMaterialDark,
            backgroundColor: UIColor(red: 0.02, green: 0.02, blue: 0.04, alpha: 0.92),
            icon: UIImage(systemName: strict ? "lock.fill" : "moon.stars.fill")?
                .withTintColor(UIColor(red: 0.55, green: 0.36, blue: 0.96, alpha: 1), renderingMode: .alwaysOriginal),
            title: ShieldConfiguration.Label(text: f?.name ?? "Nocta", color: .white),
            subtitle: ShieldConfiguration.Label(text: "\(what)\(until).\n\(how)", color: UIColor(white: 1, alpha: 0.7)),
            primaryButtonLabel: ShieldConfiguration.Label(text: "Fermer", color: .white),
            primaryButtonBackgroundColor: UIColor(red: 0.18, green: 0.42, blue: 1, alpha: 1)
        )
    }
}
