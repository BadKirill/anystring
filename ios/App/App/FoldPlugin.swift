import Capacitor
import UIKit

@objc(FoldPlugin)
public class FoldPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FoldPlugin"
    public let jsName = "Fold"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
    ]

    private var layoutObserver: NSObjectProtocol?
    private var lastFrames: [CGRect] = []

    override public func load() {
        layoutObserver = NotificationCenter.default.addObserver(
            forName: .tunerLayoutDidChange,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let source = notification.object as? TunerBridgeViewController else { return }
            DispatchQueue.main.async { [weak self, weak source] in
                guard let self, let source, source === self.bridge?.viewController else { return }
                self.publishIfChanged()
            }
        }
    }

    deinit {
        if let layoutObserver {
            NotificationCenter.default.removeObserver(layoutObserver)
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            let regions: [[String: Any]] = (self?.activeFrames() ?? []).map { frame in
                [
                    "active": true,
                    "x": frame.origin.x,
                    "y": frame.origin.y,
                    "width": frame.width,
                    "height": frame.height,
                ]
            }
            call.resolve(["regions": regions])
        }
    }

    @MainActor
    private func publishIfChanged() {
        let frames = activeFrames()
        guard frames != lastFrames else { return }
        lastFrames = frames
        // JS treats this as invalidation and reads the latest snapshot.
        notifyListeners("change", data: [:])
    }

    @MainActor
    private func activeFrames() -> [CGRect] {
        // Older SDKs cannot type-check the UIKit call, even behind #available.
        #if ANYSTRING_NO_DIVISION_REGIONS
        return []
        #else
        guard #available(iOS 27.1, *), let view = bridge?.viewController?.viewIfLoaded else {
            return []
        }
        return view.reservedRegions(kind: .division, options: [])
            .filter { $0.isActive }
            .map { $0.frame }
        #endif
    }
}
