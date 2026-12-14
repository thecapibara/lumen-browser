#!/usr/bin/env python3
"""Apply Lumen branding to a Firefox source tree (idempotent).

Creates `browser/branding/lumen` inside the Firefox checkout by cloning
`browser/branding/unofficial`, then replaces names, icons and logos.
Usage:
    python3 scripts/apply_lumen_branding.py [--engine engine/firefox]
"""

import argparse
import base64
import io
import re
import shutil
import sys
from pathlib import Path

from PIL import Image

ICON_SOURCE = Path("browser/assets/lumen-icon.png")
ICO_SOURCE = Path("browser/branding/lumen/lumen.ico")

# Files in the branding dir that are plain square app icons.
SQUARE_PNGS = [
    "default16.png", "default22.png", "default24.png", "default32.png",
    "default48.png", "default64.png", "default128.png", "default256.png",
    "content/about-logo.png", "content/about-logo@2x.png",
    "content/about-logo-private.png", "content/about-logo-private@2x.png",
]
ICOS = [
    "firefox.ico", "firefox64.ico", "newtab.ico", "newwindow.ico",
    "pbmode.ico", "document.ico", "document_pdf.ico",
]

BRAND_FTL = """# Lumen branding (derived from Mozilla's unofficial branding, MPL-2.0).

-brand-shorter-name = Lumen
-brand-short-name = Lumen
-brand-shortcut-name = Lumen
-brand-full-name = Lumen
-brand-product-name = Lumen
-vendor-short-name = Lumen
trademarkInfo = { " " }
"""

BRAND_PROPERTIES = """brandShorterName=Lumen
brandShortName=Lumen
brandFullName=Lumen
"""

CONFIGURE_SH = """MOZ_APP_DISPLAYNAME=Lumen
MOZ_APP_REMOTINGNAME=lumen
MOZ_MACBUNDLE_ID=lumenbrowser
"""


def png_svg(icon: Image.Image, size: int) -> str:
    buf = io.BytesIO()
    icon.resize((size, size), Image.LANCZOS).save(buf, "PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'width="{size}" height="{size}" viewBox="0 0 {size} {size}">'
        f'<image width="{size}" height="{size}" '
        f'xlink:href="data:image/png;base64,{b64}"/></svg>\n'
    )


def wordmark_svg() -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80" '
        'viewBox="0 0 300 80"><text x="0" y="58" fill="context-fill" '
        'font-family="Inter, system-ui, sans-serif" font-size="64" '
        'font-weight="700" letter-spacing="-2">Lumen</text></svg>\n'
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", default="engine/firefox")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    engine = (root / args.engine).resolve()
    src = engine / "browser" / "branding" / "unofficial"
    dst = engine / "browser" / "branding" / "lumen"
    if not src.is_dir():
        print(f"error: {src} not found (clone Firefox into {engine} first)", file=sys.stderr)
        return 1

    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)

    icon = Image.open(root / ICON_SOURCE).convert("RGBA")

    # Names
    (dst / "locales" / "en-US" / "brand.ftl").write_text(BRAND_FTL, encoding="utf-8")
    (dst / "locales" / "en-US" / "brand.properties").write_text(BRAND_PROPERTIES, encoding="utf-8")
    (dst / "configure.sh").write_text(CONFIGURE_SH, encoding="utf-8")

    # Update URLs -> project page
    pref = dst / "pref" / "firefox-branding.js"
    text = pref.read_text(encoding="utf-8")
    text = text.replace("https://nightly.mozilla.org", "https://github.com/thecapibara/lumen-browser")
    pref.write_text(text, encoding="utf-8")

    # Square PNG icons keep their original pixel size
    replaced = 0
    for rel in SQUARE_PNGS:
        target = dst / rel
        if not target.is_file():
            continue
        with Image.open(target) as old:
            w, h = old.size
        if w != h:
            continue
        icon.resize((w, h), Image.LANCZOS).save(target, "PNG")
        replaced += 1

    # Windows/Linux .ico files
    ico_src = root / ICO_SOURCE
    for rel in ICOS:
        target = dst / rel
        if target.is_file() and ico_src.is_file():
            shutil.copy2(ico_src, target)

    # SVG logos used by about: pages and the new tab page
    (dst / "content" / "about-logo.svg").write_text(png_svg(icon, 256), encoding="utf-8")
    for name in ("about-wordmark.svg", "firefox-wordmark.svg"):
        target = dst / "content" / name
        if target.is_file():
            target.write_text(wordmark_svg(), encoding="utf-8")

    # Sanity: no leftover "Nightly" in brand names
    leftovers = re.findall(r"Nightly", (dst / "locales/en-US/brand.ftl").read_text())
    assert not leftovers, "brand.ftl still mentions Nightly"

    # Isolate vendor/profile in browser/moz.configure (Firefox 164 rejects project_flag in configure.sh)
    moz_conf = engine / "browser" / "moz.configure"
    if moz_conf.is_file():
        mc_text = moz_conf.read_text(encoding="utf-8")
        mc_text = mc_text.replace(
            'imply_option("MOZ_APP_VENDOR", "Mozilla")',
            'imply_option("MOZ_APP_VENDOR", "Lumen")',
        )
        if 'imply_option("MOZ_APP_PROFILE"' not in mc_text:
            mc_text = mc_text.replace(
                'imply_option("MOZ_APP_VENDOR", "Lumen")',
                'imply_option("MOZ_APP_VENDOR", "Lumen")\nimply_option("MOZ_APP_PROFILE", "lumen")',
            )
        moz_conf.write_text(mc_text, encoding="utf-8")

    print(f"Lumen branding applied: {dst} ({replaced} PNG icons replaced)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
