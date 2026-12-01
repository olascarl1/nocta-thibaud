// Feuille de sélection des apps à bloquer (ou à suivre la nuit).
import SwiftUI
#if os(iOS)
import FamilyControls

struct AppPickerSheet: View {
    @State var selection: FamilyActivitySelection
    let title: String
    let onDone: (FamilyActivitySelection?) -> Void

    var body: some View {
        NavigationStack {
            FamilyActivityPicker(selection: $selection)
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Annuler") { onDone(nil) } }
                    ToolbarItem(placement: .confirmationAction) { Button("Valider") { onDone(selection) }.bold() }
                }
        }
        .tint(NoctaColor.blue)
        .preferredColorScheme(.dark)
    }
}
#endif
