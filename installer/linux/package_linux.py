#!/usr/bin/env python3
"""Package a built Lumen Browser directory into Linux AppImage, .deb, and .rpm.

Usage:
    python3 installer/linux/package_linux.py \
        --source dist/lumen-browser \
        --version 0.3.0-alpha \
        --out dist \
        --formats appimage,deb,rpm
"""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
ICON_128 = ROOT / "browser" / "branding" / "lumen" / "default128.png"
ICON_256 = ROOT / "browser" / "branding" / "lumen" / "default256.png"

DESKTOP_TEMPLATE = """[Desktop Entry]
Version=1.0
Type=Application
Name=Lumen
GenericName=Web Browser
Comment=Quiet, privacy-first browser powered by Gecko and Rust
Exec={exec_cmd}
Icon=lumen
Terminal=false
Categories=Network;WebBrowser;
MimeType=text/html;text/xml;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;
StartupWMClass=lumen
StartupNotify=true
"""


def run(cmd: list[str], env: dict[str, str] | None = None) -> None:
    print("+", " ".join(cmd))
    subprocess.run(cmd, check=True, env=env)


def rpm_version(raw: str) -> tuple[str, str]:
    clean = raw.lstrip("v")
    if "-" in clean:
        base, pre = clean.split("-", 1)
        return base, f"0.1.{pre.replace('-', '_')}"
    return clean, "1"


def deb_version(raw: str) -> str:
    clean = raw.lstrip("v")
    return clean.replace("-", "~")


def build_appimage(source: Path, version: str, out_dir: Path) -> Path:
    tool = shutil.which("appimagetool") or shutil.which("appimagetool-x86_64.AppImage")
    if not tool:
        raise RuntimeError("appimagetool not found in PATH")

    with tempfile.TemporaryDirectory() as tmp:
        appdir = Path(tmp) / "Lumen.AppDir"
        app_lib = appdir / "usr" / "lib" / "lumen-browser"
        app_lib.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(source, app_lib, symlinks=True)

        apprun = appdir / "AppRun"
        apprun.write_text(
            '#!/usr/bin/env bash\n'
            'HERE="$(cd "$(dirname "$0")" && pwd)"\n'
            'exec "$HERE/usr/lib/lumen-browser/lumen" "$@"\n',
            encoding="utf-8",
        )
        apprun.chmod(0o755)

        (appdir / "lumen.desktop").write_text(
            DESKTOP_TEMPLATE.format(exec_cmd="lumen %u"), encoding="utf-8"
        )
        shutil.copy2(ICON_256, appdir / "lumen.png")
        shutil.copy2(ICON_256, appdir / ".DirIcon")

        icon_dir = appdir / "usr" / "share" / "icons" / "hicolor" / "256x256" / "apps"
        icon_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ICON_256, icon_dir / "lumen.png")

        target = out_dir / f"Lumen-{version}-x86_64.AppImage"
        env = os.environ.copy()
        env["ARCH"] = "x86_64"
        run([tool, "--appimage-extract-and-run", str(appdir), str(target)], env=env)
        target.chmod(0o755)
        return target


def build_deb(source: Path, version: str, out_dir: Path) -> Path:
    dpkg = shutil.which("dpkg-deb")
    if not dpkg:
        raise RuntimeError("dpkg-deb not found in PATH")

    dver = deb_version(version)
    with tempfile.TemporaryDirectory() as tmp:
        pkg = Path(tmp) / "pkg"
        (pkg / "DEBIAN").mkdir(parents=True)
        (pkg / "opt").mkdir(parents=True)
        (pkg / "usr" / "bin").mkdir(parents=True)
        (pkg / "usr" / "share" / "applications").mkdir(parents=True)
        (pkg / "usr" / "share" / "icons" / "hicolor" / "128x128" / "apps").mkdir(parents=True)
        (pkg / "usr" / "share" / "icons" / "hicolor" / "256x256" / "apps").mkdir(parents=True)

        shutil.copytree(source, pkg / "opt" / "lumen-browser", symlinks=True)
        os.symlink("/opt/lumen-browser/lumen", pkg / "usr" / "bin" / "lumen")
        (pkg / "usr" / "share" / "applications" / "lumen.desktop").write_text(
            DESKTOP_TEMPLATE.format(exec_cmd="/opt/lumen-browser/lumen %u"), encoding="utf-8"
        )
        shutil.copy2(ICON_128, pkg / "usr" / "share" / "icons" / "hicolor" / "128x128" / "apps" / "lumen.png")
        shutil.copy2(ICON_256, pkg / "usr" / "share" / "icons" / "hicolor" / "256x256" / "apps" / "lumen.png")

        control = (
            "Package: lumen-browser\n"
            f"Version: {dver}\n"
            "Section: web\n"
            "Priority: optional\n"
            "Architecture: amd64\n"
            "Maintainer: Lumen Browser <49768197+thecapibara@users.noreply.github.com>\n"
            "Depends: libgtk-3-0t64 | libgtk-3-0, libdbus-glib-1-2, libxtst6, libx11-xcb1\n"
            "Description: Quiet, privacy-first indie browser powered by Gecko and Rust\n"
        )
        (pkg / "DEBIAN" / "control").write_text(control, encoding="utf-8")

        target = out_dir / f"lumen-browser_{dver}_amd64.deb"
        run([dpkg, "--build", "--root-owner-group", str(pkg), str(target)])
        return target


