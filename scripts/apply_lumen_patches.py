#!/usr/bin/env python3
"""Apply Lumen Browser native UI, Shield, and pref patches to engine/firefox (idempotent).

Must be run after scripts/apply_lumen_branding.py. Only modifies JS/MJS, XHTML,
CSS, jar.mn, moz.build, and pref files so Artifact Builds remain fast (~30s).

Usage:
    python3 scripts/apply_lumen_patches.py [--engine engine/firefox]
"""

import argparse
import base64
import io
import re
import shutil
import sys
from pathlib import Path

from PIL import Image

UI_SUBDIRS = ("newtab", "onboarding", "offline", "private", "ai")
ASSET_SUBDIRS = ("assets", "chrome")


def upsert_marker_block(text: str, begin: str, end: str, block: str, anchor: str, before: bool = False) -> str:
    full_block = f"{begin}\n{block}\n{end}"
    pattern = re.compile(re.escape(begin) + r".*?" + re.escape(end), re.DOTALL)
    if pattern.search(text):
        return pattern.sub(lambda _: full_block, text, count=1)
    if anchor not in text:
        raise RuntimeError(f"Anchor not found: {anchor!r}")
    if before:
        return text.replace(anchor, f"{full_block}\n{anchor}", 1)
    return text.replace(anchor, f"{anchor}\n{full_block}", 1)


def copy_lumen_tree(root: Path, engine: Path) -> list[str]:
    lumen_dst = engine / "browser" / "base" / "content" / "lumen"
    if lumen_dst.exists():
        shutil.rmtree(lumen_dst)
    lumen_dst.mkdir(parents=True, exist_ok=True)

    for sub in (*UI_SUBDIRS, *ASSET_SUBDIRS):
        src = root / "browser" / sub
        if not src.is_dir():
            raise RuntimeError(f"Missing source directory: {src}")
        shutil.copytree(src, lumen_dst / sub)

    # Inject <base href="chrome://browser/content/lumen/<sub>/" /> into copied HTML pages
    for sub in UI_SUBDIRS:
        index_file = lumen_dst / sub / "index.html"
        if not index_file.is_file():
            continue
        html = index_file.read_text(encoding="utf-8")
        base_tag = f'<base href="chrome://browser/content/lumen/{sub}/" />'
        if base_tag not in html:
            html = html.replace("<head>", f"<head>\n  {base_tag}", 1)
            index_file.write_text(html, encoding="utf-8")

    # Copy JSWindowActors into browser/actors/
    actors_dst = engine / "browser" / "actors"
    for actor in (
        "LumenBridgeParent.sys.mjs",
        "LumenBridgeChild.sys.mjs",
        "LumenPageContextChild.sys.mjs",
        "LumenPageContextParent.sys.mjs",
    ):
        shutil.copy2(root / "browser" / "chrome" / actor, actors_dst / actor)

    rel_files = sorted(
        p.relative_to(lumen_dst).as_posix()
        for p in lumen_dst.rglob("*")
        if p.is_file()
    )
    for rel in rel_files:
        if " " in rel:
            raise RuntimeError(f"Spaces not supported in jar.mn path: {rel}")
    return rel_files


def patch_actors_mozbuild(engine: Path) -> None:
    path = engine / "browser" / "actors" / "moz.build"
    text = path.read_text(encoding="utf-8")
    anchor = '    "LinkHandlerParent.sys.mjs",'
    if anchor not in text:
        raise RuntimeError(f"Anchor not found in {path}")
    prev = anchor
    for actor in (
        "LumenBridgeChild.sys.mjs",
        "LumenBridgeParent.sys.mjs",
        "LumenPageContextChild.sys.mjs",
        "LumenPageContextParent.sys.mjs",
    ):
        entry = f'    "{actor}",'
        if entry not in text:
            text = text.replace(prev, f"{prev}\n{entry}", 1)
        prev = entry
    path.write_text(text, encoding="utf-8")


def patch_base_jar(engine: Path, rel_files: list[str]) -> None:
    path = engine / "browser" / "base" / "jar.mn"
    text = path.read_text(encoding="utf-8")
    begin = "# --- LUMEN-BEGIN ---"
    end = "# --- LUMEN-END ---"
    lines = [f"        content/browser/lumen/{rel} (content/lumen/{rel})" for rel in rel_files]
    block = "\n".join(lines)
    pattern = re.compile(re.escape(begin) + r".*?" + re.escape(end), re.DOTALL)
    full_block = f"{begin}\n{block}\n{end}"
    if pattern.search(text):
        text = pattern.sub(lambda _: full_block, text, count=1)
    else:
        text = text.rstrip() + "\n" + full_block + "\n"
    path.write_text(text, encoding="utf-8")


