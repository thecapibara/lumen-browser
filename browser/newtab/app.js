(() => {
  const PREFS_KEY = "lumen.newtab.prefs.v1";
  const SHORTCUTS_KEY = "lumen.newtab.shortcuts.v1";
  const LAST_WP_KEY = "lumen.newtab.lastWallpaper";
  const ONBOARDING_KEY = "lumen.onboarding.config.v1";

  const ENGINES = {
    ddg: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
    google: { name: "Google", url: "https://www.google.com/search?q=" },
    kagi: { name: "Kagi", url: "https://kagi.com/search?q=" },
    startpage: { name: "Startpage", url: "https://www.startpage.com/sp/search?query=" },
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
  const clockEl = document.getElementById("clockEl");
  const shortcutsWrap = document.getElementById("shortcutsWrap");
  const shortcutsGrid = document.getElementById("shortcutsGrid");
  const statsCard = document.getElementById("statsCard");
  const mascotWrap = document.getElementById("mascotWrap");
  const mascotEl = document.getElementById("newtabMascot");
  const searchForm = document.getElementById("searchForm");
  const searchInput = document.getElementById("searchInput");
  const engineBtn = document.getElementById("engineBtn");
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
      tile.textContent = (sc.name || "?").trim().charAt(0).toUpperCase();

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

    engineMenu.innerHTML = "";
    Object.entries(ENGINES).forEach(([key, info]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "engine-option" + (key === prefs.engine ? " is-active" : "");
      btn.textContent = info.name;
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
    if (shortcutsWrap) shortcutsWrap.hidden = !prefs.showShortcuts;
    if (clockEl) clockEl.hidden = !prefs.showClock;
    if (statsCard) statsCard.hidden = !prefs.showStats;
    if (mascotWrap) mascotWrap.hidden = !prefs.showMascot;
    if (nextWallpaperBtn) nextWallpaperBtn.hidden = prefs.bgMode === "solid";

    document.querySelectorAll("[data-theme-pick]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-theme-pick") === prefs.theme);
    });
    document.querySelectorAll("[data-bg-pick]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-bg-pick") === prefs.bgMode);
    });

    const mapChecks = [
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

  [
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

  // Quiet mascot night & click behavior
  if (mascotEl && typeof mascotEl.setEmotion === "function") {
    const hour = new Date().getHours();
    if (hour >= 23 || hour < 5) {
      mascotEl.setEmotion("sleeping");
    }
    const reactions = ["surprised", "happy", "covering_eyes", "happy"];
    let idx = 0;
    mascotEl.addEventListener("click", () => {
      const next = reactions[idx % reactions.length];
      idx += 1;
      mascotEl.setEmotion(next);
      setTimeout(() => mascotEl.setEmotion("happy"), 1500);
    });
  }

  renderClock();
  setInterval(renderClock, 15000);
  renderShortcuts();
  renderEngineMenu();
  applyPrefs(true);
})();
