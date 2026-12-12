#!/usr/bin/env python3
"""Package and validate Lumen Shield (plus Lumen New Tab UI) as a Firefox .xpi."""

import json
import sys
import zipfile
from pathlib import Path


def add_dir(zf: zipfile.ZipFile, src_dir: Path, arc_prefix: str, count: list[int]) -> None:
    if not src_dir.is_dir():
        return
    for file_path in sorted(p for p in src_dir.rglob("*") if p.is_file()):
        arcname = f"{arc_prefix}/{file_path.relative_to(src_dir).as_posix()}"
        zf.write(file_path, arcname)
        count[0] += 1


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    browser_dir = root / "browser"
    ext_dir = browser_dir / "extensions" / "lumen-shield"
    manifest_path = ext_dir / "manifest.json"
    if not manifest_path.is_file():
        print(f"error: missing {manifest_path}", file=sys.stderr)
        return 1

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    ext_id = (
        manifest.get("browser_specific_settings", {})
        .get("gecko", {})
        .get("id", "lumen-shield@lumen.browser")
    )

    # Validate referenced assets exist inside ext_dir
    refs = []
    refs.extend(manifest.get("background", {}).get("scripts", []))
    action = manifest.get("browser_action", {})
    if "default_popup" in action:
        refs.append(action["default_popup"])
    refs.extend(action.get("default_icon", {}).values())
    refs.extend(manifest.get("icons", {}).values())

    for rel in refs:
        target = (ext_dir / rel).resolve()
        if not str(target).startswith(str(ext_dir.resolve())) or not target.is_file():
            print(f"error: invalid or missing extension reference '{rel}'", file=sys.stderr)
            return 1

    newtab_override = manifest.get("chrome_url_overrides", {}).get("newtab")
    if newtab_override and not (browser_dir / newtab_override).is_file():
        print(f"error: missing newtab override '{newtab_override}'", file=sys.stderr)
        return 1

    dist_dir = root / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)
    out_xpi = dist_dir / f"{ext_id}.xpi"

    count = [0]
    with zipfile.ZipFile(out_xpi, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(p for p in ext_dir.rglob("*") if p.is_file()):
            arcname = file_path.relative_to(ext_dir).as_posix()
            zf.write(file_path, arcname)
            count[0] += 1

        # Bundle Lumen UI pages & assets so ../assets/... resolves cleanly inside the XPI
        for folder in ["newtab", "onboarding", "settings", "offline", "private"]:
            add_dir(zf, browser_dir / folder, folder, count)

        icon_file = browser_dir / "assets" / "lumen-icon.png"
        if icon_file.is_file():
            zf.write(icon_file, "assets/lumen-icon.png")
            count[0] += 1

        add_dir(zf, browser_dir / "assets" / "mascot", "assets/mascot", count)
        add_dir(zf, browser_dir / "assets" / "wallpapers", "assets/wallpapers", count)

    size_mb = out_xpi.stat().st_size / (1024 * 1024)
    print(f"Packaged {out_xpi} ({count[0]} files, {size_mb:.2f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
