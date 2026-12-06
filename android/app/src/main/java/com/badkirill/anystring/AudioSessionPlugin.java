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
    @Override
    public void load() {
        Context context = getContext();
        if (context != null) {
            LoudspeakerRoute.watch(context);
        }
    }

    @PluginMethod
    public void preferLoudspeaker(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            LoudspeakerRoute.prefer(context);
        }
        call.resolve();
    }
}

final class LoudspeakerRoute {
    private static final long COOLDOWN_MS = 350;
    private static long lastApplyMs = 0;
    private static boolean watching = false;
    private static boolean routed = false;

    private LoudspeakerRoute() {}

    static void watch(Context context) {
        if (watching || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return;
        }
        watchModern(context.getApplicationContext());
    }

    static void prefer(Context context) {
        preferQuiet(context.getApplicationContext(), true);
    }

    private static void preferQuiet(Context context, boolean forced) {
        try {
            apply(context, forced);
        } catch (RuntimeException ignored) {
            // The note still plays if the OS rejects the route change.
        }
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private static void watchModern(Context app) {
        AudioManager audio = manager(app);
        if (audio == null) {
            return;
        }
        watching = true;
        Executor executor = app.getMainExecutor();
        audio.addOnModeChangedListener(executor, mode -> preferQuiet(app, false));
        audio.addOnCommunicationDeviceChangedListener(executor, device -> preferQuiet(app, false));
    }

    private static void apply(Context context, boolean forced) {
        AudioManager audio = manager(context);
        if (audio == null) {
            return;
        }
        if (!communication(audio)) {
            release(audio);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            preferModern(audio, forced);
            return;
        }
        preferLegacy(audio, forced);
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private static void preferModern(AudioManager audio, boolean forced) {
        AudioDeviceInfo current = audio.getCommunicationDevice();
        if (current != null && current.getType() != AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) {
            return;
        }
        AudioDeviceInfo speaker = builtinSpeaker(audio);
        if (speaker == null || !ready(forced)) {
            return;
        }
        lastApplyMs = SystemClock.uptimeMillis();
        routed = audio.setCommunicationDevice(speaker);
    }

    @SuppressWarnings("deprecation")
    private static void preferLegacy(AudioManager audio, boolean forced) {
        if (audio.isSpeakerphoneOn() || externalLegacy(audio) || !ready(forced)) {
            return;
        }
        lastApplyMs = SystemClock.uptimeMillis();
        audio.setSpeakerphoneOn(true);
        routed = true;
    }

    @SuppressWarnings("deprecation")
    private static void release(AudioManager audio) {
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

    private static boolean communication(AudioManager audio) {
        int mode = audio.getMode();
        return mode == AudioManager.MODE_IN_COMMUNICATION || mode == AudioManager.MODE_IN_CALL;
    }

    private static boolean ready(boolean forced) {
        return forced || SystemClock.uptimeMillis() - lastApplyMs >= COOLDOWN_MS;
    }

    private static AudioManager manager(Context context) {
        Object service = context.getSystemService(Context.AUDIO_SERVICE);
        if (service instanceof AudioManager audio) {
            return audio;
        }
        return null;
    }
}
