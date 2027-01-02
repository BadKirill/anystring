package com.badkirill.anystring;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;

import android.media.AudioDeviceInfo;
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

    @Test
    public void captureAndToneWaitForTheSameRouteChange() {
        route.foreground(true);
        route.waiting = true;
        route.prefer(() -> route.events += "start ");
        Runnable first = route.check;
        route.prefer(() -> route.events += "tone ");
        assertSame(first, route.check);
        assertEquals("watch apply refresh ", route.events);
        route.waiting = false;
        route.refresh();
        assertEquals("watch apply refresh refresh start tone ", route.events);
        assertNull(route.check);
        first.run();
        assertNull(route.check);
    }

    @Test
    public void lostOrThrottledSelectionRetriesOnceThenAllowsPlayback() {
        route.foreground(true);
        route.capture(true);
        route.waiting = true;
        route.refresh();
        route.prefer(() -> route.events += "tone ");
        route.check.run();
        assertEquals("watch apply refresh refresh apply ", route.events);
        route.check.run();
        assertEquals("watch apply refresh refresh apply tone ", route.events);
        assertNull(route.check);
    }

    @Test
    public void pauseFinishesPendingRequestsAndStaleChecksCannotAffectResume() {
        route.foreground(true);
        route.waiting = true;
        route.prefer(() -> route.events += "paused ");
        Runnable first = route.check;
        route.foreground(false);
        assertNull(route.check);
        route.foreground(true);
        Runnable resumed = route.check;
        first.run();
        assertSame(resumed, route.check);
        route.prefer(() -> route.events += "resumed ");
        route.destroy();
        assertNull(route.check);
        assertEquals("watch apply stop paused watch apply refresh stop resumed ", route.events);
    }

    @Test
    public void wiredUsbAndBluetoothRemainUnderSystemControl() {
        assertTrue(LoudspeakerRoute.builtIn(AudioDeviceInfo.TYPE_BUILTIN_EARPIECE));
        assertTrue(LoudspeakerRoute.builtIn(AudioDeviceInfo.TYPE_BUILTIN_SPEAKER));
        assertFalse(LoudspeakerRoute.builtIn(AudioDeviceInfo.TYPE_WIRED_HEADSET));
        assertFalse(LoudspeakerRoute.builtIn(AudioDeviceInfo.TYPE_USB_HEADSET));
        assertFalse(LoudspeakerRoute.builtIn(AudioDeviceInfo.TYPE_BLUETOOTH_SCO));
        assertFalse(LoudspeakerRoute.builtIn(AudioDeviceInfo.TYPE_BLE_HEADSET));
    }

    private static final class FakeRoute extends RouteSession {
        String events = "";
        boolean waiting;
        Runnable check;

        @Override void watch() { events += "watch "; }
        @Override boolean apply(boolean forced) {
            events += forced ? "apply " : "refresh ";
            return waiting;
        }
        @Override void stop() { events += "stop "; }
        @Override boolean schedule(Runnable task) { check = task; return true; }
        @Override void cancel(Runnable task) { assertSame(check, task); check = null; }
    }
}
