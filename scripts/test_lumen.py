#!/usr/bin/env python3
"""Lightweight unit and invariant tests for Lumen Browser."""

import json
import re
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def compare_semver(a: str, b: str) -> int:
    def parse(v: str) -> tuple[list[int], str]:
        core, _, pre = str(v or "").lstrip("vV").partition("-")
        nums = [int(n) if n.isdigit() else 0 for n in core.split(".")]
        while len(nums) < 3:
            nums.append(0)
        return nums[:3], pre

    pa, pb = parse(a), parse(b)
    for x, y in zip(pa[0], pb[0]):
        if x != y:
            return 1 if x > y else -1
    if not pa[1] and pb[1]:
        return 1
    if pa[1] and not pb[1]:
        return -1
    if pa[1] == pb[1]:
        return 0
    return 1 if pa[1] > pb[1] else -1


class LumenInvariantTests(unittest.TestCase):
    def test_version_sync(self):
        lumen_json = json.loads((ROOT / "browser" / "lumen.json").read_text(encoding="utf-8"))
        version = lumen_json["version"]
        for crate in ("lumen-core", "lumen-cli", "lumen-shield", "lumen-companion"):
            cargo = (ROOT / "core" / crate / "Cargo.toml").read_text(encoding="utf-8")
            self.assertIn(f'version = "{version}"', cargo, f"{crate} Cargo.toml out of sync")

    def test_semver_comparison(self):
        self.assertEqual(compare_semver("0.6.0-beta", "0.6.0-beta"), 0)
        self.assertGreater(compare_semver("0.6.0", "0.6.0-beta"), 0)
        self.assertGreater(compare_semver("0.7.0-alpha", "0.6.0-beta"), 0)
        self.assertLess(compare_semver("0.5.0-beta", "0.6.0-beta"), 0)

    def test_no_privacy_leaks_or_unsafe_patterns(self):
        newtab_js = (ROOT / "browser" / "newtab" / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("icons.duckduckgo.com", newtab_js)
        self.assertNotIn("../settings/index.html", newtab_js)
        self.assertNotIn("btn.innerHTML = `<span>${item.title}", newtab_js)

        ai_js = (ROOT / "browser" / "ai" / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("lumen.ai.apiKey", ai_js)

        ai_sys = (ROOT / "browser" / "chrome" / "LumenAI.sys.mjs").read_text(encoding="utf-8")
        self.assertIn("x-goog-api-key", ai_sys)
        self.assertNotIn("?key=", ai_sys)

        patches = (ROOT / "scripts" / "apply_lumen_patches.py").read_text(encoding="utf-8")
        self.assertIn('id="lumen-ai-frame" src="about:blank"', patches)

        branding = (ROOT / "scripts" / "apply_lumen_branding.py").read_text(encoding="utf-8")
        self.assertIn('imply_option("MOZ_APP_VENDOR", "Lumen")', branding)
        self.assertIn('imply_option("MOZ_APP_PROFILE", "lumen")', branding)

        pkg_linux = (ROOT / "installer" / "linux" / "package_linux.py").read_text(encoding="utf-8")
        self.assertIn("libgtk-3-0t64 | libgtk-3-0", pkg_linux)

    def test_js_syntax_if_node_present(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node not installed")
        js_files = [
            ROOT / "browser" / "newtab" / "app.js",
            ROOT / "browser" / "ai" / "app.js",
            ROOT / "browser" / "chrome" / "lumen-features.js",
            ROOT / "browser" / "chrome" / "lumen-shield.js",
            ROOT / "browser" / "chrome" / "lumen-preferences.js",
            ROOT / "browser" / "chrome" / "LumenAdblocker.sys.mjs",
            ROOT / "browser" / "chrome" / "LumenAI.sys.mjs",
            ROOT / "browser" / "chrome" / "LumenBridgeParent.sys.mjs",
            ROOT / "browser" / "chrome" / "LumenCompanion.sys.mjs",
        ]
        for js in js_files:
            res = subprocess.run([node, "--check", str(js)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, f"Syntax check failed for {js}: {res.stderr}")


if __name__ == "__main__":
    unittest.main()
