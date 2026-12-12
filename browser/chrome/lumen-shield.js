/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

(() => {
  try {
    ChromeUtils.registerWindowActor("LumenBridge", {
      parent: {
        esModuleURI: "resource:///actors/LumenBridgeParent.sys.mjs",
      },
      child: {
        esModuleURI: "resource:///actors/LumenBridgeChild.sys.mjs",
        events: {
          DOMDocElementInserted: {},
        },
      },
      matches: [
        "about:newtab*",
        "about:home*",
        "chrome://browser/content/lumen/*",
      ],
    });
  } catch (_) {
    // Already registered in this parent process.
  }

  const lazy = {};
  ChromeUtils.defineESModuleGetters(lazy, {
    ContentBlockingAllowList:
      "moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs",
  });

  function getBlockedCount(browser) {
    if (!browser || typeof browser.getContentBlockingLog !== "function") {
      return 0;
    }
    try {
      const raw = browser.getContentBlockingLog();
      if (!raw) return 0;
      const log = JSON.parse(raw);
      let count = 0;
      for (const entries of Object.values(log)) {
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          if (Array.isArray(entry) && entry[1] === true) {
            count += entry[2] || 1;
          }
        }
      }
      return count;
    } catch (_) {
      return 0;
    }
  }

  function getSiteLabel(uri) {
    if (!uri) return "Lumen Browser";
    if (uri.schemeIs("http") || uri.schemeIs("https")) {
      return uri.host || uri.spec;
    }
    return "Lumen Browser";
  }

  function updateShieldChrome() {
    const btn = document.getElementById("lumen-shield-button");
    const badge = document.getElementById("lumen-shield-badge");
    if (!btn || !window.gBrowser?.selectedBrowser) return;

    const browser = gBrowser.selectedBrowser;
    let shieldsDown = false;
    try {
      if (lazy.ContentBlockingAllowList.canHandle(browser)) {
        shieldsDown = lazy.ContentBlockingAllowList.includes(browser);
      }
    } catch (_) {}

    if (shieldsDown) {
      btn.setAttribute("shields-down", "true");
    } else {
      btn.removeAttribute("shields-down");
    }

    const count = getBlockedCount(browser);
    if (badge) {
      if (count > 0 && !shieldsDown) {
        badge.textContent = count > 99 ? "99+" : String(count);
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    }
  }

  function syncShieldPanel() {
    const browser = window.gBrowser?.selectedBrowser;
    const uri = gBrowser?.currentURI;
    const hostEl = document.getElementById("lumen-sp-host");
    const stateEl = document.getElementById("lumen-sp-state");
    const masterToggle = document.getElementById("lumen-sp-master");
    const blockedEl = document.getElementById("lumen-sp-blocked");
    const trackersSelect = document.getElementById("lumen-sp-trackers");
    const httpsToggle = document.getElementById("lumen-sp-https");
    const fpToggle = document.getElementById("lumen-sp-fp");

    if (hostEl) hostEl.textContent = getSiteLabel(uri);

    let canHandle = false;
    let shieldsDown = false;
    try {
      canHandle = Boolean(browser && lazy.ContentBlockingAllowList.canHandle(browser));
      if (canHandle) {
        shieldsDown = lazy.ContentBlockingAllowList.includes(browser);
      }
    } catch (_) {}

    if (masterToggle) {
      masterToggle.disabled = !canHandle;
      masterToggle.checked = !shieldsDown;
    }

    if (stateEl) {
      stateEl.textContent = !canHandle
        ? "Built-in protection active"
        : shieldsDown
          ? "Shields down for this site"
          : "Shields up for this site";
    }

    if (blockedEl) {
      blockedEl.textContent = String(getBlockedCount(browser));
    }

    if (trackersSelect) {
      const cat = Services.prefs.getStringPref("browser.contentblocking.category", "strict");
      trackersSelect.value = ["strict", "standard", "custom"].includes(cat) ? cat : "strict";
    }

    if (httpsToggle) {
      httpsToggle.checked = Services.prefs.getBoolPref("dom.security.https_only_mode", true);
    }

    if (fpToggle) {
      fpToggle.checked = Services.prefs.getBoolPref("privacy.fingerprintingProtection", false);
    }
  }

  function initLumenShield() {
    const btn = document.getElementById("lumen-shield-button");
    const panel = document.getElementById("lumen-shield-panel");
    if (!btn || !panel) return;

    btn.addEventListener("click", (event) => {
      if (event.button !== 0) return;
      syncShieldPanel();
      panel.openPopup(btn, "bottomright topright", 0, 6, false, false);
    });

    const masterToggle = document.getElementById("lumen-sp-master");
    if (masterToggle) {
      masterToggle.addEventListener("change", () => {
        const browser = gBrowser?.selectedBrowser;
        if (!browser || !lazy.ContentBlockingAllowList.canHandle(browser)) return;
        if (masterToggle.checked) {
          lazy.ContentBlockingAllowList.remove(browser);
        } else {
          lazy.ContentBlockingAllowList.add(browser);
        }
        updateShieldChrome();
        syncShieldPanel();
        gBrowser.reload();
      });
    }

    const advToggle = document.getElementById("lumen-sp-adv-toggle");
    const advList = document.getElementById("lumen-sp-adv-list");
    if (advToggle && advList) {
      advToggle.addEventListener("click", () => {
        const nextHidden = !advList.hidden;
        advList.hidden = nextHidden;
        advToggle.setAttribute("aria-expanded", String(!nextHidden));
      });
    }

    const trackersSelect = document.getElementById("lumen-sp-trackers");
    if (trackersSelect) {
      trackersSelect.addEventListener("change", () => {
        Services.prefs.setStringPref("browser.contentblocking.category", trackersSelect.value);
      });
    }

    const httpsToggle = document.getElementById("lumen-sp-https");
    if (httpsToggle) {
      httpsToggle.addEventListener("change", () => {
        Services.prefs.setBoolPref("dom.security.https_only_mode", httpsToggle.checked);
      });
    }

    const fpToggle = document.getElementById("lumen-sp-fp");
    if (fpToggle) {
      fpToggle.addEventListener("change", () => {
        Services.prefs.setBoolPref("privacy.fingerprintingProtection", fpToggle.checked);
      });
    }

    const newTabBtn = document.getElementById("lumen-sp-newtab");
    if (newTabBtn) {
      newTabBtn.addEventListener("click", () => {
        panel.hidePopup();
        openTrustedLinkIn("about:newtab", "tab");
      });
    }

    const settingsBtn = document.getElementById("lumen-sp-settings");
    if (settingsBtn) {
      settingsBtn.addEventListener("click", () => {
        panel.hidePopup();
        openTrustedLinkIn("chrome://browser/content/lumen/settings/index.html", "tab");
      });
    }

    if (window.gBrowser?.tabContainer) {
      gBrowser.tabContainer.addEventListener("TabSelect", updateShieldChrome);
      gBrowser.addProgressListener({
        onLocationChange: () => updateShieldChrome(),
        onSecurityChange: () => updateShieldChrome(),
        onStateChange: () => updateShieldChrome(),
      });
    }

    updateShieldChrome();
  }

  window.addEventListener("DOMContentLoaded", initLumenShield, { once: true });
})();
