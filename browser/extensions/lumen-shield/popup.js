(() => {
  const siteHostEl = document.getElementById("siteHost");
  const toggleBtn = document.getElementById("toggleBtn");
  const tabBlockedEl = document.getElementById("tabBlocked");
  const totalBlockedEl = document.getElementById("totalBlocked");
  const statusNoteEl = document.getElementById("statusNote");
  const shieldMascotEl = document.getElementById("shieldMascot");

  let activeHost = "";
  let activeTabId = -1;

  function renderToggle(enabled) {
    toggleBtn.textContent = enabled ? "ON" : "OFF";
    toggleBtn.classList.toggle("is-off", !enabled);
    toggleBtn.setAttribute("aria-pressed", String(enabled));
    if (shieldMascotEl) shieldMascotEl.classList.toggle("is-off", !enabled);
    statusNoteEl.textContent = enabled
      ? "Trackers and ads are blocked on this site."
      : "Shields are paused for this site.";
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
        totalBlockedEl.textContent = String(res.totalBlocked || 0);
        renderToggle(Boolean(res.enabled));
      });
  });

  toggleBtn.addEventListener("click", () => {
    if (!activeHost) return;
    browser.runtime
      .sendMessage({ type: "toggle-site", host: activeHost })
      .then((res) => {
        if (res && res.ok) {
          renderToggle(Boolean(res.enabled));
        }
      });
  });
})();