def patch_newtab_redirector(engine: Path) -> None:
    path = engine / "browser" / "components" / "newtab" / "AboutNewTabRedirector.sys.mjs"
    text = path.read_text(encoding="utf-8")

    # 1. Override defaultURL
    default_begin = "  /* LUMEN-DEFAULT-URL-BEGIN */"
    default_end = "  /* LUMEN-DEFAULT-URL-END */"
    default_block = """  get defaultURL() {
    return "chrome://browser/content/lumen/newtab/index.html";
  }"""
    if default_begin not in text:
        m = re.search(
            r"  get defaultURL\(\) \{.*?\n  \}",
            text,
            re.DOTALL,
        )
        if not m:
            raise RuntimeError("Could not find get defaultURL() in AboutNewTabRedirector.sys.mjs")
        text = text[:m.start()] + f"{default_begin}\n{default_block}\n{default_end}" + text[m.end():]
    else:
        text = upsert_marker_block(text, default_begin, default_end, default_block, default_begin)

    # 2. Parent newChannel
    p_begin = "    /* LUMEN-PARENT-CHANNEL-BEGIN */"
    p_end = "    /* LUMEN-PARENT-CHANNEL-END */"
    p_block = """    const lumenTarget =
      uri.spec.startsWith("about:home") &&
      !Services.prefs.getBoolPref("lumen.onboarding.completed", false)
        ? "chrome://browser/content/lumen/onboarding/index.html"
        : "chrome://browser/content/lumen/newtab/index.html";
    const lumenChannel = Services.io.newChannelFromURIWithLoadInfo(
      Services.io.newURI(lumenTarget),
      loadInfo
    );
    lumenChannel.originalURI = uri;
    return lumenChannel;"""
    parent_anchor = "export class AboutNewTabRedirectorParent extends BaseAboutNewTabRedirector {"
    idx = text.find(parent_anchor)
    if idx < 0:
        raise RuntimeError("AboutNewTabRedirectorParent not found")
    sub_anchor = "  newChannel(uri, loadInfo) {"
    nc_idx = text.find(sub_anchor, idx)
    if nc_idx < 0:
        raise RuntimeError("Parent newChannel not found")
    if p_begin not in text:
        insert_pos = nc_idx + len(sub_anchor)
        text = text[:insert_pos] + f"\n{p_begin}\n{p_block}\n{p_end}" + text[insert_pos:]
    else:
        text = upsert_marker_block(text, p_begin, p_end, p_block, p_begin)

    # 3. Child newChannel
    c_begin = "    /* LUMEN-CHILD-CHANNEL-BEGIN */"
    c_end = "    /* LUMEN-CHILD-CHANNEL-END */"
    c_block = """    const lumenTarget =
      uri.spec.startsWith("about:home") &&
      !Services.prefs.getBoolPref("lumen.onboarding.completed", false)
        ? "chrome://browser/content/lumen/onboarding/index.html"
        : "chrome://browser/content/lumen/newtab/index.html";
    const lumenChannel = Services.io.newChannelFromURIWithLoadInfo(
      Services.io.newURI(lumenTarget),
      loadInfo
    );
    lumenChannel.originalURI = uri;
    return lumenChannel;"""
    child_anchor = "export class AboutNewTabRedirectorChild extends BaseAboutNewTabRedirector {"
    c_idx = text.find(child_anchor)
    if c_idx < 0:
        raise RuntimeError("AboutNewTabRedirectorChild not found")
    priv_anchor = '      throw Components.Exception(\n        "newChannel can only be called from the privilegedabout content process.",\n        Cr.NS_ERROR_UNEXPECTED\n      );\n    }'
    p_idx = text.find(priv_anchor, c_idx)
    if p_idx < 0:
        raise RuntimeError("Child IS_PRIVILEGED_PROCESS guard not found")
    if c_begin not in text:
        insert_pos = p_idx + len(priv_anchor)
        text = text[:insert_pos] + f"\n{c_begin}\n{c_block}\n{c_end}" + text[insert_pos:]
    else:
        text = upsert_marker_block(text, c_begin, c_end, c_block, c_begin)

    path.write_text(text, encoding="utf-8")


def patch_browser_js(engine: Path) -> None:
    path = engine / "browser" / "base" / "content" / "browser.js"
    text = path.read_text(encoding="utf-8")
    if "chrome://browser/content/lumen/newtab/index.html" in text:
        return
    anchor = '  "chrome://browser/content/blanktab.html",'
    if anchor not in text:
        raise RuntimeError("gInitialPages anchor not found in browser.js")
    insert = (
        f"{anchor}\n"
        '  "chrome://browser/content/lumen/newtab/index.html",\n'
        '  "chrome://browser/content/lumen/onboarding/index.html",'
    )
    path.write_text(text.replace(anchor, insert, 1), encoding="utf-8")


def patch_browser_xhtml(engine: Path) -> None:
    path = engine / "browser" / "base" / "content" / "browser.xhtml"
    text = path.read_text(encoding="utf-8")
    begin = "  <!-- LUMEN-CSS-BEGIN -->"
    end = "  <!-- LUMEN-CSS-END -->"
    block = '  <link rel="stylesheet" href="chrome://browser/content/lumen/chrome/lumen-chrome.css" />'
    anchor = '  <link rel="stylesheet" href="chrome://browser/skin/" />'
    path.write_text(upsert_marker_block(text, begin, end, block, anchor), encoding="utf-8")


