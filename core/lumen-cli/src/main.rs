use lumen_core::{
    list_profiles, named_profile_dir, provision_profile, FireflyMode, LumenConfig, ShieldLevel,
    TabLayout, ThemeMode,
};
use lumen_shield::LumenShield;
use std::env;
use std::path::{Path, PathBuf};
use std::process::{self, Command};

fn find_repo_root() -> Result<PathBuf, String> {
    let mut dir = env::current_dir().map_err(|e| format!("failed to get cwd: {e}"))?;
    loop {
        if dir.join("browser/config/lumen.js").is_file() {
            return Ok(dir);
        }
        if !dir.pop() {
            return Err(
                "could not locate repository root (missing browser/config/lumen.js)".to_string(),
            );
        }
    }
}

fn parse_config_args(args: &[String]) -> Result<LumenConfig, String> {
    let mut cfg = LumenConfig::default();
    let mut i = 0;
    while i < args.len() {
        let flag = args[i].as_str();
        let next_val = || -> Result<&str, String> {
            args.get(i + 1)
                .map(|s| s.as_str())
                .ok_or_else(|| format!("missing value for {flag}"))
        };
        match flag {
            "--layout" => {
                cfg.layout = next_val()?.parse::<TabLayout>()?;
                i += 2;
            }
            "--theme" => {
                cfg.theme = next_val()?.parse::<ThemeMode>()?;
                i += 2;
            }
            "--shield" => {
                cfg.shield = next_val()?.parse::<ShieldLevel>()?;
                i += 2;
            }
            "--firefly" => {
                cfg.firefly = next_val()?.parse::<FireflyMode>()?;
                i += 2;
            }
            other => return Err(format!("unknown flag '{other}'")),
        }
    }
    Ok(cfg)
}

fn find_firefox_binary() -> Option<PathBuf> {
    if cfg!(windows) {
        let candidates = [
            r"C:\Program Files\Mozilla Firefox\firefox.exe",
            r"C:\Program Files (x86)\Mozilla Firefox\firefox.exe",
        ];
        for path in candidates {
            let p = PathBuf::from(path);
            if p.is_file() {
                return Some(p);
            }
        }
        Some(PathBuf::from("firefox.exe"))
    } else {
        let candidates = ["/usr/bin/firefox", "/usr/local/bin/firefox"];
        for path in candidates {
            let p = PathBuf::from(path);
            if p.is_file() {
                return Some(p);
            }
        }
        Some(PathBuf::from("firefox"))
    }
}

fn file_url(path: &Path) -> String {
    let abs = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let s = abs.to_string_lossy().replace('\\', "/");
    if s.starts_with('/') {
        format!("file://{s}")
    } else {
        format!("file:///{s}")
    }
}

fn print_help() {
    println!(
        "lumen-cli — Lumen Browser dev profile manager\n\n\
         USAGE:\n  \
           lumen-cli <COMMAND> [OPTIONS]\n\n\
         COMMANDS:\n  \
           init-profile   Provision .lumen-dev-profile/ with Lumen prefs and theme\n  \
           apply          Update .lumen-dev-profile/ with the selected options\n  \
           launch         Provision (if needed) and launch Lumen (--newtab for New Tab page)\n  \
           profiles       Manage named profiles (profiles list | profiles create <name>)\n  \
           shield-check   Evaluate a URL against Lumen Shield (adblock-rust)\n  \
           help           Show this help message\n\n\
         OPTIONS:\n  \
           --profile <name>                 Use named profile in .lumen-profiles/<name>\n  \
           --layout <vertical|horizontal>   Tab layout (default: vertical)\n  \
           --theme <dark|light|system>      Color theme (default: dark)\n  \
           --shield <strict|standard>       Lumen Shield level (default: strict)\n  \
           --firefly <quiet|hidden>         Firefly mascot mode (default: quiet)"
    );
}

