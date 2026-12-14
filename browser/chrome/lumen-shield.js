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
    LumenAdblocker:
      "chrome://browser/content/lumen/chrome/LumenAdblocker.sys.mjs",
  });

  function getBlockedCount(browser) {
    let count = 0;
    if (browser?.browserId) {
      try {
        count += lazy.LumenAdblocker.getCount(browser.browserId);
      } catch (_) {}
    }
    if (!browser || typeof browser.getContentBlockingLog !== "function") {
      return count;
    }
    try {
      const raw = browser.getContentBlockingLog();
      if (!raw) return count;
      const log = JSON.parse(raw);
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
      return count;
    }
  }

  const SCRIPTS_PREF = "lumen.shield.blockScriptsHosts";
  const FORGET_PREF = "lumen.shield.forgetHosts";

  function normalizeHost(host) {
    return (host || "").trim().replace(/^www\./, "").toLowerCase();
  }

  function getHostForURI(uri) {
    if (!uri) return "";
    if (uri.schemeIs("http") || uri.schemeIs("https")) {
      return normalizeHost(uri.host);
    }
    return "";
  }

  function getHostSet(prefName) {
    try {
      const arr = JSON.parse(Services.prefs.getStringPref(prefName, "[]"));
      return new Set(Array.isArray(arr) ? arr.map(normalizeHost).filter(Boolean) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveHostSet(prefName, set) {
    Services.prefs.setStringPref(prefName, JSON.stringify(Array.from(set)));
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
    const host = getHostForURI(uri);
    const hostEl = document.getElementById("lumen-sp-host");
    const stateEl = document.getElementById("lumen-sp-state");
    const masterToggle = document.getElementById("lumen-sp-master");
    const blockedEl = document.getElementById("lumen-sp-blocked");
    const trackersCountEl = document.getElementById("lumen-sp-trackers-count");
    const trackersSelect = document.getElementById("lumen-sp-trackers");
    const httpsToggle = document.getElementById("lumen-sp-https");
    const scriptsToggle = document.getElementById("lumen-sp-scripts");
    const fpToggle = document.getElementById("lumen-sp-fp");
    const cookiesSelect = document.getElementById("lumen-sp-cookies");
    const forgetToggle = document.getElementById("lumen-sp-forget");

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

    const totalCount = getBlockedCount(browser);
    if (blockedEl) blockedEl.textContent = String(totalCount);
    if (trackersCountEl) trackersCountEl.textContent = String(totalCount);

    if (trackersSelect) {
      const tpOn = Services.prefs.getBoolPref("privacy.trackingprotection.enabled", true);
      const abOn = Services.prefs.getBoolPref("lumen.shield.adblock.enabled", true);
      const cat = Services.prefs.getStringPref("browser.contentblocking.category", "strict");
      if (!tpOn && !abOn) {
        trackersSelect.value = "off";
      } else if (cat === "standard") {
        trackersSelect.value = "standard";
      } else {
        trackersSelect.value = "strict";
      }
    }

    if (httpsToggle) {
      httpsToggle.checked = Services.prefs.getBoolPref("dom.security.https_only_mode", true);
    }

    if (scriptsToggle) {
      scriptsToggle.disabled = !host;
      scriptsToggle.checked = Boolean(host && getHostSet(SCRIPTS_PREF).has(host));
    }

    if (fpToggle) {
      fpToggle.checked = Services.prefs.getBoolPref("privacy.fingerprintingProtection", false);
    }

    if (cookiesSelect) {
      const behavior = Services.prefs.getIntPref("network.cookie.cookieBehavior", 5);
      cookiesSelect.value = ["0", "1", "2", "5"].includes(String(behavior)) ? String(behavior) : "5";
    }

    if (forgetToggle) {
      forgetToggle.disabled = !host;
      forgetToggle.checked = Boolean(host && getHostSet(FORGET_PREF).has(host));
    }
  }

  function initLumenShield() {
    try {
      lazy.LumenAdblocker.init();
    } catch (_) {}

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
        const host = getHostForURI(gBrowser?.currentURI);
        if (masterToggle.checked) {
          lazy.ContentBlockingAllowList.remove(browser);
          lazy.LumenAdblocker.setSiteDisabled(host, false);
        } else {
          lazy.ContentBlockingAllowList.add(browser);
          lazy.LumenAdblocker.setSiteDisabled(host, true);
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
        if (trackersSelect.value === "off") {
          Services.prefs.setBoolPref("privacy.trackingprotection.enabled", false);
          Services.prefs.setBoolPref("lumen.shield.adblock.enabled", false);
        } else {
          Services.prefs.setBoolPref("privacy.trackingprotection.enabled", true);
          Services.prefs.setBoolPref("lumen.shield.adblock.enabled", true);
          Services.prefs.setStringPref("browser.contentblocking.category", trackersSelect.value);
        }
      });
    }

    const httpsToggle = document.getElementById("lumen-sp-https");
    if (httpsToggle) {
      httpsToggle.addEventListener("change", () => {
        Services.prefs.setBoolPref("dom.security.https_only_mode", httpsToggle.checked);
      });
    }

    const scriptsToggle = document.getElementById("lumen-sp-scripts");
    if (scriptsToggle) {
      scriptsToggle.addEventListener("change", () => {
        const host = getHostForURI(gBrowser?.currentURI);
        if (!host) return;
        const set = getHostSet(SCRIPTS_PREF);
        if (scriptsToggle.checked) set.add(host);
        else set.delete(host);
        saveHostSet(SCRIPTS_PREF, set);
        gBrowser.reload();
      });
    }

    const fpToggle = document.getElementById("lumen-sp-fp");
    if (fpToggle) {
      fpToggle.addEventListener("change", () => {
        Services.prefs.setBoolPref("privacy.fingerprintingProtection", fpToggle.checked);
      });
    }

    const cookiesSelect = document.getElementById("lumen-sp-cookies");
    if (cookiesSelect) {
      cookiesSelect.addEventListener("change", () => {
        Services.prefs.setIntPref("network.cookie.cookieBehavior", Number(cookiesSelect.value));
      });
    }

    const forgetToggle = document.getElementById("lumen-sp-forget");
    if (forgetToggle) {
      forgetToggle.addEventListener("change", () => {
        const host = getHostForURI(gBrowser?.currentURI);
        if (!host) return;
        const set = getHostSet(FORGET_PREF);
        if (forgetToggle.checked) set.add(host);
        else set.delete(host);
        saveHostSet(FORGET_PREF, set);
      });
    }

    const filtersBtn = document.getElementById("lumen-sp-filters");
    if (filtersBtn) {
      filtersBtn.addEventListener("click", () => {
        panel.hidePopup();
        openTrustedLinkIn("about:preferences#privacy", "tab");
      });
    }

    const settingsBtn = document.getElementById("lumen-sp-settings");
    if (settingsBtn) {
      settingsBtn.addEventListener("click", () => {
        panel.hidePopup();
        openTrustedLinkIn("about:preferences#privacy", "tab");
      });
    }

    let stateChangeTimer = null;
    const scheduleUpdateShieldChrome = () => {
      if (stateChangeTimer) return;
      stateChangeTimer = window.setTimeout(() => {
        stateChangeTimer = null;
        updateShieldChrome();
      }, 250);
    };

    if (window.gBrowser?.tabContainer) {
      gBrowser.tabContainer.addEventListener("TabSelect", updateShieldChrome);
      gBrowser.tabContainer.addEventListener("TabClose", (event) => {
        const closedBrowser = event.target?.linkedBrowser;
        if (closedBrowser?.browserId) {
          lazy.LumenAdblocker.resetCount(closedBrowser.browserId);
        }
        const host = getHostForURI(closedBrowser?.currentURI);
        if (!host || !getHostSet(FORGET_PREF).has(host)) return;
        let stillOpen = false;
        const winEnum = Services.wm.getEnumerator("navigator:browser");
        while (winEnum.hasMoreElements() && !stillOpen) {
          const win = winEnum.getNext();
          if (!win?.gBrowser?.tabs) continue;
          stillOpen = Array.from(win.gBrowser.tabs).some(
            (t) => t !== event.target && getHostForURI(t.linkedBrowser?.currentURI) === host
          );
        }
        if (!stillOpen) {
          Services.clearData.deleteDataFromHost(
            host,
            true,
            Services.clearData.CLEAR_COOKIES |
              Services.clearData.CLEAR_DOM_STORAGES |
              Services.clearData.CLEAR_ALL_CACHES,
            () => {}
          );
        }
      });
      gBrowser.addProgressListener({
        onLocationChange: (webProgress, _req, _loc, flags) => {
          if (
            webProgress?.isTopLevel &&
            !(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT) &&
            gBrowser.selectedBrowser?.browserId
          ) {
            lazy.LumenAdblocker.resetCount(gBrowser.selectedBrowser.browserId);
          }
          updateShieldChrome();
        },
        onSecurityChange: () => updateShieldChrome(),
        onStateChange: (_webProgress, _req, flags) => {
          if (
            (flags & Ci.nsIWebProgressListener.STATE_STOP) &&
            (flags & Ci.nsIWebProgressListener.STATE_IS_WINDOW)
          ) {
            scheduleUpdateShieldChrome();
          }
        },
      });
    }

    const blockedObserver = (_subj, _topic, data) => {
      if (String(gBrowser?.selectedBrowser?.browserId) === data) {
        updateShieldChrome();
      }
    };
    Services.obs.addObserver(blockedObserver, "lumen-shield-blocked");
    window.addEventListener(
      "unload",
      () => {
        try {
          Services.obs.removeObserver(blockedObserver, "lumen-shield-blocked");
        } catch (_) {}
      },
      { once: true }
    );

    updateShieldChrome();
  }

  window.addEventListener("DOMContentLoaded", initLumenShield, { once: true });
})();