def patch_browser_main_js(engine: Path) -> None:
    path = engine / "browser" / "base" / "content" / "browser-main.js"
    text = path.read_text(encoding="utf-8")
    begin = "  /* LUMEN-SCRIPT-BEGIN */"
    end = "  /* LUMEN-SCRIPT-END */"
    block = (
        '  Services.scriptloader.loadSubScript("chrome://browser/content/lumen/chrome/lumen-shield.js", this);\n'
        '  Services.scriptloader.loadSubScript("chrome://browser/content/lumen/chrome/lumen-features.js", this);'
    )
    anchor = '  Services.scriptloader.loadSubScript("chrome://browser/content/browser-unified-extensions.js", this);'
    path.write_text(upsert_marker_block(text, begin, end, block, anchor), encoding="utf-8")


def patch_navigator_toolbox(engine: Path) -> None:
    path = engine / "browser" / "base" / "content" / "navigator-toolbox.inc.xhtml"
    text = path.read_text(encoding="utf-8")
    begin = "            <!-- LUMEN-SHIELD-BTN-BEGIN -->"
    end = "            <!-- LUMEN-SHIELD-BTN-END -->"
    block = """            <hbox id="lumen-shield-button"
                  class="urlbar-page-action"
                  role="button"
                  tooltiptext="Lumen Shield">
              <image id="lumen-shield-button-icon" class="urlbar-icon"/>
              <html:span id="lumen-shield-badge" hidden="hidden">0</html:span>
            </hbox>"""
    anchor = '            <hbox id="star-button-box"'
    text = upsert_marker_block(text, begin, end, block, anchor, before=True)

    tb_begin = "    <!-- LUMEN-TOOLBAR-BEGIN -->"
    tb_end = "    <!-- LUMEN-TOOLBAR-END -->"
    tb_block = """    <html:button type="button" id="lumen-update-pill" hidden="hidden">Update available</html:button>
    <toolbarbutton id="lumen-focus-button"
                   class="toolbarbutton-1 chromeclass-toolbar-additional"
                   tooltiptext="Focus / Quiet Mode (25 min)">
      <html:span id="lumen-focus-badge" hidden="hidden">25m</html:span>
    </toolbarbutton>
    <toolbarbutton id="lumen-ai-button"
                   class="toolbarbutton-1 chromeclass-toolbar-additional"
                   hidden="true"
                   tooltiptext="Lumen AI Sidebar (Ctrl+Alt+A)"/>"""
    tb_anchor = '    <toolbaritem id="PanelUI-button"'
    path.write_text(upsert_marker_block(text, tb_begin, tb_end, tb_block, tb_anchor, before=True), encoding="utf-8")


def patch_browser_box(engine: Path) -> None:
    path = engine / "browser" / "base" / "content" / "browser-box.inc.xhtml"
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8")
    begin = "  <!-- LUMEN-AI-SIDEBAR-BEGIN -->"
    end = "  <!-- LUMEN-AI-SIDEBAR-END -->"
    block = """  <splitter id="lumen-ai-splitter" class="chromeclass-extrachrome sidebar-splitter" resizebefore="sibling" resizeafter="sibling" hidden="true"/>
  <vbox id="lumen-ai-sidebar" collapsed="true" class="chromeclass-extrachrome">
    <html:iframe id="lumen-ai-frame" src="about:blank" flex="1"/>
  </vbox>"""
    anchor = "  </tabbox>"
    path.write_text(upsert_marker_block(text, begin, end, block, anchor), encoding="utf-8")