fn run() -> Result<(), String> {
    let args: Vec<String> = env::args().skip(1).collect();
    let Some(cmd) = args.first().map(|s| s.as_str()) else {
        print_help();
        return Ok(());
    };

    if matches!(cmd, "help" | "-h" | "--help") {
        print_help();
        return Ok(());
    }

    if cmd == "shield-check" {
        let mut target_url: Option<String> = None;
        let mut source_url = String::from("https://example.com");
        let mut req_type = String::from("script");
        let rest = &args[1..];
        let mut i = 0;
        while i < rest.len() {
            match rest[i].as_str() {
                "--source" => {
                    source_url = rest
                        .get(i + 1)
                        .cloned()
                        .ok_or_else(|| "missing value for --source".to_string())?;
                    i += 2;
                }
                "--type" => {
                    req_type = rest
                        .get(i + 1)
                        .cloned()
                        .ok_or_else(|| "missing value for --type".to_string())?;
                    i += 2;
                }
                other if !other.starts_with("--") && target_url.is_none() => {
                    target_url = Some(other.to_string());
                    i += 1;
                }
                other => return Err(format!("unexpected argument '{other}'")),
            }
        }

        let url = target_url.ok_or_else(|| "usage: lumen-cli shield-check <url> [--source <url>] [--type <type>]".to_string())?;
        let mut shield = LumenShield::new();
        let decision = shield.check_request(&url, &source_url, &req_type);
        if decision.blocked {
            println!(
                "BLOCKED {} (rule: {})",
                url,
                decision.matched_filter.unwrap_or_else(|| "unknown".to_string())
            );
        } else {
            println!("ALLOWED {}", url);
        }
        return Ok(());
    }

    let repo_root = find_repo_root()?;

    if cmd == "profiles" {
        let sub = args.get(1).map(|s| s.as_str()).unwrap_or("list");
        match sub {
            "list" => {
                let profiles = list_profiles(&repo_root.join(".lumen-profiles"))
                    .map_err(|e| format!("failed to list profiles: {e}"))?;
                if profiles.is_empty() {
                    println!("No named profiles yet. Create one with: lumen-cli profiles create <name>");
                } else {
                    for p in profiles {
                        println!("{p}");
                    }
                }
            }
            "create" => {
                let name = args
                    .get(2)
                    .ok_or_else(|| "usage: lumen-cli profiles create <name>".to_string())?;
                let dir = named_profile_dir(&repo_root, name)?;
                let config = parse_config_args(&args[3..])?;
                provision_profile(&repo_root, &dir, &config)
                    .map_err(|e| format!("failed to create profile '{name}': {e}"))?;
                println!("Created Lumen profile '{name}' at {}", dir.display());
            }
            other => return Err(format!("unknown profiles subcommand '{other}'")),
        }
        return Ok(());
    }

    let mut launch_newtab = false;
    let mut profile_name: Option<String> = None;
    let mut filtered_args: Vec<String> = Vec::new();
    let rest = &args[1..];
    let mut i = 0;
    while i < rest.len() {
        if rest[i] == "--newtab" {
            launch_newtab = true;
            i += 1;
        } else if rest[i] == "--profile" {
            let val = rest
                .get(i + 1)
                .ok_or_else(|| "missing value for --profile".to_string())?;
            profile_name = Some(val.clone());
            i += 2;
        } else {
            filtered_args.push(rest[i].clone());
            i += 1;
        }
    }

    let profile_dir = match profile_name {
        Some(ref name) => named_profile_dir(&repo_root, name)?,
        None => repo_root.join(".lumen-dev-profile"),
    };
    let config = parse_config_args(&filtered_args)?;

    match cmd {
        "init-profile" | "apply" => {
            provision_profile(&repo_root, &profile_dir, &config)
                .map_err(|e| format!("failed to provision profile: {e}"))?;
            println!(
                "Lumen profile ready at {}\n  layout={}, theme={}, shield={}, firefly={}",
                profile_dir.display(),
                config.layout,
                config.theme,
                config.shield,
                config.firefly
            );
        }
        "launch" => {
            if !profile_dir.join("user.js").is_file() || args.iter().any(|a| a.starts_with("--") && a != "--newtab") {
                provision_profile(&repo_root, &profile_dir, &config)
                    .map_err(|e| format!("failed to provision profile: {e}"))?;
            }
            let firefox = find_firefox_binary()
                .ok_or_else(|| "could not find Firefox executable".to_string())?;
            let rel_page = if launch_newtab {
                "browser/newtab/index.html"
            } else {
                "browser/onboarding/index.html"
            };
            let start_url = file_url(&repo_root.join(rel_page));

            println!("Launching Lumen dev profile: {start_url}");
            Command::new(&firefox)
                .arg("--no-remote")
                .arg("--profile")
                .arg(&profile_dir)
                .arg(&start_url)
                .spawn()
                .map_err(|e| format!("failed to launch {}: {e}", firefox.display()))?;
        }
        other => {
            return Err(format!("unknown command '{other}'. Run 'lumen-cli help' for usage."));
        }
    }

    Ok(())
}

fn main() {
    if let Err(err) = run() {
        eprintln!("error: {err}");
        process::exit(1);
    }
}
