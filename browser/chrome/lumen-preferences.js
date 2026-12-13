/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

(() => {
  const DEFAULT_URLS = {
    ollama: "http://localhost:11434",
    gemini: "https://generativelanguage.googleapis.com",
    openrouter: "https://openrouter.ai/api/v1",
    openai: "https://api.openai.com/v1",
  };

  const BACKUP_STRING_PREFS = [
    "lumen.ui.storage",
    "lumen.shield.blockScriptsHosts",
    "lumen.shield.forgetHosts",
    "lumen.focus.blockedSites",
    "lumen.workspace.active",
    "lumen.ai.provider",
    "lumen.ai.baseUrl",
    "lumen.ai.model",
  ];

  const BACKUP_BOOL_PREFS = [
    "lumen.shield.adblock.enabled",
    "lumen.theme.autoDuskDawn",
    "lumen.updates.checkEnabled",
    "lumen.compactMode",
    "lumen.ai.enabled",
    "lumen.ai.pageContext",
    "lumen.ai.showMascot",
  ];

  async function fetchLiveModels(provider, baseUrl, apiKey) {
    const cleanBase = (baseUrl || DEFAULT_URLS[provider] || "").trim().replace(/\/+$/, "");
    if (provider === "ollama") {
      const res = await fetch(`${cleanBase}/api/tags`, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return (data.models || []).map((m) => m.name).filter(Boolean);
    }
    if (provider === "gemini") {
      if (!apiKey) throw new Error("Enter a Gemini API key first.");
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return (data.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
        .map((m) => String(m.name || "").replace(/^models\//, ""))
        .filter(Boolean);
    }
    if (provider === "openrouter") {
      const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
      const res = await fetch("https://openrouter.ai/api/v1/models", {
        headers,
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return (data.data || []).slice(0, 150).map((m) => m.id).filter(Boolean);
    }
    const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    const res = await fetch(`${cleanBase}/models`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return (data.data || []).map((m) => m.id).filter(Boolean);
  }

  window.gLumenAIPane = {
    _inited: false,
    init() {
      if (this._inited) return;
      this._inited = true;

      const enabledEl = document.getElementById("lumenAiEnabled");
      const bodyEl = document.getElementById("lumenAiConfigBody");
      const providerEl = document.getElementById("lumenAiProvider");
      const baseUrlRow = document.getElementById("lumenAiBaseUrlRow");
      const baseUrlEl = document.getElementById("lumenAiBaseUrl");
      const apiKeyRow = document.getElementById("lumenAiApiKeyRow");
      const apiKeyEl = document.getElementById("lumenAiApiKey");
      const fetchBtn = document.getElementById("lumenAiFetchModels");
      const modelSelect = document.getElementById("lumenAiModelSelect");
      const modelCustomEl = document.getElementById("lumenAiModelCustom");
      const modelStatusEl = document.getElementById("lumenAiModelStatus");
      const pageCtxEl = document.getElementById("lumenAiPageContext");
      const mascotEl = document.getElementById("lumenAiShowMascot");

      const focusSitesEl = document.getElementById("lumenFocusSites");
      const duskDawnEl = document.getElementById("lumenAutoDuskDawn");
      const updatesEl = document.getElementById("lumenUpdatesEnabled");
      const checkUpdatesBtn = document.getElementById("lumenCheckUpdatesNow");
      const updateStatusEl = document.getElementById("lumenUpdateStatus");
      const exportBtn = document.getElementById("lumenExportBackup");
      const importBtn = document.getElementById("lumenImportBackup");
      const importInput = document.getElementById("lumenImportFile");
      const backupStatusEl = document.getElementById("lumenBackupStatus");

      const notifyAI = () => {
        Services.obs.notifyObservers(null, "lumen-ai-pref-changed");
      };

      const syncProviderRows = () => {
        const p = providerEl.value;
        baseUrlRow.hidden = p === "gemini" || p === "openrouter";
        apiKeyRow.hidden = p === "ollama";
        if (!baseUrlEl.value.trim() || Object.values(DEFAULT_URLS).includes(baseUrlEl.value.trim())) {
          baseUrlEl.value = DEFAULT_URLS[p] || "";
        }
      };

      const loadValues = () => {
        const aiOn = Services.prefs.getBoolPref("lumen.ai.enabled", false);
        enabledEl.checked = aiOn;
        bodyEl.hidden = !aiOn;

        providerEl.value = Services.prefs.getStringPref("lumen.ai.provider", "ollama");
        baseUrlEl.value = Services.prefs.getStringPref("lumen.ai.baseUrl", "http://localhost:11434");
        apiKeyEl.value = Services.prefs.getStringPref("lumen.ai.apiKey", "");
        modelCustomEl.value = Services.prefs.getStringPref("lumen.ai.model", "");
        pageCtxEl.checked = Services.prefs.getBoolPref("lumen.ai.pageContext", true);
        mascotEl.checked = Services.prefs.getBoolPref("lumen.ai.showMascot", true);
        syncProviderRows();

        focusSitesEl.value = Services.prefs.getStringPref("lumen.focus.blockedSites", "");
        duskDawnEl.checked = Services.prefs.getBoolPref("lumen.theme.autoDuskDawn", false);
        updatesEl.checked = Services.prefs.getBoolPref("lumen.updates.checkEnabled", true);
      };

      enabledEl.addEventListener("change", () => {
        Services.prefs.setBoolPref("lumen.ai.enabled", enabledEl.checked);
        bodyEl.hidden = !enabledEl.checked;
        notifyAI();
      });

      providerEl.addEventListener("change", () => {
        Services.prefs.setStringPref("lumen.ai.provider", providerEl.value);
        baseUrlEl.value = DEFAULT_URLS[providerEl.value] || "";
        Services.prefs.setStringPref("lumen.ai.baseUrl", baseUrlEl.value);
        syncProviderRows();
        notifyAI();
      });

      baseUrlEl.addEventListener("change", () => {
        Services.prefs.setStringPref("lumen.ai.baseUrl", baseUrlEl.value.trim());
        notifyAI();
      });

      apiKeyEl.addEventListener("change", () => {
        Services.prefs.setStringPref("lumen.ai.apiKey", apiKeyEl.value.trim());
        notifyAI();
      });

      modelCustomEl.addEventListener("change", () => {
        Services.prefs.setStringPref("lumen.ai.model", modelCustomEl.value.trim());
        notifyAI();
      });

      modelSelect.addEventListener("change", () => {
        if (modelSelect.value) {
          modelCustomEl.value = modelSelect.value;
          Services.prefs.setStringPref("lumen.ai.model", modelSelect.value);
          notifyAI();
        }
      });

      fetchBtn.addEventListener("click", async () => {
        modelStatusEl.textContent = "Fetching live models...";
        try {
          const models = await fetchLiveModels(providerEl.value, baseUrlEl.value, apiKeyEl.value.trim());
          modelSelect.innerHTML = "";
          if (!models.length) {
            modelSelect.innerHTML = `<option value="">No models returned</option>`;
            modelStatusEl.textContent = "No models returned by provider.";
            return;
          }
          models.forEach((id) => {
            const opt = document.createElement("option");
            opt.value = id;
            opt.textContent = id;
            modelSelect.appendChild(opt);
          });
          const cur = modelCustomEl.value.trim();
          if (cur && models.includes(cur)) {
            modelSelect.value = cur;
          } else {
            modelSelect.value = models[0];
            modelCustomEl.value = models[0];
            Services.prefs.setStringPref("lumen.ai.model", models[0]);
            notifyAI();
          }
          modelStatusEl.textContent = `Loaded ${models.length} live models.`;
        } catch (err) {
          modelStatusEl.textContent = `Failed: ${err.message || err}`;
        }
      });

      pageCtxEl.addEventListener("change", () => {
        Services.prefs.setBoolPref("lumen.ai.pageContext", pageCtxEl.checked);
        notifyAI();
      });

      mascotEl.addEventListener("change", () => {
        Services.prefs.setBoolPref("lumen.ai.showMascot", mascotEl.checked);
        notifyAI();
      });

      focusSitesEl.addEventListener("change", () => {
        Services.prefs.setStringPref("lumen.focus.blockedSites", focusSitesEl.value.trim());
      });

      duskDawnEl.addEventListener("change", () => {
        Services.prefs.setBoolPref("lumen.theme.autoDuskDawn", duskDawnEl.checked);
        Services.obs.notifyObservers(null, "lumen-command", JSON.stringify({ cmd: "dusk-dawn-sync" }));
      });

      updatesEl.addEventListener("change", () => {
        Services.prefs.setBoolPref("lumen.updates.checkEnabled", updatesEl.checked);
      });

      checkUpdatesBtn.addEventListener("click", async () => {
        updateStatusEl.textContent = "Checking GitHub Releases...";
        try {
          const res = await fetch("https://api.github.com/repos/thecapibara/lumen-browser/releases?per_page=3", {
            signal: AbortSignal.timeout(6000),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const releases = await res.json();
          const latest = Array.isArray(releases) ? releases[0] : null;
          const current = Services.prefs.getStringPref("lumen.app.version", "0.5.0-beta");
          if (latest?.tag_name) {
            const clean = latest.tag_name.replace(/^v/, "");
            updateStatusEl.textContent =
              clean === current
                ? `Up to date (${current}).`
                : `Latest release: ${latest.tag_name} (current: ${current}).`;
          } else {
            updateStatusEl.textContent = "No releases found.";
          }
        } catch (err) {
          updateStatusEl.textContent = `Check failed: ${err.message || err}`;
        }
      });

      exportBtn.addEventListener("click", () => {
        const payload = { version: 1, exportedAt: new Date().toISOString(), prefs: {} };
        BACKUP_STRING_PREFS.forEach((p) => {
          payload.prefs[p] = Services.prefs.getStringPref(p, "");
        });
        BACKUP_BOOL_PREFS.forEach((p) => {
          payload.prefs[p] = Services.prefs.getBoolPref(p, false);
        });
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `lumen-settings-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        backupStatusEl.textContent = "Exported Lumen settings backup (API keys excluded).";
      });

      importBtn.addEventListener("click", () => importInput.click());
      importInput.addEventListener("change", async () => {
        const file = importInput.files?.[0];
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          const prefs = parsed?.prefs || {};
          BACKUP_STRING_PREFS.forEach((p) => {
            if (typeof prefs[p] === "string") Services.prefs.setStringPref(p, prefs[p]);
          });
          BACKUP_BOOL_PREFS.forEach((p) => {
            if (typeof prefs[p] === "boolean") Services.prefs.setBoolPref(p, prefs[p]);
          });
          loadValues();
          notifyAI();
          backupStatusEl.textContent = "Settings imported cleanly.";
        } catch (_) {
          backupStatusEl.textContent = "Invalid backup JSON file.";
        } finally {
          importInput.value = "";
        }
      });

      loadValues();
    },
  };

  window.addEventListener("DOMContentLoaded", () => {
    if (typeof window.register_module === "function") {
      window.register_module("paneLumenAI", window.gLumenAIPane);
    }
  }, { once: true });
})();
