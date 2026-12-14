(() => {
  const PREFS_KEY = "lumen.newtab.prefs.v1";
  const SHORTCUTS_KEY = "lumen.newtab.shortcuts.v1";
  const LAST_WP_KEY = "lumen.newtab.lastWallpaper";
  const CUSTOM_WP_KEY = "lumen.newtab.customWallpaper";
  const ONBOARDING_KEY = "lumen.onboarding.config.v1";

  let nativeStoreCache = null;
  function getNativeStore() {
    if (!window.LumenNative) return null;
    if (!nativeStoreCache) {
      try {
        nativeStoreCache = JSON.parse(window.LumenNative.getStorageJson() || "{}") || {};
      } catch (_) {
        nativeStoreCache = {};
      }
    }
    return nativeStoreCache;
  }

  function lumenGet(key) {
    const store = getNativeStore();
    if (store) return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    return localStorage.getItem(key);
  }

  function lumenRemove(key) {
    const store = getNativeStore();
    if (store && window.LumenNative) {
      delete store[key];
      window.LumenNative.setStorageItem(key, null);
      return;
    }
    localStorage.removeItem(key);
  }

  const idbWallpaper = (() => {
    const DB_NAME = "lumen-newtab";
    const STORE_NAME = "blobs";
    const KEY = "customWallpaper";
    let dbPromise = null;

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === "undefined") {
          reject(new Error("IndexedDB unavailable"));
          return;
        }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
      });
      return dbPromise;
    }

    async function get() {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    }

    async function set(value) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(value, KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    async function del() {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    return { get, set, del };
  })();

  const legacyWpMigrationPromise = (async () => {
    try {
      const legacy = lumenGet(CUSTOM_WP_KEY);
      if (legacy) {
        await idbWallpaper.set(legacy);
        lumenRemove(CUSTOM_WP_KEY);
      }
    } catch (_) {}
  })();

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
    const ob = JSON.parse(lumenGet(ONBOARDING_KEY) || "null");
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
    accent: "amber", // amber | indigo | emerald | rose | cyan | mono
    bgMode: "wallpaper", // wallpaper | solid
    wallpaperMode: "auto", // auto | static | custom
    staticWallpaperId: null,
    engine: "ddg",
    clockStyle: "bold", // bold | serif | light | mono | compact
    clockCard: false,
    showDate: true,
    hour24: true,
    blurWallpaper: false,
    showShortcuts: true,
    showClock: true,
    showStats: true,
    showMascot: initialMascot,
  };

  try {
    const saved = JSON.parse(lumenGet(PREFS_KEY) || "null");
    if (saved && typeof saved === "object") Object.assign(prefs, saved);
    const params = new URLSearchParams(window.location.search);
    if (params.get("theme") === "dark" || params.get("theme") === "light") {
      prefs.theme = params.get("theme");
    }
    if (params.get("accent")) {
      prefs.accent = params.get("accent");
    }
  } catch (_) {}

  let shortcuts = DEFAULT_SHORTCUTS.slice();
  try {
    const savedSc = JSON.parse(lumenGet(SHORTCUTS_KEY) || "null");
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
  const wallpaperGallery = document.getElementById("wallpaperGallery");
  const wallpaperControls = document.getElementById("wallpaperControls");
  const clockControls = document.getElementById("clockControls");
  const customWpInput = document.getElementById("customWpInput");
  const moreSettingsLink = document.getElementById("moreSettingsLink");
  const shortcutModal = document.getElementById("shortcutModal");
  const shortcutForm = document.getElementById("shortcutForm");
  const scName = document.getElementById("scName");
  const scUrl = document.getElementById("scUrl");
  const scCancel = document.getElementById("scCancel");
  const cmdPalette = document.getElementById("cmdPalette");
  const cmdInput = document.getElementById("cmdInput");
  const cmdList = document.getElementById("cmdList");
  const statBlockedEl = document.getElementById("statBlocked");
  const statBandwidthEl = document.getElementById("statBandwidth");
  const statTimeEl = document.getElementById("statTime");
  const COMPANION_URL = "http://127.0.0.1:47821";

  function resolveTheme(theme) {
    if (theme === "auto") {
      const hour = new Date().getHours();
      return hour >= 6 && hour < 20 ? "light" : "dark";
    }
    return theme === "light" ? "light" : "dark";
  }

  function savePrefs() {
    try {
      lumenSet(PREFS_KEY, JSON.stringify(prefs));
      window.LumenNative?.applyBrowserSettings({ theme: prefs.theme });
    } catch (_) {}
  }

  function saveShortcuts() {
    try {
      lumenSet(SHORTCUTS_KEY, JSON.stringify(shortcuts));
    } catch (_) {}
  }

  async function pickWallpaper(forceDifferent = true) {
    if (!bgImage || !bgLayer) return;
    if (prefs.bgMode === "solid") return;

    if (prefs.wallpaperMode === "custom") {
      try {
        await legacyWpMigrationPromise;
        const customData = await idbWallpaper.get();
        if (customData) {
          bgImage.classList.remove("is-loaded");
          bgImage.onload = () => bgImage.classList.add("is-loaded");
          bgImage.src = customData;
          bgImage.alt = "Custom wallpaper";
          return;
        }
      } catch (_) {}
      prefs.wallpaperMode = "auto";
    }

    const all = Array.isArray(window.LUMEN_WALLPAPERS) ? window.LUMEN_WALLPAPERS : [];
    const pool = all.filter((w) => w.theme === resolveTheme(prefs.theme));
    if (!pool.length) return;

    let chosen = null;
    if (prefs.wallpaperMode === "static" && prefs.staticWallpaperId) {
      chosen = pool.find((w) => w.id === prefs.staticWallpaperId) || null;
    }

    if (!chosen) {
      let lastId = null;
      try {
        lastId = lumenGet(LAST_WP_KEY);
      } catch (_) {}
      const candidates = forceDifferent && pool.length > 1 ? pool.filter((w) => w.id !== lastId) : pool;
      chosen = candidates[Math.floor(Math.random() * candidates.length)];
    }

    if (!chosen) return;
    try {
      lumenSet(LAST_WP_KEY, chosen.id);
    } catch (_) {}

    bgLayer.style.backgroundColor = chosen.dominant_color || "";
    bgImage.classList.remove("is-loaded");
    bgImage.onload = () => bgImage.classList.add("is-loaded");
    bgImage.src = `../assets/wallpapers/${chosen.file}`;
    bgImage.alt = chosen.title || "";
  }

  function renderWallpaperGallery() {
    if (!wallpaperGallery) return;
    const all = Array.isArray(window.LUMEN_WALLPAPERS) ? window.LUMEN_WALLPAPERS : [];
    const pool = all.filter((w) => w.theme === resolveTheme(prefs.theme));
    wallpaperGallery.innerHTML = "";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "wp-add" + (prefs.wallpaperMode === "custom" ? " is-active" : "");
    addBtn.innerHTML = `<span style="font-size:16px;line-height:1">+</span><span>Upload</span>`;
    addBtn.addEventListener("click", () => {
      if (customWpInput) customWpInput.click();
    });
    wallpaperGallery.appendChild(addBtn);

    pool.forEach((wp) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = prefs.wallpaperMode === "static" && prefs.staticWallpaperId === wp.id;
      btn.className = "wp-thumb" + (isActive ? " is-active" : "");
      btn.title = wp.title || wp.id;
      const img = document.createElement("img");
      img.src = `../assets/wallpapers/${wp.file}`;
      img.alt = wp.title || "";
      img.loading = "lazy";
      btn.appendChild(img);
      btn.addEventListener("click", () => {
        prefs.bgMode = "wallpaper";
        prefs.wallpaperMode = "static";
        prefs.staticWallpaperId = wp.id;
        savePrefs();
        applyPrefs(true);
      });
      wallpaperGallery.appendChild(btn);
    });
  }

  function renderClock() {
    if (!clockEl) return;
    const now = new Date();
    if (prefs.hour24) {
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      clockEl.textContent = `${hh}:${mm}`;
    } else {
      clockEl.textContent = now.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
    }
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

      let host = "";
      try {
        host = new URL(sc.url).hostname;
      } catch (_) {
        host = sc.url || sc.name || "";
      }

      let hash = 0;
      for (let i = 0; i < host.length; i++) {
        hash = ((hash << 5) - hash + host.charCodeAt(i)) | 0;
      }
      const hue = Math.abs(hash) % 360;
      const isLight = resolveTheme(prefs.theme) === "light";

      const monogram = document.createElement("span");
      monogram.className = "shortcut-fallback";
      monogram.textContent = fallbackChar;
      monogram.style.cssText = `display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;font-weight:700;font-size:14px;background:hsla(${hue},65%,52%,0.22);color:hsl(${hue},75%,${isLight ? "35%" : "74%"});`;
      tile.appendChild(monogram);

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
    document.documentElement.dataset.theme = resolveTheme(prefs.theme);
    document.documentElement.setAttribute("data-accent", prefs.accent || "amber");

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
    if (clockDate) {
      clockDate.hidden = !prefs.showDate;
    }
    if (clockEl) {
      clockEl.classList.remove("style-bold", "style-serif", "style-light", "style-mono", "style-compact");
      clockEl.classList.add(`style-${prefs.clockStyle || "bold"}`);
    }
    if (wallpaperControls) wallpaperControls.hidden = prefs.bgMode === "solid";
    if (clockControls) clockControls.hidden = !prefs.showClock;
    if (statsCard) statsCard.hidden = !prefs.showStats;
    if (mascotWrap) mascotWrap.hidden = !prefs.showMascot;
    if (nextWallpaperBtn) {
      nextWallpaperBtn.hidden = prefs.bgMode === "solid" || prefs.wallpaperMode !== "auto";
    }

    document.querySelectorAll("[data-theme-pick]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-theme-pick") === prefs.theme);
    });
    document.querySelectorAll("[data-accent-pick]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-accent-pick") === (prefs.accent || "amber"));
    });
    document.querySelectorAll("[data-clock-style]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-clock-style") === prefs.clockStyle);
    });

    const toggleWallpapers = document.getElementById("toggleWallpapers");
    if (toggleWallpapers) toggleWallpapers.checked = prefs.bgMode === "wallpaper";
    const toggleAutoRotate = document.getElementById("toggleAutoRotate");
    if (toggleAutoRotate) toggleAutoRotate.checked = prefs.wallpaperMode === "auto";

    const mapChecks = [
      ["toggleDate", "showDate"],
      ["toggle24h", "hour24"],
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

    if (moreSettingsLink) {
      if (window.LumenNative) {
        moreSettingsLink.href = "about:preferences";
        moreSettingsLink.onclick = (e) => {
          e.preventDefault();
          window.LumenNative.openUrl("about:preferences", "tab");
        };
      } else {
        moreSettingsLink.href = "#";
        moreSettingsLink.onclick = (e) => {
          e.preventDefault();
        };
      }
    }

    renderClock();
    renderWallpaperGallery();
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

  // Customize slide-over drawer
  function setDrawerOpen(open) {
    if (!customizePanel || !customizeBtn) return;
    customizePanel.classList.toggle("is-open", open);
    customizePanel.setAttribute("aria-hidden", String(!open));
    customizeBtn.setAttribute("aria-expanded", String(open));
  }

  if (customizeBtn && customizePanel) {
    customizeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setDrawerOpen(!customizePanel.classList.contains("is-open"));
    });
    customizePanel.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("click", () => setDrawerOpen(false));
  }
  if (closePanelBtn) {
    closePanelBtn.addEventListener("click", () => setDrawerOpen(false));
  }

  document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pick = btn.getAttribute("data-theme-pick");
      if (pick && pick !== prefs.theme) {
        prefs.theme = pick;
        if (prefs.wallpaperMode === "static") prefs.wallpaperMode = "auto";
        savePrefs();
        applyPrefs(true);
      }
    });
  });

  const exportSettingsBtn = document.getElementById("exportSettingsBtn");
  const importSettingsBtn = document.getElementById("importSettingsBtn");
  const importSettingsInput = document.getElementById("importSettingsInput");
  if (exportSettingsBtn) {
    exportSettingsBtn.addEventListener("click", () => {
      const json = window.LumenNative?.exportSettingsJson
        ? window.LumenNative.exportSettingsJson()
        : JSON.stringify({ version: 1, prefs: { [PREFS_KEY]: JSON.stringify(prefs) } }, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lumen-settings-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  if (importSettingsBtn && importSettingsInput) {
    importSettingsBtn.addEventListener("click", () => importSettingsInput.click());
    importSettingsInput.addEventListener("change", async () => {
      const file = importSettingsInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        if (window.LumenNative?.importSettingsJson) {
          window.LumenNative.importSettingsJson(text);
          setTimeout(() => window.location.reload(), 150);
        }
      } catch (_) {}
      importSettingsInput.value = "";
    });
  }

  document.querySelectorAll("[data-accent-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextAccent = btn.getAttribute("data-accent-pick");
      if (nextAccent) {
        prefs.accent = nextAccent;
        savePrefs();
        applyPrefs(false);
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

  const toggleWallpapers = document.getElementById("toggleWallpapers");
  if (toggleWallpapers) {
    toggleWallpapers.addEventListener("change", () => {
      prefs.bgMode = toggleWallpapers.checked ? "wallpaper" : "solid";
      savePrefs();
      applyPrefs(toggleWallpapers.checked);
    });
  }

  const toggleAutoRotate = document.getElementById("toggleAutoRotate");
  if (toggleAutoRotate) {
    toggleAutoRotate.addEventListener("change", () => {
      prefs.wallpaperMode = toggleAutoRotate.checked ? "auto" : "static";
      savePrefs();
      applyPrefs(toggleAutoRotate.checked);
    });
  }

  if (customWpInput) {
    customWpInput.addEventListener("change", () => {
      const file = customWpInput.files && customWpInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = async () => {
          const maxW = 1920;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          try {
            await idbWallpaper.set(canvas.toDataURL("image/jpeg", 0.85));
            lumenRemove(CUSTOM_WP_KEY);
            prefs.bgMode = "wallpaper";
            prefs.wallpaperMode = "custom";
            savePrefs();
            applyPrefs(true);
          } catch (_) {}
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  [
    ["toggleDate", "showDate"],
    ["toggle24h", "hour24"],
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

  if (nextWallpaperBtn) {
    nextWallpaperBtn.addEventListener("click", () => {
      prefs.wallpaperMode = "auto";
      savePrefs();
      pickWallpaper(true);
    });
  }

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

  // Quiet mascot night, live extension/companion stats & click reaction
  function renderLiveStats(blockedCount) {
    if (typeof blockedCount !== "number" || blockedCount < 0) return;
    if (statBlockedEl) statBlockedEl.textContent = blockedCount.toLocaleString();
    const kb = blockedCount * 48;
    if (statBandwidthEl) {
      statBandwidthEl.textContent =
        kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
    }
    const secs = Math.floor((blockedCount * 50) / 1000);
    if (statTimeEl) {
      statTimeEl.textContent =
        secs >= 3600
          ? `${(secs / 3600).toFixed(1)} hrs`
          : secs >= 60
          ? `${Math.floor(secs / 60)} min`
          : `${secs} sec`;
    }
  }

  async function syncCompanionStats() {
    if (window.LumenNative && typeof window.LumenNative.getTotalBlocked === "function") {
      try {
        renderLiveStats(Number(window.LumenNative.getTotalBlocked()) || 0);
        return;
      } catch (_) {}
    }

    if (typeof browser !== "undefined" && browser.storage && browser.storage.local) {
      try {
        const stored = await browser.storage.local.get(["totalBlocked"]);
        if (typeof stored.totalBlocked === "number" && stored.totalBlocked > 0) {
          renderLiveStats(stored.totalBlocked);
          return;
        }
      } catch (_) {}
    }

    try {
      const res = await fetch(`${COMPANION_URL}/api/shield/stats`, {
        signal: AbortSignal.timeout(500),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.trackers_blocked === "number" && data.trackers_blocked > 0) {
        if (statBlockedEl) statBlockedEl.textContent = data.trackers_blocked.toLocaleString();
        if (statBandwidthEl) statBandwidthEl.textContent = data.bytes_formatted || "0 B";
        if (statTimeEl) statTimeEl.textContent = data.time_formatted || "0 sec";
      }
    } catch (_) {}
  }

  if (mascotEl && typeof mascotEl.setEmotion === "function") {
    const hour = new Date().getHours();
    if (hour >= 23 || hour < 5) {
      mascotEl.setEmotion("sleeping");
    }
    const reactions = ["surprised", "covering_eyes", "happy"];
    let idx = 0;
    mascotEl.addEventListener("click", () => {
      const next = reactions[idx % reactions.length];
      idx += 1;
      mascotEl.setEmotion(next);
      setTimeout(() => mascotEl.setEmotion("happy"), 1500);
    });
  }

  syncCompanionStats();

  // Command Palette (Ctrl+K / Cmd+K)
  let cmdActiveIdx = 0;
  let cmdFiltered = [];

  function buildCommands() {
    const actions = [
      {
        title: resolveTheme(prefs.theme) === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme",
        tag: "Theme",
        run: () => {
          prefs.theme = resolveTheme(prefs.theme) === "dark" ? "light" : "dark";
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
          if (window.LumenNative) {
            window.LumenNative.openUrl("about:preferences", "tab");
          }
        },
      },
      {
        title: "Toggle Compact Mode (Ctrl+Alt+C)",
        tag: "Layout",
        run: () => window.LumenNative?.runCommand("compact-toggle"),
      },
      {
        title: "Toggle Split View",
        tag: "Tabs",
        run: () => window.LumenNative?.runCommand("split-toggle"),
      },
      {
        title: "Toggle Lumen AI Sidebar (Ctrl+Alt+A)",
        tag: "AI",
        run: () => window.LumenNative?.runCommand("ai-toggle"),
      },
      {
        title: "Start Focus Mode (25 min)",
        tag: "Focus",
        run: () => window.LumenNative?.runCommand("focus-start", 25),
      },
      {
        title: "Stop Focus Mode",
        tag: "Focus",
        run: () => window.LumenNative?.runCommand("focus-stop"),
      },
      {
        title: "Switch Workspace: Personal (Ctrl+Alt+1)",
        tag: "Workspace",
        run: () => window.LumenNative?.runCommand("workspace", "personal"),
      },
      {
        title: "Switch Workspace: Work (Ctrl+Alt+2)",
        tag: "Workspace",
        run: () => window.LumenNative?.runCommand("workspace", "work"),
      },
      {
        title: "Switch Workspace: Dev (Ctrl+Alt+3)",
        tag: "Workspace",
        run: () => window.LumenNative?.runCommand("workspace", "dev"),
      },
      {
        title: "Switch Workspace: Shopping (Ctrl+Alt+4)",
        tag: "Workspace",
        run: () => window.LumenNative?.runCommand("workspace", "shopping"),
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
      const titleSpan = document.createElement("span");
      titleSpan.textContent = item.title;
      const tagSpan = document.createElement("span");
      tagSpan.className = "cmd-tag";
      tagSpan.textContent = item.tag;
      btn.append(titleSpan, tagSpan);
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

  window.addEventListener(
    "keydown",
    (e) => {
      const isPaletteKey =
        ((e.ctrlKey || e.metaKey) && e.code === "KeyK") ||
        (e.altKey && e.code === "KeyK");
      if (isPaletteKey) {
        e.preventDefault();
        e.stopPropagation();
        if (cmdPalette && !cmdPalette.hidden) closeCmdPalette();
        else openCmdPalette();
      } else if (e.key === "Escape" && cmdPalette && !cmdPalette.hidden) {
        closeCmdPalette();
      }
    },
    true
  );

  renderClock();
  setInterval(renderClock, 15000);
  renderShortcuts();
  renderEngineMenu();
  applyPrefs(true);
})();
