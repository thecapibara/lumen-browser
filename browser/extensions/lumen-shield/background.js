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

let allowlist = new Set();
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

browser.storage.local.get(["allowlist", "totalBlocked"]).then((data) => {
  if (Array.isArray(data.allowlist)) {
    allowlist = new Set(data.allowlist.map(normalizeHost));
  }
  if (typeof data.totalBlocked === "number") {
    totalBlocked = data.totalBlocked;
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
    if (!targetHost || !matchesBlockedDomain(targetHost)) {
      return {};
    }

    const sourceHost = getHost(details.originUrl || details.documentUrl || "");
    if (sourceHost && allowlist.has(sourceHost)) {
      return {};
    }

    totalBlocked += 1;
    browser.storage.local.set({ totalBlocked });

    if (details.tabId >= 0) {
      tabCounts.set(details.tabId, (tabCounts.get(details.tabId) || 0) + 1);
      updateBadge(details.tabId);
    }

    return { cancel: true };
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
      enabled: !allowlist.has(host),
      tabBlocked: tabCounts.get(msg.tabId) || 0,
      totalBlocked
    });
  }

  if (msg.type === "toggle-site") {
    const host = normalizeHost(msg.host);
    if (!host) return Promise.resolve({ ok: false });
    if (allowlist.has(host)) {
      allowlist.delete(host);
    } else {
      allowlist.add(host);
    }
    return browser.storage.local
      .set({ allowlist: Array.from(allowlist) })
      .then(() => ({ ok: true, enabled: !allowlist.has(host) }));
  }
});
