import SwiftUI

@main
struct NoctaApp: App {
    var body: some Scene {
        WindowGroup {
            WebAppView()
                .ignoresSafeArea()
                .background(Color(uiColor: .systemBackground))
        }
    }
}
