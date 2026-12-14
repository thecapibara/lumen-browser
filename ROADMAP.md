# Lumen Browser Roadmap

## `v0.4.0-beta`

- [x] Native Mozilla/Gecko Artifact Build (`apply_lumen_branding.py` + `apply_lumen_patches.py`)
- [x] Lumen branding, 360°-rim icon, honest `About Lumen`, and 21 Firefly illustrations replacing Mozilla fox SVGs
- [x] Interactive First-Run Onboarding (`about:home`) with live layout, theme, and Shield wiring
- [x] Scenic `about:newtab` (40 Dark/Light wallpapers, Customize Drawer, `Ctrl+K` Command Palette, live blocked-tracker stats)
- [x] Native `#urlbar` Lumen Shield panel (HTTPS-Only, Block scripts, Block fingerprinting, Cookies, Forget-on-close) + silent `uBlock Origin` engine
- [x] Offline **Firefly Night Flight** mini-game on `about:neterror`
- [x] Rust core workspace (`lumen-core`, `lumen-shield`, `lumen-companion`, `lumen-cli`) with 14 passing tests
- [x] Native Linux (`.AppImage`, `.deb`, `.rpm`, `.tar.xz`) and Windows (`Lumen-Setup.exe`, `.zip`) installers

---

## `v0.5.0-beta`

Shipped in `v0.5.0-beta`:

- [x] **Workspaces in Sidebar**: Quick workspace switcher (`Personal`, `Work`, `Dev`, `Shopping`) in the sidebar footer with isolated Gecko Container cookies and per-workspace tab groups.
- [x] **Compact Mode**: Auto-hide the sidebar and top toolbar via keyboard shortcut, revealing smoothly on hover for distraction-free browsing.
- [x] **Split View**: Side-by-side two-tab viewing exposed in the tab context menu and `Ctrl+K` Command Palette.
- [x] **Focus / Quiet Mode**: One-click (or `Ctrl+K`) deep-work mode with a focus timer and temporary blocking of distracting sites via native `LumenAdblocker`.
- [x] **Optional Modular AI Plugin / Sidebar**: 100% disabled by default, zero telemetry, installable/toggleable as an optional module supporting **local Ollama** as well as BYOK cloud providers (**Google Gemini**, **OpenRouter**, and OpenAI-compatible APIs) via `core/lumen-companion` (summarize page, explain selection, translate).
- [x] **Auto Dusk / Dawn Themes**: Time-of-day automatic switching between Light mode + morning wallpapers and Dark mode + night wallpapers + sleeping Firefly.
- [x] **Settings Export / Import**: Single JSON backup & restore for New Tab preferences, pinned shortcuts, Shield rules, and Workspaces.
- [x] **GitHub Release Update Checker**: Quiet daily check against GitHub Releases (zero telemetry) with a subtle in-browser update notice.
- [x] **Tab Hover Memory Usage**: Live per-tab process RAM indicator (`Memory usage: 142 MB` / `Inactive`) directly inside the native tab hover preview card.

---

## `v0.6.0-beta` (Current — Security & Architecture Hardening)

- [x] **Real Rust `lumen-companion` Integration**: Multi-threaded local companion bundled inside Linux & Windows installers, authenticated via per-session `X-Lumen-Token` + strict `Origin` rejection (no `CORS: *`), ephemeral `--port 0` via `Subprocess.sys.mjs`, and chunked Ollama HTTP proxy (`LumenCompanion.sys.mjs`)
- [x] **Security Hardening**: DOM XSS fix in `Ctrl+K` Command Palette (`textContent`), `LumenBridge:OpenUrl` strict scheme whitelist, OS/NSS `Services.logins` storage for AI API keys, `x-goog-api-key` header for Gemini, and prompt-injection isolation (`<untrusted_webpage_content>`)
- [x] **Zero-Leak Privacy**: Lazy-loaded AI sidebar (`about:blank` until enabled & opened), zero external DuckDuckGo favicon requests on New Tab, opt-in GitHub update checker (`compareSemver`), and `MOZ_APP_VENDOR`/`MOZ_APP_PROFILE` profile isolation
- [x] **Performance & Stability**: IndexedDB storage for custom New Tab wallpapers, `SessionStore`-persisted Workspaces (`Ctrl+Alt+1..4`) + `Ctrl+Alt+C` Compact Mode, uBlock-only adblocking (Focus Mode + per-site external script blocking in `LumenAdblocker.sys.mjs` with `Services.eTLD`), and Ubuntu 24.04+ `libgtk-3-0t64 | libgtk-3-0` `.deb` support

---

## `v1.0.0` (Stable)

- [ ] Real-hardware QA across Windows 10/11 and major Linux distributions (Fedora, Ubuntu, Arch)
- [ ] Seamless in-app / package-manager update flow
- [ ] Signed installers and checksums for all release artifacts
