(() => {
  const siteHostEl = document.getElementById("siteHost");
  const siteStateEl = document.getElementById("siteState");
  const masterToggle = document.getElementById("masterToggle");
  const shieldMascotEl = document.getElementById("shieldMascot");
  const tabBlockedEl = document.getElementById("tabBlocked");
  const advancedBox = document.getElementById("advancedBox");
  const trackersSelect = document.getElementById("trackersSelect");
  const httpsToggle = document.getElementById("httpsToggle");
  const scriptsToggle = document.getElementById("scriptsToggle");
  const fpToggle = document.getElementById("fpToggle");
  const forgetToggle = document.getElementById("forgetToggle");
  const openSettingsBtn = document.getElementById("openSettingsBtn");
  const openNewTabBtn = document.getElementById("openNewTabBtn");

  let activeHost = "";
  let activeTabId = -1;

  function renderConfig(cfg) {
    const enabled = Boolean(cfg.enabled);
    masterToggle.checked = enabled;
    siteStateEl.innerHTML = enabled
      ? "Shields <strong>up</strong> for this site"
      : "Shields <strong>down</strong> for this site";
    if (shieldMascotEl) shieldMascotEl.classList.toggle("is-off", !enabled);
    if (advancedBox) advancedBox.classList.toggle("is-disabled", !enabled);

    trackersSelect.value = cfg.trackersLevel || "strict";
    httpsToggle.checked = Boolean(cfg.httpsUpgrade);
    scriptsToggle.checked = Boolean(cfg.blockScripts);
    fpToggle.checked = Boolean(cfg.blockFingerprinting);
    forgetToggle.checked = Boolean(cfg.forgetOnClose);
  }

  function patchConfig(patch) {
    if (!activeHost) return;
    browser.runtime
      .sendMessage({ type: "update-site-config", host: activeHost, patch })
      .then((res) => {
        if (res && res.ok) renderConfig(res.config);
      });
  }

  browser.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
    const tab = tabs[0];
    if (!tab) return;
    activeTabId = tab.id;
    try {
      activeHost = new URL(tab.url).hostname.replace(/^www\./, "");
    } catch (_) {
      activeHost = "";
    }
    siteHostEl.textContent = activeHost || "Internal page";

    browser.runtime
      .sendMessage({ type: "get-state", host: activeHost, tabId: activeTabId })
      .then((res) => {
        if (!res) return;
        tabBlockedEl.textContent = String(res.tabBlocked || 0);
        if (res.config) renderConfig(res.config);
      });
  });

  masterToggle.addEventListener("change", () => patchConfig({ enabled: masterToggle.checked }));
  trackersSelect.addEventListener("change", () =>
    patchConfig({ trackersLevel: trackersSelect.value })
  );
  httpsToggle.addEventListener("change", () => patchConfig({ httpsUpgrade: httpsToggle.checked }));
  scriptsToggle.addEventListener("change", () => patchConfig({ blockScripts: scriptsToggle.checked }));
  fpToggle.addEventListener("change", () => patchConfig({ blockFingerprinting: fpToggle.checked }));
  forgetToggle.addEventListener("change", () => patchConfig({ forgetOnClose: forgetToggle.checked }));

  if (openSettingsBtn) {
    openSettingsBtn.addEventListener("click", () => {
      browser.tabs.create({ url: browser.runtime.getURL("settings/index.html") });
      window.close();
    });
  }

  if (openNewTabBtn) {
    openNewTabBtn.addEventListener("click", () => {
      browser.tabs.create({ url: browser.runtime.getURL("newtab/index.html") });
      window.close();
    });
  }
})();
