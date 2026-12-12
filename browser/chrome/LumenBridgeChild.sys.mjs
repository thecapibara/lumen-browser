/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const STORAGE_PREF = "lumen.ui.storage";

export class LumenBridgeChild extends JSWindowActorChild {
  #setupNetErrorGame() {
    const doc = this.document;
    const win = this.contentWindow;
    if (!doc || !win) return;
    const uri = doc.documentURI || "";
    if (!uri.startsWith("about:neterror")) return;
    if (!/[?&]e=(?:netOffline|dnsNotFound|connectionFailure|netTimeout)\b/.test(uri)) return;
    if (doc.getElementById("lumen-offline-game-btn")) return;

    const btn = doc.createElement("button");
    btn.id = "lumen-offline-game-btn";
    btn.type = "button";
    btn.textContent = "Play Firefly Night Flight (Space)";
    btn.style.cssText = [
      "margin-top: 12px",
      "margin-inline-start: 8px",
      "padding: 8px 16px",
      "border-radius: 999px",
      "border: none",
      "background: #F5A623",
      "color: #14161B",
      "font-weight: 700",
      "font-size: 13px",
      "cursor: pointer",
    ].join("; ");

    const launchGame = () => {
      this.sendAsyncMessage("LumenBridge:OpenUrl", {
        url: "chrome://browser/content/lumen/offline/index.html",
        where: "current",
      });
    };

    btn.addEventListener("click", launchGame);
    win.addEventListener("keydown", (e) => {
      if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT/.test(doc.activeElement?.tagName || "")) {
        e.preventDefault();
        launchGame();
      }
    });

    const container =
      doc.getElementById("errorPageButtonsContainer") ||
      doc.querySelector(".button-container") ||
      doc.body;
    if (container) container.appendChild(btn);
  }

  handleEvent(event) {
    if (event.type === "DOMContentLoaded") {
      this.#setupNetErrorGame();
      return;
    }
    if (event.type !== "DOMDocElementInserted") {
      return;
    }
    const win = this.contentWindow;
    if (!win || win !== win.top) {
      return;
    }
    if ((this.document?.documentURI || "").startsWith("about:neterror")) {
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

    target.LumenNative = api;
  }
}