def patch_preferences_xhtml(engine: Path) -> None:
    path = engine / "browser" / "components" / "preferences" / "preferences.xhtml"
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8")

    # 1. Load lumen-preferences.js
    s_begin = "  <!-- LUMEN-PREFS-SCRIPT-BEGIN -->"
    s_end = "  <!-- LUMEN-PREFS-SCRIPT-END -->"
    s_block = '  <script src="chrome://browser/content/lumen/chrome/lumen-preferences.js"></script>'
    text = upsert_marker_block(text, s_begin, s_end, s_block, "</head>", before=True)

    # 2. Category button in #categories
    c_begin = "      <!-- LUMEN-PREFS-CAT-BEGIN -->"
    c_end = "      <!-- LUMEN-PREFS-CAT-END -->"
    c_block = """      <html:moz-page-nav-button id="category-lumen-ai"
        view="paneLumenAI"
        iconsrc="chrome://browser/content/lumen/chrome/lumen-ai-icon.svg">Lumen AI</html:moz-page-nav-button>"""
    c_anchor = '      <html:moz-page-nav-button id="category-permissions-data"'
    text = upsert_marker_block(text, c_begin, c_end, c_block, c_anchor, before=True)

    # 3. Pane section inside #mainPrefPane
    p_begin = "          <!-- LUMEN-PREFS-PANE-BEGIN -->"
    p_end = "          <!-- LUMEN-PREFS-PANE-END -->"
    p_block = """          <html:section id="lumenAIPane" data-category="paneLumenAI" hidden="true" style="display:flex;flex-direction:column;gap:14px;padding:8px 0 28px;max-width:680px;">
            <html:h1 style="margin:0;font-size:22px;">Lumen AI &amp; Features</html:h1>
            <html:p style="margin:0;opacity:0.75;font-size:13px;">Lumen AI is an optional modular sidebar. Disabled by default, zero telemetry, local Ollama or Bring-Your-Own-Key.</html:p>

            <html:label style="display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-radius:12px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);cursor:pointer;">
              <html:div>
                <html:div style="font-weight:700;font-size:14px;">Enable AI Engine</html:div>
                <html:div style="font-size:12px;opacity:0.72;">Show the Lumen AI sparkle button and right-hand sidebar.</html:div>
              </html:div>
              <html:input type="checkbox" id="lumenAiEnabled" style="width:18px;height:18px;accent-color:#F5A623;"/>
            </html:label>

            <html:div id="lumenAiConfigBody" style="display:flex;flex-direction:column;gap:12px;padding:14px 16px;border-radius:12px;border:1px solid color-mix(in srgb,currentColor 14%,transparent);">
              <html:label style="display:flex;flex-direction:column;gap:5px;">
                <html:span style="font-weight:600;font-size:13px;">AI Provider</html:span>
                <html:select id="lumenAiProvider" style="padding:7px 10px;border-radius:8px;">
                  <html:option value="ollama">Ollama (Local)</html:option>
                  <html:option value="gemini">Google Gemini (BYOK)</html:option>
                  <html:option value="openrouter">OpenRouter (BYOK)</html:option>
                  <html:option value="openai">OpenAI-Compatible API</html:option>
                </html:select>
              </html:label>

              <html:label id="lumenAiBaseUrlRow" style="display:flex;flex-direction:column;gap:5px;">
                <html:span style="font-weight:600;font-size:13px;">Endpoint URL</html:span>
                <html:input type="text" id="lumenAiBaseUrl" placeholder="http://localhost:11434" style="padding:7px 10px;border-radius:8px;"/>
              </html:label>

              <html:label id="lumenAiApiKeyRow" style="display:flex;flex-direction:column;gap:5px;">
                <html:span style="font-weight:600;font-size:13px;">API Key (stored locally in your profile)</html:span>
                <html:input type="password" id="lumenAiApiKey" placeholder="Paste your API key..." style="padding:7px 10px;border-radius:8px;"/>
              </html:label>

              <html:div style="display:flex;flex-direction:column;gap:6px;">
                <html:span style="font-weight:600;font-size:13px;">Model (live from provider API)</html:span>
                <html:div style="display:flex;gap:8px;">
                  <html:select id="lumenAiModelSelect" style="flex:1;padding:7px 10px;border-radius:8px;">
                    <html:option value="">Click Fetch Models...</html:option>
                  </html:select>
                  <html:button type="button" id="lumenAiFetchModels" style="padding:7px 12px;border-radius:8px;cursor:pointer;">Fetch Models</html:button>
                </html:div>
                <html:input type="text" id="lumenAiModelCustom" placeholder="Or type any model ID manually..." style="padding:7px 10px;border-radius:8px;"/>
                <html:div id="lumenAiModelStatus" style="font-size:12px;opacity:0.75;"></html:div>
              </html:div>

              <html:label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <html:input type="checkbox" id="lumenAiPageContext"/>
                <html:span>Allow reading active tab text when requested</html:span>
              </html:label>

              <html:label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <html:input type="checkbox" id="lumenAiShowMascot"/>
                <html:span>Show Firefly mascot animations in AI sidebar</html:span>
              </html:label>
            </html:div>

            <html:div style="display:flex;flex-direction:column;gap:12px;padding:14px 16px;border-radius:12px;border:1px solid color-mix(in srgb,currentColor 14%,transparent);">
              <html:h2 style="margin:0;font-size:15px;">Focus Mode, Themes &amp; Backup</html:h2>

              <html:label style="display:flex;flex-direction:column;gap:5px;">
                <html:span style="font-weight:600;font-size:13px;">Focus Mode blocked domains (comma or newline separated)</html:span>
                <html:textarea id="lumenFocusSites" rows="2" style="padding:7px 10px;border-radius:8px;"></html:textarea>
              </html:label>

              <html:label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <html:input type="checkbox" id="lumenAutoDuskDawn"/>
                <html:span>Auto Dusk / Dawn theme (Light 06:00–20:00, Dark 20:00–06:00)</html:span>
              </html:label>

              <html:div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <html:label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                  <html:input type="checkbox" id="lumenUpdatesEnabled"/>
                  <html:span>Quiet GitHub Release update checker</html:span>
                </html:label>
                <html:button type="button" id="lumenCheckUpdatesNow" style="padding:6px 12px;border-radius:8px;cursor:pointer;">Check Now</html:button>
              </html:div>
              <html:div id="lumenUpdateStatus" style="font-size:12px;opacity:0.75;"></html:div>

              <html:div style="display:flex;align-items:center;gap:8px;">
                <html:button type="button" id="lumenExportBackup" style="padding:7px 12px;border-radius:8px;cursor:pointer;">Export Settings (JSON)</html:button>
                <html:button type="button" id="lumenImportBackup" style="padding:7px 12px;border-radius:8px;cursor:pointer;">Import Settings (JSON)</html:button>
                <html:input type="file" id="lumenImportFile" accept="application/json" hidden="hidden"/>
              </html:div>
              <html:div id="lumenBackupStatus" style="font-size:12px;opacity:0.75;"></html:div>
            </html:div>
          </html:section>"""
    p_anchor = "#include main.inc.xhtml"
    text = upsert_marker_block(text, p_begin, p_end, p_block, p_anchor)
    path.write_text(text, encoding="utf-8")


