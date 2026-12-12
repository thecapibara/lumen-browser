# Lumen Browser

A calm, privacy-first indie web browser for **Linux** and **Windows**, built on a **Mozilla/Gecko** base with a **Rust** core (`lumen-core`) and an optional, non-intrusive firefly companion.

## Architecture

- `browser/` — Mozilla/Firefox configuration (`lumen.js`), Lumen Dark & Light themes (`userChrome.css`, `userContent.css`), interactive First-Run Onboarding (`browser/onboarding/`), `mozconfig` files for Artifact Builds, and visual assets (`browser/assets/`).
- `core/` — Rust workspace (`lumen-core` + `lumen-cli`) managing profile provisioning, layout/theme/shield/firefly preferences, and launching isolated dev profiles.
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