def build_rpm(source: Path, version: str, out_dir: Path) -> Path:
    rpmbuild = shutil.which("rpmbuild")
    if not rpmbuild:
        raise RuntimeError("rpmbuild not found in PATH")

    rver, rrel = rpm_version(version)
    with tempfile.TemporaryDirectory() as tmp:
        top = Path(tmp) / "rpmbuild"
        for sub in ("BUILD", "RPMS", "SOURCES", "SPECS", "SRPMS", "BUILDROOT"):
            (top / sub).mkdir(parents=True)

        stage = Path(tmp) / "stage"
        stage.mkdir(parents=True)
        shutil.copytree(source, stage / "lumen-browser", symlinks=True)
        (stage / "lumen.desktop").write_text(
            DESKTOP_TEMPLATE.format(exec_cmd="/opt/lumen-browser/lumen %u"), encoding="utf-8"
        )
        shutil.copy2(ICON_128, stage / "lumen-128.png")
        shutil.copy2(ICON_256, stage / "lumen-256.png")

        spec = top / "SPECS" / "lumen-browser.spec"
        spec.write_text(
            f"%define _build_id_links none\n"
            f"%global debug_package %{{nil}}\n"
            f"Name:           lumen-browser\n"
            f"Version:        {rver}\n"
            f"Release:        {rrel}\n"
            f"Summary:        Quiet, privacy-first indie browser powered by Gecko and Rust\n"
            f"License:        MPL-2.0\n"
            f"AutoReqProv:    no\n"
            f"BuildArch:      x86_64\n"
            f"\n%description\n"
            f"Lumen Browser built on Mozilla/Gecko with native privacy shields.\n"
            f"\n%install\n"
            f"mkdir -p %{{buildroot}}/opt %{{buildroot}}/usr/bin %{{buildroot}}/usr/share/applications \\\n"
            f"  %{{buildroot}}/usr/share/icons/hicolor/128x128/apps \\\n"
            f"  %{{buildroot}}/usr/share/icons/hicolor/256x256/apps\n"
            f"cp -a {stage}/lumen-browser %{{buildroot}}/opt/lumen-browser\n"
            f"ln -s /opt/lumen-browser/lumen %{{buildroot}}/usr/bin/lumen\n"
            f"install -m 644 {stage}/lumen.desktop %{{buildroot}}/usr/share/applications/lumen.desktop\n"
            f"install -m 644 {stage}/lumen-128.png %{{buildroot}}/usr/share/icons/hicolor/128x128/apps/lumen.png\n"
            f"install -m 644 {stage}/lumen-256.png %{{buildroot}}/usr/share/icons/hicolor/256x256/apps/lumen.png\n"
            f"\n%files\n"
            f"/opt/lumen-browser\n"
            f"/usr/bin/lumen\n"
            f"/usr/share/applications/lumen.desktop\n"
            f"/usr/share/icons/hicolor/128x128/apps/lumen.png\n"
            f"/usr/share/icons/hicolor/256x256/apps/lumen.png\n",
            encoding="utf-8",
        )

        run([rpmbuild, "--define", f"_topdir {top}", "-bb", str(spec)])
        built = list((top / "RPMS").rglob("*.rpm"))
        if not built:
            raise RuntimeError("rpmbuild produced no .rpm")
        target = out_dir / f"lumen-browser-{version.lstrip('v')}-x86_64.rpm"
        shutil.copy2(built[0], target)
        return target


def main() -> int:
    default_ver = "0.6.0-beta"
    lumen_json = ROOT / "browser" / "lumen.json"
    if lumen_json.is_file():
        try:
            import json
            default_ver = json.loads(lumen_json.read_text(encoding="utf-8")).get("version") or default_ver
        except Exception:
            pass
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, help="Extracted lumen-browser directory")
    parser.add_argument("--version", default=default_ver)
    parser.add_argument("--out", default="dist")
    parser.add_argument("--formats", default="appimage,deb,rpm")
    args = parser.parse_args()

    source = Path(args.source).resolve()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    if not source.is_dir():
        print(f"error: source dir not found: {source}", file=sys.stderr)
        return 1

    formats = [f.strip().lower() for f in args.formats.split(",") if f.strip()]
    builders = {"appimage": build_appimage, "deb": build_deb, "rpm": build_rpm}

    outputs: list[Path] = []
    for fmt in formats:
        if fmt not in builders:
            print(f"error: unknown format {fmt!r}", file=sys.stderr)
            return 1
        outputs.append(builders[fmt](source, args.version.lstrip("v"), out_dir))

    for p in outputs:
        print(f"Packaged: {p} ({p.stat().st_size / (1024 * 1024):.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
