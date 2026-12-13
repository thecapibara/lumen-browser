<div align="center">
  <img src="browser/branding/lumen/default128.png" width="96" height="96" alt="Lumen Browser Logo" />
  <h1>Lumen Browser</h1>
  <p>
    A quiet, privacy-first indie browser built on a <strong>native Mozilla/Gecko Artifact Build</strong> with a <strong>Rust</strong> core, scenic themes, a native address-bar Shield, and a calm firefly companion.
  </p>

  <p>
    <a href="https://github.com/thecapibara/lumen-browser/actions/workflows/ci.yml">
      <img src="https://github.com/thecapibara/lumen-browser/actions/workflows/ci.yml/badge.svg" alt="CI" />
    </a>
    <a href="https://github.com/thecapibara/lumen-browser/actions/workflows/release-browser.yml">
      <img src="https://github.com/thecapibara/lumen-browser/actions/workflows/release-browser.yml/badge.svg" alt="Release Build" />
    </a>
    <a href="https://github.com/thecapibara/lumen-browser/releases">
      <img src="https://img.shields.io/github/v/release/thecapibara/lumen-browser?include_prereleases&label=release&color=F5A623" alt="Release" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MPL--2.0-orange.svg" alt="License: MPL-2.0" />
    </a>
  </p>
</div>

---

## Features

- **Native Gecko Build (`scripts/apply_lumen_branding.py` + `scripts/apply_lumen_patches.py`)**:
  - Built directly via Mozilla Artifact Builds (`--enable-artifact-builds`, `--with-branding=browser/branding/lumen`) with zero `moz-extension://` URL-bar hacks.
  - Telemetry-free defaults, Pocket & Firefox Labs disabled, `Lumen View`, and an honest `About Lumen` dialog.
- **Your Layout from Day One (`browser/onboarding/`)**:
  - Interactive first-run onboarding on `about:home` to pick **Vertical Sidebar** or **Classic Top Tabs**, **Dark / Light / System** theme, and **Strict / Standard** Shield — updating live browser prefs via `LumenBridge`.
- **Scenic New Tab (`browser/newtab/`)**:
  - Native `about:newtab` with 40 curated Dark & Light wallpapers, non-repeating rotation, static gallery, custom image upload, and optional blur.
  - Slide-over **Customize** drawer with 6 accent colors (*Amber, Indigo, Emerald, Rose, Cyan, Monochrome*) and 5 clock styles (*Bold, Serif, Light, Mono, Compact*).
  - Built-in **Command Palette** (`Ctrl+K` / `Alt+K`) and live blocked-tracker stats.
- **Native `#urlbar` Lumen Shield (`browser/chrome/`)**:
  - Brave-style Shield button & corner badge directly inside the address bar: per-site Shields Up/Down, **Block trackers & ads** (`Strict` / `Standard` / `Allow all`), **HTTPS-Only**, **Block scripts**, **Block fingerprinting**, **Block third-party cookies**, and **Forget me when I close this site**.
  - Parent-process `LumenAdblocker` (`http-on-modify-request`) paired with a silent background `uBlock Origin` filtering engine (`distribution/policies.json`) for instant ad & YouTube protection.
- **Quiet Firefly Companion & Offline Mini-Game**:
  - Animated `<firefly-mascot>` Web Component that stays out of your way on normal sites, covers its eyes in **Private Browsing** (`browser/private/`), and powers **Firefly Night Flight** on offline `about:neterror` pages (`browser/offline/`).
  - Full WebExtension compatibility (Manifest V2 + V3) and Mozilla Container Workspaces (`Personal`, `Work`, `Dev`, `Shopping`).
- **Productivity & Optional Modular AI (`v0.5.0-beta`)**:
  - **Optional Lumen AI Sidebar** (`browser/ai/`, disabled by default, zero telemetry): live API model discovery for **Ollama (Local)**, **Google Gemini**, **OpenRouter**, and OpenAI-compatible endpoints, active-tab context reading, Markdown streaming, and Firefly `reading` / `writing` animations.
  - **Workspaces in Sidebar** (`Alt+1`..`Alt+4`), **Compact Mode** (`Ctrl+Shift+C`), **Split View**, **Focus / Quiet Mode**, **Tab Hover Memory Usage**, **Auto Dusk / Dawn Themes**, **JSON Settings Backup**, and **Quiet GitHub Update Checker**.

## Architecture

- `browser/` — Native chrome overlays & actors (`chrome/`), UI pages (`newtab/`, `onboarding/`, `private/`, `offline/`, `ai/`), branding assets (`assets/`, `branding/lumen/`), `policies/policies.json`, `config/lumen.js`, and `mozconfig.*`.
- `core/` — Rust workspace (`adblock-rust` `0.13` wrapper in `lumen-shield`, profile & container provisioning in `lumen-core`, loopback + Ollama companion in `lumen-companion`, and `lumen-cli`).
- `scripts/` — `apply_lumen_branding.py`, `apply_lumen_patches.py`, `update_filters.py`, `install_linux.py`.
- `.github/workflows/` — Cross-platform CI (`ci.yml`) and native Firefox Artifact Build release workflow (`release-browser.yml`).

## Quick Start

Run all Rust unit & integration tests:

```bash
cargo test --manifest-path core/Cargo.toml
```

Build native Lumen Browser from a `mozilla-firefox/firefox` checkout (`engine/firefox/`):

```bash
cp browser/mozconfig.artifact-dev engine/firefox/mozconfig
python3 scripts/apply_lumen_branding.py
python3 scripts/apply_lumen_patches.py
cd engine/firefox && ./mach build && ./mach package
```

## Roadmap

See [ROADMAP.md](ROADMAP.md) for shipped **`v0.5.0-beta`** features and the path to **`v1.0.0`**.

## License

Lumen Browser source code is licensed under the **Mozilla Public License 2.0** ([LICENSE](LICENSE)), matching Mozilla Firefox / Gecko and `adblock-rust`. Lumen branding and mascot artwork are reserved to the author.
