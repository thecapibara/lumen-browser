/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const STORAGE_PREF = "lumen.ui.storage";

export class LumenBridgeChild extends JSWindowActorChild {
  handleEvent(event) {
    if (event.type !== "DOMDocElementInserted") {
      return;
    }
    const win = this.contentWindow;
    if (!win || win !== win.top) {
      return;
    }

    const target = win.wrappedJSObject || win;
    const api = Cu.cloneInto({}, target);

    Cu.exportFunction(
      () => Services.prefs.getStringPref(STORAGE_PREF, "{}"),
      api,
      { defineAs: "getStorageJson" }
    );

    Cu.exportFunction(
      (key, value) => {
        this.sendAsyncMessage("LumenBridge:SetStorage", {
          key: String(key),
          value: value === null || value === undefined ? null : String(value),
        });
      },
      api,
      { defineAs: "setStorageItem" }
    );

    Cu.exportFunction(
      (opts) => {
        const safe = {};
        if (opts && typeof opts === "object") {
          if (typeof opts.layout === "string") safe.layout = opts.layout;
          if (typeof opts.theme === "string") safe.theme = opts.theme;
          if (typeof opts.shield === "string") safe.shield = opts.shield;
          if (typeof opts.firefly === "string") safe.firefly = opts.firefly;
          if (typeof opts.onboardingCompleted === "boolean") {
            safe.onboardingCompleted = opts.onboardingCompleted;
          }
        }
        this.sendAsyncMessage("LumenBridge:ApplySettings", safe);
      },
      api,
      { defineAs: "applyBrowserSettings" }
    );

    Cu.exportFunction(
      (url, where) => {
        this.sendAsyncMessage("LumenBridge:OpenUrl", {
          url: String(url),
          where: where ? String(where) : "current",
        });
      },
      api,
      { defineAs: "openUrl" }
    );

    Cu.exportFunction(
      () => Services.prefs.getIntPref("lumen.shield.totalBlocked", 0),
      api,
      { defineAs: "getTotalBlocked" }
    );

    Cu.exportFunction(
      (cmd, arg) => {
        this.sendAsyncMessage("LumenBridge:RunCommand", {
          cmd: String(cmd),
          arg: arg === undefined ? null : arg,
        });
      },
      api,
      { defineAs: "runCommand" }
    );

    Cu.exportFunction(
      () => {
        const strPrefs = [
          "lumen.ui.storage",
          "lumen.shield.blockScriptsHosts",
          "lumen.shield.forgetHosts",
          "lumen.focus.blockedSites",
          "lumen.workspace.active",
          "lumen.ai.provider",
          "lumen.ai.baseUrl",
          "lumen.ai.model",
        ];
        const boolPrefs = [
          "lumen.shield.adblock.enabled",
          "lumen.theme.autoDuskDawn",
          "lumen.updates.checkEnabled",
          "lumen.compactMode",
          "lumen.ai.enabled",
          "lumen.ai.pageContext",
          "lumen.ai.showMascot",
        ];
        const prefs = {};
        strPrefs.forEach((p) => { prefs[p] = Services.prefs.getStringPref(p, ""); });
        boolPrefs.forEach((p) => { prefs[p] = Services.prefs.getBoolPref(p, false); });
        return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), prefs }, null, 2);
      },
      api,
      { defineAs: "exportSettingsJson" }
    );

    Cu.exportFunction(
      (jsonStr) => {
        this.sendAsyncMessage("LumenBridge:ImportSettings", { json: String(jsonStr || "") });
      },
      api,
      { defineAs: "importSettingsJson" }
    );

    target.LumenNative = api;
  }
}
