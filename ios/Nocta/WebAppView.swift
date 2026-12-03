// Affiche la web app (copiée dans le bundle sous « web/ ») dans une WKWebView.
// Les fichiers sont servis via le schéma nocta:// pour que les modules ES
// se chargent comme sur un vrai serveur.
import SwiftUI
import WebKit
#if canImport(UIKit)
import UIKit
#endif
#if os(iOS)
import FamilyControls
#endif

enum WebApp {
    /// Onglet à afficher (ex. « filters ») quand on ouvre Nocta depuis une notification
    static var pendingView: String?
    static let openViewNotification = Notification.Name("NoctaOpenView")
    static func open(view: String) {
        guard view.allSatisfy({ $0.isLetter }) else { return }
        pendingView = view
        NotificationCenter.default.post(name: openViewNotification, object: nil)
    }

    static let scheme = "nocta"
    static let startURL = URL(string: "nocta://app/index.html")!
    static var root: URL { Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true) }

    static func makeWebView(coordinator: WebAppCoordinator) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleSchemeHandler(root: root), forURLScheme: scheme)

        let ucc = config.userContentController
        ucc.addScriptMessageHandler(coordinator.bridge, contentWorld: .page, name: "nocta")
        // État sauvegardé côté natif : filet de sécurité si le stockage web est vidé
        if let state = StateStore.load() {
            let js = "window.__noctaState = \(state);"
            ucc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        // Langue de l'iPhone (ou celle choisie pour Nocta dans Réglages iOS) pour le mode « Automatique »
        let sysLang = NoctaLang.systemIsFrench ? "fr" : "en"
        ucc.addUserScript(WKUserScript(source: "window.__noctaLang = '\(sysLang)';", injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = coordinator
        webView.navigationDelegate = coordinator
        coordinator.webView = webView
        #if os(iOS)
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.backgroundColor = .systemBackground
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        // Échelle fixe à 1 : pas de zoom au lancement ni au toucher d'un champ
        webView.scrollView.minimumZoomScale = 1
        webView.scrollView.maximumZoomScale = 1
        webView.scrollView.bouncesZoom = false
        #endif
        #if DEBUG
        if #available(iOS 16.4, macOS 13.3, *) { webView.isInspectable = true } // Safari > Développement
        #endif
        #if os(iOS)
        coordinator.showSplash(on: webView)
        #endif
        webView.load(URLRequest(url: startURL))
        return webView
    }
}

#if os(iOS)
struct WebAppView: UIViewRepresentable {
    func makeCoordinator() -> WebAppCoordinator { WebAppCoordinator() }
    func makeUIView(context: Context) -> WKWebView { WebApp.makeWebView(coordinator: context.coordinator) }
    func updateUIView(_ webView: WKWebView, context: Context) {}
}
#else
struct WebAppView: NSViewRepresentable {
    func makeCoordinator() -> WebAppCoordinator { WebAppCoordinator() }
    func makeNSView(context: Context) -> WKWebView { WebApp.makeWebView(coordinator: context.coordinator) }
    func updateNSView(_ webView: WKWebView, context: Context) {}
}
#endif

/// Sert les fichiers de la web app depuis le bundle.
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    let root: URL
    init(root: URL) { self.root = root.standardizedFileURL }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(root.path), let data = try? Data(contentsOf: file) else {
            let notFound = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!
            task.didReceive(notFound)
            task.didReceive(Data())
            task.didFinish()
            return
        }
        let headers = [
            "Content-Type": Self.mime(file.pathExtension),
            "Content-Length": "\(data.count)",
            "Cache-Control": "no-cache",
        ]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    static func mime(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        default: return "application/octet-stream"
        }
    }
}

/// Délégué de la WebView : boîtes de dialogue JS (confirm/alert), feuille de partage.
final class WebAppCoordinator: NSObject, WKUIDelegate, WKNavigationDelegate {
    let bridge = NativeBridge()
    weak var webView: WKWebView?

