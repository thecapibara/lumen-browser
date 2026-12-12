# Lumen Browser

A calm, privacy-first indie web browser for **Linux** and **Windows**, built on a **Mozilla/Gecko** base with a **Rust** core (`lumen-core`) and an optional, non-intrusive firefly companion.

## Architecture

- `browser/` — Mozilla/Firefox configuration (`lumen.js`), Lumen Dark & Light themes (`userChrome.css`, `userContent.css`), interactive First-Run Onboarding (`browser/onboarding/`), New Tab (`browser/newtab/` with `Ctrl+K` Command Palette), Offline Firefly game (`browser/offline/`), MV2 `lumen-shield` extension (`browser/extensions/lumen-shield/`), and branding (`browser/branding/lumen/`).
- `core/` — Rust workspace:
  - `lumen-core` — profile provisioning, `user.js`, and Mozilla Container `containers.json` workspaces.
  - `lumen-cli` — CLI for `init-profile`, `apply`, `launch [--newtab]`, `profiles`, and `shield-check`.
  - `lumen-shield` — Brave's `adblock-rust` engine wrapper.
  - `lumen-companion` — local Rust loopback service & Native Messaging host for Shield stats and Firefly assistant.
- `docs/` — Project roadmap and design notes.
- `.github/workflows/` — Cross-platform CI for Linux (`ubuntu-latest`) and Windows (`windows-latest`).

## Quick Start

Run the Rust unit tests:

```bash
cargo test --manifest-path core/Cargo.toml
```

Provision an isolated dev profile (`.lumen-dev-profile/`) with vertical tabs and dark theme:

```bash
cargo run --manifest-path core/Cargo.toml -p lumen-cli -- init-profile --layout vertical --theme dark
```

Switch layout or theme anytime:

```bash
cargo run --manifest-path core/Cargo.toml -p lumen-cli -- apply --layout horizontal --theme light
```

Launch Lumen (opens the isolated dev profile on the interactive onboarding page):

```bash
cargo run --manifest-path core/Cargo.toml -p lumen-cli -- launch
```

## License

Lumen Browser source code is licensed under the **Mozilla Public License 2.0** ([LICENSE](LICENSE)), matching Mozilla Firefox / Gecko and `adblock-rust`. Lumen branding and mascot artwork are reserved to the author.
