use lumen_shield::{LumenShield, ShieldStats};
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

pub const DEFAULT_PORT: u16 = 47821;

/// Shared runtime state for the Lumen Companion local service.
pub struct CompanionState {
    pub shield: Mutex<LumenShield>,
    pub ollama_url: Option<String>,
    pub ollama_model: Option<String>,
}

impl Default for CompanionState {
    fn default() -> Self {
        Self::new()
    }
}

impl CompanionState {
    pub fn new() -> Self {
        Self {
            shield: Mutex::new(LumenShield::new()),
            ollama_url: std::env::var("LUMEN_OLLAMA_URL").ok(),
            ollama_model: std::env::var("LUMEN_OLLAMA_MODEL").ok(),
        }
    }

    pub fn ollama_configured(&self) -> bool {
        self.ollama_url.is_some()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ShieldStatsDto {
    pub trackers_blocked: u64,
    pub bytes_saved: u64,
    pub bytes_formatted: String,
    pub time_saved_ms: u64,
    pub time_formatted: String,
}

impl From<&ShieldStats> for ShieldStatsDto {
    fn from(s: &ShieldStats) -> Self {
        Self {
            trackers_blocked: s.trackers_blocked,
            bytes_saved: s.bytes_saved,
            bytes_formatted: s.format_bytes(),
            time_saved_ms: s.time_saved_ms,
            time_formatted: s.format_time(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShieldCheckRequest {
    pub url: String,
    #[serde(default = "default_source")]
    pub source: String,
    #[serde(rename = "type", default = "default_req_type")]
    pub req_type: String,
}

fn default_source() -> String {
    "https://example.com".to_string()
}

fn default_req_type() -> String {
    "script".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShieldCheckResponse {
    pub blocked: bool,
    pub matched_filter: Option<String>,
    pub stats: ShieldStatsDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FireflyAskRequest {
    pub prompt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FireflyReply {
    pub reply: String,
    pub emotion: String,
    pub source: String,
    pub ollama_configured: bool,
}

/// Evaluates a Firefly prompt locally (built-in Shield stats, help, safe arithmetic).
pub fn answer_firefly_query(state: &CompanionState, prompt: &str) -> FireflyReply {
    let trimmed = prompt.trim();
    let lower = trimmed.to_ascii_lowercase();
    let ollama_configured = state.ollama_configured();

    if trimmed.is_empty() {
        return FireflyReply {
            reply: "Ask me about Lumen Shield stats, try math like `24 * 7`, or type `help`."
                .to_string(),
            emotion: "happy".to_string(),
            source: "local".to_string(),
            ollama_configured,
        };
    }

    if lower == "help" || lower == "?" {
        return FireflyReply {
            reply: "Local commands: `shield` (live blocker stats), arithmetic (e.g. `128 * 4`), or connect Ollama via LUMEN_OLLAMA_URL.".to_string(),
            emotion: "happy".to_string(),
            source: "local".to_string(),
            ollama_configured,
        };
    }

    if lower.contains("shield") || lower.contains("stat") || lower.contains("block") {
        let guard = state.shield.lock().expect("shield mutex poisoned");
        let dto = ShieldStatsDto::from(guard.stats());
        return FireflyReply {
            reply: format!(
                "Lumen Shield has blocked {} trackers ({} saved, {}).",
                dto.trackers_blocked, dto.bytes_formatted, dto.time_formatted
            ),
            emotion: if dto.trackers_blocked > 0 {
                "surprised"
            } else {
                "happy"
            }
            .to_string(),
            source: "shield".to_string(),
            ollama_configured,
        };
    }

    if let Some(val) = eval_simple_math(trimmed) {
        let formatted = if (val.fract()).abs() < 1e-9 {
            format!("{}", val.round() as i64)
        } else {
            format!("{val:.4}")
                .trim_end_matches('0')
                .trim_end_matches('.')
                .to_string()
        };
        return FireflyReply {
            reply: format!("{trimmed} = {formatted}"),
            emotion: "happy".to_string(),
            source: "calculator".to_string(),
            ollama_configured,
        };
    }

    if let Some(ref base_url) = state.ollama_url {
        let model = state.ollama_model.as_deref().unwrap_or("llama3.2");
        return match query_ollama(base_url, model, trimmed) {
            Ok(answer) => FireflyReply {
                reply: answer,
                emotion: "happy".to_string(),
                source: "ollama".to_string(),
                ollama_configured: true,
            },
            Err(err) => FireflyReply {
                reply: format!("Could not reach Ollama ({err}). Try `shield`, `help`, or math."),
                emotion: "sad".to_string(),
                source: "local".to_string(),
                ollama_configured: true,
            },
        };
    }

    FireflyReply {
        reply: "Running in offline local mode (no cloud calls). Try `shield`, `help`, or quick math like `42 * 3`."
            .to_string(),
        emotion: "thinking".to_string(),
        source: "local".to_string(),
        ollama_configured,
    }
}

/// Calls a local Ollama `/api/generate` endpoint over plain HTTP/1.1 (`std::net::TcpStream`).
pub fn query_ollama(base_url: &str, model: &str, prompt: &str) -> Result<String, String> {
    let without_scheme = base_url
        .trim()
        .strip_prefix("http://")
        .unwrap_or(base_url.trim());
    let host_port = without_scheme.split('/').next().unwrap_or("127.0.0.1:11434");
    let addr = if host_port.contains(':') {
        host_port.to_string()
    } else {
        format!("{host_port}:11434")
    };

    let mut stream =
        TcpStream::connect(&addr).map_err(|e| format!("connect {addr}: {e}"))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(12)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let body = serde_json::json!({
        "model": model,
        "prompt": prompt,
        "stream": false
    })
    .to_string();

    let req = format!(
        "POST /api/generate HTTP/1.1\r\n\
         Host: {host_port}\r\n\
         Content-Type: application/json\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n{}",
        body.len(),
        body
    );

    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("write: {e}"))?;
    stream.flush().map_err(|e| format!("flush: {e}"))?;

    let mut raw = String::new();
    stream
        .read_to_string(&mut raw)
        .map_err(|e| format!("read: {e}"))?;

    let json_body = raw
        .split_once("\r\n\r\n")
        .map(|(_, b)| b)
        .or_else(|| raw.split_once("\n\n").map(|(_, b)| b))
        .ok_or_else(|| "malformed HTTP response".to_string())?;

    let parsed: serde_json::Value =
        serde_json::from_str(json_body).map_err(|e| format!("invalid JSON: {e}"))?;
    let reply = parsed
        .get("response")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "empty response from Ollama".to_string())?;

    Ok(reply.to_string())
}

/// Generates Mozilla Native Messaging host manifest JSON for `lumen-companion`.
pub fn native_messaging_manifest(binary_path: &Path) -> String {
    serde_json::to_string_pretty(&serde_json::json!({
        "name": "lumen_companion",
        "description": "Lumen Browser local Rust companion service",
        "path": binary_path.display().to_string(),
        "type": "stdio",
        "allowed_extensions": ["lumen-shield@lumen.browser"]
    }))
    .unwrap_or_default()
}

/// Starts the loopback HTTP server on `127.0.0.1:<port>` (use `0` for an ephemeral port in tests).
pub fn bind_server(port: u16) -> std::io::Result<TcpListener> {
    TcpListener::bind(("127.0.0.1", port))
}

/// Runs the blocking accept loop for `lumen-companion`.
pub fn serve(listener: TcpListener, state: CompanionState) -> std::io::Result<()> {
    for stream in listener.incoming() {
        let Ok(stream) = stream else { continue };
        let _ = handle_connection(stream, &state);
    }
    Ok(())
}

fn handle_connection(mut stream: TcpStream, state: &CompanionState) -> std::io::Result<()> {
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut request_line = String::new();
    if reader.read_line(&mut request_line)? == 0 {
        return Ok(());
    }

    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return write_http_response(&mut stream, 400, "Bad Request", "{}");
    }
    let method = parts[0];
    let path = parts[1].split('?').next().unwrap_or(parts[1]);

    let mut content_length: usize = 0;
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line)?;
        if n == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }

    let mut body = vec![0u8; content_length.min(64 * 1024)];
    if !body.is_empty() {
        reader.read_exact(&mut body)?;
    }

    if method == "OPTIONS" {
        return write_http_response(&mut stream, 204, "No Content", "");
    }

    match (method, path) {
        ("GET", "/api/health") => {
            let payload = serde_json::json!({
                "ok": true,
                "service": "lumen-companion",
                "ollama_configured": state.ollama_configured()
            })
            .to_string();
            write_http_response(&mut stream, 200, "OK", &payload)
        }
        ("GET", "/api/shield/stats") => {
            let guard = state.shield.lock().expect("shield mutex poisoned");
            let dto = ShieldStatsDto::from(guard.stats());
            let payload = serde_json::to_string(&dto).unwrap_or_else(|_| "{}".to_string());
            write_http_response(&mut stream, 200, "OK", &payload)
        }
        ("POST", "/api/shield/check") => {
            let Ok(req) = serde_json::from_slice::<ShieldCheckRequest>(&body) else {
                return write_http_response(
                    &mut stream,
                    400,
                    "Bad Request",
                    r#"{"error":"invalid JSON"}"#,
                );
            };
            let mut guard = state.shield.lock().expect("shield mutex poisoned");
            let decision = guard.check_request(&req.url, &req.source, &req.req_type);
            let resp = ShieldCheckResponse {
                blocked: decision.blocked,
                matched_filter: decision.matched_filter,
                stats: ShieldStatsDto::from(guard.stats()),
            };
            let payload = serde_json::to_string(&resp).unwrap_or_else(|_| "{}".to_string());
            write_http_response(&mut stream, 200, "OK", &payload)
        }
        ("POST", "/api/firefly/ask") => {
            let Ok(req) = serde_json::from_slice::<FireflyAskRequest>(&body) else {
                return write_http_response(
                    &mut stream,
                    400,
                    "Bad Request",
                    r#"{"error":"invalid JSON"}"#,
                );
            };
            let reply = answer_firefly_query(state, &req.prompt);
            let payload = serde_json::to_string(&reply).unwrap_or_else(|_| "{}".to_string());
            write_http_response(&mut stream, 200, "OK", &payload)
        }
        _ => write_http_response(&mut stream, 404, "Not Found", r#"{"error":"not found"}"#),
    }
}

fn write_http_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    body: &str,
) -> std::io::Result<()> {
    let header = format!(
        "HTTP/1.1 {status} {reason}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type\r\n\
         Connection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes())?;
    stream.write_all(body.as_bytes())?;
    stream.flush()
}

/// Safe recursive-descent evaluator for simple `+ - * / ( )` expressions.
fn eval_simple_math(expr: &str) -> Option<f64> {
    let clean: String = expr.chars().filter(|c| !c.is_whitespace()).collect();
    if clean.is_empty()
        || !clean
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, '+' | '-' | '*' | '/' | '.' | '(' | ')'))
        || !clean.chars().any(|c| c.is_ascii_digit())
    {
        return None;
    }
    let bytes = clean.as_bytes();
    let mut pos = 0;
    let val = parse_expr(bytes, &mut pos)?;
    if pos == bytes.len() && val.is_finite() {
        Some(val)
    } else {
        None
    }
}

fn parse_expr(b: &[u8], pos: &mut usize) -> Option<f64> {
    let mut lhs = parse_term(b, pos)?;
    while *pos < b.len() {
        match b[*pos] {
            b'+' => {
                *pos += 1;
                lhs += parse_term(b, pos)?;
            }
            b'-' => {
                *pos += 1;
                lhs -= parse_term(b, pos)?;
            }
            _ => break,
        }
    }
    Some(lhs)
}

fn parse_term(b: &[u8], pos: &mut usize) -> Option<f64> {
    let mut lhs = parse_factor(b, pos)?;
    while *pos < b.len() {
        match b[*pos] {
            b'*' => {
                *pos += 1;
                lhs *= parse_factor(b, pos)?;
            }
            b'/' => {
                *pos += 1;
                let rhs = parse_factor(b, pos)?;
                if rhs.abs() < f64::EPSILON {
                    return None;
                }
                lhs /= rhs;
            }
            _ => break,
        }
    }
    Some(lhs)
}

fn parse_factor(b: &[u8], pos: &mut usize) -> Option<f64> {
    if *pos >= b.len() {
        return None;
    }
    if b[*pos] == b'-' {
        *pos += 1;
        return Some(-parse_factor(b, pos)?);
    }
    if b[*pos] == b'(' {
        *pos += 1;
        let inner = parse_expr(b, pos)?;
        if *pos >= b.len() || b[*pos] != b')' {
            return None;
        }
        *pos += 1;
        return Some(inner);
    }
    let start = *pos;
    while *pos < b.len() && (b[*pos].is_ascii_digit() || b[*pos] == b'.') {
        *pos += 1;
    }
    if start == *pos {
        return None;
    }
    std::str::from_utf8(&b[start..*pos]).ok()?.parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn http_roundtrip(addr: std::net::SocketAddr, req: &str) -> String {
        let mut stream = TcpStream::connect(addr).unwrap();
        stream.write_all(req.as_bytes()).unwrap();
        stream.flush().unwrap();
        let mut resp = String::new();
        stream.read_to_string(&mut resp).unwrap();
        resp
    }

    #[test]
    fn evaluates_local_firefly_queries() {
        let state = CompanionState::new();
        let math = answer_firefly_query(&state, "12 * 8 + 4");
        assert_eq!(math.reply, "12 * 8 + 4 = 100");
        assert_eq!(math.source, "calculator");

        let shield = answer_firefly_query(&state, "shield stats");
        assert!(shield.reply.contains("Lumen Shield has blocked 0 trackers"));
        assert_eq!(shield.source, "shield");
    }

    #[test]
    fn generates_native_messaging_manifest() {
        let json = native_messaging_manifest(Path::new("/usr/local/bin/lumen-companion"));
        assert!(json.contains("\"name\": \"lumen_companion\""));
        assert!(json.contains("lumen-shield@lumen.browser"));
    }

    #[test]
    fn serves_health_shield_check_and_firefly_over_loopback() {
        let listener = bind_server(0).unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let state = CompanionState::new();
            let _ = serve(listener, state);
        });

        let health = http_roundtrip(
            addr,
            "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n",
        );
        assert!(health.contains("200 OK"));
        assert!(health.contains("\"service\":\"lumen-companion\""));

        let body = r#"{"url":"https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js","source":"https://example.com","type":"script"}"#;
        let check_req = format!(
            "POST /api/shield/check HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let check_resp = http_roundtrip(addr, &check_req);
        assert!(check_resp.contains("\"blocked\":true"));
        assert!(check_resp.contains("\"trackers_blocked\":1"));

        let ask_body = r#"{"prompt":"shield"}"#;
        let ask_req = format!(
            "POST /api/firefly/ask HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            ask_body.len(),
            ask_body
        );
        let ask_resp = http_roundtrip(addr, &ask_req);
        assert!(ask_resp.contains("blocked 1 trackers"));
    }

    #[test]
    fn queries_mock_ollama_server() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buf = [0u8; 1024];
                let _ = stream.read(&mut buf);
                let body = r#"{"response":"Lumen is glowing!"}"#;
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(resp.as_bytes());
                let _ = stream.flush();
            }
        });

        let state = CompanionState {
            shield: Mutex::new(LumenShield::new()),
            ollama_url: Some(format!("http://{}", addr)),
            ollama_model: Some("llama3.2".to_string()),
        };

        let reply = answer_firefly_query(&state, "How are you?");
        assert_eq!(reply.reply, "Lumen is glowing!");
        assert_eq!(reply.source, "ollama");
        assert_eq!(reply.emotion, "happy");
    }
}