def patch_main_popupset(engine: Path) -> None:
    path = engine / "browser" / "base" / "content" / "main-popupset.inc.xhtml"
    text = path.read_text(encoding="utf-8")
    begin = "  <!-- LUMEN-SHIELD-PANEL-BEGIN -->"
    end = "  <!-- LUMEN-SHIELD-PANEL-END -->"
    block = """  <panel id="lumen-shield-panel"
         type="arrow"
         orient="vertical"
         role="dialog"
         position="bottomright topright">
    <html:div class="lumen-sp-root">
      <html:div class="lumen-sp-head">
        <html:div class="lumen-sp-brand">
          <html:img src="chrome://browser/content/lumen/assets/mascot/emotions_512/firefly_shield.png"
                    alt="Lumen Shield"
                    class="lumen-sp-icon" />
          <html:div class="lumen-sp-meta">
            <html:div id="lumen-sp-host" class="lumen-sp-host">Lumen Browser</html:div>
            <html:div id="lumen-sp-state" class="lumen-sp-state">Shields up for this site</html:div>
          </html:div>
        </html:div>
        <html:label class="lumen-sp-switch" title="Toggle Lumen Shield for this site">
          <html:input type="checkbox" id="lumen-sp-master" checked="checked" />
          <html:span class="lumen-sp-slider"></html:span>
        </html:label>
      </html:div>

      <html:div class="lumen-sp-banner">
        <html:span id="lumen-sp-blocked" class="lumen-sp-num">0</html:span>
        <html:span class="lumen-sp-lbl">trackers, ads, and more blocked</html:span>
      </html:div>

      <html:button type="button" id="lumen-sp-adv-toggle" class="lumen-sp-adv-toggle" aria-expanded="true">
        <html:span>Advanced options</html:span>
        <html:span>&#9662;</html:span>
      </html:button>

      <html:div id="lumen-sp-adv-list" class="lumen-sp-adv-list">
        <html:div class="lumen-sp-row">
          <html:span class="lumen-sp-label-wrap">
            <html:span>Block trackers &amp; ads</html:span>
            <html:span id="lumen-sp-trackers-count" class="lumen-sp-pill">0</html:span>
          </html:span>
          <html:select id="lumen-sp-trackers" class="lumen-sp-select">
            <html:option value="strict">Strict</html:option>
            <html:option value="standard">Standard</html:option>
            <html:option value="off">Allow all</html:option>
          </html:select>
        </html:div>

        <html:label class="lumen-sp-row">
          <html:span>Upgrade connections to HTTPS</html:span>
          <html:span class="lumen-sp-switch small">
            <html:input type="checkbox" id="lumen-sp-https" checked="checked" />
            <html:span class="lumen-sp-slider"></html:span>
          </html:span>
        </html:label>

        <html:label class="lumen-sp-row">
          <html:span>Block external scripts</html:span>
          <html:span class="lumen-sp-switch small">
            <html:input type="checkbox" id="lumen-sp-scripts" />
            <html:span class="lumen-sp-slider"></html:span>
          </html:span>
        </html:label>

        <html:label class="lumen-sp-row">
          <html:span>Block fingerprinting</html:span>
          <html:span class="lumen-sp-switch small">
            <html:input type="checkbox" id="lumen-sp-fp" />
            <html:span class="lumen-sp-slider"></html:span>
          </html:span>
        </html:label>

        <html:div class="lumen-sp-row">
          <html:span>Block third-party cookies</html:span>
          <html:select id="lumen-sp-cookies" class="lumen-sp-select">
            <html:option value="5">Cross-site</html:option>
            <html:option value="1">Third-party</html:option>
            <html:option value="2">Block all</html:option>
            <html:option value="0">Allow all</html:option>
          </html:select>
        </html:div>

        <html:label class="lumen-sp-row">
          <html:span>Forget me when I close this site</html:span>
          <html:span class="lumen-sp-switch small">
            <html:input type="checkbox" id="lumen-sp-forget" />
            <html:span class="lumen-sp-slider"></html:span>
          </html:span>
        </html:label>
      </html:div>

      <html:div class="lumen-sp-actions">
        <html:button type="button" id="lumen-sp-filters" class="lumen-sp-btn">Filter lists</html:button>
        <html:button type="button" id="lumen-sp-settings" class="lumen-sp-btn">Global Settings</html:button>
      </html:div>

      <html:p class="lumen-sp-note">If this site seems broken, try Shields down.</html:p>
    </html:div>
  </panel>"""
    anchor = "</popupset>"
    path.write_text(upsert_marker_block(text, begin, end, block, anchor, before=True), encoding="utf-8")


