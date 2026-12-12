use lumen_companion::{bind_server, native_messaging_manifest, serve, CompanionState, DEFAULT_PORT};
use std::env;
use std::process;

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let mut port = DEFAULT_PORT;

    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--print-native-manifest" => {
                let exe = env::current_exe().unwrap_or_else(|_| "lumen-companion".into());
                println!("{}", native_messaging_manifest(&exe));
                return;
            }
            "--port" => {
                let Some(val) = args.get(i + 1) else {
                    eprintln!("error: missing value for --port");
                    process::exit(1);
                };
                port = val.parse().unwrap_or_else(|_| {
                    eprintln!("error: invalid port '{val}'");
                    process::exit(1);
                });
                i += 2;
            }
            "--help" | "-h" => {
                println!(
                    "lumen-companion — Local Rust service for Lumen Browser\n\n\
                     USAGE:\n  lumen-companion [--port <PORT>] [--print-native-manifest]"
                );
                return;
            }
            other => {
                eprintln!("error: unknown option '{other}'");
                process::exit(1);
            }
        }
    }

    let listener = bind_server(port).unwrap_or_else(|e| {
        eprintln!("error: failed to bind 127.0.0.1:{port}: {e}");
        process::exit(1);
    });
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    println!("lumen-companion listening on http://127.0.0.1:{actual_port}");

    let state = CompanionState::new();
    if let Err(e) = serve(listener, state) {
        eprintln!("error: server exited: {e}");
        process::exit(1);
    }
}
