(() => {
  const parentWin = window.parent && window.parent !== window ? window.parent : null;
  const Services = parentWin?.Services || null;
  const CU = window.ChromeUtils || parentWin?.ChromeUtils || null;
  const LumenAI = CU
    ? CU.importESModule("chrome://browser/content/lumen/chrome/LumenAI.sys.mjs").LumenAI
    : null;

  const messagesEl = document.getElementById("aiMessages");
  const welcomeEl = document.getElementById("aiWelcome");
  const mascotWrap = document.getElementById("aiMascotWrap");
  const welcomeMascot = document.getElementById("aiWelcomeMascot");
  const statusBar = document.getElementById("aiStatusBar");
  const statusMascotWrap = document.getElementById("aiStatusMascotWrap");
  const statusMascot = document.getElementById("aiStatusMascot");
  const statusText = document.getElementById("aiStatusText");
  const setupBanner = document.getElementById("aiSetupBanner");
  const setupText = document.getElementById("aiSetupText");
  const openPrefsBtn = document.getElementById("aiOpenPrefsBtn");
  const pageChip = document.getElementById("aiPageChip");
  const pageTitleEl = document.getElementById("aiPageTitle");
  const pageHostEl = document.getElementById("aiPageHost");
  const detachPageBtn = document.getElementById("aiDetachPageBtn");
  const formEl = document.getElementById("aiForm");
  const inputEl = document.getElementById("aiInput");
  const modelSelect = document.getElementById("aiModelSelect");
  const refreshModelsBtn = document.getElementById("aiRefreshModelsBtn");
  const sendBtn = document.getElementById("aiSendBtn");
  const clearBtn = document.getElementById("aiClearBtn");
  const settingsBtn = document.getElementById("aiSettingsBtn");
  const closeBtn = document.getElementById("aiCloseBtn");

  let history = [];
  let pageContextDetached = false;
  let activeAbort = null;

  function getPrefStr(name, fallback = "") {
    try {
      return Services ? Services.prefs.getStringPref(name, fallback) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function getPrefBool(name, fallback = false) {
    try {
      return Services ? Services.prefs.getBoolPref(name, fallback) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function setPrefStr(name, value) {
    try {
      if (Services) Services.prefs.setStringPref(name, String(value));
    } catch (_) {}
  }

  function getConfig() {
    let customBase = getPrefStr("lumen.ai.baseUrl", "http://localhost:11434").trim().replace(/\/+$/, "");
    const provider = getPrefStr("lumen.ai.provider", "ollama");
    if (!customBase) {
      if (provider === "ollama") customBase = "http://localhost:11434";
      else if (provider === "openrouter") customBase = "https://openrouter.ai/api/v1";
      else if (provider === "openai") customBase = "https://api.openai.com/v1";
    }
    return {
      enabled: getPrefBool("lumen.ai.enabled", false),
      provider,
      baseUrl: customBase,
      apiKey: getPrefStr("lumen.ai.apiKey", "").trim(),
      model: getPrefStr("lumen.ai.model", "").trim(),
      usePageContext: getPrefBool("lumen.ai.pageContext", true),
      showMascot: getPrefBool("lumen.ai.showMascot", true),
    };
  }

  function shouldShowMascot() {
    const cfg = getConfig();
    if (!cfg.showMascot) return false;
    try {
      const raw = getPrefStr("lumen.ui.storage", "{}");
      const store = JSON.parse(raw || "{}");
      const nt = JSON.parse(store["lumen.newtab.prefs.v1"] || "null");
      if (nt && nt.showMascot === false) return false;
    } catch (_) {}
    return true;
  }

  function syncMascotVisibility() {
    const visible = shouldShowMascot();
    if (mascotWrap) mascotWrap.hidden = !visible;
    if (statusMascotWrap) statusMascotWrap.hidden = !visible;
  }

  function setStatus(visible, emotion, text) {
    if (!statusBar) return;
    statusBar.hidden = !visible;
    if (statusText && text) statusText.textContent = text;
    if (visible && statusMascot && typeof statusMascot.setEmotion === "function") {
      statusMascot.setEmotion(emotion);
    }
  }

  function syncPageChip() {
    const cfg = getConfig();
    const gBrowser = parentWin?.gBrowser;
    if (!cfg.usePageContext || pageContextDetached || !gBrowser?.currentURI) {
      pageChip.hidden = true;
      return;
    }
    const uri = gBrowser.currentURI;
    if (!uri.schemeIs("http") && !uri.schemeIs("https")) {
      pageChip.hidden = true;
      return;
    }
    pageTitleEl.textContent = gBrowser.selectedTab?.label || uri.host || "Current page";
    pageHostEl.textContent = uri.host || "";
    pageChip.hidden = false;
  }

  async function extractPageContext() {
    const cfg = getConfig();
    if (!cfg.usePageContext || pageContextDetached) return null;
    const browser = parentWin?.gBrowser?.selectedBrowser;
    const uri = parentWin?.gBrowser?.currentURI;
    if (!browser || !uri || (!uri.schemeIs("http") && !uri.schemeIs("https"))) return null;
    try {
      const actor = browser.browsingContext?.currentWindowGlobal?.getActor("LumenPageContext");
      if (!actor) return null;
      return await actor.sendQuery("LumenAI:GetPageContext");
    } catch (_) {
      return null;
    }
  }

  async function fetchLiveModels(cfg) {
    if (LumenAI) {
      return LumenAI.fetchModels(cfg.provider, cfg.baseUrl, cfg.apiKey);
    }
    return [];
  }

  async function refreshModels() {
    const cfg = getConfig();
    modelSelect.innerHTML = `<option value="">Loading models...</option>`;
    try {
      const models = await fetchLiveModels(cfg);
      if (!models.length && cfg.model) models.push(cfg.model);
      modelSelect.innerHTML = "";
      if (!models.length) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = cfg.provider === "ollama" ? "No Ollama models found" : "Add API key in Settings";
        modelSelect.appendChild(opt);
        setupBanner.hidden = false;
        setupText.textContent =
          cfg.provider === "ollama"
            ? "Start Ollama locally or choose Gemini / OpenRouter in Settings."
            : "Add your API key in Lumen AI Settings to load available models.";
        return;
      }
      setupBanner.hidden = true;
      models.forEach((id) => {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = id;
        modelSelect.appendChild(opt);
      });
      if (cfg.model && models.includes(cfg.model)) {
        modelSelect.value = cfg.model;
      } else {
        modelSelect.value = models[0];
        setPrefStr("lumen.ai.model", models[0]);
      }
    } catch (err) {
      modelSelect.innerHTML = "";
      if (cfg.model) {
        const opt = document.createElement("option");
        opt.value = cfg.model;
        opt.textContent = cfg.model;
        modelSelect.appendChild(opt);
      } else {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = "Provider unavailable";
        modelSelect.appendChild(opt);
        setupBanner.hidden = false;
        setupText.textContent = err.message || "Could not reach AI provider.";
      }
    }
  }

  function appendMessage(role, text) {
    if (welcomeEl) welcomeEl.hidden = true;
    const div = document.createElement("div");
    div.className = `ai-msg ${role}`;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  async function streamChat(cfg, model, fullMessages, onChunk, signal) {
    if (!LumenAI) throw new Error("LumenAI module unavailable");
    return LumenAI.streamChat(cfg, model, fullMessages, onChunk, signal);
  }

  async function sendPrompt(promptText) {
    const prompt = promptText.trim();
    if (!prompt) return;
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }

    const cfg = getConfig();
    const model = modelSelect.value || cfg.model;
    if (!model) {
      appendMessage("error", "Please select a model or configure your AI provider in Settings.");
      return;
    }

    appendMessage("user", prompt);
    setStatus(true, "reading", "Reading page context...");
    const pageCtx = await extractPageContext();

    const systemParts = [
      "You are Firefly, the helpful, concise AI assistant inside Lumen Browser.",
    ];
    if (pageCtx && (pageCtx.text || pageCtx.selection)) {
      systemParts.push(
        `Current page: ${pageCtx.title} (${pageCtx.url})` +
          (pageCtx.selection ? `\nSelected text:\n${pageCtx.selection}` : "") +
          (pageCtx.text ? `\nPage text excerpt:\n${pageCtx.text}` : "")
      );
    }

    history.push({ role: "user", content: prompt });
    const fullMessages = [{ role: "system", content: systemParts.join("\n\n") }, ...history];

    setStatus(true, "thinking", "Thinking...");
    const assistantBubble = appendMessage("assistant", "");
    let reply = "";
    let writingStarted = false;
    activeAbort = new AbortController();
    sendBtn.textContent = "■";
    sendBtn.title = "Stop";

    try {
      await streamChat(
        cfg,
        model,
        fullMessages,
        (chunk) => {
          if (!writingStarted) {
            writingStarted = true;
            setStatus(true, "writing", "Writing...");
          }
          reply += chunk;
          assistantBubble.textContent = reply;
          messagesEl.scrollTop = messagesEl.scrollHeight;
        },
        activeAbort.signal
      );
      if (reply) history.push({ role: "assistant", content: reply });
      setStatus(true, "happy", "Done");
      setTimeout(() => setStatus(false), 1600);
    } catch (err) {
      if (err.name === "AbortError") {
        setStatus(false);
      } else {
        assistantBubble.className = "ai-msg error";
        assistantBubble.textContent = `Error: ${err.message || err}`;
        setStatus(true, "sad", "Request failed");
        setTimeout(() => setStatus(false), 2500);
      }
    } finally {
      activeAbort = null;
      sendBtn.textContent = "↑";
      sendBtn.title = "Send";
    }
  }

  formEl?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (activeAbort) {
      activeAbort.abort();
      return;
    }
    const val = inputEl.value;
    inputEl.value = "";
    sendPrompt(val);
  });

  inputEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      formEl.requestSubmit();
    }
  });

  document.querySelectorAll(".ai-quick-btn").forEach((btn) => {
    btn.addEventListener("click", () => sendPrompt(btn.dataset.prompt || ""));
  });

  modelSelect?.addEventListener("change", () => {
    if (modelSelect.value) setPrefStr("lumen.ai.model", modelSelect.value);
  });

  refreshModelsBtn?.addEventListener("click", refreshModels);

  detachPageBtn?.addEventListener("click", () => {
    pageContextDetached = true;
    syncPageChip();
  });

  clearBtn?.addEventListener("click", () => {
    if (activeAbort) activeAbort.abort();
    history = [];
    pageContextDetached = false;
    messagesEl.innerHTML = "";
    if (welcomeEl) {
      welcomeEl.hidden = false;
      messagesEl.appendChild(welcomeEl);
    }
    syncPageChip();
    setStatus(false);
  });

  const openAIPrefs = () => {
    parentWin?.openTrustedLinkIn("about:preferences#lumenAI", "tab");
  };
  settingsBtn?.addEventListener("click", openAIPrefs);
  openPrefsBtn?.addEventListener("click", openAIPrefs);

  closeBtn?.addEventListener("click", () => {
    parentWin?.LumenFeatures?.toggleAISidebar(false);
  });

  window.LumenAISidebar = {
    onTabChanged() {
      pageContextDetached = false;
      syncPageChip();
    },
    onPrefsChanged() {
      syncMascotVisibility();
      syncPageChip();
      refreshModels();
    },
  };

  syncMascotVisibility();
  syncPageChip();
  refreshModels();
})();
