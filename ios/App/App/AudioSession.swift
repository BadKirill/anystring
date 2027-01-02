import AVFoundation
import Capacitor
import Foundation
import UIKit
import WebKit

/// WebKit owns the session. Changing its category on iOS 26 can silence output.
/// All calls and notification work run on the main queue.
private final class LoudspeakerRoute {
    private let session = AVAudioSession.sharedInstance()
    private var observers: [NSObjectProtocol] = []
    private var generation = 0
    private var interruption: AVAudioSession.InterruptionReason?
    private var ownsSpeaker = false
    private var waiting: [() -> Void] = []
    private var check: DispatchWorkItem?
    private var nextAttempt = DispatchTime.now()
    private let settleTime = DispatchTimeInterval.milliseconds(140)

    func prefer(ready: @escaping () -> Void) {
        if observers.isEmpty { watch() }
        // Route loss and a delayed suspension notice may have no matching end.
        // A new request can recover those, but must leave an ongoing call alone.
        if interruption != .default { interruption = nil }
        waiting.append(ready)
        refresh()
    }

    func stop() {
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
        observers.removeAll()
        generation += 1
        interruption = nil
        release()
    }

    private func watch() {
        let changes = [
            AVAudioSession.routeChangeNotification,
            AVAudioSession.interruptionNotification,
            AVAudioSession.mediaServicesWereResetNotification,
            UIApplication.didEnterBackgroundNotification,
            UIApplication.didBecomeActiveNotification,
        ]
        let capture = generation
        observers = changes.map { name in
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) {
                [weak self] event in
                let type = (event.userInfo?[AVAudioSessionInterruptionTypeKey] as? NSNumber)?.uintValue
                let reason = (event.userInfo?[AVAudioSessionInterruptionReasonKey] as? NSNumber)?.uintValue
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.generation == capture else { return }
                    self.changed(name, type: type, reason: reason)
                }
            }
        }
    }

    private func changed(_ name: Notification.Name, type: UInt?, reason: UInt?) {
        if let type {
            let cause = reason.flatMap { AVAudioSession.InterruptionReason(rawValue: $0) }
            interruption = type == AVAudioSession.InterruptionType.began.rawValue ? cause ?? .default : nil
        } else if name == UIApplication.didBecomeActiveNotification ||
                    name == AVAudioSession.mediaServicesWereResetNotification {
            // A suspended process can miss the end notification.
            interruption = nil
        }
        refresh()
    }

    private func release() {
        let route = session.currentRoute
        if ownsSpeaker && route.outputs.map(\.portType) == [.builtInSpeaker] &&
            route.inputs.allSatisfy({ $0.portType == .builtInMic }) {
            try? session.overrideOutputAudioPort(.none)
        }
        ownsSpeaker = false
        nextAttempt = .now()
        finish()
    }

    private func refresh(retry: Bool = true) {
        guard !observers.isEmpty else { return }
        guard interruption == nil && UIApplication.shared.applicationState == .active else {
            release()
            return
        }
        let route = session.currentRoute
        let outputs = route.outputs.map(\.portType)
        if outputs != [.builtInSpeaker] { ownsSpeaker = false }
        // A speaker override can also replace the selected input.
        guard route.inputs.allSatisfy({ $0.portType == .builtInMic }),
              outputs.isEmpty || outputs == [.builtInReceiver] else {
            finish()
            return
        }
        guard check == nil else { return }
        if !outputs.isEmpty && selectSpeaker() {
            finish()
        } else if retry {
            recheck()
        } else {
            finish()
        }
    }

    private func selectSpeaker() -> Bool {
        guard DispatchTime.now() >= nextAttempt else { return false }
        nextAttempt = .now() + settleTime
        do {
            try session.overrideOutputAudioPort(.speaker)
            ownsSpeaker = true
            return session.currentRoute.outputs.map(\.portType) == [.builtInSpeaker]
        } catch {
            // WebKit may still be restoring the capture session.
            return false
        }
    }

    private func recheck() {
        let task = DispatchWorkItem { [weak self] in
            self?.check = nil
            self?.refresh(retry: false)
        }
        check = task
        DispatchQueue.main.asyncAfter(deadline: .now() + settleTime, execute: task)
    }

    private func finish() {
        check?.cancel()
        check = nil
        let callbacks = waiting
        waiting.removeAll()
        for ready in callbacks { ready() }
    }
}

@objc(AudioSessionPlugin)
public class AudioSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AudioSessionPlugin"
    public let jsName = "AudioSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "preferLoudspeaker", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "releaseLoudspeaker", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setCaptureSuspended", returnType: CAPPluginReturnPromise),
    ]

    private let route = LoudspeakerRoute()

    deinit {
        DispatchQueue.main.async { [route] in route.stop() }
    }

    @objc func preferLoudspeaker(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [route] in
            route.prefer { call.resolve() }
        }
    }

    @objc func setCaptureSuspended(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let view = self?.webView, let suspended = call.getBool("suspended") else {
                call.reject("Missing web view or suspension state")
                return
            }
            view.setAllMediaPlaybackSuspended(suspended) { call.resolve() }
        }
    }

    @objc func releaseLoudspeaker(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [route] in
            route.stop()
            call.resolve()
        }
    }
}
