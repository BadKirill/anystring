"""Release cold-start smoke for the iOS Simulator. Run after cap sync ios."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import uuid

BUNDLE = "com.badkirill.anystring"


def run(*args, timeout=90, capture=True, env=None, check=True):
    result = subprocess.run(args, timeout=timeout, check=check, env=env, text=True,
                            stdout=subprocess.PIPE if capture else None)
    return (result.stdout or "").strip()


def sim(*args, **kwargs):
    return run("xcrun", "simctl", *args, **kwargs)


def select_iphone(runtimes, devices, sdk):
    """Only use iOS runtimes compatible with the selected Xcode's simulator SDK."""
    for runtime in sorted(runtimes, key=lambda r: r.get("version", ""), reverse=True):
        rid = runtime["identifier"]
        if not runtime.get("isAvailable") or ".SimRuntime.iOS-" not in rid:
            continue
        version = tuple(map(int, runtime["version"].split(".")[:2]))
        if version[0] != sdk[0] or version > sdk:
            continue
        candidates = [d.get("deviceTypeIdentifier", "") for d in devices.get(rid, [])
                      if d.get("isAvailable")]
        candidates.extend(d["identifier"] for d in runtime.get("supportedDeviceTypes", []))
        for device in candidates:
            if ".SimDeviceType.iPhone-" in device:
                return device, rid
    raise RuntimeError("No compatible iPhone simulator. Install the iOS runtime for this Xcode.")


def parse_pid(output):
    match = re.search(r"^" + re.escape(BUNDLE) + r":\s*([1-9]\d*)\s*$", output, re.M)
    if not match:
        raise RuntimeError("simctl launch returned no app PID: " + output)
    return int(match.group(1))


def wait_ready(pid, marker, *, now=time.monotonic, sleep=time.sleep, signal=os.kill):
    """A live process alone misses a blank/frozen WebView. Require fresh UI heartbeats."""
    deadline = now() + 45
    first = last = previous = None
    while now() < deadline:
        try:
            signal(pid, 0)
        except ProcessLookupError as error:
            raise RuntimeError("App exited during startup") from error
        try:
            tick = marker.read_text().strip()
        except FileNotFoundError:
            tick = ""
        if tick.isdigit() and tick != previous:
            previous, last = tick, now()
            if first is None:
                first = last
            if last - first >= 8:
                return
        if last is not None and now() - last > 5:
            raise RuntimeError("Tuner UI stopped responding after first render")
        sleep(0.25)
    raise RuntimeError("Tuner UI never became stable within 45s")


def launch(udid, permission):
    sim("privacy", udid, permission, "microphone", BUNDLE)
    token = str(uuid.uuid4())
    output = sim("launch", udid, BUNDLE,
                 env={**os.environ, "SIMCTL_CHILD_ANYSTRING_COLD_START": token})
    pid = parse_pid(output)
    home = Path(sim("get_app_container", udid, BUNDLE, "data"))
    wait_ready(pid, home / "Documents" / ("startup-" + token))
    print(f"PASS: {permission} microphone, rendered and responsive for 8s", flush=True)
    sim("terminate", udid, BUNDLE)


def smoke(udid, folder):
    sim("bootstatus", udid, "-b", timeout=240, capture=False)
    run("xcodebuild", "-project", "ios/App/App.xcodeproj", "-scheme", "App",
        "-configuration", "Release", "-destination", "platform=iOS Simulator,id=" + udid,
        "-derivedDataPath", folder, "build", timeout=900, capture=False)
    app = Path(folder) / "Build/Products/Release-iphonesimulator/App.app"
    if not app.is_dir():
        raise RuntimeError("Missing simulator product " + str(app))
    for permission in ("grant", "revoke"):
        sim("install", udid, str(app))
        launch(udid, permission)
        sim("uninstall", udid, BUNDLE)


def main():
    sdk = tuple(map(int, run("xcrun", "--sdk", "iphonesimulator", "--show-sdk-version").split(".")[:2]))
    runtimes = json.loads(sim("list", "runtimes", "--json"))["runtimes"]
    devices = json.loads(sim("list", "devices", "available", "--json"))["devices"]
    device, runtime = select_iphone(runtimes, devices, sdk)
    print(f"Cold start: {runtime}, {device}", flush=True)
    udid = sim("create", "Anystring-" + str(uuid.uuid4()), device, runtime)
    uuid.UUID(udid)  # Never uninstall or delete an existing user-selected device.
    try:
        with tempfile.TemporaryDirectory(prefix="anystring-ios-") as folder:
            smoke(udid, folder)
    except Exception:
        sim("io", udid, "screenshot", "ios-startup-failure.png", check=False)
        raise
    finally:
        sim("shutdown", udid, check=False)
        sim("delete", udid, check=False)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("::error title=iOS startup gate failed::" + str(exc).splitlines()[0],
              file=sys.stderr)
        raise
