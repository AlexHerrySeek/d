# iOS Integration Example

A minimal SwiftUI screen that generates a key, displays it once, and verifies it.
The plaintext key is intentionally kept in memory; production apps should copy it
to an encrypted, user-controlled store and never log it.

```swift
import SwiftUI
import KeySystem

@MainActor
final class KeyDemoViewModel: ObservableObject {
    @Published private(set) var hwid = "—"
    @Published private(set) var generatedKey: String?
    @Published private(set) var message = "Not initialized"
    private var keySystem: KeySystem?

    func initialize(baseUrl: String) async {
        do {
            let system = try KeySystem.initialize(baseUrl: baseUrl)
            keySystem = system
            hwid = try await system.getHWID()
            message = "Ready"
        } catch {
            message = error.localizedDescription
        }
    }

    func generate() async {
        guard let keySystem else { return }
        do {
            let result = try await keySystem.generateKey()
            generatedKey = result.key
            message = "Key \(result.keyPrefix)… is \(result.status.rawValue)"
        } catch {
            message = error.localizedDescription
        }
    }

    func verify() async {
        guard let keySystem, let generatedKey else { return }
        do {
            let outcome = try await keySystem.verifyKey(generatedKey)
            message = outcome.valid ? "Valid" : "Invalid: \(outcome.reason ?? "unknown")"
        } catch {
            message = error.localizedDescription
        }
    }
}

struct KeyDemoView: View {
    @StateObject private var viewModel = KeyDemoViewModel()

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("HWID: \(viewModel.hwid)")
            Button("Initialize") {
                Task { await viewModel.initialize(baseUrl: "https://api.example.com") }
            }
            Button("Generate key") {
                Task { await viewModel.generate() }
            }
            if let generatedKey = viewModel.generatedKey {
                Text(generatedKey)
                    .font(.system(.body, design: .monospaced))
                    .textSelection(.enabled)
            }
            Button("Verify") {
                Task { await viewModel.verify() }
            }
            Text(viewModel.message).foregroundStyle(.secondary)
        }
        .padding()
    }
}
```

Move key generation and verification into a view model (as above) so the plaintext
key does not live in SwiftUI's value-type view state.
