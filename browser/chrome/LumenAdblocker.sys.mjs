/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const SCRIPTS_PREF = "lumen.shield.blockScriptsHosts";
const DISABLED_PREF = "lumen.shield.disabledSites";
const TOTAL_BLOCKED_PREF = "lumen.shield.totalBlocked";
const FOCUS_UNTIL_PREF = "lumen.focus.until";
const FOCUS_SITES_PREF = "lumen.focus.blockedSites";

function normalizeHost(host) {
  return (host || "").trim().replace(/^www\./, "").toLowerCase();
}

function getFocusSites() {
  try {
    const raw = Services.prefs.getStringPref(FOCUS_SITES_PREF, "");
    return raw
      .split(/[\s,;]+/)
      .map((s) => normalizeHost(s))
      .filter(Boolean);
  } catch (_) {
    return [];
  }
}

function isFocusBlocked(host) {
  const until = Number(Services.prefs.getStringPref(FOCUS_UNTIL_PREF, "0")) || 0;
  if (until <= Date.now()) return false;
  return getFocusSites().some((d) => host === d || host.endsWith("." + d));
}

function parseHostSetPref(prefName) {
  try {
    const arr = JSON.parse(Services.prefs.getStringPref(prefName, "[]"));
    return new Set(Array.isArray(arr) ? arr.map(normalizeHost).filter(Boolean) : []);
  } catch (_) {
    return new Set();
  }
}

function isThirdParty(reqURI, topURI) {
  try {
    return (
      Services.eTLD.getBaseDomain(reqURI) !== Services.eTLD.getBaseDomain(topURI)
    );
  } catch (_) {
    const reqHost = normalizeHost(reqURI?.host);
    const pageHost = normalizeHost(topURI?.host);
    if (!reqHost || !pageHost) return false;
    return (
      reqHost !== pageHost &&
      !reqHost.endsWith("." + pageHost) &&
      !pageHost.endsWith("." + reqHost)
    );
  }
}

class LumenAdblockerImpl {
  #initialized = false;
  #tabCounts = new Map();
  #disabledSites = new Set();
  #blockScriptsHosts = new Set();
  #pendingBlockedDelta = 0;
  #flushTimer = null;

  init() {
    if (this.#initialized) return;
    this.#initialized = true;
    this.#disabledSites = parseHostSetPref(DISABLED_PREF);
    this.#blockScriptsHosts = parseHostSetPref(SCRIPTS_PREF);
    Services.prefs.addObserver(SCRIPTS_PREF, this);
    Services.prefs.addObserver(DISABLED_PREF, this);
    Services.obs.addObserver(this, "http-on-modify-request");
    Services.obs.addObserver(this, "quit-application");
  }

  #flushTotalBlocked() {
    if (this.#flushTimer) {
      clearTimeout(this.#flushTimer);
      this.#flushTimer = null;
    }
    if (this.#pendingBlockedDelta <= 0) return;
    try {
      const total =
        Services.prefs.getIntPref(TOTAL_BLOCKED_PREF, 0) + this.#pendingBlockedDelta;
      Services.prefs.setIntPref(TOTAL_BLOCKED_PREF, total);
      this.#pendingBlockedDelta = 0;
    } catch (_) {}
  }

  getCount(browserId) {
    return this.#tabCounts.get(browserId) || 0;
  }

  resetCount(browserId) {
    if (!browserId) return;
    this.#tabCounts.delete(browserId);
  }

  setSiteDisabled(host, disabled) {
    const clean = normalizeHost(host);
    if (!clean) return;
    if (disabled) this.#disabledSites.add(clean);
    else this.#disabledSites.delete(clean);
    try {
      Services.prefs.setStringPref(
        DISABLED_PREF,
        JSON.stringify(Array.from(this.#disabledSites))
      );
    } catch (_) {}
  }

  isSiteDisabled(host) {
    return this.#disabledSites.has(normalizeHost(host));
  }

  isThirdPartyRequest(reqURI, topURI) {
    return isThirdParty(reqURI, topURI);
  }

  #incrementCount(browserId) {
    if (!browserId) return;
    this.#tabCounts.set(browserId, (this.#tabCounts.get(browserId) || 0) + 1);
    this.#pendingBlockedDelta += 1;
    if (!this.#flushTimer) {
      this.#flushTimer = setTimeout(() => this.#flushTotalBlocked(), 5000);
    }
    Services.obs.notifyObservers(null, "lumen-shield-blocked", String(browserId));
  }

  observe(subject, topic, data) {
    if (topic === "nsPref:changed") {
      if (data === SCRIPTS_PREF) {
        this.#blockScriptsHosts = parseHostSetPref(SCRIPTS_PREF);
      } else if (data === DISABLED_PREF) {
        this.#disabledSites = parseHostSetPref(DISABLED_PREF);
      }
      return;
    }

    if (topic === "quit-application") {
      this.#flushTotalBlocked();
      try {
        Services.prefs.removeObserver(SCRIPTS_PREF, this);
        Services.prefs.removeObserver(DISABLED_PREF, this);
        Services.obs.removeObserver(this, "http-on-modify-request");
        Services.obs.removeObserver(this, "quit-application");
      } catch (_) {}
      return;
    }

    if (topic !== "http-on-modify-request") return;

    let channel;
    try {
      channel = subject.QueryInterface(Ci.nsIHttpChannel);
    } catch (_) {
      return;
    }

    const loadInfo = channel.loadInfo;
    if (!loadInfo) return;

    const reqURI = channel.URI;
    if (!reqURI || (!reqURI.schemeIs("http") && !reqURI.schemeIs("https"))) return;

    const reqHost = normalizeHost(reqURI.host);
    if (
      loadInfo.externalContentPolicyType === Ci.nsIContentPolicy.TYPE_DOCUMENT &&
      reqHost &&
      isFocusBlocked(reqHost)
    ) {
      try {
        channel.redirectTo(
          Services.io.newURI(
            "chrome://browser/content/lumen/chrome/lumen-focus.html?site=" +
              encodeURIComponent(reqHost)
          )
        );
      } catch (_) {
        channel.cancel(Cr.NS_ERROR_ABORT);
      }
      return;
    }

    if (loadInfo.externalContentPolicyType === Ci.nsIContentPolicy.TYPE_DOCUMENT) {
      return;
    }

    const topURI = loadInfo.topLevelPrincipal?.URI || channel.referrerInfo?.originalReferrer;
    if (!topURI || (!topURI.schemeIs("http") && !topURI.schemeIs("https"))) return;

    const pageHost = normalizeHost(topURI.host);
    if (!pageHost || !reqHost || this.#disabledSites.has(pageHost)) return;

    const browserId = loadInfo.browsingContext?.top?.browserId || 0;

    // Per-site external script blocking (ad/tracker blocking is handled by uBlock Origin + ETP).
    if (
      loadInfo.externalContentPolicyType === Ci.nsIContentPolicy.TYPE_SCRIPT &&
      this.#blockScriptsHosts.has(pageHost)
    ) {
      channel.cancel(Cr.NS_ERROR_ABORT);
      this.#incrementCount(browserId);
    }
  }
}

export const LumenAdblocker = new LumenAdblockerImpl();
