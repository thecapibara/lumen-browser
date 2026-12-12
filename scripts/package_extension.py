#!/usr/bin/env python3
"""Package and validate Lumen Shield as a Firefox-compatible .xpi WebExtension."""

import json
import sys
import zipfile
from pathlib import Path


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    ext_dir = root / "browser" / "extensions" / "lumen-shield"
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

    dist_dir = root / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)
    out_xpi = dist_dir / f"{ext_id}.xpi"

    files = sorted(p for p in ext_dir.rglob("*") if p.is_file())
    with zipfile.ZipFile(out_xpi, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in files:
            arcname = file_path.relative_to(ext_dir).as_posix()
            zf.write(file_path, arcname)

    print(f"Packaged {out_xpi} ({len(files)} files)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
