/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const STORAGE_PREF = "lumen.ui.storage";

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
          Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", 0);
        } else if (opts.theme === "light") {
          Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", 1);
        } else if (opts.theme === "system") {
          Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", 2);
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
        break;
      }

      case "LumenBridge:OpenUrl": {
        const { url, where } = message.data || {};
        if (!url) {
          return;
        }
        const win = this.browsingContext?.topChromeWindow;
        if (win && typeof win.openTrustedLinkIn === "function") {
          win.openTrustedLinkIn(url, where || "current");
        } else if (win?.gBrowser?.selectedBrowser) {
          win.gBrowser.selectedBrowser.loadURI(Services.io.newURI(url), {
            triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
          });
        }
        break;
      }
    }
  }
}
