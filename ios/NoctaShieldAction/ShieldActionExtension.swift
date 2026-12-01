// Boutons de l'écran de blocage. Pour une limite d'ouvertures, « Ouvrir » débloque
// l'app 10 min (si le quota du jour le permet) ; sinon on ferme.
import ManagedSettings

class ShieldActionExtension: ShieldActionDelegate {
    override func handle(action: ShieldAction, for application: ApplicationToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        completionHandler(respond(action, FilterEngine.rule(application: application)))
    }

    override func handle(action: ShieldAction, for webDomain: WebDomainToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        completionHandler(respond(action, FilterEngine.rule(webDomain: webDomain)))
    }

    override func handle(action: ShieldAction, for category: ActivityCategoryToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        completionHandler(respond(action, FilterEngine.rule(category: category)))
    }

    private func respond(_ action: ShieldAction, _ f: FilterConfig?) -> ShieldActionResponse {
        guard action == .primaryButtonPressed, let f, f.kind == "opens", FilterEngine.opensLeft(f) > 0 else { return .close }
        // .defer : iOS réévalue le blocage, qui vient d'être levé → l'app s'ouvre
        return FilterEngine.grantOpen(f.id) ? .defer : .close
    }
}
