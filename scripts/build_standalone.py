#!/usr/bin/env python3
"""Assemble standalone Lumen Browser packages for Linux and Windows."""

import argparse
import os
import shutil
import stat
import subprocess
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path

DEV_EDITION_URLS = {
    "linux": "https://download.mozilla.org/?product=firefox-devedition-latest-ssl&os=linux64&lang=en-US",
    "windows": "https://download.mozilla.org/?product=firefox-devedition-latest-ssl&os=win64&lang=en-US",
}

AUTOCONFIG_JS = """pref("general.config.filename", "lumen.cfg");
pref("general.config.obscure_value", 0);
"""

LUMEN_CFG = """// Lumen Browser AutoConfig
lockPref("xpinstall.signatures.required", false);
lockPref("extensions.autoDisableScopes", 0);
defaultPref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
defaultPref("sidebar.revamp", true);
defaultPref("sidebar.verticalTabs", true);
defaultPref("sidebar.main.tools", "bookmarks,history");
defaultPref("privacy.userContext.enabled", true);
defaultPref("privacy.userContext.ui.enabled", true);
defaultPref("browser.profiles.enabled", true);
defaultPref("browser.contentblocking.category", "strict");
defaultPref("privacy.donottrackheader.enabled", true);
defaultPref("dom.security.https_only_mode", true);
defaultPref("browser.aboutwelcome.enabled", false);
defaultPref("browser.startup.homepage_override.mstone", "ignore");
defaultPref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
defaultPref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons", false);
defaultPref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features", false);
defaultPref("browser.newtabpage.activity-stream.feeds.asrouterfeed", false);
defaultPref("browser.messaging-system.whatsNewPanel.enabled", false);
defaultPref("browser.toolbars.bookmarks.visibility", "never");
defaultPref("extensions.pocket.enabled", false);
defaultPref("toolkit.telemetry.enabled", false);
"""

CONTAINERS_JSON = """{
  "version": 5,
  "lastUserContextId": 4,
  "identities": [
    { "userContextId": 1, "public": true, "icon": "circle", "color": "blue", "name": "Personal" },
    { "userContextId": 2, "public": true, "icon": "briefcase", "color": "orange", "name": "Work" },
    { "userContextId": 3, "public": true, "icon": "fingerprint", "color": "purple", "name": "Dev" },
    { "userContextId": 4, "public": true, "icon": "cart", "color": "green", "name": "Shopping" }
  ]
}
"""

LINUX_LAUNCHER = """#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROFILE="${XDG_DATA_HOME:-$HOME/.local/share}/lumen-browser/profile"
mkdir -p "$PROFILE/chrome"
cp -n "$DIR/lumen-assets/userChrome.css" "$PROFILE/chrome/userChrome.css" 2>/dev/null || true
cp -n "$DIR/lumen-assets/userContent.css" "$PROFILE/chrome/userContent.css" 2>/dev/null || true
cp -n "$DIR/lumen-assets/containers.json" "$PROFILE/containers.json" 2>/dev/null || true

# Ensure policy points to exact local XPI path for automatic extension install
if command -v python3 >/dev/null 2>&1 && [ -f "$DIR/distribution/policies.json" ]; then
  python3 - "$DIR/distribution/policies.json" "file://$DIR/distribution/extensions/lumen-shield@lumen.browser.xpi" <<'PY'
import json, sys
p, xpi = sys.argv[1], sys.argv[2]
data = json.load(open(p, "r", encoding="utf-8"))
data.setdefault("policies", {})["Extensions"] = {"Install": [xpi]}
with open(p, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)
PY
fi

exec "$DIR/firefox" --name lumen --class lumen --profile "$PROFILE" "$@"
"""

WINDOWS_LAUNCHER = """@echo off
setlocal
set "PROFILE=%LOCALAPPDATA%\\LumenBrowser\\profile"
if not exist "%PROFILE%\\chrome" mkdir "%PROFILE%\\chrome"
if not exist "%PROFILE%\\chrome\\userChrome.css" copy /Y "%~dp0lumen-assets\\userChrome.css" "%PROFILE%\\chrome\\userChrome.css" >nul
if not exist "%PROFILE%\\chrome\\userContent.css" copy /Y "%~dp0lumen-assets\\userContent.css" "%PROFILE%\\chrome\\userContent.css" >nul
if not exist "%PROFILE%\\containers.json" copy /Y "%~dp0lumen-assets\\containers.json" "%PROFILE%\\containers.json" >nul
powershell -NoProfile -Command "$p='%~dp0distribution\\policies.json'; $x=('file:///' + ('%~dp0distribution\\extensions\\lumen-shield@lumen.browser.xpi' -replace '\\\\','/')); $j=Get-Content $p -Raw | ConvertFrom-Json; $j.policies | Add-Member -Force -NotePropertyName Extensions -NotePropertyValue @{Install=@($x)}; $j | ConvertTo-Json -Depth 10 | Set-Content $p -Encoding UTF8" >nul 2>&1
start "" "%~dp0firefox.exe" --profile "%PROFILE%" %*
"""


