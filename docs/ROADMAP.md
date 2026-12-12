# Lumen Browser Roadmap

## Stage 0 — Foundation (Current)
- Hybrid repository layout (`browser/` Mozilla layer + `core/` Rust workspace).
- Telemetry-free Mozilla baseline preferences (`browser/config/lumen.js`).
- Lumen Dark & Light theme (`userChrome.css` & `userContent.css`).
- Interactive First-Run Onboarding (`browser/onboarding/`): choose Vertical vs Horizontal tabs, Dark/Light/System theme, Firefly quiet/hidden mode, and Lumen Shield level.
- Lumen New Tab Page (`browser/newtab/`): 40 Dark/Light scenic wallpapers with non-repeating rotation, pinned shortcuts, search bar, Shield stats, and quiet Firefly companion.
- `lumen-cli` to provision, configure, and launch isolated dev profiles on Linux and Windows.
- GitHub Actions CI matrix (`ubuntu-latest`, `windows-latest`).

## Stage 1 — UX, Profiles & Workspaces
- First-class Profile Switcher and Mozilla Containers (Workspaces: Work / Personal / Dev) in the sidebar.
- Unified Command Palette (`Ctrl+K`) for tabs, history, profiles, and actions.
- Automated Mozilla Artifact Build pipeline (`surfer` / patch-based workflow) for Linux and Windows installers.

## Stage 2 — Lumen Shield (`adblock-rust`)
- Integrate Brave's `adblock-rust` crate into `lumen-core` (`lumen-shield`).
- Per-site shield toggle and blocked-tracker counter.
- Full Manifest V2 + V3 WebExtension compatibility.

## Stage 3 — Firefly Companion, Offline Game & Optional AI
- Quiet-by-default Firefly assistant (`lumen-firefly`) in a toggleable panel.
- Offline mini-game on `about:neterror` (Chrome Dino-style `<canvas>` night flight triggered by Space).
- Local full-text search across open tabs and history (SQLite FTS5).
- Optional, user-controlled AI integration (local Ollama or user-supplied API key) for page summaries and Q&A.
