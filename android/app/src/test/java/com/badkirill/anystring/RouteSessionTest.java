package com.badkirill.anystring;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.media.AudioManager;
import org.junit.Test;

public class RouteSessionTest {
    private final FakeRoute route = new FakeRoute();

    @Test
    public void stopIgnoresQueuedCallbacksAndReassertionsDoNotDuplicateListeners() {
        route.foreground(true);
        route.refresh();
        assertEquals("", route.events);
        route.capture(true);
        route.capture(true);
        route.refresh();
        route.capture(false);
        route.capture(false);
        route.refresh();
        assertEquals("watch apply apply refresh stop ", route.events);
    }

    @Test
    public void pauseReleasesAndResumeRestoresOnlyIfStillCapturing() {
        route.capture(true);
        assertEquals("", route.events);
        route.foreground(true);
        route.foreground(false);
        route.refresh();
        route.foreground(true);
        route.foreground(false);
        route.capture(false);
        route.foreground(true);
        assertEquals("watch apply stop watch apply stop ", route.events);
    }

    @Test
    public void destroyIsTerminalEvenForLateBridgeCalls() {
        route.foreground(true);
        route.capture(true);
        route.destroy();
        route.refresh();
        route.foreground(true);
        route.capture(true);
        assertEquals("watch apply stop ", route.events);
    }

    @Test
    public void neverRequestsSpeakerDuringTelephonyOrRinging() {
        assertTrue(LoudspeakerRoute.communication(AudioManager.MODE_IN_COMMUNICATION));
        assertFalse(LoudspeakerRoute.communication(AudioManager.MODE_IN_CALL));
        assertFalse(LoudspeakerRoute.communication(AudioManager.MODE_RINGTONE));
        assertFalse(LoudspeakerRoute.communication(AudioManager.MODE_NORMAL));
    }

    private static final class FakeRoute extends RouteSession {
        String events = "";

        @Override void watch() { events += "watch "; }
        @Override void apply(boolean forced) { events += forced ? "apply " : "refresh "; }
        @Override void stop() { events += "stop "; }
    }
}
