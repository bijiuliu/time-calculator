#!/usr/bin/env python3
"""Fast, dependency-free checks for the offline Android project."""

from __future__ import annotations

import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
WEB_ROOT = ROOT / "web"
MANIFEST = ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
BUILD_FILE = ROOT / "android" / "app" / "build.gradle"
MAIN_ACTIVITY = ROOT / "android" / "app" / "src" / "main" / "java" / "com" / "bijiuliu" / "shijianapk" / "MainActivity.java"
APP_SCRIPT = WEB_ROOT / "js" / "app.js"
LOGIC_TEST = ROOT / "tests" / "core.test.js"
DEVICE_SMOKE_TEST = ROOT / "scripts" / "smoke_test_device.ps1"
ADAPTIVE_ICON = ROOT / "android" / "app" / "src" / "main" / "res" / "mipmap-anydpi-v26" / "app_icon.xml"
ADAPTIVE_FOREGROUND = ROOT / "android" / "app" / "src" / "main" / "res" / "drawable-nodpi" / "app_icon_foreground.png"
ANDROID_NS = "{http://schemas.android.com/apk/res/android}"


class ReferenceParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.references: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        for key in ("src", "href"):
            value = values.get(key)
            if value:
                self.references.append(value)


def fail(message: str) -> None:
    print(f"ERROR: {message}", file=sys.stderr)
    raise SystemExit(1)


def verify_manifest() -> None:
    root = ET.parse(MANIFEST).getroot()
    app = root.find("application")
    if app is None:
        fail("AndroidManifest.xml has no application element")
    if app.get(ANDROID_NS + "allowBackup") != "false":
        fail("application backups must remain disabled")
    if app.get(ANDROID_NS + "usesCleartextTraffic") != "false":
        fail("cleartext traffic must remain disabled")
    if app.get(ANDROID_NS + "icon") != "@mipmap/app_icon":
        fail("launcher icon must use the adaptive app_icon resource")
    permissions = root.findall("uses-permission")
    if permissions:
        names = [item.get(ANDROID_NS + "name", "unknown") for item in permissions]
        fail(f"offline app unexpectedly declares permissions: {names}")


def verify_html_references() -> None:
    index = WEB_ROOT / "index.html"
    parser = ReferenceParser()
    parser.feed(index.read_text(encoding="utf-8"))
    missing: list[str] = []
    for reference in parser.references:
        clean = reference.split("?", 1)[0].split("#", 1)[0]
        if not clean or re.match(r"^(?:[a-z]+:|//)", clean, re.IGNORECASE):
            continue
        if not (WEB_ROOT / clean.lstrip("./")).is_file():
            missing.append(reference)
    if missing:
        fail(f"index.html has missing local references: {missing}")


def verify_offline_policy() -> None:
    external_urls: list[str] = []
    for path in WEB_ROOT.rglob("*"):
        if path.suffix.lower() not in {".html", ".js", ".css", ".webmanifest"}:
            continue
        text = path.read_text(encoding="utf-8")
        if re.search(r"https?://", text, re.IGNORECASE):
            external_urls.append(str(path.relative_to(WEB_ROOT)))
    if external_urls:
        fail(f"external network URLs found in offline assets: {external_urls}")


def verify_versioning() -> None:
    text = BUILD_FILE.read_text(encoding="utf-8")
    if not re.search(r"versionCode\s+\d+", text):
        fail("versionCode is missing")
    if "versionName appVersion" not in text or not re.search(r'APP_VERSION = "\d+\.\d+\.\d+"', (WEB_ROOT / "sw.js").read_text("utf8")):
        fail("versionName must use semantic x.y.z form")


def verify_native_bridges() -> None:
    java = MAIN_ACTIVITY.read_text(encoding="utf-8")
    javascript = APP_SCRIPT.read_text(encoding="utf-8")
    required_java = [
        'private static final String HAPTIC_BRIDGE = "AndroidHaptics"',
        "new HapticBridge()",
        "performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)",
    ]
    for marker in required_java:
        if marker not in java:
            fail(f"native haptic bridge is incomplete: {marker}")
    if "window.AndroidHaptics.tap()" not in javascript:
        fail("web app does not call the native haptic bridge")


def verify_webview_resilience() -> None:
    java = MAIN_ACTIVITY.read_text(encoding="utf-8")
    required_markers = [
        "webView.onPause()",
        "webView.onResume()",
        "onRenderProcessGone(WebView view, RenderProcessGoneDetail detail)",
        "disposeWebView();",
        "createWebView(null);",
        "registerOnBackInvokedCallback(",
        "unregisterOnBackInvokedCallback(backInvokedCallback)",
    ]
    for marker in required_markers:
        if marker not in java:
            fail(f"WebView lifecycle or renderer recovery is incomplete: {marker}")


def verify_logic_test_hook() -> None:
    javascript = (WEB_ROOT / "js/logic.js").read_text(encoding="utf-8")
    if not LOGIC_TEST.is_file():
        fail("core time/date logic test is missing")
    required_exports = ["solve", "parseTime", "dateDiffDays", "addDays"]
    for marker in required_exports:
        if marker not in javascript:
            fail(f"testable core logic helper is missing: {marker}")
    if "globalThis.TimeCalculatorLogic" not in javascript:
        fail("missing calculation module")


def verify_upgrade_tooling() -> None:
    if not DEVICE_SMOKE_TEST.is_file():
        fail("repeatable Android device smoke test script is missing")
    installer = (ROOT / "scripts" / "install_release.ps1").read_text(encoding="utf-8")
    if "APP_VERSION" not in installer or "time-calculator-$version-release.apk" not in installer:
        fail("release installer does not derive the APK name from versionName")
    required_device_checks = ["KEYCODE_HOME", "KEYCODE_BACK", "logcat -d", "am start -W"]
    smoke_test = DEVICE_SMOKE_TEST.read_text(encoding="utf-8")
    for marker in required_device_checks:
        if marker not in smoke_test:
            fail(f"device smoke test is incomplete: {marker}")


def verify_adaptive_icon() -> None:
    if not ADAPTIVE_ICON.is_file() or not ADAPTIVE_FOREGROUND.is_file():
        fail("Android adaptive launcher icon resources are incomplete")
    root = ET.parse(ADAPTIVE_ICON).getroot()
    if not root.tag.endswith("adaptive-icon"):
        fail("app_icon.xml is not an adaptive icon")
    background = next((item for item in root if item.tag.endswith("background")), None)
    foreground = next((item for item in root if item.tag.endswith("foreground")), None)
    if background is None or foreground is None:
        fail("adaptive icon must define background and foreground layers")


def main() -> None:
    if not WEB_ROOT.is_dir():
        fail("offline web asset directory is missing")
    verify_manifest()
    verify_html_references()
    verify_offline_policy()
    verify_versioning()
    verify_native_bridges()
    verify_webview_resilience()
    verify_logic_test_hook()
    verify_upgrade_tooling()
    verify_adaptive_icon()
    print(f"OK: verified {sum(1 for item in WEB_ROOT.rglob('*') if item.is_file())} offline assets")


if __name__ == "__main__":
    main()
