(() => {
  const PREFS_KEY = "lumen.newtab.prefs.v1";
  const SHORTCUTS_KEY = "lumen.newtab.shortcuts.v1";
  const LAST_WP_KEY = "lumen.newtab.lastWallpaper";
  const ONBOARDING_KEY = "lumen.onboarding.config.v1";

  const ENGINES = {
    ddg: {
      name: "DuckDuckGo",
      url: "https://duckduckgo.com/?q=",
      icon: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="#DE5833"/><path d="M10.5 7.5c2.2 0 3.7 1.4 3.7 3.4 0 1.4-.7 2.5-1.6 3.2l2.9.6c.4.1.6.5.4.8-.5.7-1.7 1.2-3.4 1.2-2.6 0-4.3-1.4-4.3-4 0-3 1.4-5.2 2.3-5.2Z" fill="#FFF"/><circle cx="11.6" cy="10.2" r="0.8" fill="#1C1C1C"/></svg>`,
    },
    google: {
      name: "Google",
      url: "https://www.google.com/search?q=",
      icon: `<svg viewBox="0 0 24 24" fill="none"><path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3Z" fill="#4285F4"/><path d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6C4.7 19.7 8.1 22 12 22Z" fill="#34A853"/><path d="M6.4 13.9c-.2-.6-.3-1.2-.3-1.9s.1-1.3.3-1.9V7.5H3.1C2.4 8.9 2 10.4 2 12s.4 3.1 1.1 4.5l3.3-2.6Z" fill="#FBBC05"/><path d="M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8C16.9 3.1 14.7 2 12 2 8.1 2 4.7 4.3 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6Z" fill="#EA4335"/></svg>`,
    },
    kagi: {
      name: "Kagi",
      url: "https://kagi.com/search?q=",
      icon: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="#FFB319"/><path d="M8 7v10M8 12l5-5M10.5 12l5 5" stroke="#18191F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    },
    startpage: {
      name: "Startpage",
      url: "https://www.startpage.com/sp/search?query=",
      icon: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="#6573FF"/><circle cx="11" cy="11" r="4" stroke="#FFF" stroke-width="2"/><path d="M14 14l3.5 3.5" stroke="#FFF" stroke-width="2" stroke-linecap="round"/></svg>`,
    },
  };

  const DEFAULT_SHORTCUTS = [
    { name: "GitHub", url: "https://github.com" },
    { name: "YouTube", url: "https://youtube.com" },
    { name: "DuckDuckGo", url: "https://duckduckgo.com" },
    { name: "Wikipedia", url: "https://en.wikipedia.org" },
    { name: "Reddit", url: "https://reddit.com" },
    { name: "MDN", url: "https://developer.mozilla.org" },
  ];

  // Inherit initial theme from onboarding if not customized yet
  let initialTheme = "dark";
  let initialMascot = true;
  try {
    const ob = JSON.parse(localStorage.getItem(ONBOARDING_KEY) || "null");
    if (ob) {
      if (ob.theme === "light") initialTheme = "light";
      else if (ob.theme === "system") {
        initialTheme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
      }
      if (ob.firefly === "hidden") initialMascot = false;
    }
  } catch (_) {}

  const prefs = {
    theme: initialTheme,
    bgMode: "wallpaper", // wallpaper | solid
    engine: "ddg",
    clockStyle: "bold", // bold | light | mono
    clockCard: true,
    blurWallpaper: false,
    showShortcuts: true,
    showClock: true,
    showStats: true,
    showMascot: initialMascot,
  };

  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (saved && typeof saved === "object") Object.assign(prefs, saved);
  } catch (_) {}

  let shortcuts = DEFAULT_SHORTCUTS.slice();
  try {
    const savedSc = JSON.parse(localStorage.getItem(SHORTCUTS_KEY) || "null");
    if (Array.isArray(savedSc)) shortcuts = savedSc;
  } catch (_) {}

  const bgLayer = document.getElementById("bgLayer");
  const bgImage = document.getElementById("bgImage");
  const clockWrap = document.getElementById("clockWrap");
  const clockEl = document.getElementById("clockEl");
  const clockDate = document.getElementById("clockDate");
  const shortcutsWrap = document.getElementById("shortcutsWrap");
  const shortcutsGrid = document.getElementById("shortcutsGrid");
  const statsCard = document.getElementById("statsCard");
  const mascotWrap = document.getElementById("mascotWrap");
  const mascotEl = document.getElementById("newtabMascot");
  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");
  const engineBtn = document.getElementById("engineBtn");
  const engineIcon = document.getElementById("engineIcon");
  const engineLabel = document.getElementById("engineLabel");
  const engineMenu = document.getElementById("engineMenu");
  const customizeBtn = document.getElementById("customizeBtn");
  const customizePanel = document.getElementById("customizePanel");
  const closePanelBtn = document.getElementById("closePanelBtn");
  const nextWallpaperBtn = document.getElementById("nextWallpaperBtn");
  const panelNextWallpaper = document.getElementById("panelNextWallpaper");
  const shortcutModal = document.getElementById("shortcutModal");
  const shortcutForm = document.getElementById("shortcutForm");
  const scName = document.getElementById("scName");
  const scUrl = document.getElementById("scUrl");
  const scCancel = document.getElementById("scCancel");
  const cmdPalette = document.getElementById("cmdPalette");
  const cmdInput = document.getElementById("cmdInput");
  const cmdList = document.getElementById("cmdList");
  const fireflyPanel = document.getElementById("fireflyPanel");
  const closeFireflyBtn = document.getElementById("closeFireflyBtn");
  const ffStatus = document.getElementById("ffStatus");
  const ffReply = document.getElementById("ffReply");
  const ffForm = document.getElementById("ffForm");
  const ffInput = document.getElementById("ffInput");
  const statBlockedEl = document.getElementById("statBlocked");
  const statBandwidthEl = document.getElementById("statBandwidth");
  const statTimeEl = document.getElementById("statTime");
  const COMPANION_URL = "http://127.0.0.1:47821";
  let companionOnline = false;

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function saveShortcuts() {
    try {
      localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(shortcuts));
    } catch (_) {}
  }

  function pickWallpaper(forceDifferent = true) {
    const all = Array.isArray(window.LUMEN_WALLPAPERS) ? window.LUMEN_WALLPAPERS : [];
    const pool = all.filter((w) => w.theme === prefs.theme);
    if (!pool.length || !bgImage || !bgLayer) return;

    let lastId = null;
    try {
      lastId = localStorage.getItem(LAST_WP_KEY);
    } catch (_) {}

    const candidates = forceDifferent && pool.length > 1 ? pool.filter((w) => w.id !== lastId) : pool;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (!chosen) return;

    try {
      localStorage.setItem(LAST_WP_KEY, chosen.id);
    } catch (_) {}

    bgLayer.style.backgroundColor = chosen.dominant_color || "";
    bgImage.classList.remove("is-loaded");
    bgImage.onload = () => bgImage.classList.add("is-loaded");
    bgImage.src = `../assets/wallpapers/${chosen.file}`;
    bgImage.alt = chosen.title || "";
  }

  function renderClock() {
    if (!clockEl) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    clockEl.textContent = `${hh}:${mm}`;
    if (clockDate) {
      clockDate.textContent = now.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      });
    }
  }

  function renderShortcuts() {
    if (!shortcutsGrid) return;
    shortcutsGrid.innerHTML = "";

    shortcuts.forEach((sc, idx) => {
      const a = document.createElement("a");
      a.className = "shortcut-item";
      a.href = sc.url;
      a.title = sc.url;

      const tile = document.createElement("div");
      tile.className = "shortcut-tile";
      const fallbackChar = (sc.name || "?").trim().charAt(0).toUpperCase();

      try {
        const host = new URL(sc.url).hostname;
        const img = document.createElement("img");
        img.className = "shortcut-favicon";
        img.src = `https://icons.duckduckgo.com/ip3/${host}.ico`;
        img.alt = "";
        img.onerror = () => {
          tile.textContent = fallbackChar;
        };
        tile.appendChild(img);
      } catch (_) {
        tile.textContent = fallbackChar;
      }

      const lbl = document.createElement("span");
      lbl.className = "shortcut-label";
      lbl.textContent = sc.name;

      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "shortcut-remove";
      rm.title = "Remove shortcut";
      rm.textContent = "×";
      rm.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        shortcuts.splice(idx, 1);
        saveShortcuts();
        renderShortcuts();
      });

      a.append(tile, lbl, rm);
      shortcutsGrid.appendChild(a);
    });

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "shortcut-item shortcut-add";
    addBtn.innerHTML = `<div class="shortcut-tile">+</div><span class="shortcut-label">Add</span>`;
    addBtn.addEventListener("click", () => {
      if (shortcutModal) {
        shortcutModal.hidden = false;
        if (scName) scName.focus();
      }
    });
    shortcutsGrid.appendChild(addBtn);
  }

  function renderEngineMenu() {
    if (!engineMenu || !engineLabel) return;
    const current = ENGINES[prefs.engine] || ENGINES.ddg;
    engineLabel.textContent = current.name;
    if (engineIcon) engineIcon.innerHTML = current.icon;

    engineMenu.innerHTML = "";
    Object.entries(ENGINES).forEach(([key, info]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "engine-option" + (key === prefs.engine ? " is-active" : "");
      btn.innerHTML = `<span class="engine-option-main"><span class="engine-icon">${info.icon}</span><span>${info.name}</span></span>`;
      btn.addEventListener("click", () => {
        prefs.engine = key;
        savePrefs();
        renderEngineMenu();
        engineMenu.hidden = true;
      });
      engineMenu.appendChild(btn);
    });
  }

  function applyPrefs(refreshWallpaper = false) {
    document.documentElement.setAttribute("data-theme", prefs.theme);

    if (bgLayer) {
      bgLayer.classList.toggle("is-solid", prefs.bgMode === "solid");
    }
    if (bgImage) {
      bgImage.classList.toggle("is-blurred", Boolean(prefs.blurWallpaper));
    }
    if (shortcutsWrap) shortcutsWrap.hidden = !prefs.showShortcuts;
    if (clockWrap) {
      clockWrap.hidden = !prefs.showClock;
      clockWrap.classList.toggle("no-card", !prefs.clockCard);
    }
    if (clockEl) {
      clockEl.classList.remove("style-bold", "style-light", "style-mono");
      clockEl.classList.add(`style-${prefs.clockStyle || "bold"}`);
    }
    if (statsCard) statsCard.hidden = !prefs.showStats;
    if (mascotWrap) mascotWrap.hidden = !prefs.showMascot;
    if (nextWallpaperBtn) nextWallpaperBtn.hidden = prefs.bgMode === "solid";

    document.querySelectorAll("[data-theme-pick]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-theme-pick") === prefs.theme);
    });
    document.querySelectorAll("[data-bg-pick]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-bg-pick") === prefs.bgMode);
    });
    document.querySelectorAll("[data-clock-style]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-clock-style") === prefs.clockStyle);
    });

    const mapChecks = [
      ["toggleClockCard", "clockCard"],
      ["toggleBlur", "blurWallpaper"],
      ["toggleShortcuts", "showShortcuts"],
      ["toggleClock", "showClock"],
      ["toggleStats", "showStats"],
      ["toggleMascot", "showMascot"],
    ];
    mapChecks.forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (el) el.checked = Boolean(prefs[key]);
    });

    if (refreshWallpaper && prefs.bgMode === "wallpaper") {
      pickWallpaper(true);
    }
  }

  // Search handling
  if (searchForm && searchInput) {
    searchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const raw = searchInput.value.trim();
      if (!raw) return;

      const looksLikeUrl =
        /^https?:\/\//i.test(raw) || (!raw.includes(" ") && raw.includes("."));
      if (looksLikeUrl) {
        window.location.href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      } else {
        const engine = ENGINES[prefs.engine] || ENGINES.ddg;
        window.location.href = engine.url + encodeURIComponent(raw);
      }
    });

    let typingTimer = null;
    searchInput.addEventListener("input", () => {
      if (!mascotEl || typeof mascotEl.setEmotion !== "function") return;
      if (searchInput.value.trim().length > 0) {
        mascotEl.setEmotion("thinking");
        if (typingTimer) clearTimeout(typingTimer);
        typingTimer = setTimeout(() => {
          mascotEl.setEmotion("happy");
        }, 1800);
      } else {
        mascotEl.setEmotion("happy");
      }
    });
  }

  if (engineBtn && engineMenu) {
    engineBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      engineMenu.hidden = !engineMenu.hidden;
    });
    document.addEventListener("click", () => {
      engineMenu.hidden = true;
    });
  }

  // Customize panel
  if (customizeBtn && customizePanel) {
    customizeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = customizePanel.hidden;
      customizePanel.hidden = !open;
      customizeBtn.setAttribute("aria-expanded", String(open));
    });
  }
  if (closePanelBtn && customizePanel) {
    closePanelBtn.addEventListener("click", () => {
      customizePanel.hidden = true;
      if (customizeBtn) customizeBtn.setAttribute("aria-expanded", "false");
    });
  }

  document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTheme = btn.getAttribute("data-theme-pick");
      if (nextTheme && nextTheme !== prefs.theme) {
        prefs.theme = nextTheme;
        savePrefs();
        applyPrefs(true);
      }
    });
  });

  document.querySelectorAll("[data-bg-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextBg = btn.getAttribute("data-bg-pick");
      if (nextBg) {
        prefs.bgMode = nextBg;
        savePrefs();
        applyPrefs(nextBg === "wallpaper");
      }
    });
  });

  document.querySelectorAll("[data-clock-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextStyle = btn.getAttribute("data-clock-style");
      if (nextStyle) {
        prefs.clockStyle = nextStyle;
        savePrefs();
        applyPrefs(false);
      }
    });
  });

  [
    ["toggleClockCard", "clockCard"],
    ["toggleBlur", "blurWallpaper"],
    ["toggleShortcuts", "showShortcuts"],
    ["toggleClock", "showClock"],
    ["toggleStats", "showStats"],
    ["toggleMascot", "showMascot"],
  ].forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("change", () => {
        prefs[key] = el.checked;
        savePrefs();
        applyPrefs(false);
      });
    }
  });

  if (nextWallpaperBtn) nextWallpaperBtn.addEventListener("click", () => pickWallpaper(true));
  if (panelNextWallpaper) panelNextWallpaper.addEventListener("click", () => pickWallpaper(true));

  // Shortcut Modal
  if (scCancel && shortcutModal) {
    scCancel.addEventListener("click", () => {
      shortcutModal.hidden = true;
    });
  }
  if (shortcutForm && shortcutModal) {
    shortcutForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = (scName.value || "").trim();
      let url = (scUrl.value || "").trim();
      if (!name || !url) return;
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      shortcuts.push({ name, url });
      saveShortcuts();
      renderShortcuts();
      shortcutForm.reset();
      shortcutModal.hidden = true;
    });
  }

  // Quiet mascot night, live companion bridge & popover behavior
  async function syncCompanionStats() {
    try {
      const res = await fetch(`${COMPANION_URL}/api/shield/stats`, {
        signal: AbortSignal.timeout(500),
      });
      if (!res.ok) return;
      const data = await res.json();
      companionOnline = true;
      if (ffStatus) {
        ffStatus.textContent = "Companion";
        ffStatus.classList.add("is-connected");
      }
      if (typeof data.trackers_blocked === "number" && data.trackers_blocked > 0) {
        if (statBlockedEl) statBlockedEl.textContent = data.trackers_blocked.toLocaleString();
        if (statBandwidthEl) statBandwidthEl.textContent = data.bytes_formatted || "0 B";
        if (statTimeEl) statTimeEl.textContent = data.time_formatted || "0 sec";
      }
    } catch (_) {
      companionOnline = false;
    }
  }

  function safeLocalEval(expr) {
    const clean = expr.replace(/\s+/g, "");
    if (!/^[0-9+\-*/().]+$/.test(clean) || !/\d/.test(clean)) return null;
    try {
      const val = Function(`"use strict"; return (${clean});`)();
      return typeof val === "number" && Number.isFinite(val) ? val : null;
    } catch (_) {
      return null;
    }
  }

  async function askFirefly(prompt) {
    const q = prompt.trim();
    if (!q || !ffReply) return;
    if (mascotEl && typeof mascotEl.setEmotion === "function") {
      mascotEl.setEmotion("thinking");
    }

    if (companionOnline) {
      try {
        const res = await fetch(`${COMPANION_URL}/api/firefly/ask`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: q }),
          signal: AbortSignal.timeout(1200),
        });
        if (res.ok) {
          const data = await res.json();
          ffReply.textContent = data.reply || "Ready.";
          if (mascotEl && typeof mascotEl.setEmotion === "function" && data.emotion) {
            mascotEl.setEmotion(data.emotion);
          }
          return;
        }
      } catch (_) {}
    }

    const lower = q.toLowerCase();
    const mathVal = safeLocalEval(q);
    if (mathVal !== null) {
      ffReply.textContent = `${q} = ${mathVal}`;
      if (mascotEl && typeof mascotEl.setEmotion === "function") mascotEl.setEmotion("happy");
    } else if (lower.includes("shield") || lower.includes("stat")) {
      const b = statBlockedEl ? statBlockedEl.textContent : "0";
      const bw = statBandwidthEl ? statBandwidthEl.textContent : "0 MB";
      ffReply.textContent = `Lumen Shield: ${b} trackers blocked (${bw} saved).`;
      if (mascotEl && typeof mascotEl.setEmotion === "function") mascotEl.setEmotion("surprised");
    } else {
      ffReply.textContent =
        "Offline local mode. Try `shield`, quick math like `24 * 7`, or run `lumen-companion`.";
      if (mascotEl && typeof mascotEl.setEmotion === "function") mascotEl.setEmotion("happy");
    }
  }

  if (mascotEl && typeof mascotEl.setEmotion === "function") {
    const hour = new Date().getHours();
    if (hour >= 23 || hour < 5) {
      mascotEl.setEmotion("sleeping");
    }
    mascotEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!fireflyPanel) return;
      const open = fireflyPanel.hidden;
      fireflyPanel.hidden = !open;
      mascotEl.setEmotion(open ? "happy" : "happy");
      if (open && ffInput) ffInput.focus();
    });
  }

  if (closeFireflyBtn && fireflyPanel) {
    closeFireflyBtn.addEventListener("click", () => {
      fireflyPanel.hidden = true;
    });
  }

  if (fireflyPanel) {
    fireflyPanel.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("click", () => {
      fireflyPanel.hidden = true;
    });
  }

  document.querySelectorAll("[data-ff-cmd]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const cmd = chip.getAttribute("data-ff-cmd");
      if (cmd === "shield") askFirefly("shield");
      else if (cmd === "wallpaper") pickWallpaper(true);
      else if (cmd === "game") window.location.href = "../offline/index.html";
    });
  });

  if (ffForm && ffInput) {
    ffForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = ffInput.value.trim();
      if (!val) return;
      ffInput.value = "";
      askFirefly(val);
    });
  }

  syncCompanionStats();

  // Command Palette (Ctrl+K / Cmd+K)
  let cmdActiveIdx = 0;
  let cmdFiltered = [];

  function buildCommands() {
    const actions = [
      {
        title: prefs.theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme",
        tag: "Theme",
        run: () => {
          prefs.theme = prefs.theme === "dark" ? "light" : "dark";
          savePrefs();
          applyPrefs(true);
        },
      },
      {
        title: "Next Scenic Wallpaper",
        tag: "Appearance",
        run: () => {
          prefs.bgMode = "wallpaper";
          savePrefs();
          applyPrefs(true);
        },
      },
      {
        title: prefs.blurWallpaper ? "Disable Wallpaper Blur" : "Enable Wallpaper Blur",
        tag: "Appearance",
        run: () => {
          prefs.blurWallpaper = !prefs.blurWallpaper;
          savePrefs();
          applyPrefs(false);
        },
      },
      {
        title: prefs.clockCard ? "Hide Clock Backdrop" : "Show Clock Backdrop",
        tag: "Clock",
        run: () => {
          prefs.clockCard = !prefs.clockCard;
          savePrefs();
          applyPrefs(false);
        },
      },
      {
        title: prefs.showMascot ? "Hide Firefly Companion" : "Show Firefly Companion",
        tag: "Companion",
        run: () => {
          prefs.showMascot = !prefs.showMascot;
          savePrefs();
          applyPrefs(false);
        },
      },
      {
        title: "Play Firefly Flight (Offline Game)",
        tag: "Game",
        run: () => {
          window.location.href = "../offline/index.html";
        },
      },
      {
        title: "Open Lumen Settings",
        tag: "Settings",
        run: () => {
          window.location.href = "../settings/index.html";
        },
      },
      {
        title: "Open Welcome Setup",
        tag: "Setup",
        run: () => {
          window.location.href = "../onboarding/index.html";
        },
      },
    ];

    const siteItems = shortcuts.map((sc) => ({
      title: `Open ${sc.name}`,
      tag: "Shortcut",
      run: () => {
        window.location.href = sc.url;
      },
    }));

    return [...actions, ...siteItems];
  }

  function renderCmdList() {
    if (!cmdList || !cmdInput) return;
    const q = cmdInput.value.trim().toLowerCase();
    const all = buildCommands();
    cmdFiltered = q
      ? all.filter((item) => item.title.toLowerCase().includes(q) || item.tag.toLowerCase().includes(q))
      : all;
    if (cmdActiveIdx >= cmdFiltered.length) cmdActiveIdx = Math.max(0, cmdFiltered.length - 1);

    cmdList.innerHTML = "";
    cmdFiltered.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-item" + (idx === cmdActiveIdx ? " is-active" : "");
      btn.innerHTML = `<span>${item.title}</span><span class="cmd-tag">${item.tag}</span>`;
      btn.addEventListener("click", () => {
        closeCmdPalette();
        item.run();
      });
      cmdList.appendChild(btn);
    });
  }

  function openCmdPalette() {
    if (!cmdPalette || !cmdInput) return;
    cmdPalette.hidden = false;
    cmdInput.value = "";
    cmdActiveIdx = 0;
    renderCmdList();
    cmdInput.focus();
  }

  function closeCmdPalette() {
    if (!cmdPalette) return;
    cmdPalette.hidden = true;
  }

  if (cmdPalette && cmdInput) {
    cmdPalette.addEventListener("click", (e) => {
      if (e.target === cmdPalette) closeCmdPalette();
    });
    cmdInput.addEventListener("input", () => {
      cmdActiveIdx = 0;
      renderCmdList();
    });
    cmdInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (cmdFiltered.length) {
          cmdActiveIdx = (cmdActiveIdx + 1) % cmdFiltered.length;
          renderCmdList();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (cmdFiltered.length) {
          cmdActiveIdx = (cmdActiveIdx - 1 + cmdFiltered.length) % cmdFiltered.length;
          renderCmdList();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = cmdFiltered[cmdActiveIdx];
        if (chosen) {
          closeCmdPalette();
          chosen.run();
        }
      } else if (e.key === "Escape") {
        closeCmdPalette();
      }
    });
  }

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (cmdPalette && !cmdPalette.hidden) closeCmdPalette();
      else openCmdPalette();
    } else if (e.key === "Escape" && cmdPalette && !cmdPalette.hidden) {
      closeCmdPalette();
    }
  });

  renderClock();
  setInterval(renderClock, 15000);
  renderShortcuts();
  renderEngineMenu();
  applyPrefs(true);
})();
