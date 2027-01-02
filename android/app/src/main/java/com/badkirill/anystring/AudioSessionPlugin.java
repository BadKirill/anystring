package com.badkirill.anystring;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.RequiresApi;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executor;

/// Communication mode sends tones to the earpiece. Point that route at the
/// loudspeaker and leave a wired or Bluetooth headset where it is.
@CapacitorPlugin(name = "AudioSession")
public class AudioSessionPlugin extends Plugin {
    private LoudspeakerRoute route;

    @Override
    public void load() {
        Context app = getContext().getApplicationContext();
        AudioManager audio = app.getSystemService(AudioManager.class);
        if (audio == null) return;
        // Route lookups can wait for the audio service. Use Capacitor's existing
        // plugin looper for binder calls, notifications and confirmation timers.
        execute(() -> {
            Looper worker = Looper.myLooper();
            if (worker != null) route = new LoudspeakerRoute(audio, new Handler(worker));
        });
    }

    @PluginMethod
    public void preferLoudspeaker(PluginCall call) {
        if (route == null) call.resolve();
        else route.prefer(call::resolve);
    }

    @PluginMethod
    public void releaseLoudspeaker(PluginCall call) {
        if (route != null) route.capture(false);
        call.resolve();
    }

    @Override
    protected void handleOnResume() {
        execute(() -> {
            if (route != null) route.foreground(true);
        });
    }

    @Override
    protected void handleOnPause() {
        execute(() -> {
            if (route != null) route.foreground(false);
        });
    }

    @Override
    protected void handleOnDestroy() {
        execute(() -> {
            if (route != null) route.destroy();
        });
    }
}

abstract class RouteSession {
    private boolean capturing;
    private boolean foreground;
    private boolean destroyed;
    private boolean active;
    private final List<Runnable> waiting = new ArrayList<>();
    private Runnable check;

    final void prefer(Runnable ready) {
        waiting.add(ready);
        capture(true);
    }

    final void capture(boolean value) {
        capturing = value;
        reconcile();
    }

    final void foreground(boolean value) {
        foreground = value;
        reconcile();
    }

    final void destroy() {
        destroyed = true;
        reconcile();
    }

    final void refresh() {
        if (active) update(false, true);
    }

    private void reconcile() {
        boolean wasActive = active;
        active = capturing && foreground && !destroyed;
        if (active) {
            if (!wasActive) watch();
            update(true, true);
        } else {
            if (wasActive) stop();
            finish();
        }
    }

    // The system can accept a route request before the device actually changes.
    // Share one confirmation across taps and retry once if no callback arrives.
    private void update(boolean forced, boolean retry) {
        if (!apply(forced && check == null)) {
            finish();
        } else if (check == null) {
            check = new Runnable() {
                @Override public void run() { expire(this, retry); }
            };
            if (!schedule(check)) finish();
        }
    }

    private void expire(Runnable task, boolean retry) {
        if (check != task) return;
        if (retry) {
            check = null;
            update(true, false);
        } else {
            finish();
        }
    }

    private void finish() {
        if (check != null) cancel(check);
        check = null;
        if (waiting.isEmpty()) return;
        List<Runnable> callbacks = new ArrayList<>(waiting);
        waiting.clear();
        for (Runnable ready : callbacks) ready.run();
    }

    abstract void watch();
    abstract boolean apply(boolean forced);
    abstract boolean schedule(Runnable task);
    abstract void cancel(Runnable task);
    abstract void stop();
}