def patch_branding_prefs(engine: Path) -> None:
    import json
    lumen_json = Path(__file__).resolve().parent.parent / "browser" / "lumen.json"
    app_version = "0.6.0-beta"
    if lumen_json.is_file():
        try:
            app_version = json.loads(lumen_json.read_text(encoding="utf-8")).get("version") or app_version
        except Exception:
            pass
    path = engine / "browser" / "branding" / "lumen" / "pref" / "firefox-branding.js"
    if not path.is_file():
        raise RuntimeError(f"Missing branding prefs (run apply_lumen_branding.py first): {path}")
    text = path.read_text(encoding="utf-8")
    begin = "// --- LUMEN-PREFS-BEGIN ---"
    end = "// --- LUMEN-PREFS-END ---"
    block = """pref("datareporting.policy.firstRunURL", "");
pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
pref("browser.startup.homepage.abouthome_cache.enabled", false);
pref("browser.toolbars.bookmarks.visibility", "never");
pref("sidebar.revamp", true);
pref("sidebar.verticalTabs", true);
pref("sidebar.verticalTabs.dragToPinPromo.dismissed", true);
pref("sidebar.main.tools", "bookmarks,history");
pref("browser.aboutwelcome.enabled", false);
pref("browser.startup.homepage_override.mstone", "ignore");
pref("lumen.onboarding.completed", false);
pref("lumen.ui.storage", "{}");
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.archive.enabled", false);
pref("toolkit.telemetry.newProfilePing.enabled", false);
pref("toolkit.telemetry.shutdownPingSender.enabled", false);
pref("toolkit.telemetry.updatePing.enabled", false);
pref("toolkit.telemetry.bhrPing.enabled", false);
pref("toolkit.telemetry.firstShutdownPing.enabled", false);
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("app.normandy.enabled", false);
pref("app.shield.optoutstudies.enabled", false);
pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
pref("breakpad.reportURL", "");
pref("extensions.pocket.enabled", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.newtabpage.activity-stream.feeds.system.topstories", false);
pref("browser.newtabpage.activity-stream.discoverystream.enabled", false);
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.topsites.contile.enabled", false);
pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
pref("privacy.userContext.enabled", true);
pref("privacy.userContext.ui.enabled", true);
pref("browser.profiles.enabled", true);
pref("browser.contentblocking.category", "strict");
pref("privacy.donottrackheader.enabled", true);
pref("dom.security.https_only_mode", true);
pref("browser.urlbar.suggest.trending", false);
pref("browser.urlbar.quicksuggest.enabled", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
pref("browser.preferences.experimental.hidden", true);
pref("browser.preferences.moreFromMozilla", false);
pref("lumen.shield.adblock.enabled", true);
pref("lumen.shield.totalBlocked", 0);
pref("lumen.shield.blockScriptsHosts", "[]");
pref("lumen.shield.forgetHosts", "[]");
pref("lumen.app.version", "__LUMEN_APP_VERSION__");
pref("lumen.ai.enabled", false);
pref("lumen.ai.provider", "ollama");
pref("lumen.ai.baseUrl", "http://localhost:11434");
pref("lumen.ai.model", "");
pref("lumen.ai.pageContext", true);
pref("lumen.ai.showMascot", true);
pref("lumen.workspace.active", "personal");
pref("lumen.compactMode", false);
pref("lumen.focus.until", "0");
pref("lumen.focus.blockedSites", "youtube.com,reddit.com,x.com,twitter.com,instagram.com,tiktok.com");
pref("lumen.theme.autoDuskDawn", false);
pref("lumen.updates.checkEnabled", false);
pref("lumen.updates.lastCheck", "0");
pref("browser.tabs.splitView.enabled", true);
pref("browser.tabs.hoverPreview.showPidAndActiveness", false);""".replace("__LUMEN_APP_VERSION__", app_version)
    pattern = re.compile(re.escape(begin) + r".*?" + re.escape(end), re.DOTALL)
    full_block = f"{begin}\n{block}\n{end}"
    if pattern.search(text):
        text = pattern.sub(lambda _: full_block, text, count=1)
    else:
        text = text.rstrip() + "\n\n" + full_block + "\n"
    path.write_text(text, encoding="utf-8")


def patch_design_system_tokens(engine: Path) -> None:
    path = engine / "toolkit" / "themes" / "shared" / "design-system" / "dist" / "tokens-shared.css"
    if not path.is_file():
        raise RuntimeError(f"Design system tokens file not found: {path}")
    text = path.read_text(encoding="utf-8")
    begin = "/* --- LUMEN-TOKENS-BEGIN --- */"
    end = "/* --- LUMEN-TOKENS-END --- */"
    block = """:root,
:host(.anonymous-content-host) {
  --color-accent-primary: light-dark(#C97A0A, #F5A623) !important;
  --color-accent-primary-hover: light-dark(#A86406, #FFB84D) !important;
  --color-accent-primary-active: light-dark(#8C5204, #FFD166) !important;
  --color-accent-primary-selected: light-dark(#C97A0A, #F5A623) !important;
  --focus-outline-color: light-dark(#C97A0A, #F5A623) !important;
  --button-text-color-primary: light-dark(#FFFFFF, #14161B) !important;
  --text-color-accent-primary-selected: light-dark(#FFFFFF, #14161B) !important;
  --background-color-canvas: light-dark(#F9F9FB, #23222B) !important;
  --background-color-box: light-dark(#FFFFFF, #2B2A33) !important;
  --background-color-box-info: light-dark(#F0F0F4, #2E2D37) !important;
  --in-content-page-background: light-dark(#F9F9FB, #23222B) !important;
  --in-content-box-background: light-dark(#FFFFFF, #2B2A33) !important;
}"""
    pattern = re.compile(re.escape(begin) + r".*?" + re.escape(end), re.DOTALL)
    full_block = f"{begin}\n{block}\n{end}"
    if pattern.search(text):
        text = pattern.sub(lambda _: full_block, text, count=1)
    else:
        text = text.rstrip() + "\n\n" + full_block + "\n"
    path.write_text(text, encoding="utf-8")


