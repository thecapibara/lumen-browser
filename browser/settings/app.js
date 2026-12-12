(() => {
  const NEWTAB_KEY = "lumen.newtab.prefs.v1";
  const ONBOARDING_KEY = "lumen.onboarding.config.v1";
  const ALLOWLIST_KEY = "lumen.shield.allowlist.v1";
  const AI_KEY = "lumen.ai.config.v1";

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

  function lumenSet(key, val) {
    const store = getNativeStore();
    if (store && window.LumenNative) {
      store[key] = String(val);
      window.LumenNative.setStorageItem(key, String(val));
      return;
    }
    localStorage.setItem(key, String(val));
  }

  const nt = {
    theme: "dark",
    accent: "amber",
    bgMode: "wallpaper",
    engine: "ddg",
    clockStyle: "bold",
    clockCard: false,
    blurWallpaper: false,
    showShortcuts: true,
    showClock: true,
    showStats: true,
    showMascot: true,
  };

  const ob = {
    layout: "vertical",
    theme: "dark",
    shield: "strict",
    firefly: "quiet",
  };

  const ai = {
    ollamaUrl: "http://127.0.0.1:11434",
    ollamaModel: "llama3.2",
  };

  let allowlist = [];

  try {
    Object.assign(nt, JSON.parse(lumenGet(NEWTAB_KEY) || "null") || {});
    Object.assign(ob, JSON.parse(lumenGet(ONBOARDING_KEY) || "null") || {});
    Object.assign(ai, JSON.parse(lumenGet(AI_KEY) || "null") || {});
    const savedAllow = JSON.parse(lumenGet(ALLOWLIST_KEY) || "null");
    if (Array.isArray(savedAllow)) allowlist = savedAllow;

    const params = new URLSearchParams(window.location.search);
    if (params.get("theme") === "dark" || params.get("theme") === "light") {
      nt.theme = params.get("theme");
    }
    if (params.get("accent")) {
      nt.accent = params.get("accent");
    }
  } catch (_) {}

  function saveAll() {
    try {
      lumenSet(NEWTAB_KEY, JSON.stringify(nt));
      lumenSet(ONBOARDING_KEY, JSON.stringify(ob));
      lumenSet(ALLOWLIST_KEY, JSON.stringify(allowlist));
      lumenSet(AI_KEY, JSON.stringify(ai));
      window.LumenNative?.applyBrowserSettings({
        layout: ob.layout,
        theme: ob.theme || nt.theme,
        shield: ob.shield,
      });
    } catch (_) {}
  }

  function syncUI() {
    document.documentElement.setAttribute("data-theme", nt.theme);
    document.documentElement.setAttribute("data-accent", nt.accent || "amber");

    const backLink = document.getElementById("backToNewTab");
    if (backLink) {
      if (window.LumenNative) {
        backLink.href = "about:newtab";
        backLink.onclick = (e) => {
          e.preventDefault();
          window.LumenNative.openUrl("about:newtab", "current");
        };
      } else {
        backLink.href = `../newtab/index.html?theme=${encodeURIComponent(nt.theme)}&accent=${encodeURIComponent(nt.accent || "amber")}`;
      }
    }

    document.querySelectorAll("[data-nt]").forEach((btn) => {
      const k = btn.getAttribute("data-nt");
      const v = btn.getAttribute("data-val");
      btn.classList.toggle("is-active", nt[k] === v);
    });

    document.querySelectorAll("[data-ob]").forEach((btn) => {
      const k = btn.getAttribute("data-ob");
      const v = btn.getAttribute("data-val");
      btn.classList.toggle("is-active", ob[k] === v);
    });

    const engineSelect = document.getElementById("engineSelect");
    if (engineSelect) engineSelect.value = nt.engine;

    const setBlur = document.getElementById("setBlur");
    if (setBlur) setBlur.checked = Boolean(nt.blurWallpaper);

    const setClockCard = document.getElementById("setClockCard");
    if (setClockCard) setClockCard.checked = Boolean(nt.clockCard);

    const ollamaUrl = document.getElementById("ollamaUrl");
    if (ollamaUrl) ollamaUrl.value = ai.ollamaUrl;

    const ollamaModel = document.getElementById("ollamaModel");
    if (ollamaModel) ollamaModel.value = ai.ollamaModel;

    renderAllowlist();
  }

  function renderAllowlist() {
    const box = document.getElementById("allowTags");
    if (!box) return;
    box.innerHTML = "";
    if (!allowlist.length) {
      box.innerHTML = `<span class="setting-desc">No sites allowlisted.</span>`;
      return;
    }
    allowlist.forEach((host, idx) => {
      const tag = document.createElement("span");
      tag.className = "allow-tag";
      tag.textContent = host;
      const rm = document.createElement("button");
      rm.type = "button";
      rm.textContent = "×";
      rm.addEventListener("click", () => {
        allowlist.splice(idx, 1);
        saveAll();
        renderAllowlist();
      });
      tag.appendChild(rm);
      box.appendChild(tag);
    });
  }

  // Category sidebar navigation
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sec = btn.getAttribute("data-section");
      document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("is-active", b === btn));
      document.querySelectorAll(".panel").forEach((p) => {
        p.classList.toggle("is-active", p.id === `sec-${sec}`);
      });
    });
  });

  document.querySelectorAll("[data-nt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.getAttribute("data-nt");
      const v = btn.getAttribute("data-val");
      nt[k] = v;
      if (k === "theme") ob.theme = v;
      saveAll();
      syncUI();
    });
  });

  document.querySelectorAll("[data-ob]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.getAttribute("data-ob");
      const v = btn.getAttribute("data-val");
      ob[k] = v;
      if (k === "firefly") nt.showMascot = v === "quiet";
      saveAll();
      syncUI();
    });
  });

  const engineSelect = document.getElementById("engineSelect");
  if (engineSelect) {
    engineSelect.addEventListener("change", () => {
      nt.engine = engineSelect.value;
      saveAll();
    });
  }

  const setBlur = document.getElementById("setBlur");
  if (setBlur) {
    setBlur.addEventListener("change", () => {
      nt.blurWallpaper = setBlur.checked;
      saveAll();
    });
  }

  const setClockCard = document.getElementById("setClockCard");
  if (setClockCard) {
    setClockCard.addEventListener("change", () => {
      nt.clockCard = setClockCard.checked;
      saveAll();
    });
  }

  const allowForm = document.getElementById("allowForm");
  const allowInput = document.getElementById("allowInput");
  if (allowForm && allowInput) {
    allowForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const host = allowInput.value.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();
      if (!host) return;
      if (!allowlist.includes(host)) allowlist.push(host);
      allowInput.value = "";
      saveAll();
      renderAllowlist();
    });
  }

  const ollamaUrl = document.getElementById("ollamaUrl");
  const ollamaModel = document.getElementById("ollamaModel");
  if (ollamaUrl) {
    ollamaUrl.addEventListener("change", () => {
      ai.ollamaUrl = ollamaUrl.value.trim();
      saveAll();
    });
  }
  if (ollamaModel) {
    ollamaModel.addEventListener("change", () => {
      ai.ollamaModel = ollamaModel.value.trim();
      saveAll();
    });
  }

  const copyApplyBtn = document.getElementById("copyApplyBtn");
  if (copyApplyBtn) {
    copyApplyBtn.addEventListener("click", async () => {
      const cmd = `cargo run --manifest-path core/Cargo.toml -p lumen-cli -- apply --layout ${ob.layout} --theme ${ob.theme} --shield ${ob.shield} --firefly ${ob.firefly}`;
      try {
        await navigator.clipboard.writeText(cmd);
        copyApplyBtn.textContent = "Copied!";
        setTimeout(() => {
          copyApplyBtn.textContent = "Copy CLI command";
        }, 1500);
      } catch (_) {}
    });
  }

  const testBtn = document.getElementById("testCompanionBtn");
  const statusText = document.getElementById("companionStatusText");
  if (testBtn && statusText) {
    testBtn.addEventListener("click", async () => {
      statusText.textContent = "Checking http://127.0.0.1:47821/api/health...";
      try {
        const res = await fetch("http://127.0.0.1:47821/api/health", {
          signal: AbortSignal.timeout(1200),
        });
        const data = await res.json();
        statusText.textContent = data.ok
          ? `Connected to lumen-companion (Ollama: ${data.ollama_configured ? "configured" : "not set"}).`
          : "Unexpected response from companion.";
      } catch (_) {
        statusText.textContent = "Offline — start `cargo run -p lumen-companion` to connect.";
      }
    });
  }

  syncUI();
})();
