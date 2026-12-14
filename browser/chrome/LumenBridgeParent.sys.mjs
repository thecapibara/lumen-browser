/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const STORAGE_PREF = "lumen.ui.storage";
const EXPORT_STRING_PREFS = [
  "lumen.ui.storage",
  "lumen.shield.blockScriptsHosts",
  "lumen.shield.forgetHosts",
  "lumen.focus.blockedSites",
  "lumen.workspace.active",
  "lumen.ai.provider",
  "lumen.ai.baseUrl",
  "lumen.ai.model",
];
const EXPORT_BOOL_PREFS = [
  "lumen.shield.adblock.enabled",
  "lumen.theme.autoDuskDawn",
  "lumen.updates.checkEnabled",
  "lumen.compactMode",
  "lumen.ai.enabled",
  "lumen.ai.pageContext",
  "lumen.ai.showMascot",
];

export class LumenBridgeParent extends JSWindowActorParent {
  receiveMessage(message) {
    switch (message.name) {
      case "LumenBridge:SetStorage": {
        const { key, value } = message.data || {};
        if (!key) {
          return;
        }
        let data = {};
        try {
          data = JSON.parse(Services.prefs.getStringPref(STORAGE_PREF, "{}")) || {};
        } catch (_) {
          data = {};
        }
        if (value === null || value === undefined) {
          delete data[key];
        } else {
          data[key] = String(value);
        }
        Services.prefs.setStringPref(STORAGE_PREF, JSON.stringify(data));
        break;
      }

      case "LumenBridge:ApplySettings": {
        const opts = message.data || {};
        if (opts.layout === "vertical") {
          Services.prefs.setBoolPref("sidebar.revamp", true);
          Services.prefs.setBoolPref("sidebar.verticalTabs", true);
        } else if (opts.layout === "horizontal") {
          Services.prefs.setBoolPref("sidebar.verticalTabs", false);
        }

        if (opts.theme === "dark") {
          Services.prefs.setBoolPref("lumen.theme.autoDuskDawn", false);
          Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", 0);
        } else if (opts.theme === "light") {
          Services.prefs.setBoolPref("lumen.theme.autoDuskDawn", false);
          Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", 1);
        } else if (opts.theme === "system") {
          Services.prefs.setBoolPref("lumen.theme.autoDuskDawn", false);
          Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", 2);
        } else if (opts.theme === "auto") {
          Services.prefs.setBoolPref("lumen.theme.autoDuskDawn", true);
          Services.obs.notifyObservers(null, "lumen-command", JSON.stringify({ cmd: "dusk-dawn-sync" }));
        }

        if (opts.shield === "strict") {
          Services.prefs.setStringPref("browser.contentblocking.category", "strict");
        } else if (opts.shield === "standard") {
          Services.prefs.setStringPref("browser.contentblocking.category", "standard");
        } else if (opts.shield === "off") {
          Services.prefs.setStringPref("browser.contentblocking.category", "custom");
        }

        if (typeof opts.onboardingCompleted === "boolean") {
          Services.prefs.setBoolPref("lumen.onboarding.completed", opts.onboardingCompleted);
        }
        if (typeof opts.firefly === "string") {
          Services.prefs.setStringPref("lumen.firefly.mode", opts.firefly);
        }
        break;
      }

      case "LumenBridge:OpenUrl": {
        const { url, where } = message.data || {};
        if (!url || typeof url !== "string") {
          return;
        }
        const trimmed = url.trim();
        const SAFE_ABOUT = new Set([
          "about:preferences",
          "about:preferences#lumenai",
          "about:preferences#lumenAI",
          "about:newtab",
          "about:home",
          "about:blank",
          "about:privatebrowsing",
        ]);
        let allowed = SAFE_ABOUT.has(trimmed);
        if (!allowed) {
          try {
            const parsed = Services.io.newURI(trimmed);
            allowed = parsed.schemeIs("https") || parsed.schemeIs("http");
          } catch (_) {
            allowed = false;
          }
        }
        if (!allowed) {
          Cu.reportError(`LumenBridge:OpenUrl blocked unsafe URL: ${trimmed.slice(0, 120)}`);
          return;
        }
        const win = this.browsingContext?.topChromeWindow;
        if (win && typeof win.openTrustedLinkIn === "function") {
          win.openTrustedLinkIn(trimmed, where || "current");
        } else if (win?.gBrowser?.selectedBrowser) {
          win.gBrowser.selectedBrowser.loadURI(Services.io.newURI(trimmed), {
            triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          });
        }
        break;
      }

      case "LumenBridge:RunCommand": {
        const { cmd, arg } = message.data || {};
        if (!cmd) return;
        Services.obs.notifyObservers(
          null,
          "lumen-command",
          JSON.stringify({ cmd: String(cmd), arg: arg ?? null })
        );
        break;
      }

      case "LumenBridge:ImportSettings": {
        try {
          const parsed = JSON.parse(message.data?.json || "{}");
          const prefs = parsed?.prefs || {};
          EXPORT_STRING_PREFS.forEach((p) => {
            if (typeof prefs[p] === "string") Services.prefs.setStringPref(p, prefs[p]);
          });
          EXPORT_BOOL_PREFS.forEach((p) => {
            if (typeof prefs[p] === "boolean") Services.prefs.setBoolPref(p, prefs[p]);
          });
          Services.obs.notifyObservers(null, "lumen-ai-pref-changed");
          Services.obs.notifyObservers(null, "lumen-command", JSON.stringify({ cmd: "dusk-dawn-sync" }));
        } catch (_) {}
        break;
      }
    }
  }
}