def overlay_runtime(root: Path, app_dir: Path, platform: str) -> None:
    dist_dir = app_dir / "distribution"
    ext_dir = dist_dir / "extensions"
    pref_dir = app_dir / "defaults" / "pref"
    assets_dir = app_dir / "lumen-assets"

    ext_dir.mkdir(parents=True, exist_ok=True)
    pref_dir.mkdir(parents=True, exist_ok=True)
    assets_dir.mkdir(parents=True, exist_ok=True)

    shutil.copy2(root / "browser" / "policies" / "policies.json", dist_dir / "policies.json")
    shutil.copy2(
        root / "dist" / "lumen-shield@lumen.browser.xpi",
        ext_dir / "lumen-shield@lumen.browser.xpi",
    )

    (pref_dir / "autoconfig.js").write_text(AUTOCONFIG_JS, encoding="utf-8")
    (app_dir / "lumen.cfg").write_text(LUMEN_CFG, encoding="utf-8")

    shutil.copy2(root / "browser" / "theme" / "userChrome.css", assets_dir / "userChrome.css")
    shutil.copy2(root / "browser" / "theme" / "userContent.css", assets_dir / "userContent.css")
    shutil.copy2(root / "browser" / "branding" / "lumen" / "default128.png", assets_dir / "default128.png")
    shutil.copy2(root / "browser" / "branding" / "lumen" / "lumen.ico", assets_dir / "lumen.ico")
    (assets_dir / "containers.json").write_text(CONTAINERS_JSON, encoding="utf-8")

    # Bundle companion binary if already built
    comp_name = "lumen-companion.exe" if platform == "windows" else "lumen-companion"
    comp_bin = root / "core" / "target" / "release" / comp_name
    if comp_bin.is_file():
        shutil.copy2(comp_bin, app_dir / comp_name)

    if platform == "linux":
        launcher = app_dir / "lumen"
        launcher.write_text(LINUX_LAUNCHER, encoding="utf-8")
        launcher.chmod(launcher.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    else:
        (app_dir / "Lumen.cmd").write_text(WINDOWS_LAUNCHER, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build standalone Lumen Browser package")
    parser.add_argument("--platform", choices=["linux", "windows"], required=True)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    xpi_path = root / "dist" / "lumen-shield@lumen.browser.xpi"

    if args.dry_run:
        print(f"[dry-run] Standalone Lumen build for {args.platform}")
        print(f"[dry-run] Runtime URL: {DEV_EDITION_URLS[args.platform]}")
        print(f"[dry-run] XPI: {xpi_path}")
        return 0

    if not xpi_path.is_file():
        subprocess.check_call([sys.executable, str(root / "scripts" / "package_extension.py")])

    staging = root / "dist" / f"staging-{args.platform}"
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True, exist_ok=True)

    app_dir = staging / "lumen-browser"
    dl_file = staging / ("runtime.tar.xz" if args.platform == "linux" else "runtime-setup.exe")

    print(f"Downloading Gecko runtime for {args.platform}...")
    urllib.request.urlretrieve(DEV_EDITION_URLS[args.platform], dl_file)

    if args.platform == "linux":
        with tarfile.open(dl_file, "r:xz") as tf:
            tf.extractall(staging)
        (staging / "firefox").rename(app_dir)
        dl_file.unlink()
    else:
        extract_tmp = staging / "win-extract"
        subprocess.check_call(["7z", "x", str(dl_file), f"-o{extract_tmp}", "-y"], stdout=subprocess.DEVNULL)
        shutil.move(str(extract_tmp / "core"), str(app_dir))
        shutil.rmtree(extract_tmp)
        dl_file.unlink()

    overlay_runtime(root, app_dir, args.platform)

    if args.platform == "linux":
        out_archive = root / "dist" / "lumen-browser-linux-x86_64.tar.xz"
        with tarfile.open(out_archive, "w:xz") as tf:
            tf.add(app_dir, arcname="lumen-browser")
    else:
        out_archive = root / "dist" / "lumen-browser-windows-x86_64.zip"
        with zipfile.ZipFile(out_archive, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for p in sorted(app_dir.rglob("*")):
                if p.is_file():
                    zf.write(p, Path("lumen-browser") / p.relative_to(app_dir))

    shutil.rmtree(staging)
    size_mb = out_archive.stat().st_size / (1024 * 1024)
    print(f"Built standalone package: {out_archive} ({size_mb:.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
