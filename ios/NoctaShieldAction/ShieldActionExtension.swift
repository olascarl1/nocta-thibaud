// Boutons de l'écran de blocage.
// - Bouton principal : pour une limite d'ouvertures, « Ouvrir » débloque l'app 10 min
//   (si le quota du jour le permet) ; sinon on ferme.
// - « Ouvrir Nocta » : iOS interdit à cet écran d'ouvrir une autre app. On ferme donc l'app
//   bloquée et on envoie une notification ; la toucher ouvre Nocta sur l'onglet Filtres.
import ManagedSettings
import UserNotifications

class ShieldActionExtension: ShieldActionDelegate {
    override func handle(action: ShieldAction, for application: ApplicationToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        respond(action, FilterEngine.rule(application: application), completionHandler)
    }

    override func handle(action: ShieldAction, for webDomain: WebDomainToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        respond(action, FilterEngine.rule(webDomain: webDomain), completionHandler)
    }

    override func handle(action: ShieldAction, for category: ActivityCategoryToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        respond(action, FilterEngine.rule(category: category), completionHandler)
    }

    private func respond(_ action: ShieldAction, _ f: FilterConfig?, _ done: @escaping (ShieldActionResponse) -> Void) {
        if action == .secondaryButtonPressed {
            // On attend que la notification soit programmée avant de rendre la main (l'extension peut être arrêtée juste après)
            return notifyOpenNocta(f) { done(.close) }
        }
        guard action == .primaryButtonPressed, let f, f.kind == "opens", FilterEngine.opensLeft(f) > 0 else { return done(.close) }
        // .defer : iOS réévalue le blocage, qui vient d'être levé → l'app s'ouvre
        done(FilterEngine.grantOpen(f.id) ? .defer : .close)
    }

    private func notifyOpenNocta(_ f: FilterConfig?, then: @escaping () -> Void) {
        let content = UNMutableNotificationContent()
        content.title = L("Ouvrir Nocta")
        content.body = f.map { LF("Touche ici pour gérer la règle « %@ ».", $0.name) } ?? L("Touche ici pour ouvrir Nocta.")
        content.userInfo = ["view": "filters"]
        content.threadIdentifier = "open-nocta"
        let request = UNNotificationRequest(identifier: "open-nocta", content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request) { _ in then() }
    }
}