def png_to_svg(png_path: Path, size: int) -> str:
    with Image.open(png_path) as img:
        resized = img.convert("RGBA").resize((size, size), Image.LANCZOS)
        buf = io.BytesIO()
        resized.save(buf, "PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'width="{size}" height="{size}" viewBox="0 0 {size} {size}">'
        f'<image width="{size}" height="{size}" '
        f'xlink:href="data:image/png;base64,{b64}"/></svg>\n'
    )


def patch_mascot_svgs(root: Path, engine: Path) -> int:
    emotions = root / "browser" / "assets" / "mascot" / "emotions_512"
    logo = root / "browser" / "assets" / "lumen-icon.png"
    mapping = [
        ("toolkit/themes/shared/illustrations/kit-concerned.svg", emotions / "firefly_sad.png", 128),
        ("toolkit/themes/shared/illustrations/kit-happy.svg", emotions / "firefly_happy.png", 128),
        ("toolkit/themes/shared/illustrations/kit-confetti.svg", emotions / "firefly_celebrating.png", 128),
        ("toolkit/themes/shared/illustrations/kit-holding-lock.svg", emotions / "firefly_shield.png", 128),
        ("toolkit/themes/shared/illustrations/kit-in-circle.svg", emotions / "firefly_thinking.png", 128),
        ("toolkit/themes/shared/illustrations/kit-sympathetic.svg", emotions / "firefly_sad.png", 128),
        ("toolkit/themes/shared/illustrations/no-connection.svg", emotions / "firefly_sad.png", 200),
        ("toolkit/themes/shared/illustrations/security-error.svg", emotions / "firefly_shield.png", 200),
        ("toolkit/themes/shared/illustrations/error-malformed-url.svg", emotions / "firefly_surprised.png", 200),
        ("browser/themes/shared/preferences/fox-ai.svg", emotions / "firefly_thinking.png", 128),
        ("browser/themes/shared/privatebrowsing/kit-pbw.svg", emotions / "firefly_covering_eyes.png", 160),
        ("browser/themes/shared/privatebrowsing/fox-tail.svg", emotions / "firefly_covering_eyes.png", 128),
        ("browser/themes/shared/sidebar/kit-history-import.svg", emotions / "firefly_happy.png", 128),
        ("browser/themes/shared/sidebar/kit-page-history.svg", emotions / "firefly_thinking.png", 128),
        ("browser/themes/shared/sidebar/kit-pinned-tabs-promo.svg", emotions / "firefly_happy.png", 128),
        ("browser/themes/shared/sidebar/kit-tabs-devices.svg", emotions / "firefly_happy.png", 128),
        ("browser/themes/shared/sidebar/kit-qr-tabs-devices-empty.svg", emotions / "firefly_sleeping.png", 128),
        ("browser/themes/shared/sidebar/kit-tabs-devices-error.svg", emotions / "firefly_surprised.png", 128),
        ("browser/themes/shared/fxa/avatar-fox.svg", logo, 96),
        ("browser/themes/shared/fxa/avatar-fox-circle.svg", logo, 96),
        ("browser/base/content/kit-signed-out.svg", emotions / "firefly_happy.png", 96),
    ]
    replaced = 0
    for rel_target, src_png, size in mapping:
        target = engine / rel_target
        if not target.is_file() or not src_png.is_file():
            continue
        target.write_text(png_to_svg(src_png, size), encoding="utf-8")
        replaced += 1
    return replaced


def install_distribution_policies(root: Path, engine: Path) -> None:
    src = root / "browser" / "policies" / "policies.json"
    if not src.is_file():
        return
    for objdir in engine.glob("obj-lumen-*"):
        dist_bin = objdir / "dist" / "bin"
        if not dist_bin.is_dir():
            continue
        dst_dir = dist_bin / "distribution"
        dst_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst_dir / "policies.json")


def patch_neterror_game(engine: Path) -> None:
    path = engine / "toolkit" / "content" / "aboutNetError.html"
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8")
    begin = "    <!-- LUMEN-NETERROR-BEGIN -->"
    end = "    <!-- LUMEN-NETERROR-END -->"
    block = """    <link rel="stylesheet" href="chrome://browser/content/lumen/chrome/lumen-neterror.css" />
    <script src="chrome://browser/content/lumen/chrome/lumen-neterror.js"></script>"""
    path.write_text(
        upsert_marker_block(text, begin, end, block, "  </head>", before=True),
        encoding="utf-8",
    )

    parent_path = engine / "toolkit" / "actors" / "NetErrorParent.sys.mjs"
    if parent_path.is_file():
        p_text = parent_path.read_text(encoding="utf-8")
        p_begin = "    /* LUMEN-OFFLINE-GAME-BEGIN */"
        p_end = "    /* LUMEN-OFFLINE-GAME-END */"
        p_block = """    if (supportPageSlug === "lumen-offline-game") {
      this.browser.loadURI(
        Services.io.newURI("chrome://browser/content/lumen/offline/index.html"),
        { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }
      );
      return;
    }"""
        parent_path.write_text(
            upsert_marker_block(
                p_text,
                p_begin,
                p_end,
                p_block,
                "  displayOfflineSupportPage(supportPageSlug) {",
            ),
            encoding="utf-8",
        )


