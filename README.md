<div align="center">
  <img src="browser/branding/lumen/default128.png" width="96" height="96" alt="Lumen Browser Logo" />
  <h1>Lumen Browser</h1>
  <p>
    A quiet, privacy-first indie browser for <strong>Linux</strong> and <strong>Windows</strong> — built on a <strong>Mozilla/Gecko</strong> base with a <strong>Rust</strong> core, scenic themes, and a calm firefly companion.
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

- **Your Layout from Day One**: Choose **Vertical Sidebar** (default) or **Classic Top Tabs** in the interactive First-Run Onboarding (`browser/onboarding/`), plus **Dark** and **Light** themes.
- **Scenic New Tab (`browser/newtab/`)**:
  - 40 curated Dark & Light wallpapers with non-repeating rotation, static wallpaper picker, custom image upload, and optional blur.
  - Firefox-inspired slide-over **Customize** drawer with 6 accent colors (*Amber, Indigo, Emerald, Rose, Cyan, Monochrome*) and 5 clock styles (*Bold, Serif, Light, Mono, Compact*).
  - Built-in **Command Palette** (`Ctrl+K` / `Alt+K`) across actions and pinned shortcuts.
- **Lumen Shield (`core/lumen-shield` + MV2 `.xpi`)**:
  - Powered by Brave's **`adblock-rust`** engine (`adblock = "0.13"`), plus an EasyList/EasyPrivacy filter updater (`scripts/update_filters.py`).
  - Per-site toolbar Shield modal with HTTPS upgrade, script blocking, fingerprinting protection, and live blocked-tracker stats.
- **Workspaces & Named Profiles (`core/lumen-core`)**:
  - Provisions isolated Firefox profiles and Mozilla Container Workspaces (`Personal`, `Work`, `Dev`, `Shopping` in `containers.json`).
  - Full Manifest V2 + V3 WebExtension compatibility.
- **Quiet Firefly Companion (`core/lumen-companion`)**:
  - Animated `<firefly-mascot>` Web Component that stays out of your way on normal sites, covers its eyes in **Private Browsing** (`browser/private/`), and powers an **Offline Firefly Night Flight** mini-game (`browser/offline/`).
  - Local Rust loopback & Native Messaging companion with optional private **Ollama** AI support (`LUMEN_OLLAMA_URL`).

## Architecture

- `browser/` — Mozilla preferences (`config/lumen.js`), enterprise `policies.json`, Dark/Light `userChrome.css` & `userContent.css`, `mozconfig.{linux,windows}`, branding icons (`branding/lumen/`), MV2 `lumen-shield` extension, and Lumen UI pages (`newtab/`, `onboarding/`, `settings/`, `private/`, `offline/`).
- `core/` — Rust workspace:
  - `lumen-core` — profile provisioning, `user.js` generation, and `containers.json` workspaces.
  - `lumen-cli` — CLI for `init-profile`, `apply`, `launch [--newtab]`, `profiles`, and `shield-check`.
  - `lumen-shield` — `adblock-rust` engine wrapper and EasyList file loader.
  - `lumen-companion` — local Rust loopback API, Native Messaging host, and Ollama bridge.
- `scripts/` — `package_extension.py`, `prepare_firefox.py`, `update_filters.py`, `install_linux.py`.
- `.github/workflows/` — Cross-platform CI (`ci.yml`) and Firefox Artifact Build release workflow (`release-browser.yml`).

## Quick Start

Run all Rust unit & integration tests:

```bash
cargo test --manifest-path core/Cargo.toml
```

Provision and launch an isolated Lumen dev profile on Linux or Windows:

```bash
cargo run --manifest-path core/Cargo.toml -p lumen-cli -- launch --newtab
```

Package the Lumen Shield `.xpi` extension (includes New Tab override):

```bash
python3 scripts/package_extension.py
```

Update EasyList + EasyPrivacy filter lists or install the Linux `.desktop` entry:

```bash
python3 scripts/update_filters.py
python3 scripts/install_linux.py
```

## License

Lumen Browser source code is licensed under the **Mozilla Public License 2.0** ([LICENSE](LICENSE)), matching Mozilla Firefox / Gecko and `adblock-rust`. Lumen branding and mascot artwork are reserved to the author.
