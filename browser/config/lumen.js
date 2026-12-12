// Lumen Browser — Baseline Mozilla/Gecko Preferences
// Telemetry-free, privacy-first defaults with Vertical Tabs & Container Workspaces.

// --- Disable Mozilla Telemetry & Experiments ---
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.archive.enabled", false);
pref("toolkit.telemetry.newProfilePing.enabled", false);
pref("toolkit.telemetry.shutdownPingSender.enabled", false);
pref("toolkit.telemetry.updatePing.enabled", false);
pref("toolkit.telemetry.bhrPing.enabled", false);
pref("toolkit.telemetry.firstShutdownPing.enabled", false);
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("app.normandy.enabled", false);
pref("app.shield.optoutstudies.enabled", false);
pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
pref("breakpad.reportURL", "");

// --- Disable Pocket & Sponsored Content ---
pref("extensions.pocket.enabled", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.topsites.contile.enabled", false);

// --- Enable Custom Chrome & Content Stylesheets ---
pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);

// --- Vertical Tabs & Modern Sidebar (Default: Vertical) ---
pref("sidebar.revamp", true);
pref("sidebar.verticalTabs", true);
pref("sidebar.main.tools", "bookmarks,history");

// --- Suppress Firefox First-Run / Session Infobars ---
pref("browser.aboutwelcome.enabled", false);
pref("browser.startup.homepage_override.mstone", "ignore");

// --- Profiles & Mozilla Containers (Workspaces Foundation) ---
pref("privacy.userContext.enabled", true);
pref("privacy.userContext.ui.enabled", true);
pref("browser.profiles.enabled", true);

// --- Privacy & Tracking Protection Baseline ---
pref("browser.contentblocking.category", "strict");
pref("privacy.donottrackheader.enabled", true);
pref("dom.security.https_only_mode", true);