    override init() {
        super.init()
        bridge.coordinator = self
        NotificationCenter.default.addObserver(self, selector: #selector(openRequestedView), name: WebApp.openViewNotification, object: nil)
    }

    /// Onglet demandé de l'extérieur (notification « Ouvrir Nocta »)
    @objc func openRequestedView() {
        guard let view = WebApp.pendingView, let webView, !webView.isLoading else { return } // sinon : à la fin du chargement
        WebApp.pendingView = nil
        webView.evaluateJavaScript("location.hash = '#\(view)'")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        openRequestedView()
        #if os(iOS)
        // Laisse le temps à la page de dessiner son premier écran, puis fond enchaîné
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.hideSplash() }
        #endif
    }

    #if os(iOS)
    private var splash: UIView?

    /// Même fond que l'écran de lancement d'iOS + logo : plus d'écran vide pendant le chargement.
    func showSplash(on webView: WKWebView) {
        let view = UIView()
        view.backgroundColor = UIColor(named: "LaunchBackground") ?? .black
        view.translatesAutoresizingMaskIntoConstraints = false
        let moon = UIImageView(image: UIImage(systemName: "moon.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 64, weight: .regular)))
        moon.tintColor = UIColor(red: 0.42, green: 0.40, blue: 1, alpha: 1)
        let title = UILabel()
        title.text = "Nocta"
        title.font = .systemFont(ofSize: 34, weight: .bold)
        title.textColor = .white
        let stack = UIStackView(arrangedSubviews: [moon, title])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        webView.addSubview(view)
        NSLayoutConstraint.activate([
            view.topAnchor.constraint(equalTo: webView.topAnchor), view.bottomAnchor.constraint(equalTo: webView.bottomAnchor),
            view.leadingAnchor.constraint(equalTo: webView.leadingAnchor), view.trailingAnchor.constraint(equalTo: webView.trailingAnchor),
            stack.centerXAnchor.constraint(equalTo: view.centerXAnchor), stack.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        splash = view
        // Filet de sécurité : jamais bloqué sur le logo
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in self?.hideSplash() }
    }

    func hideSplash() {
        guard let view = splash else { return }
        splash = nil
        UIView.animate(withDuration: 0.25, animations: { view.alpha = 0 }, completion: { _ in view.removeFromSuperview() })
    }
    #endif

    #if os(iOS)
    private var observingAppearance = false

    /// Mode clair/sombre de l'iPhone (celui de la scène, pas celui imposé à la fenêtre).
    func systemScheme() -> String {
        let style = webView?.window?.windowScene?.traitCollection.userInterfaceStyle ?? UITraitCollection.current.userInterfaceStyle
        observeSystemAppearance()
        return style == .light ? "light" : "dark"
    }

    /// Prévient la page quand on change le mode de l'iPhone (Centre de contrôle, réglages, automatique).
    private func observeSystemAppearance() {
        guard !observingAppearance, let scene = webView?.window?.windowScene else { return }
        observingAppearance = true
        scene.registerForTraitChanges([UITraitUserInterfaceStyle.self]) { [weak self] (scene: UIWindowScene, _: UITraitCollection) in
            let scheme = scene.traitCollection.userInterfaceStyle == .light ? "light" : "dark"
            self?.webView?.evaluateJavaScript("window.__noctaSystemScheme && window.__noctaSystemScheme('\(scheme)')")
        }
    }

    // --- Temps d'écran natif -------------------------------------------------------
    private var slotHost: UIHostingController<TopAppsSlot>?
    private var slotClip: UIView?            // conteneur qui coupe la carte au niveau de la barre d'onglets
    private var slotFrame: CGRect = .zero
    private var tabbarHeight: CGFloat = 0
    private var slotScrollObservation: NSKeyValueObservation?

    /// Pose (ou cache) le top 5 natif à l'emplacement réservé par la page web.
    /// La vue est ajoutée dans le contenu défilant de la WebView : elle suit la page sans décalage.
    func updateSlot(visible: Bool, frame: CGRect, tabbar: CGFloat) {
        guard let scroll = webView?.scrollView else { return }
        guard visible else { slotClip?.isHidden = true; return }
        let wasHidden = slotClip?.isHidden ?? true
        if slotHost == nil {
            let host = UIHostingController(rootView: TopAppsSlot(refresh: Date()) { [weak self] in self?.presentScreenTime() })
            host.view.backgroundColor = .clear
            let clip = UIView()
            clip.clipsToBounds = true
            clip.backgroundColor = .clear
            clip.addSubview(host.view)
            scroll.addSubview(clip)
            slotHost = host
            slotClip = clip
            slotScrollObservation = scroll.observe(\.contentOffset) { [weak self] _, _ in self?.clipSlot() }
        } else if wasHidden {
            slotHost?.rootView = TopAppsSlot(refresh: Date()) { [weak self] in self?.presentScreenTime() }
        }
        slotFrame = frame
        tabbarHeight = tabbar
        slotHost?.view.frame = CGRect(origin: .zero, size: frame.size)
        slotClip?.isHidden = false
        clipSlot()
    }

    /// Une vue native se dessine toujours au-dessus de la page web, barre d'onglets comprise.
    /// On coupe donc la carte là où commence la barre (fixe en bas de l'écran), à chaque défilement :
    /// la barre reste visible et ses boutons restent touchables.
    private func clipSlot() {
        guard let clip = slotClip, let scroll = webView?.scrollView else { return }
        let barTop = scroll.contentOffset.y + scroll.bounds.height - tabbarHeight
        let visible = max(0, min(slotFrame.height, barTop - slotFrame.minY))
        clip.frame = CGRect(x: slotFrame.minX, y: slotFrame.minY, width: slotFrame.width, height: visible)
    }

    /// Écran « Temps d'écran » (ouvert depuis la carte de la page Nuit)
    func presentScreenTime() {
        guard let presenter else { return }
        var host: UIViewController?
        let screen = ScreenTimeScreen { host?.dismiss(animated: true) }
        let controller = UIHostingController(rootView: screen)
        controller.modalPresentationStyle = .fullScreen
        host = controller
        presenter.present(controller, animated: true)
    }

    /// Mode choisi dans Nocta : barre d'état, sélecteur d'apps et alertes suivent.
    func setTheme(_ theme: String) {
        webView?.window?.overrideUserInterfaceStyle = theme == "light" ? .light : .dark
    }

    private var presenter: UIViewController? {
        var vc = webView?.window?.rootViewController
        while let next = vc?.presentedViewController { vc = next }
        return vc
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        guard let presenter else { return completionHandler() }
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: L("Annuler"), style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: L("Confirmer"), style: .destructive) { _ in completionHandler(true) })
        guard let presenter else { return completionHandler(false) }
        presenter.present(alert, animated: true)
    }

    /// Sélecteur d'apps Apple (FamilyActivityPicker). Les jetons restent opaques : on ne connaît que leur nombre.
    func presentPicker(id: String, title: String, completion: @escaping (FamilyActivitySelection?) -> Void) {
        guard let presenter else { return completion(nil) }
        var host: UIViewController?
        let sheet = AppPickerSheet(selection: FilterStore.selection(id), title: title) { sel in
            if let sel { FilterStore.setSelection(sel, for: id) }
            host?.dismiss(animated: true)
            completion(sel)
        }
        let controller = UIHostingController(rootView: sheet)
        controller.isModalInPresentation = true
        host = controller
        presenter.present(controller, animated: true)
    }

    /// Partage un fichier (export JSON) via la feuille de partage iOS.
    func share(fileURL: URL) {
        guard let presenter, let view = webView else { return }
        let sheet = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        presenter.present(sheet, animated: true)
    }
    #else
    func share(fileURL: URL) {}
    func systemScheme() -> String { "dark" }
    func setTheme(_ theme: String) {}
    func updateSlot(visible: Bool, frame: CGRect, tabbar: CGFloat) {}
    func presentScreenTime() {}
    #endif

    // Les liens externes s'ouvrent dans Safari, pas dans l'app
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme != WebApp.scheme, url.scheme != "about", url.scheme != "blob" else {
            return decisionHandler(.allow)
        }
        #if os(iOS)
        UIApplication.shared.open(url)
        #endif
        decisionHandler(.cancel)
    }
}
