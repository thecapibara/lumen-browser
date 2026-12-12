use adblock::lists::{FilterSet, ParseOptions};
use adblock::request::Request;
use adblock::Engine;
use std::collections::HashSet;

/// Curated baseline EasyList/EasyPrivacy rules for Lumen Shield.
pub const DEFAULT_RULES: &[&str] = &[
    "||doubleclick.net^",
    "||googlesyndication.com^",
    "||googleadservices.com^",
    "||adservice.google.com^",
    "||google-analytics.com^",
    "||googletagmanager.com^",
    "||connect.facebook.net^",
    "||ads.twitter.com^",
    "||analytics.tiktok.com^",
    "||hotjar.com^",
    "||mixpanel.com^",
    "||segment.io^",
    "||taboola.com^",
    "||outbrain.com^",
    "||scorecardresearch.com^",
    "||quantserve.com^",
    "||criteo.com^",
    "||pubmatic.com^",
];

const ESTIMATED_BYTES_PER_BLOCK: u64 = 48 * 1024;
const ESTIMATED_MS_PER_BLOCK: u64 = 50;

/// Aggregate blocking statistics for Lumen Shield.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ShieldStats {
    pub trackers_blocked: u64,
    pub bytes_saved: u64,
    pub time_saved_ms: u64,
}

impl ShieldStats {
    pub fn format_bytes(&self) -> String {
        const KB: f64 = 1024.0;
        const MB: f64 = 1024.0 * 1024.0;
        const GB: f64 = 1024.0 * 1024.0 * 1024.0;

        let b = self.bytes_saved as f64;
        if b >= GB {
            format!("{:.2} GB", b / GB)
        } else if b >= MB {
            format!("{:.1} MB", b / MB)
        } else if b >= KB {
            format!("{:.0} KB", b / KB)
        } else {
            format!("{} B", self.bytes_saved)
        }
    }

    pub fn format_time(&self) -> String {
        let secs = self.time_saved_ms / 1000;
        if secs >= 3600 {
            format!("{:.1} hrs", secs as f64 / 3600.0)
        } else if secs >= 60 {
            format!("{} min", secs / 60)
        } else {
            format!("{secs} sec")
        }
    }
}

/// Result of evaluating a network request against Lumen Shield.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlockDecision {
    pub blocked: bool,
    pub matched_filter: Option<String>,
    pub bypassed_by_allowlist: bool,
}

/// Core ad & tracker blocking engine powered by `adblock-rust`.
pub struct LumenShield {
    engine: Engine,
    allowlisted_hosts: HashSet<String>,
    stats: ShieldStats,
}

impl Default for LumenShield {
    fn default() -> Self {
        Self::new()
    }
}

impl LumenShield {
    /// Creates a `LumenShield` instance loaded with `DEFAULT_RULES`.
    pub fn new() -> Self {
        Self::from_rules(DEFAULT_RULES)
    }

    /// Creates a `LumenShield` instance from custom filter rules.
    pub fn from_rules(rules: &[&str]) -> Self {
        let mut filter_set = FilterSet::new(true);
        filter_set.add_filter_list(rules.join("\n"), ParseOptions::default());
        let engine = Engine::new_with_filter_set(filter_set);
        Self {
            engine,
            allowlisted_hosts: HashSet::new(),
            stats: ShieldStats::default(),
        }
    }

    /// Loads an EasyList/EasyPrivacy `.txt` filter file from disk.
    pub fn from_filter_file(path: &std::path::Path) -> std::io::Result<Self> {
        let text = std::fs::read_to_string(path)?;
        let mut filter_set = FilterSet::new(true);
        filter_set.add_filter_list(text, ParseOptions::default());
        let engine = Engine::new_with_filter_set(filter_set);
        Ok(Self {
            engine,
            allowlisted_hosts: HashSet::new(),
            stats: ShieldStats::default(),
        })
    }

    pub fn allow_site(&mut self, host: &str) {
        let normalized = normalize_host(host);
        if !normalized.is_empty() {
            self.allowlisted_hosts.insert(normalized);
        }
    }

    pub fn block_site(&mut self, host: &str) {
        let normalized = normalize_host(host);
        self.allowlisted_hosts.remove(&normalized);
    }

    pub fn is_site_allowed(&self, host: &str) -> bool {
        let normalized = normalize_host(host);
        self.allowlisted_hosts.contains(&normalized)
    }

