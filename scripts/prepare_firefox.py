#!/usr/bin/env python3
"""Prepare a Firefox/Gecko Artifact Build tree overlaid with Lumen branding and prefs."""

import argparse
import json
import os
import shutil
import sys
import tarfile
import urllib.request
from pathlib import Path


def repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def load_metadata(root: Path) -> dict:
    with open(root / "browser" / "lumen.json", "r", encoding="utf-8") as f:
        return json.load(f)


def validate_inputs(root: Path, platform: str) -> None:
    required = [
        root / "browser" / "lumen.json",
        root / "browser" / "config" / "lumen.js",
        root / "browser" / f"mozconfig.{platform}",
        root / "browser" / "branding" / "lumen" / "configure.sh",
        root / "browser" / "branding" / "lumen" / "default128.png",
        root / "browser" / "branding" / "lumen" / "lumen.ico",
        root / "browser" / "policies" / "policies.json",
    ]
    missing = [str(p) for p in required if not p.is_file()]
    if missing:
        raise FileNotFoundError("Missing required Lumen source files:\n  " + "\n  ".join(missing))


def overlay_lumen(root: Path, engine_dir: Path, platform: str) -> None:
    # 1. mozconfig
    shutil.copy2(root / "browser" / f"mozconfig.{platform}", engine_dir / "mozconfig")

    # 2. Branding overlay (browser/branding/lumen)
    branding_dst = engine_dir / "browser" / "branding" / "lumen"
    branding_dst.mkdir(parents=True, exist_ok=True)
    for item in (root / "browser" / "branding" / "lumen").iterdir():
        if item.is_file():
            shutil.copy2(item, branding_dst / item.name)

    # 3. Default preferences & enterprise policies
    prefs_dst = engine_dir / "browser" / "app" / "profile"
    prefs_dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(root / "browser" / "config" / "lumen.js", prefs_dst / "lumen.js")

    dist_dst = engine_dir / "distribution"
    dist_dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(root / "browser" / "policies" / "policies.json", dist_dst / "policies.json")

    # 4. Lumen UI pages & assets
    ui_dst = engine_dir / "browser" / "lumen-ui"
    for folder in ["newtab", "onboarding", "settings", "offline", "assets"]:
        src_dir = root / "browser" / folder
        if src_dir.is_dir():
            shutil.copytree(src_dir, ui_dst / folder, dirs_exist_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Prepare Firefox Artifact Build for Lumen")
    parser.add_argument("--platform", choices=["linux", "windows"], required=True)
    parser.add_argument("--dry-run", action="store_true", help="Validate inputs and print plan without downloading")
    args = parser.parse_args()

    root = repo_root()
    validate_inputs(root, args.platform)
    meta = load_metadata(root)
    ff_ver = meta.get("firefoxVersion", "136.0")
    tarball_name = f"firefox-{ff_ver}.source.tar.xz"
    url = f"https://archive.mozilla.org/pub/firefox/releases/{ff_ver}/source/{tarball_name}"

    engine_parent = root / "engine"
    engine_dir = engine_parent / f"firefox-{ff_ver}"
    tarball_path = engine_parent / tarball_name

    if args.dry_run:
        print(f"[dry-run] Lumen {meta.get('version')} | Firefox {ff_ver} | platform={args.platform}")
        print(f"[dry-run] Source URL: {url}")
        print(f"[dry-run] Target dir: {engine_dir}")
        print("[dry-run] Overlays: mozconfig, browser/branding/lumen/, browser/config/lumen.js, policies.json, lumen-ui/")
        return 0

    engine_parent.mkdir(parents=True, exist_ok=True)
    if not tarball_path.is_file():
        print(f"Downloading {url} -> {tarball_path}")
        urllib.request.urlretrieve(url, tarball_path)

    if not engine_dir.is_dir():
        print(f"Extracting {tarball_path} -> {engine_parent}")
        with tarfile.open(tarball_path, "r:xz") as tf:
            tf.extractall(engine_parent)

    overlay_lumen(root, engine_dir, args.platform)
    print(f"Prepared Lumen engine tree at {engine_dir}")
    print("Next: cd engine/firefox-{ver} && ./mach build && ./mach package".format(ver=ff_ver))
    return 0


if __name__ == "__main__":
    sys.exit(main())
