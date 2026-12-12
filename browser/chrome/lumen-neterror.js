/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

(() => {
  function setup() {
    const uri = document.documentURI || "";
    if (!/[?&]e=(?:netOffline|dnsNotFound|connectionFailure|netTimeout)\b/.test(uri)) {
      return;
    }
    if (document.getElementById("lumen-offline-game-btn")) {
      return;
    }

    const btn = document.createElement("button");
    btn.id = "lumen-offline-game-btn";
    btn.className = "lumen-offline-btn";
    btn.type = "button";
    btn.textContent = "Play Firefly Night Flight (Space)";

    const launchGame = () => {
      if (document.getElementById("lumen-offline-frame")) return;
      const frame = document.createElement("iframe");
      frame.id = "lumen-offline-frame";
      frame.className = "lumen-offline-frame";
      frame.src = "chrome://browser/content/lumen/offline/index.html";
      document.body.appendChild(frame);
      frame.focus();
    };

    btn.addEventListener("click", launchGame);
    window.addEventListener("keydown", (e) => {
      if (e.code === "Escape") {
        document.getElementById("lumen-offline-frame")?.remove();
        return;
      }
      if (
        e.code === "Space" &&
        !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")
      ) {
        e.preventDefault();
        launchGame();
      }
    });

    (document.body || document.documentElement).appendChild(btn);
  }

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", setup, { once: true });
  } else {
    setup();
  }
})();