final class LoudspeakerRoute extends RouteSession {
    private static final long COOLDOWN_MS = 350;
    private static final long CONFIRM_MS = 140;
    private final Handler worker;
    private final AudioManager audio;
    private long lastApplyMs;
    private boolean routed;
    private Runnable removeMode;
    private Runnable removeDevice;
    private final AudioDeviceCallback devices = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] added) { refresh(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) { refresh(); }
    };

    LoudspeakerRoute(AudioManager audio, Handler worker) {
        this.worker = worker;
        this.audio = audio;
    }

    private static void bestEffort(Runnable action) {
        try {
            action.run();
        } catch (RuntimeException ignored) {
            // Route control is optional; cleanup of other resources must continue.
        }
    }

    @Override boolean schedule(Runnable task) { return worker.postDelayed(task, CONFIRM_MS); }
    @Override void cancel(Runnable task) { worker.removeCallbacks(task); }

    @Override
    void watch() {
        bestEffort(() -> audio.registerAudioDeviceCallback(devices, worker));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) bestEffort(this::watchModern);
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private void watchModern() {
        Executor executor = worker::post;
        AudioManager.OnModeChangedListener mode = ignored -> refresh();
        audio.addOnModeChangedListener(executor, mode);
        removeMode = () -> audio.removeOnModeChangedListener(mode);
        AudioManager.OnCommunicationDeviceChangedListener device = ignored -> refresh();
        audio.addOnCommunicationDeviceChangedListener(executor, device);
        removeDevice = () -> audio.removeOnCommunicationDeviceChangedListener(device);
    }

    @Override
    void stop() {
        bestEffort(() -> audio.unregisterAudioDeviceCallback(devices));
        if (removeMode != null) bestEffort(removeMode);
        if (removeDevice != null) bestEffort(removeDevice);
        removeMode = null;
        removeDevice = null;
        bestEffort(() -> release(audio));
    }

    @Override
    boolean apply(boolean forced) {
        try {
            if (!communication(audio.getMode())) {
                release(audio);
                return false;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                return preferModern(audio, forced);
            }
            return preferLegacy(audio, forced);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    static boolean communication(int mode) {
        return mode == AudioManager.MODE_IN_COMMUNICATION;
    }

    static boolean builtIn(int type) {
        return type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
            || type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private boolean preferModern(AudioManager audio, boolean forced) {
        AudioDeviceInfo current = audio.getCommunicationDevice();
        AudioDeviceInfo speaker = builtinSpeaker(audio);
        if (speaker == null || (current != null && !builtIn(current.getType()))) {
            release(audio);
            return false;
        }
        // During a transition an unknown route might become a headset.
        if (current == null) return true;
        if (current.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) return false;
        if (!ready(forced)) return true;
        lastApplyMs = SystemClock.uptimeMillis();
        if (!audio.setCommunicationDevice(speaker)) return false;
        routed = true;
        return true;
    }

    @SuppressWarnings("deprecation")
    private boolean preferLegacy(AudioManager audio, boolean forced) {
        if (externalLegacy(audio)) {
            release(audio);
            return false;
        }
        if (audio.isSpeakerphoneOn()) return false;
        if (!ready(forced)) return true;
        lastApplyMs = SystemClock.uptimeMillis();
        audio.setSpeakerphoneOn(true);
        routed = true;
        return !audio.isSpeakerphoneOn();
    }

    @SuppressWarnings("deprecation")
    private void release(AudioManager audio) {
        if (!routed) {
            return;
        }
        routed = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            audio.clearCommunicationDevice();
            return;
        }
        audio.setSpeakerphoneOn(false);
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private static AudioDeviceInfo builtinSpeaker(AudioManager audio) {
        AudioDeviceInfo speaker = null;
        for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
            // Plugging in a headset may not change the selected device while we own it.
            if (!builtIn(device.getType())) return null;
            if (device.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) speaker = device;
        }
        return speaker;
    }

    @SuppressWarnings("deprecation")
    private static boolean externalLegacy(AudioManager audio) {
        return audio.isWiredHeadsetOn() || audio.isBluetoothA2dpOn() || audio.isBluetoothScoOn();
    }

    private boolean ready(boolean forced) {
        return forced || SystemClock.uptimeMillis() - lastApplyMs >= COOLDOWN_MS;
    }
}
