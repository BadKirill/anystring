package com.badkirill.anystring;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.SystemClock;
import androidx.annotation.RequiresApi;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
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
        if (audio != null) {
            route = new LoudspeakerRoute(app, audio);
        }
    }

    @PluginMethod
    public void preferLoudspeaker(PluginCall call) {
        if (route != null) route.capture(true);
        call.resolve();
    }

    @PluginMethod
    public void releaseLoudspeaker(PluginCall call) {
        if (route != null) route.capture(false);
        call.resolve();
    }

    @Override
    protected void handleOnResume() {
        if (route != null) route.foreground(true);
    }

    @Override
    protected void handleOnPause() {
        if (route != null) route.foreground(false);
    }

    @Override
    protected void handleOnDestroy() {
        if (route != null) route.destroy();
    }
}

// Capacitor calls arrive on a worker, lifecycle and audio callbacks on main.
// Keep the check and the corresponding route change in the same critical section.
abstract class RouteSession {
    private boolean capturing;
    private boolean foreground;
    private boolean destroyed;
    private boolean active;

    final synchronized void capture(boolean value) {
        capturing = value;
        reconcile();
    }

    final synchronized void foreground(boolean value) {
        foreground = value;
        reconcile();
    }

    final synchronized void destroy() {
        destroyed = true;
        reconcile();
    }

    final synchronized void refresh() {
        if (active) apply(false);
    }

    private void reconcile() {
        boolean wasActive = active;
        active = capturing && foreground && !destroyed;
        if (active) {
            if (!wasActive) watch();
            apply(true);
        } else if (wasActive) {
            stop();
        }
    }

    abstract void watch();
    abstract void apply(boolean forced);
    abstract void stop();
}

final class LoudspeakerRoute extends RouteSession {
    private static final long COOLDOWN_MS = 350;
    private final Context app;
    private final AudioManager audio;
    private long lastApplyMs;
    private boolean routed;
    private Runnable removeMode;
    private Runnable removeDevice;

    LoudspeakerRoute(Context app, AudioManager audio) {
        this.app = app;
        this.audio = audio;
    }

    private static void bestEffort(Runnable action) {
        try {
            action.run();
        } catch (RuntimeException ignored) {
            // Route control is optional; cleanup of other resources must continue.
        }
    }

    @Override
    void watch() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) bestEffort(this::watchModern);
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private void watchModern() {
        Executor executor = app.getMainExecutor();
        AudioManager.OnModeChangedListener mode = ignored -> refresh();
        audio.addOnModeChangedListener(executor, mode);
        removeMode = () -> audio.removeOnModeChangedListener(mode);
        AudioManager.OnCommunicationDeviceChangedListener device = ignored -> refresh();
        audio.addOnCommunicationDeviceChangedListener(executor, device);
        removeDevice = () -> audio.removeOnCommunicationDeviceChangedListener(device);
    }

    @Override
    void stop() {
        if (removeMode != null) bestEffort(removeMode);
        if (removeDevice != null) bestEffort(removeDevice);
        removeMode = null;
        removeDevice = null;
        bestEffort(() -> release(audio));
    }

    @Override
    void apply(boolean forced) {
        bestEffort(() -> {
            if (!communication(audio.getMode())) {
                release(audio);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                preferModern(audio, forced);
            } else {
                preferLegacy(audio, forced);
            }
        });
    }

    static boolean communication(int mode) {
        return mode == AudioManager.MODE_IN_COMMUNICATION;
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private void preferModern(AudioManager audio, boolean forced) {
        AudioDeviceInfo current = audio.getCommunicationDevice();
        if (current != null && current.getType() != AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) {
            return;
        }
        AudioDeviceInfo speaker = builtinSpeaker(audio);
        if (speaker == null || !ready(forced)) {
            return;
        }
        lastApplyMs = SystemClock.uptimeMillis();
        if (audio.setCommunicationDevice(speaker)) routed = true;
    }

    @SuppressWarnings("deprecation")
    private void preferLegacy(AudioManager audio, boolean forced) {
        if (audio.isSpeakerphoneOn() || externalLegacy(audio) || !ready(forced)) {
            return;
        }
        lastApplyMs = SystemClock.uptimeMillis();
        audio.setSpeakerphoneOn(true);
        routed = true;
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
        for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
            if (device.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
                return device;
            }
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private static boolean externalLegacy(AudioManager audio) {
        return audio.isWiredHeadsetOn() || audio.isBluetoothA2dpOn() || audio.isBluetoothScoOn();
    }

    private boolean ready(boolean forced) {
        return forced || SystemClock.uptimeMillis() - lastApplyMs >= COOLDOWN_MS;
    }
}
