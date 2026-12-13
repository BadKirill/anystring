import Capacitor
import UIKit
#if targetEnvironment(simulator)
import WebKit
#endif

extension Notification.Name {
    static let tunerLayoutDidChange = Notification.Name("tunerLayoutDidChange")
}

/// Landscape is offered only when the window is regular-width (Duo inner display).
/// Compact windows, including every current iPhone in portrait, stay portrait.
class TunerBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        guard let bridge else { return }
        bridge.registerPluginInstance(AudioSessionPlugin())
        bridge.registerPluginInstance(FoldPlugin())
    }

    #if targetEnvironment(simulator)
    // Opt-in CI probe. No marker, test logic or file I/O in a device archive.
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard let token = ProcessInfo.processInfo.environment["ANYSTRING_COLD_START"],
              UUID(uuidString: token) != nil,
              let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        else { return }
        probeTunerUI(documents.appendingPathComponent("startup-" + token), remaining: 120)
    }

    private func probeTunerUI(_ marker: URL, remaining: Int) {
        guard remaining > 0, let webView else { return }
        let check = """
        (() => {
          const visible = s => {
            const el = document.querySelector(s)
            return !!el && el.offsetWidth > 0 && el.offsetHeight > 0 &&
              getComputedStyle(el).visibility !== 'hidden'
          }
          return document.readyState === 'complete' && !document.getElementById('splash') &&
            visible('#root .app-title') && visible('#root .mode-row button') &&
            visible('#root .string-item button')
        })()
        """
        webView.evaluateJavaScript(check) { [weak self] result, _ in
            if result as? Bool == true {
                try? Data(String(remaining).utf8).write(to: marker, options: .atomic)
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
                self?.probeTunerUI(marker, remaining: remaining - 1)
            }
        }
    }
    #endif

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        if traitCollection.horizontalSizeClass == .regular {
            return .allButUpsideDown
        }
        return .portrait
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        pinWebViewToControllerBounds()
        NotificationCenter.default.post(name: .tunerLayoutDidChange, object: self)
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        guard traitCollection.horizontalSizeClass != previousTraitCollection?.horizontalSizeClass else {
            return
        }
        if #available(iOS 16.0, *) {
            setNeedsUpdateOfSupportedInterfaceOrientations()
        }
    }

    /// Capacitor installs the web view as the controller view, so it tracks the
    /// scene bounds. If a future bridge nests the web view, keep it filling the
    /// controller instead of a size captured from UIScreen.
    private func pinWebViewToControllerBounds() {
        guard let webView, webView !== view else {
            return
        }
        webView.frame = view.bounds
    }
}
