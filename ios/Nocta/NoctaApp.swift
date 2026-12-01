import SwiftUI
import UserNotifications

@main
struct NoctaApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    var body: some Scene {
        WindowGroup {
            WebAppView()
                .ignoresSafeArea()
                .background(Color(uiColor: .systemBackground))
        }
    }
}

/// Toucher la notification « Ouvrir Nocta » (envoyée par l'écran de blocage) ouvre l'onglet demandé.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if let view = response.notification.request.content.userInfo["view"] as? String {
            DispatchQueue.main.async { WebApp.open(view: view) }
        }
        completionHandler()
    }

    /// Nocta déjà au premier plan : pas de bannière inutile
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }
}
