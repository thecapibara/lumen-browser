#!/usr/bin/env python3
"""Install Lumen Browser .desktop entry and application icon for Linux desktops."""

import argparse
import shutil
import sys
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description="Install Lumen Linux desktop entry")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate icon and print generated .desktop entry without writing",
    )
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    icon_src = root / "browser" / "branding" / "lumen" / "default128.png"
    if not icon_src.is_file():
        print(f"error: missing icon {icon_src}", file=sys.stderr)
        return 1

    desktop_dir = Path.home() / ".local" / "share" / "applications"
    icon_dir = Path.home() / ".local" / "share" / "icons" / "hicolor" / "128x128" / "apps"
    desktop_file = desktop_dir / "lumen.desktop"
    icon_dst = icon_dir / "lumen.png"

    release_bin = root / "core" / "target" / "release" / "lumen-cli"
    if release_bin.is_file():
        exec_cmd = f"{release_bin} launch --newtab"
    else:
        exec_cmd = (
            f"cargo run --manifest-path {root / 'core' / 'Cargo.toml'} "
            "-p lumen-cli -- launch --newtab"
        )
    desktop_content = (
        "[Desktop Entry]\n"
        "Version=1.0\n"
        "Type=Application\n"
        "Name=Lumen\n"
        "GenericName=Web Browser\n"
        "Comment=Quiet, privacy-first browser powered by Gecko and Rust\n"
        f"Exec={exec_cmd}\n"
        "Icon=lumen\n"
        "Terminal=false\n"
        "Categories=Network;WebBrowser;\n"
        "StartupWMClass=lumen\n"
    )

    if args.dry_run:
        print(f"[dry-run] Icon: {icon_src} -> {icon_dst}")
        print(f"[dry-run] Desktop file: {desktop_file}")
        print(desktop_content.strip())
        return 0

    desktop_dir.mkdir(parents=True, exist_ok=True)
    icon_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(icon_src, icon_dst)
    desktop_file.write_text(desktop_content, encoding="utf-8")
    print(f"Installed {desktop_file} and {icon_dst}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
