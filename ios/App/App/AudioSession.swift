import AVFoundation
import Capacitor
import Foundation

/// PlayAndRecord sends tones to the earpiece. Move only that port to the
/// loudspeaker. setCategory on iOS 26 interrupted WebKit and silenced output.
// The bridge invokes plugin methods off-main. Keep the observer and cooldown
// on the same queue as route-change delivery.
private enum LoudspeakerRoute {
    private static let cooldown: TimeInterval = 0.35
    private static var lastApply = Date.distantPast
    private static var observer: NSObjectProtocol?
    private static let externalPorts: Set<AVAudioSession.Port> = [
        .headphones,
        .bluetoothA2DP,
        .bluetoothHFP,
        .bluetoothLE,
        .airPlay,
        .carAudio,
        .usbAudio,
        .HDMI,
        .lineOut,
    ]

    static func start() {
        guard observer == nil else { return }
        observer = NotificationCenter.default.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { notification in
            guard routeChangeReason(notification) != .override else { return }
            apply(forced: false)
        }
    }

    static func prefer() {
        apply(forced: true)
    }

    private static func apply(forced: Bool) {
        let session = AVAudioSession.sharedInstance()
        guard earpieceOnly(session.currentRoute.outputs) else { return }
        let now = Date()
        if !forced && now.timeIntervalSince(lastApply) < cooldown { return }
        lastApply = now
        try? session.overrideOutputAudioPort(.speaker)
    }

    private static func earpieceOnly(_ outputs: [AVAudioSessionPortDescription]) -> Bool {
        let receiver = outputs.contains { $0.portType == .builtInReceiver }
        let external = outputs.contains { externalPorts.contains($0.portType) }
        return receiver && !external
    }

    private static func routeChangeReason(
        _ notification: Notification,
    ) -> AVAudioSession.RouteChangeReason? {
        guard let number = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? NSNumber else {
            return nil
        }
        return AVAudioSession.RouteChangeReason(rawValue: number.uintValue)
    }
}

@objc(AudioSessionPlugin)
public class AudioSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AudioSessionPlugin"
    public let jsName = "AudioSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "preferLoudspeaker", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        DispatchQueue.main.async {
            LoudspeakerRoute.start()
        }
    }

    @objc func preferLoudspeaker(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            LoudspeakerRoute.prefer()
            call.resolve()
        }
    }
}