def patch_about_dialog(engine: Path) -> None:
    path = engine / "browser" / "base" / "content" / "aboutDialog.xhtml"
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8")
    if "<!-- LUMEN-ABOUT-PATCHED -->" in text:
        return

    text = text.replace(
        '<description class="text-blurb">\n                <label id="aboutDialogHelpLink" is="text-link" data-l10n-id="aboutdialog-help-user"/>\n                <label id="submit-feedback" is="text-link" data-l10n-id="aboutdialog-submit-feedback"/>\n              </description>',
        '<description class="text-blurb" hidden="true">\n                <label id="aboutDialogHelpLink" is="text-link" data-l10n-id="aboutdialog-help-user"/>\n                <label id="submit-feedback" is="text-link" data-l10n-id="aboutdialog-submit-feedback"/>\n              </description>',
        1,
    )
    text = text.replace(
        'id="currentChannelText"',
        'id="currentChannelText" hidden="true"',
        1,
    )
    text = re.sub(
        r'<vbox id="experimental"[^>]*>.*?</vbox>',
        '<vbox id="experimental" hidden="true"></vbox>',
        text,
        count=1,
        flags=re.DOTALL,
    )
    text = re.sub(
        r'<description class="text-blurb" id="communityDesc"[^>]*>.*?</description>',
        '<description class="text-blurb" id="communityDesc">Lumen is an independent, privacy-first open-source browser powered by Mozilla Gecko and Rust (MPL-2.0).</description>',
        text,
        count=1,
        flags=re.DOTALL,
    )
    text = re.sub(
        r'<description class="text-blurb" id="contributeDesc"[^>]*>.*?</description>',
        '<description class="text-blurb" id="contributeDesc">Explore source code on <label is="text-link" href="https://github.com/thecapibara/lumen-browser">GitHub</label>, check <label is="text-link" href="https://github.com/thecapibara/lumen-browser/releases">Releases</label>, or <label is="text-link" href="https://github.com/thecapibara/lumen-browser/issues">report an issue</label>.</description>',
        text,
        count=1,
        flags=re.DOTALL,
    )
    text = re.sub(
        r'<vbox id="bottomBox">\s*<hbox pack="center">.*?</hbox>',
        '<vbox id="bottomBox">\n      <hbox pack="center">\n        <label is="text-link" class="bottom-link" useoriginprincipal="true" href="about:license" data-l10n-id="bottomLinks-license"/>\n        <label is="text-link" class="bottom-link" href="https://github.com/thecapibara/lumen-browser">Source Code</label>\n        <label is="text-link" class="bottom-link" href="https://github.com/thecapibara/lumen-browser/issues">Issues &amp; Feedback</label>\n      </hbox>',
        text,
        count=1,
        flags=re.DOTALL,
    )
    text = text.replace(
        "<window ",
        "<!-- LUMEN-ABOUT-PATCHED -->\n<window ",
        1,
    )
    path.write_text(text, encoding="utf-8")


def patch_brandings_ftl(engine: Path) -> None:
    path = engine / "toolkit" / "locales" / "en-US" / "toolkit" / "branding" / "brandings.ftl"
    if not path.is_file():
        return
    text = path.read_text(encoding="utf-8")
    text = text.replace("-firefoxview-brand-name = Firefox View", "-firefoxview-brand-name = Lumen View")
    text = text.replace("-firefox-home-brand-name = Firefox Home", "-firefox-home-brand-name = Lumen Home")
    text = text.replace("-firefox-suggest-brand-name = Firefox Suggest", "-firefox-suggest-brand-name = Lumen Suggest")
    path.write_text(text, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", default="engine/firefox")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    engine = (root / args.engine).resolve()
    if not (engine / "browser" / "base").is_dir():
        print(f"error: Firefox checkout not found at {engine}", file=sys.stderr)
        return 1

    rel_files = copy_lumen_tree(root, engine)
    patch_actors_mozbuild(engine)
    patch_base_jar(engine, rel_files)
    patch_newtab_redirector(engine)
    patch_browser_js(engine)
    patch_browser_xhtml(engine)
    patch_browser_main_js(engine)
    patch_navigator_toolbox(engine)
    patch_browser_box(engine)
    patch_preferences_xhtml(engine)
    patch_main_popupset(engine)
    patch_branding_prefs(engine)
    patch_design_system_tokens(engine)
    mascots_replaced = patch_mascot_svgs(root, engine)
    patch_neterror_game(engine)
    patch_about_dialog(engine)
    patch_brandings_ftl(engine)
    install_distribution_policies(root, engine)

    print(
        f"Lumen native patches applied ({len(rel_files)} chrome/UI files packaged, "
        f"{mascots_replaced} fox/kit SVGs replaced)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
