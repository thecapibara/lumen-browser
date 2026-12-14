/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

(() => {
  try {
    ChromeUtils.registerWindowActor("LumenPageContext", {
      parent: {
        esModuleURI: "resource:///actors/LumenPageContextParent.sys.mjs",
      },
      child: {
        esModuleURI: "resource:///actors/LumenPageContextChild.sys.mjs",
      },
      matches: ["http://*/*", "https://*/*"],
      safeForUntrustedWebProcess: true,
    });
  } catch (_) {
    // Already registered.
  }

  const lazy = {};
  ChromeUtils.defineESModuleGetters(lazy, {
    ContextualIdentityService:
      "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
    SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  });

  const WORKSPACES = [
    { id: "personal", label: "Personal", short: "P", containerName: null },
    { id: "work", label: "Work", short: "W", containerName: "Work" },
    { id: "dev", label: "Dev", short: "D", containerName: "Dev" },
    { id: "shopping", label: "Shopping", short: "S", containerName: "Shopping" },
  ];

  let focusTimer = null;
  let duskTimer = null;
  let workspaceContextMap = new Map();
  let procInfoCache = null;
  let procInfoCacheAt = 0;
  let hoveredTab = null;

  async function getCachedProcInfo() {
    const now = Date.now();
    if (procInfoCache && now - procInfoCacheAt < 3000) return procInfoCache;
    try {
      procInfoCache = await ChromeUtils.requestProcInfo();
      procInfoCacheAt = Date.now();
      return procInfoCache;
    } catch (_) {
      return null;
    }
  }

  function formatMemoryBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    return `${Math.round(mb)} MB`;
  }

  async function updateTabMemoryLabel(tab) {
    const panel = document.getElementById("tab-preview-panel");
    if (!panel || !tab) return;
    let memEl = document.getElementById("lumen-tab-memory");
    if (!memEl) {
      const uriEl = panel.querySelector(".tab-preview-uri");
      if (!uriEl) return;
      memEl = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      memEl.id = "lumen-tab-memory";
      memEl.className = "lumen-tab-memory";
      uriEl.insertAdjacentElement("afterend", memEl);
    }

    if (tab.hasAttribute("pending")) {
      memEl.textContent = "Memory usage: Inactive";
      memEl.classList.remove("is-high");
      memEl.hidden = false;
      return;
    }

    const browser = tab.linkedBrowser;
    let pids = [];
    try {
      if (typeof gBrowser?.getTabPids === "function") {
        pids = gBrowser.getTabPids(tab) || [];
      }
    } catch (_) {}
    if (!pids.length) {
      const fallbackPid =
        browser?.frameLoader?.remoteTab?.osPid ||
        browser?.browsingContext?.currentWindowGlobal?.osPid ||
        0;
      if (fallbackPid) pids = [fallbackPid];
    }
    const pidSet = new Set(pids.map((p) => Number(p)).filter((p) => p > 0));

    const info = await getCachedProcInfo();
    if (!info || !pidSet.size) {
      memEl.hidden = true;
      return;
    }

    let bytes = 0;
    if (pidSet.has(Number(info.pid))) {
      bytes += info.memory || 0;
    }
    if (Array.isArray(info.children)) {
      for (const proc of info.children) {
        if (pidSet.has(Number(proc.pid))) {
          bytes += proc.memory || 0;
        }
      }
    }

    const formatted = formatMemoryBytes(bytes);
    if (!formatted) {
      memEl.hidden = true;
      return;
    }
    memEl.textContent = `Memory usage: ${formatted}`;
    memEl.classList.toggle("is-high", bytes >= 500 * 1024 * 1024);
    memEl.hidden = false;
  }

  function initTabMemoryPreview() {
    document.addEventListener("mouseover", (e) => {
      const tab = e.target?.closest?.("tab.tabbrowser-tab, tab");
      if (tab) {
        hoveredTab = tab;
        updateTabMemoryLabel(tab);
      }
    });
    document.addEventListener("popupshowing", (e) => {
      if (e.target?.id === "tab-preview-panel") {
        const tab =
          e.target.triggerNode?.closest?.("tab.tabbrowser-tab, tab") ||
          document.querySelector("#tabbrowser-tabs tab:hover") ||
          hoveredTab;
        if (tab) {
          hoveredTab = tab;
          updateTabMemoryLabel(tab);
        }
      }
    });
  }

  function resolveWorkspaceContainers() {
    workspaceContextMap = new Map();
    workspaceContextMap.set("personal", 0);
    let identities = [];
    try {
      identities = lazy.ContextualIdentityService.getPublicIdentities() || [];
    } catch (_) {}

    for (const ws of WORKSPACES) {
      if (!ws.containerName) continue;
      const prefKey = `lumen.workspace.container.${ws.id}`;
      const savedId = Services.prefs.getIntPref(prefKey, 0);
      let match = savedId
        ? identities.find((id) => id.userContextId === savedId)
        : null;
      if (!match) {
        match = identities.find(
          (id) => (id.name || "").toLowerCase() === ws.containerName.toLowerCase()
        );
      }
      if (!match && ws.id === "dev") {
        try {
          match = lazy.ContextualIdentityService.create("Dev", "briefcase", "blue");
        } catch (_) {}
      }
      const resolvedId = match ? match.userContextId : 0;
      if (resolvedId > 0) {
        try {
          Services.prefs.setIntPref(prefKey, resolvedId);
        } catch (_) {}
      }
      workspaceContextMap.set(ws.id, resolvedId);
    }
  }

  function setTabWorkspace(tab, wsId) {
    if (!tab) return;
    tab.setAttribute("lumen-workspace", wsId);
    try {
      lazy.SessionStore.setTabValue(tab, "lumen-workspace", wsId);
    } catch (_) {}
  }

  function getWorkspaceIdForTab(tab) {
    if (!tab) return "personal";
    let wsId = tab.getAttribute("lumen-workspace");
    if (!wsId) {
      try {
        wsId = lazy.SessionStore.getTabValue(tab, "lumen-workspace") || "";
        if (wsId) tab.setAttribute("lumen-workspace", wsId);
      } catch (_) {}
    }
    return wsId || "personal";
  }

  function switchWorkspace(targetId) {
    if (!window.gBrowser) return;
    if (!workspaceContextMap.size) resolveWorkspaceContainers();
    if (!WORKSPACES.some((w) => w.id === targetId)) targetId = "personal";

    const currentId = Services.prefs.getStringPref("lumen.workspace.active", "personal");
    const targetContextId = workspaceContextMap.get(targetId) || 0;

    for (const tab of Array.from(gBrowser.tabs)) {
      if (!tab.hasAttribute("lumen-workspace")) {
        const stored = getWorkspaceIdForTab(tab);
        setTabWorkspace(tab, stored !== "personal" ? stored : currentId);
      }
    }

    const targetTabs = [];
    const otherTabs = [];
    for (const tab of Array.from(gBrowser.tabs)) {
      if (tab.pinned) continue;
      if (getWorkspaceIdForTab(tab) === targetId) targetTabs.push(tab);
      else otherTabs.push(tab);
    }

    for (const tab of targetTabs) {
      gBrowser.showTab(tab);
    }

    if (targetTabs.length > 0) {
      if (!targetTabs.includes(gBrowser.selectedTab)) {
        gBrowser.selectedTab = targetTabs[0];
      }
    } else {
      const newTab = gBrowser.addTab("about:newtab", {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        userContextId: targetContextId,
      });
      setTabWorkspace(newTab, targetId);
      gBrowser.selectedTab = newTab;
    }

    for (const tab of otherTabs) {
      gBrowser.hideTab(tab, "lumen-workspace");
    }

    Services.prefs.setStringPref("lumen.workspace.active", targetId);
    updateWorkspaceBarUI(targetId);
  }

  function updateWorkspaceBarUI(activeId) {
    const bar = document.getElementById("lumen-workspace-bar");
    if (!bar) return;
    bar.querySelectorAll(".lumen-ws-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.ws === activeId);
    });
  }

  function initWorkspacesUI() {
    resolveWorkspaceContainers();
    const sidebarMain = document.querySelector("#sidebar-container sidebar-main");
    const anchor = sidebarMain || document.getElementById("sidebar-container");
    if (!anchor || document.getElementById("lumen-workspace-bar")) return;

    const bar = document.createElement("div");
    bar.id = "lumen-workspace-bar";
    bar.setAttribute("aria-label", "Workspaces");
    const activeId = Services.prefs.getStringPref("lumen.workspace.active", "personal");

    WORKSPACES.forEach((ws) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lumen-ws-btn" + (ws.id === activeId ? " is-active" : "");
      btn.dataset.ws = ws.id;
      btn.title = `${ws.label} Workspace (Ctrl+Alt+${WORKSPACES.indexOf(ws) + 1})`;
      btn.textContent = ws.short;
      btn.addEventListener("click", () => switchWorkspace(ws.id));
      bar.appendChild(btn);
    });

    anchor.appendChild(bar);

    for (const tab of Array.from(gBrowser?.tabs || [])) {
      const stored = getWorkspaceIdForTab(tab);
      if (stored && !tab.hasAttribute("lumen-workspace")) {
        tab.setAttribute("lumen-workspace", stored);
      }
    }

    if (typeof window.BrowserOpenTab === "function" && !window.__lumenWrappedBrowserOpenTab) {
      const origBrowserOpenTab = window.BrowserOpenTab;
      window.__lumenWrappedBrowserOpenTab = true;
      window.BrowserOpenTab = function ({ event } = {}) {
        const cur = Services.prefs.getStringPref("lumen.workspace.active", "personal");
        const ctxId = workspaceContextMap.get(cur) || 0;
        if (cur !== "personal" && ctxId > 0 && !event?.shiftKey) {
          const url = typeof window.BROWSER_NEW_TAB_URL === "string" ? window.BROWSER_NEW_TAB_URL : "about:newtab";
          const tab = gBrowser.addTrustedTab(url, { userContextId: ctxId });
          setTabWorkspace(tab, cur);
          return tab;
        }
        return origBrowserOpenTab.apply(this, arguments);
      };
    }

    gBrowser?.tabContainer?.addEventListener("TabOpen", (event) => {
      const tab = event.target;
      if (tab && !tab.hasAttribute("lumen-workspace")) {
        const cur = Services.prefs.getStringPref("lumen.workspace.active", "personal");
        setTabWorkspace(tab, cur);
      }
    });

    gBrowser?.tabContainer?.addEventListener("SSTabRestored", (event) => {
      const tab = event.target;
      const wsId = getWorkspaceIdForTab(tab);
      if (wsId && !tab.pinned) {
        const cur = Services.prefs.getStringPref("lumen.workspace.active", "personal");
        if (wsId !== cur) gBrowser.hideTab(tab, "lumen-workspace");
      }
    });
  }

  function syncAIButtonVisibility() {
    const enabled = Services.prefs.getBoolPref("lumen.ai.enabled", false);
    const btn = document.getElementById("lumen-ai-button");
    const box = document.getElementById("lumen-ai-sidebar");
    const splitter = document.getElementById("lumen-ai-splitter");
    if (btn) btn.hidden = !enabled;
    if (!enabled) {
      if (box) box.collapsed = true;
      if (splitter) splitter.hidden = true;
      if (btn) btn.removeAttribute("open");
    }
    const frame = document.getElementById("lumen-ai-frame");
    try {
      frame?.contentWindow?.LumenAISidebar?.onPrefsChanged();
    } catch (_) {}
  }

  function toggleAISidebar(forceState) {
    if (!Services.prefs.getBoolPref("lumen.ai.enabled", false)) {
      openTrustedLinkIn("about:preferences#lumenAI", "tab");
      return;
    }
    const box = document.getElementById("lumen-ai-sidebar");
    const splitter = document.getElementById("lumen-ai-splitter");
    const btn = document.getElementById("lumen-ai-button");
    const frame = document.getElementById("lumen-ai-frame");
    if (!box || !splitter) return;

    const shouldOpen = typeof forceState === "boolean" ? forceState : box.collapsed;
    box.collapsed = !shouldOpen;
    splitter.hidden = !shouldOpen;
    if (btn) {
      if (shouldOpen) btn.setAttribute("open", "true");
      else btn.removeAttribute("open");
    }
    if (shouldOpen && frame) {
      const curSrc = frame.getAttribute("src") || "";
      if (!curSrc || curSrc === "about:blank") {
        frame.setAttribute("src", "chrome://browser/content/lumen/ai/index.html");
      }
      try {
        frame.contentWindow?.LumenAISidebar?.onTabChanged();
      } catch (_) {}
    }
  }

  function applyCompactMode(enabled) {
    if (enabled) document.documentElement.setAttribute("lumen-compact", "true");
    else document.documentElement.removeAttribute("lumen-compact");
  }

  function toggleCompactMode(forceState) {
    const current = Services.prefs.getBoolPref("lumen.compactMode", false);
    const next = typeof forceState === "boolean" ? forceState : !current;
    Services.prefs.setBoolPref("lumen.compactMode", next);
    applyCompactMode(next);
  }

  function toggleSplitView() {
    if (!window.gBrowser) return;
    if (gBrowser.activeSplitView) {
      gBrowser.activeSplitView.unsplitTabs("lumen-command");
      return;
    }
    const selected = gBrowser.selectedTab;
    if (!selected || selected.pinned) return;

    const candidates = Array.from(gBrowser.visibleTabs).filter(
      (t) => t !== selected && !t.pinned && !t.splitview
    );
    let second = candidates[0] || null;
    if (!second) {
      second = gBrowser.addTab("about:newtab", {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      });
    }
    try {
      gBrowser.addTabSplitView([selected, second], { trigger: "lumen-command" });
    } catch (_) {}
  }

  function updateFocusUI() {
    const btn = document.getElementById("lumen-focus-button");
    const badge = document.getElementById("lumen-focus-badge");
    if (!btn) return;
    const until = Number(Services.prefs.getStringPref("lumen.focus.until", "0")) || 0;
    const remMs = until - Date.now();
    if (remMs > 0) {
      const mins = Math.ceil(remMs / 60000);
      btn.setAttribute("focus-active", "true");
      if (badge) {
        badge.textContent = `${mins}m`;
        badge.hidden = false;
      }
    } else {
      btn.removeAttribute("focus-active");
      if (badge) badge.hidden = true;
      if (until > 0) Services.prefs.setStringPref("lumen.focus.until", "0");
    }
  }

  function startFocus(minutes = 25) {
    const until = Date.now() + Math.max(1, Number(minutes) || 25) * 60000;
    Services.prefs.setStringPref("lumen.focus.until", String(until));
    updateFocusUI();
  }

  function stopFocus() {
    Services.prefs.setStringPref("lumen.focus.until", "0");
    updateFocusUI();
  }

  function syncDuskDawnTheme() {
    if (!Services.prefs.getBoolPref("lumen.theme.autoDuskDawn", false)) return;
    const hour = new Date().getHours();
    const isDay = hour >= 6 && hour < 20;
    const targetTheme = isDay ? "light" : "dark";
    Services.prefs.setIntPref(
      "layout.css.prefers-color-scheme.content-override",
      isDay ? 1 : 0
    );
    try {
      const raw = Services.prefs.getStringPref("lumen.ui.storage", "{}");
      const store = JSON.parse(raw || "{}") || {};
      const nt = JSON.parse(store["lumen.newtab.prefs.v1"] || "{}") || {};
      if (nt.theme !== targetTheme) {
        nt.theme = targetTheme;
        store["lumen.newtab.prefs.v1"] = JSON.stringify(nt);
        Services.prefs.setStringPref("lumen.ui.storage", JSON.stringify(store));
      }
    } catch (_) {}
  }

  function compareSemver(a, b) {
    const parse = (v) => {
      const [core, pre = ""] = String(v || "").replace(/^v/i, "").split("-", 2);
      const nums = core.split(".").map((n) => parseInt(n, 10) || 0);
      while (nums.length < 3) nums.push(0);
      return { nums, pre };
    };
    const pa = parse(a);
    const pb = parse(b);
    for (let i = 0; i < 3; i++) {
      if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] > pb.nums[i] ? 1 : -1;
    }
    if (!pa.pre && pb.pre) return 1;
    if (pa.pre && !pb.pre) return -1;
    return pa.pre.localeCompare(pb.pre);
  }

  async function checkUpdatesQuietly() {
    if (!Services.prefs.getBoolPref("lumen.updates.checkEnabled", false)) return;
    const last = Number(Services.prefs.getStringPref("lumen.updates.lastCheck", "0")) || 0;
    if (Date.now() - last < 24 * 60 * 60 * 1000) return;
    Services.prefs.setStringPref("lumen.updates.lastCheck", String(Date.now()));
    try {
      const res = await fetch(
        "https://api.github.com/repos/thecapibara/lumen-browser/releases?per_page=3",
        { signal: AbortSignal.timeout(5000) }
      );
      if (!res.ok) return;
      const list = await res.json();
      const latest = Array.isArray(list) ? list[0] : null;
      const cur = Services.prefs.getStringPref("lumen.app.version", "0.6.0-beta");
      if (!latest?.tag_name) return;
      const latestClean = latest.tag_name.replace(/^v/, "");
      if (latestClean && compareSemver(latestClean, cur) > 0) {
        const pill = document.getElementById("lumen-update-pill");
        if (pill) {
          pill.textContent = `Update ${latest.tag_name}`;
          pill.dataset.url = latest.html_url || "https://github.com/thecapibara/lumen-browser/releases";
          pill.hidden = false;
        }
      }
    } catch (_) {}
  }

  function initLumenFeatures() {
    initWorkspacesUI();
    initTabMemoryPreview();
    syncAIButtonVisibility();
    applyCompactMode(Services.prefs.getBoolPref("lumen.compactMode", false));
    updateFocusUI();
    syncDuskDawnTheme();

    focusTimer = setInterval(updateFocusUI, 15000);
    duskTimer = setInterval(syncDuskDawnTheme, 5 * 60 * 1000);
    setTimeout(checkUpdatesQuietly, 15000);

    document.getElementById("lumen-ai-button")?.addEventListener("click", () => {
      toggleAISidebar();
    });

    document.getElementById("lumen-focus-button")?.addEventListener("click", () => {
      const until = Number(Services.prefs.getStringPref("lumen.focus.until", "0")) || 0;
      if (until > Date.now()) stopFocus();
      else startFocus(25);
    });

    document.getElementById("lumen-update-pill")?.addEventListener("click", (e) => {
      const url = e.currentTarget?.dataset?.url;
      if (url) openTrustedLinkIn(url, "tab");
      e.currentTarget.hidden = true;
    });

    gBrowser?.tabContainer?.addEventListener("TabSelect", () => {
      const frame = document.getElementById("lumen-ai-frame");
      try {
        frame?.contentWindow?.LumenAISidebar?.onTabChanged();
      } catch (_) {}
    });

    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey) {
        if (e.code === "KeyC") {
          e.preventDefault();
          toggleCompactMode();
        } else if (e.code === "KeyA") {
          e.preventDefault();
          toggleAISidebar();
        } else if (e.code === "Digit1") {
          e.preventDefault();
          switchWorkspace("personal");
        } else if (e.code === "Digit2") {
          e.preventDefault();
          switchWorkspace("work");
        } else if (e.code === "Digit3") {
          e.preventDefault();
          switchWorkspace("dev");
        } else if (e.code === "Digit4") {
          e.preventDefault();
          switchWorkspace("shopping");
        }
      }
    });

    const aiPrefObs = () => syncAIButtonVisibility();
    const cmdObs = (_subj, _topic, data) => {
      let payload = {};
      try { payload = JSON.parse(data || "{}"); } catch (_) {}
      if (payload.cmd === "compact-toggle") toggleCompactMode();
      else if (payload.cmd === "split-toggle") toggleSplitView();
      else if (payload.cmd === "focus-start") startFocus(payload.arg || 25);
      else if (payload.cmd === "focus-stop") stopFocus();
      else if (payload.cmd === "ai-toggle") toggleAISidebar();
      else if (payload.cmd === "workspace") switchWorkspace(payload.arg || "personal");
      else if (payload.cmd === "dusk-dawn-sync") syncDuskDawnTheme();
    };

    Services.obs.addObserver(aiPrefObs, "lumen-ai-pref-changed");
    Services.obs.addObserver(cmdObs, "lumen-command");

    window.addEventListener("unload", () => {
      if (focusTimer) clearInterval(focusTimer);
      if (duskTimer) clearInterval(duskTimer);
      try { Services.obs.removeObserver(aiPrefObs, "lumen-ai-pref-changed"); } catch (_) {}
      try { Services.obs.removeObserver(cmdObs, "lumen-command"); } catch (_) {}
    }, { once: true });

    async function getPageContext() {
      const browser = gBrowser?.selectedBrowser;
      const uri = gBrowser?.currentURI;
      if (!browser || !uri || (!uri.schemeIs("http") && !uri.schemeIs("https"))) {
        return null;
      }
      try {
        const actor = browser.browsingContext?.currentWindowGlobal?.getActor("LumenPageContext");
        if (actor) {
          return await actor.sendQuery("LumenAI:GetPageContext");
        }
      } catch (err) {
        console.error("LumenPageContext failed:", err);
      }
      return null;
    }

    window.LumenFeatures = {
      toggleAISidebar,
      switchWorkspace,
      toggleCompactMode,
      toggleSplitView,
      startFocus,
      stopFocus,
      getPageContext,
    };
  }

  window.addEventListener("DOMContentLoaded", initLumenFeatures, { once: true });
})();
