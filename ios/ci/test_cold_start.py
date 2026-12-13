from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, call, patch

import cold_start as gate


RUNTIME = "com.apple.CoreSimulator.SimRuntime.iOS-27-1"
PHONE = "com.apple.CoreSimulator.SimDeviceType.iPhone-18"
TABLET = PHONE.replace("iPhone", "iPad")


class StartupGate(unittest.TestCase):
    def test_smoke_uses_valid_privacy_commands_before_each_cold_launch(self):
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "Build/Products/Release-iphonesimulator/App.app").mkdir(parents=True)
            with patch.object(gate, "run"), patch.object(gate, "wait_ready") as ready, \
                    patch.object(gate, "sim") as sim:
                def simulate(command, *args, **kwargs):
                    if command == "launch":
                        return gate.BUNDLE + ": 4242"
                    if command == "get_app_container":
                        return folder
                    return ""

                sim.side_effect = simulate
                gate.smoke("test-device", folder)

        permission_calls = [entry for entry in sim.call_args_list if entry.args[0] == "privacy"]
        self.assertEqual(permission_calls, [
            call("privacy", "test-device", "grant", "microphone", gate.BUNDLE),
            call("privacy", "test-device", "revoke", "microphone", gate.BUNDLE),
        ])
        self.assertEqual(
            [entry.args[0] for entry in sim.call_args_list],
            ["bootstatus", "install", "privacy", "launch", "get_app_container",
             "terminate", "uninstall", "install", "privacy", "launch",
             "get_app_container", "terminate", "uninstall"],
        )
        self.assertEqual(ready.call_count, 2)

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
