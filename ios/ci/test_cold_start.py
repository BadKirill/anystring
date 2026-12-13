import unittest
from unittest.mock import Mock

import cold_start as gate


RUNTIME = "com.apple.CoreSimulator.SimRuntime.iOS-27-1"
PHONE = "com.apple.CoreSimulator.SimDeviceType.iPhone-18"
TABLET = PHONE.replace("iPhone", "iPad")


class StartupGate(unittest.TestCase):
    def test_pid(self):
        self.assertEqual(gate.parse_pid(gate.BUNDLE + ": 4242"), 4242)
        for malformed in ("", "com.other.app: 4242", gate.BUNDLE + ": 0"):
            with self.assertRaises(RuntimeError):
                gate.parse_pid(malformed)

    def test_simulator_inventory(self):
        candidate = dict(identifier=RUNTIME, version="27.1", isAvailable=True)
        runtimes = [dict(candidate, isAvailable=False), candidate]
        devices = {RUNTIME: [dict(isAvailable=True, deviceTypeIdentifier=TABLET),
                             dict(isAvailable=True, deviceTypeIdentifier=PHONE)]}
        self.assertEqual(gate.select_iphone(runtimes, devices, (27, 1)), (PHONE, RUNTIME))
        for options in [([], devices, (27, 1)), (runtimes[:1], devices, (27, 1)),
                        (runtimes, devices, (27, 0)), (runtimes, {}, (27, 1))]:
            with self.assertRaises(RuntimeError):
                gate.select_iphone(*options)
        # No pre-created devices on a clean runner.
        candidate["supportedDeviceTypes"] = [{"identifier": PHONE}]
        self.assertEqual(gate.select_iphone(runtimes, {}, (27, 1)), (PHONE, RUNTIME))

    def check(self, crash_at=None, ui_at=1, freeze=False):
        clock = 0

        def advance(delta):
            nonlocal clock
            clock += delta

        def signal(pid, sig):
            self.assertEqual((pid, sig), (123, 0))
            if crash_at is not None and clock >= crash_at:
                raise ProcessLookupError

        def read():
            if clock < ui_at:
                raise FileNotFoundError
            return "12" if freeze else str(int(clock * 2))

        marker = Mock()
        marker.read_text.side_effect = read
        gate.wait_ready(123, marker, now=lambda: clock, sleep=advance, signal=signal)
        return clock

    def test_healthy_cold_start(self):
        self.assertGreaterEqual(self.check(ui_at=3), 11)

    def test_early_and_late_exit(self):
        for second in [0, 0.5, 4, 8.5]:
            with self.assertRaisesRegex(RuntimeError, "exited"):
                self.check(crash_at=second)

    def test_alive_but_blank(self):
        with self.assertRaisesRegex(RuntimeError, "never became stable"):
            self.check(ui_at=99)

    def test_webview_freeze(self):
        with self.assertRaisesRegex(RuntimeError, "stopped responding"):
            self.check(freeze=True)
