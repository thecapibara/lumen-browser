const BLOCKED_DOMAINS = [
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "google-analytics.com",
  "googletagmanager.com",
  "connect.facebook.net",
  "ads.twitter.com",
  "analytics.tiktok.com",
  "hotjar.com",
  "mixpanel.com",
  "segment.io",
  "taboola.com",
  "outbrain.com",
  "scorecardresearch.com",
  "quantserve.com",
  "criteo.com",
  "pubmatic.com"
];

const DEFAULT_SITE_CONFIG = {
  enabled: true,
  trackersLevel: "strict",
  httpsUpgrade: true,
  blockScripts: false,
  blockFingerprinting: true,
  forgetOnClose: false
};

let siteConfigs = {};
let totalBlocked = 0;
const tabCounts = new Map();

function normalizeHost(host) {
  return (host || "").trim().replace(/^www\./, "").toLowerCase();
}

function getHost(url) {
  try {
    return normalizeHost(new URL(url).hostname);
  } catch (_) {
    return "";
  }
}

function getSiteConfig(host) {
  const key = normalizeHost(host);
  return { ...DEFAULT_SITE_CONFIG, ...(siteConfigs[key] || {}) };
}

function matchesBlockedDomain(host) {
  return BLOCKED_DOMAINS.some((d) => host === d || host.endsWith("." + d));
}

function updateBadge(tabId) {
  if (tabId < 0) return;
  const count = tabCounts.get(tabId) || 0;
  browser.browserAction.setBadgeText({
    tabId,
    text: count > 0 ? String(count) : ""
  });
  browser.browserAction.setBadgeBackgroundColor({
    tabId,
    color: "#F5A623"
  });
}

function recordBlock(tabId) {
  totalBlocked += 1;
  browser.storage.local.set({ totalBlocked });
  if (tabId >= 0) {
    tabCounts.set(tabId, (tabCounts.get(tabId) || 0) + 1);
    updateBadge(tabId);
  }
}

browser.storage.local.get(["siteConfigs", "totalBlocked", "lumenOnboarded"]).then((data) => {
  if (data.siteConfigs && typeof data.siteConfigs === "object") {
    siteConfigs = data.siteConfigs;
  }
  if (typeof data.totalBlocked === "number") {
    totalBlocked = data.totalBlocked;
  }
  if (!data.lumenOnboarded) {
    browser.storage.local.set({ lumenOnboarded: true });
    const onboardingUrl = browser.runtime.getURL("onboarding/index.html");
    setTimeout(async () => {
      try {
        const existing = await browser.tabs.query({ currentWindow: true });
        await browser.tabs.create({ url: onboardingUrl, active: true });
        const staleIds = existing
          .filter((t) => !t.url || t.url === "about:home" || t.url === "about:newtab" || t.url === "about:blank")
          .map((t) => t.id);
        if (staleIds.length) {
          await browser.tabs.remove(staleIds);
        }
      } catch (_) {}
    }, 250);
  }
});

browser.tabs.onRemoved.addListener((tabId) => {
  tabCounts.delete(tabId);
});

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading" && changeInfo.url) {
    tabCounts.set(tabId, 0);
    updateBadge(tabId);
  }
});

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    const targetHost = getHost(details.url);
    const sourceHost = getHost(details.originUrl || details.documentUrl || details.url);
    const cfg = getSiteConfig(sourceHost || targetHost);

    if (!cfg.enabled) {
      return {};
    }

    if (cfg.httpsUpgrade && details.url.startsWith("http://") && targetHost && !targetHost.endsWith("localhost") && targetHost !== "127.0.0.1") {
      return { redirectUrl: details.url.replace(/^http:\/\//, "https://") };
    }

    if (cfg.blockScripts && details.type === "script") {
      recordBlock(details.tabId);
      return { cancel: true };
    }

    if (cfg.trackersLevel !== "off" && targetHost && matchesBlockedDomain(targetHost)) {
      recordBlock(details.tabId);
      return { cancel: true };
    }

    return {};
  },
  { urls: ["<all_urls>"] },
  ["blocking"]
);

browser.runtime.onMessage.addListener((msg) => {
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "get-state") {
    const host = normalizeHost(msg.host);
    return Promise.resolve({
      host,
      config: getSiteConfig(host),
      tabBlocked: tabCounts.get(msg.tabId) || 0,
      totalBlocked
    });
  }

  if (msg.type === "update-site-config") {
    const host = normalizeHost(msg.host);
    if (!host) return Promise.resolve({ ok: false });
    const next = { ...getSiteConfig(host), ...(msg.patch || {}) };
    siteConfigs[host] = next;
    return browser.storage.local
      .set({ siteConfigs })
      .then(() => ({ ok: true, config: next }));
  }
});