    pub fn stats(&self) -> &ShieldStats {
        &self.stats
    }

    /// Checks whether a request should be blocked, respecting per-site allowlists.
    pub fn check_request(
        &mut self,
        url: &str,
        source_url: &str,
        request_type: &str,
    ) -> BlockDecision {
        if let Some(source_host) = extract_host(source_url) {
            if self.allowlisted_hosts.contains(&source_host) {
                return BlockDecision {
                    blocked: false,
                    matched_filter: None,
                    bypassed_by_allowlist: true,
                };
            }
        }

        let Ok(req) = Request::new(url, source_url, request_type, "GET") else {
            return BlockDecision {
                blocked: false,
                matched_filter: None,
                bypassed_by_allowlist: false,
            };
        };

        let result = self.engine.check_network_request(&req);
        let blocked = result.should_block();
        if blocked {
            self.stats.trackers_blocked += 1;
            self.stats.bytes_saved += ESTIMATED_BYTES_PER_BLOCK;
            self.stats.time_saved_ms += ESTIMATED_MS_PER_BLOCK;
        }

        BlockDecision {
            blocked,
            matched_filter: if blocked {
                result.filter.as_ref().map(|f| f.to_string())
            } else {
                None
            },
            bypassed_by_allowlist: false,
        }
    }
}

fn normalize_host(host: &str) -> String {
    host.trim()
        .trim_start_matches("www.")
        .to_ascii_lowercase()
}

fn extract_host(url: &str) -> Option<String> {
    let without_scheme = url
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(url);
    let authority = without_scheme.split(['/', '?', '#']).next()?;
    let host = authority.split(':').next()?.trim();
    if host.is_empty() {
        None
    } else {
        Some(normalize_host(host))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_known_trackers_and_updates_stats() {
        let mut shield = LumenShield::new();
        let decision = shield.check_request(
            "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
            "https://example.com/article",
            "script",
        );

        assert!(decision.blocked);
        assert!(decision.matched_filter.is_some());
        assert!(!decision.bypassed_by_allowlist);
        assert_eq!(shield.stats().trackers_blocked, 1);
        assert_eq!(shield.stats().bytes_saved, ESTIMATED_BYTES_PER_BLOCK);
    }

    #[test]
    fn allows_legitimate_requests() {
        let mut shield = LumenShield::new();
        let gh = shield.check_request(
            "https://github.com/rust-lang/rust",
            "https://github.com/",
            "document",
        );
        let moz = shield.check_request(
            "https://www.mozilla.org/en-US/",
            "https://www.mozilla.org/",
            "document",
        );

        assert!(!gh.blocked);
        assert!(!moz.blocked);
        assert_eq!(shield.stats().trackers_blocked, 0);
    }

    #[test]
    fn respects_per_site_allowlist() {
        let mut shield = LumenShield::new();
        shield.allow_site("example.com");
        assert!(shield.is_site_allowed("www.example.com"));

        let allowed = shield.check_request(
            "https://www.google-analytics.com/analytics.js",
            "https://example.com/page",
            "script",
        );
        assert!(!allowed.blocked);
        assert!(allowed.bypassed_by_allowlist);

        shield.block_site("example.com");
        let blocked_again = shield.check_request(
            "https://www.google-analytics.com/analytics.js",
            "https://example.com/page",
            "script",
        );
        assert!(blocked_again.blocked);
    }

    #[test]
    fn formats_bytes_and_time() {
        let stats = ShieldStats {
            trackers_blocked: 30,
            bytes_saved: 1500 * 1024,
            time_saved_ms: 90_000,
        };
        assert_eq!(stats.format_bytes(), "1.5 MB");
        assert_eq!(stats.format_time(), "1 min");
    }

    #[test]
    fn loads_rules_from_filter_file() {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let tmp = std::env::temp_dir().join(format!("lumen_easylist_{nonce}.txt"));
        std::fs::write(&tmp, "! Lumen test list\n||ads.example.org^\n").unwrap();

        let mut shield = LumenShield::from_filter_file(&tmp).unwrap();
        let blocked = shield.check_request(
            "https://ads.example.org/banner.js",
            "https://news.example.com/",
            "script",
        );
        assert!(blocked.blocked);

        let _ = std::fs::remove_file(&tmp);
    }
}
