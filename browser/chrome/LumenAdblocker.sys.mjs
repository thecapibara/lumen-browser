/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const BLOCKED_DOMAINS = new Set([
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "google-analytics.com",
  "googletagmanager.com",
  "pagead2.googlesyndication.com",
  "connect.facebook.net",
  "an.facebook.com",
  "pixel.facebook.com",
  "analytics.tiktok.com",
  "mon.tiktokv.com",
  "mon-va.tiktokv.com",
  "log-va.tiktokv.com",
  "mcs-va.tiktokv.com",
  "ads.tiktok.com",
  "business-api.tiktok.com",
  "ads.twitter.com",
  "analytics.twitter.com",
  "static.ads-twitter.com",
  "amazon-adsystem.com",
  "aax.amazon-adsystem.com",
  "taboola.com",
  "outbrain.com",
  "criteo.com",
  "criteo.net",
  "pubmatic.com",
  "rubiconproject.com",
  "openx.net",
  "adnxs.com",
  "adsrvr.org",
  "scorecardresearch.com",
  "quantserve.com",
  "hotjar.com",
  "mixpanel.com",
  "amplitude.com",
  "segment.io",
  "segment.com",
  "fullstory.com",
  "clarity.ms",
  "bat.bing.com",
  "mc.yandex.ru",
  "an.yandex.ru",
  "adroll.com",
  "chartbeat.com",
  "chartbeat.net",
  "newrelic.com",
  "bam.nr-data.net",
  "omtrdc.net",
  "demdex.net",
  "krxd.net",
  "casalemedia.com",
  "indexww.com",
  "sharethrough.com",
  "triplelift.com",
  "33across.com",
  "lijit.com",
  "bidswitch.net",
  "smartadserver.com",
  "yieldmo.com",
  "teads.tv",
  "spotxchange.com",
  "moatads.com",
  "doubleverify.com",
  "adsafeprotected.com",
  "branch.io",
  "app.link",
  "appsflyer.com",
  "adjust.com",
  "kochava.com",
  "singular.net",
  "braze.com",
  "onesignal.com",
  "urbanairship.com",
  "intercom.io",
  "drift.com",
  "optimizely.com",
  "vwo.com",
  "crazyegg.com",
  "mouseflow.com",
  "luckyorange.com",
  "heap.io",
  "heapanalytics.com",
  "pendo.io",
  "bugsnag.com",
  "sentry-cdn.com",
]);

const AD_PATH_RE = /(?:^|\/)(?:pagead|adserver|adsystem|bannerads|popunder|prebid)\b/i;
const YT_AD_PATH_RE = /\/(?:pagead\/|api\/stats\/ads|ptracking|get_midroll_info|youtubei\/v1\/log_event)/i;
const SCRIPTS_PREF = "lumen.shield.blockScriptsHosts";
const FOCUS_UNTIL_PREF = "lumen.focus.until";
const FOCUS_SITES_PREF = "lumen.focus.blockedSites";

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

function normalizeHost(host) {
  return (host || "").trim().replace(/^www\./, "").toLowerCase();
}

function isBlockedDomain(host) {
  let cur = host;
  while (cur) {
    if (BLOCKED_DOMAINS.has(cur)) return true;
    const dot = cur.indexOf(".");
    if (dot < 0) break;
    cur = cur.slice(dot + 1);
  }
  return false;
}

function getBlockScriptsHosts() {
  try {
    const arr = JSON.parse(Services.prefs.getStringPref(SCRIPTS_PREF, "[]"));
    return new Set(Array.isArray(arr) ? arr.map(normalizeHost).filter(Boolean) : []);
  } catch (_) {
    return new Set();
  }
}

class LumenAdblockerImpl {
  #initialized = false;
  #tabCounts = new Map();
  #disabledSites = new Set();

  init() {
    if (this.#initialized) return;
    this.#initialized = true;
    Services.obs.addObserver(this, "http-on-modify-request");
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
  }

  isSiteDisabled(host) {
    return this.#disabledSites.has(normalizeHost(host));
  }

  #incrementCount(browserId) {
    if (!browserId) return;
    this.#tabCounts.set(browserId, (this.#tabCounts.get(browserId) || 0) + 1);
    try {
      const total = Services.prefs.getIntPref("lumen.shield.totalBlocked", 0) + 1;
      Services.prefs.setIntPref("lumen.shield.totalBlocked", total);
    } catch (_) {}
    Services.obs.notifyObservers(null, "lumen-shield-blocked", String(browserId));
  }

  observe(subject, topic) {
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

    if (
      loadInfo.externalContentPolicyType === Ci.nsIContentPolicy.TYPE_SCRIPT &&
      getBlockScriptsHosts().has(pageHost)
    ) {
      channel.cancel(Cr.NS_ERROR_ABORT);
      this.#incrementCount(browserId);
      return;
    }

    if (!Services.prefs.getBoolPref("lumen.shield.adblock.enabled", true)) return;

    if (
      (reqHost === "youtube.com" || reqHost.endsWith(".youtube.com")) &&
      YT_AD_PATH_RE.test(reqURI.pathQueryRef)
    ) {
      channel.cancel(Cr.NS_ERROR_ABORT);
      this.#incrementCount(browserId);
      return;
    }

    const isThirdParty =
      reqHost !== pageHost &&
      !reqHost.endsWith("." + pageHost) &&
      !pageHost.endsWith("." + reqHost);
    if (!isThirdParty) return;

    const isStrict =
      Services.prefs.getStringPref("browser.contentblocking.category", "strict") !== "standard";

    if (isBlockedDomain(reqHost) || (isStrict && AD_PATH_RE.test(reqURI.pathQueryRef))) {
      channel.cancel(Cr.NS_ERROR_ABORT);
      this.#incrementCount(browserId);
    }
  }
}

export const LumenAdblocker = new LumenAdblockerImpl();
