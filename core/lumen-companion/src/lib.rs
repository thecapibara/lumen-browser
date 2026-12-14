use lumen_shield::{LumenShield, ShieldStats};
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const DEFAULT_PORT: u16 = 47821;
pub const MAX_REQUEST_SIZE: usize = 256 * 1024;
const CLIENT_READ_TIMEOUT: Duration = Duration::from_secs(15);
const CLIENT_WRITE_TIMEOUT: Duration = Duration::from_secs(30);

/// Shared runtime state for the Lumen Companion local service.
pub struct CompanionState {
    pub shield: Mutex<LumenShield>,
    pub ollama_url: Option<String>,
    pub ollama_model: Option<String>,
    pub auth_token: String,
}

impl Default for CompanionState {
    fn default() -> Self {
        Self::new()
    }
}

impl CompanionState {
    pub fn new() -> Self {
        Self::with_token(None)
    }

    pub fn with_token(token: Option<String>) -> Self {
        let auth_token = token
            .filter(|t| !t.is_empty())
            .or_else(|| {
                std::env::var("LUMEN_COMPANION_TOKEN")
                    .ok()
                    .filter(|t| !t.is_empty())
            })
            .unwrap_or_else(generate_random_hex_token);

        Self {
            shield: Mutex::new(LumenShield::new()),
            ollama_url: std::env::var("LUMEN_OLLAMA_URL").ok(),
            ollama_model: std::env::var("LUMEN_OLLAMA_MODEL").ok(),
            auth_token,
        }
    }

    pub fn ollama_configured(&self) -> bool {
        self.ollama_url.is_some()
    }
}

/// Generates a 32-character random hexadecimal token using OS entropy.
pub fn generate_random_hex_token() -> String {
    let mut buf = [0u8; 16];
    #[cfg(unix)]
    {
        if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
            if f.read_exact(&mut buf).is_ok() {
                return bytes_to_hex(&buf);
            }
        }
    }
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    for (idx, chunk) in buf.chunks_mut(8).enumerate() {
        let mut hasher = RandomState::new().build_hasher();
        hasher.write_usize(idx);
        let val = hasher.finish().to_le_bytes();
        chunk.copy_from_slice(&val[..chunk.len()]);
    }
    bytes_to_hex(&buf)
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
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

/// Decodes an HTTP `Transfer-Encoding: chunked` body into a plain UTF-8 string.
pub fn decode_chunked_body(raw: &str) -> Result<String, String> {
    let bytes = raw.as_bytes();
    let mut pos = 0;
    let mut out = Vec::new();

    loop {
        let rest = &bytes[pos..];
        let (line_end, sep_len) = if let Some(i) = rest.windows(2).position(|w| w == b"\r\n") {
            (i, 2)
        } else if let Some(i) = rest.iter().position(|&b| b == b'\n') {
            (i, 1)
        } else {
            return Err("malformed chunked encoding: missing chunk size line".to_string());
        };

        let size_line = std::str::from_utf8(&rest[..line_end])
            .map_err(|_| "invalid UTF-8 in chunk size".to_string())?;
        let hex_part = size_line.split(';').next().unwrap_or("").trim();
        if hex_part.is_empty() {
            return Err("malformed chunked encoding: empty chunk size".to_string());
        }
        let size = usize::from_str_radix(hex_part, 16)
            .map_err(|e| format!("invalid chunk size '{hex_part}': {e}"))?;

        pos += line_end + sep_len;
        if size == 0 {
            break;
        }
        if pos + size > bytes.len() {
            return Err("truncated chunked body".to_string());
        }
        out.extend_from_slice(&bytes[pos..pos + size]);
        pos += size;

        if bytes[pos..].starts_with(b"\r\n") {
            pos += 2;
        } else if bytes[pos..].starts_with(b"\n") {
            pos += 1;
        } else {
            return Err("malformed chunked encoding: missing CRLF after chunk data".to_string());
        }
    }

    String::from_utf8(out).map_err(|e| format!("invalid UTF-8 in decoded body: {e}"))
}

struct ParsedHttpUrl {
    host: String,
    host_port: String,
    base_path: String,
}

fn parse_http_url(base_url: &str, require_explicit_http: bool) -> Result<ParsedHttpUrl, String> {
    let trimmed = base_url.trim();
    if trimmed.is_empty() {
        return Err("empty Ollama URL".to_string());
    }
    if trimmed.get(..8).is_some_and(|p| p.eq_ignore_ascii_case("https://")) {
        return Err("https:// is not supported for Ollama URLs; use http://".to_string());
    }

    let without_scheme = if let Some(prefix) = trimmed.get(..7) {
        if prefix.eq_ignore_ascii_case("http://") {
            &trimmed[7..]
        } else if trimmed.contains("://") {
            return Err("unsupported URL scheme; only http:// is supported".to_string());
        } else if require_explicit_http {
            return Err("baseUrl must start with http://".to_string());
        } else {
            trimmed
        }
    } else if require_explicit_http {
        return Err("baseUrl must start with http://".to_string());
    } else {
        trimmed
    };

    let (authority, path_suffix) = without_scheme.split_once('/').unwrap_or((without_scheme, ""));
    if authority.is_empty() || authority.contains('@') {
        return Err("invalid host in Ollama URL".to_string());
    }

    let (host, host_port) = if let Some((h, port_str)) = authority.rsplit_once(':') {
        if h.is_empty() || port_str.parse::<u16>().is_err() {
            return Err(format!("invalid host/port '{authority}' in Ollama URL"));
        }
        (h.to_string(), authority.to_string())
    } else {
        (authority.to_string(), format!("{authority}:11434"))
    };

    let trimmed_path = path_suffix.trim_end_matches('/');
    let base_path = if trimmed_path.is_empty() {
        String::new()
    } else {
        format!("/{trimmed_path}")
    };

    Ok(ParsedHttpUrl {
        host,
        host_port,
        base_path,
    })
}

fn validate_local_base_url(base_url: &str) -> Result<String, String> {
    let parsed = parse_http_url(base_url, true)?;
    if !parsed.host.eq_ignore_ascii_case("127.0.0.1")
        && !parsed.host.eq_ignore_ascii_case("localhost")
    {
        return Err("baseUrl host must be 127.0.0.1 or localhost".to_string());
    }
    Ok(base_url.trim().to_string())
}

fn http_request_ollama(
    base_url: &str,
    method: &str,
    api_path: &str,
    body: Option<&str>,
) -> Result<String, String> {
    let parsed = parse_http_url(base_url, false)?;
    let full_path = format!("{}{}", parsed.base_path, api_path);

    let mut stream = TcpStream::connect(&parsed.host_port)
        .map_err(|e| format!("connect {}: {e}", parsed.host_port))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(12)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let req = if let Some(payload) = body {
        format!(
            "{method} {full_path} HTTP/1.1\r\n\
             Host: {}\r\n\
             Content-Type: application/json\r\n\
             Content-Length: {}\r\n\
             Connection: close\r\n\r\n{}",
            parsed.host_port,
            payload.len(),
            payload
        )
    } else {
        format!(
            "{method} {full_path} HTTP/1.1\r\n\
             Host: {}\r\n\
             Connection: close\r\n\r\n",
            parsed.host_port
        )
    };

    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("write: {e}"))?;
    stream.flush().map_err(|e| format!("flush: {e}"))?;

    let mut raw = String::new();
    stream
        .read_to_string(&mut raw)
        .map_err(|e| format!("read: {e}"))?;

    let (header_block, raw_body) = raw
        .split_once("\r\n\r\n")
        .or_else(|| raw.split_once("\n\n"))
        .ok_or_else(|| "malformed HTTP response".to_string())?;

    let mut header_lines = header_block.lines();
    let status_line = header_lines
        .next()
        .ok_or_else(|| "missing HTTP status line".to_string())?;
    let status_code: u16 = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| format!("invalid HTTP status line: {status_line}"))?;

    let is_chunked = header_lines.any(|line| {
        if let Some((k, v)) = line.split_once(':') {
            k.trim().eq_ignore_ascii_case("transfer-encoding")
                && v.to_ascii_lowercase().contains("chunked")
        } else {
            false
        }
    });

    let decoded_body = if is_chunked {
        decode_chunked_body(raw_body)?
    } else {
        raw_body.to_string()
    };

    if !(200..300).contains(&status_code) {
        return Err(format!("Ollama returned HTTP {status_code}"));
    }

    Ok(decoded_body)
}

/// Calls a local Ollama `/api/generate` endpoint over plain HTTP/1.1 (`std::net::TcpStream`).
pub fn query_ollama(base_url: &str, model: &str, prompt: &str) -> Result<String, String> {
    let body = serde_json::json!({
        "model": model,
        "prompt": prompt,
        "stream": false
    })
    .to_string();

    let json_body = http_request_ollama(base_url, "POST", "/api/generate", Some(&body))?;
    let parsed: serde_json::Value =
        serde_json::from_str(&json_body).map_err(|e| format!("invalid JSON: {e}"))?;
    let reply = parsed
        .get("response")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "empty response from Ollama".to_string())?;

    Ok(reply.to_string())
}

/// Fetches available models from a local Ollama `/api/tags` endpoint.
pub fn fetch_ollama_tags(base_url: &str) -> Result<String, String> {
    let body = http_request_ollama(base_url, "GET", "/api/tags", None)?;
    let _: serde_json::Value =
        serde_json::from_str(&body).map_err(|e| format!("invalid JSON from Ollama: {e}"))?;
    Ok(body)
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

/// Runs the multi-threaded accept loop for `lumen-companion`.
pub fn serve(listener: TcpListener, state: impl Into<Arc<CompanionState>>) -> std::io::Result<()> {
    let state: Arc<CompanionState> = state.into();
    for stream in listener.incoming() {
        let Ok(stream) = stream else { continue };
        let state = Arc::clone(&state);
        std::thread::spawn(move || {
            let _ = handle_connection(stream, &state);
        });
    }
    Ok(())
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                    if let Ok(val) = u8::from_str_radix(hex, 16) {
                        out.push(val);
                        i += 3;
                        continue;
                    }
                }
                out.push(b'%');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn get_query_param(query: &str, name: &str) -> Option<String> {
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        if percent_decode(k) == name {
            return Some(percent_decode(v));
        }
    }
    None
}

fn handle_connection(mut stream: TcpStream, state: &CompanionState) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(CLIENT_READ_TIMEOUT));
    let _ = stream.set_write_timeout(Some(CLIENT_WRITE_TIMEOUT));

    let limited = stream.try_clone()?.take((MAX_REQUEST_SIZE + 1) as u64);
    let mut reader = BufReader::new(limited);
    let mut total_bytes_read: usize = 0;

    let mut request_line = String::new();
    let n = reader.read_line(&mut request_line)?;
    if n == 0 {
        return Ok(());
    }
    total_bytes_read += n;
    if total_bytes_read > MAX_REQUEST_SIZE {
        return write_http_response(
            &mut stream,
            413,
            "Payload Too Large",
            r#"{"error":"request too large"}"#,
        );
    }

    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return write_http_response(&mut stream, 400, "Bad Request", r#"{"error":"bad request"}"#);
    }
    let method = parts[0];
    let (path, query) = parts[1].split_once('?').unwrap_or((parts[1], ""));

    let mut content_length: usize = 0;
    let mut bad_content_length = false;
    let mut has_origin = false;
    let mut provided_token: Option<String> = None;

    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line)?;
        total_bytes_read += n;
        if total_bytes_read > MAX_REQUEST_SIZE {
            return write_http_response(
                &mut stream,
                413,
                "Payload Too Large",
                r#"{"error":"request too large"}"#,
            );
        }
        if n == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim();
            let val = v.trim();
            if key.eq_ignore_ascii_case("origin") {
                has_origin = true;
            } else if key.eq_ignore_ascii_case("x-lumen-token") {
                provided_token = Some(val.to_string());
            } else if key.eq_ignore_ascii_case("content-length") {
                match val.parse::<usize>() {
                    Ok(len) => content_length = len,
                    Err(_) => bad_content_length = true,
                }
            }
        }
    }

    if has_origin {
        return write_http_response(
            &mut stream,
            403,
            "Forbidden",
            r#"{"error":"origin header not allowed"}"#,
        );
    }

    let token_valid = provided_token
        .as_deref()
        .filter(|t| !t.is_empty())
        .is_some_and(|t| {
            !state.auth_token.is_empty()
                && constant_time_eq(t.as_bytes(), state.auth_token.as_bytes())
        });
    if !token_valid {
        return write_http_response(
            &mut stream,
            401,
            "Unauthorized",
            r#"{"error":"unauthorized"}"#,
        );
    }

    if bad_content_length {
        return write_http_response(
            &mut stream,
            400,
            "Bad Request",
            r#"{"error":"invalid content-length"}"#,
        );
    }

    if total_bytes_read
        .checked_add(content_length)
        .is_none_or(|total| total > MAX_REQUEST_SIZE)
    {
        return write_http_response(
            &mut stream,
            413,
            "Payload Too Large",
            r#"{"error":"request too large"}"#,
        );
    }

    let mut body = vec![0u8; content_length];
    if !body.is_empty() {
        reader.read_exact(&mut body)?;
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
        ("GET", "/api/ollama/tags") => {
            let target_url = match get_query_param(query, "baseUrl") {
                Some(raw) if !raw.trim().is_empty() => match validate_local_base_url(&raw) {
                    Ok(valid) => valid,
                    Err(msg) => {
                        let payload = serde_json::json!({ "error": msg }).to_string();
                        return write_http_response(&mut stream, 400, "Bad Request", &payload);
                    }
                },
                _ => state
                    .ollama_url
                    .clone()
                    .unwrap_or_else(|| "http://127.0.0.1:11434".to_string()),
            };

            match fetch_ollama_tags(&target_url) {
                Ok(json_body) => write_http_response(&mut stream, 200, "OK", &json_body),
                Err(err) => {
                    let payload = serde_json::json!({ "error": err }).to_string();
                    write_http_response(&mut stream, 502, "Bad Gateway", &payload)
                }
            }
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
        let state = CompanionState::with_token(Some("test-token".to_string()));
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
    fn enforces_origin_and_token_auth_and_serves_endpoints() {
        let listener = bind_server(0).unwrap();
        let addr = listener.local_addr().unwrap();
        let token = "secret-test-token-1234";
        std::thread::spawn(move || {
            let state = CompanionState::with_token(Some(token.to_string()));
            let _ = serve(listener, state);
        });

        // 401 when X-Lumen-Token is missing
        let missing_tok = http_roundtrip(
            addr,
            "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n",
        );
        assert!(missing_tok.starts_with("HTTP/1.1 401 Unauthorized"));

        // 401 when X-Lumen-Token is wrong
        let bad_tok = http_roundtrip(
            addr,
            "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Lumen-Token: wrong-token\r\nConnection: close\r\n\r\n",
        );
        assert!(bad_tok.starts_with("HTTP/1.1 401 Unauthorized"));

        // 403 when Origin header is present (case-insensitive), even with valid token
        let with_origin = http_roundtrip(
            addr,
            &format!(
                "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\norigin: https://evil.example\r\nX-Lumen-Token: {token}\r\nConnection: close\r\n\r\n"
            ),
        );
        assert!(with_origin.starts_with("HTTP/1.1 403 Forbidden"));

        // 200 with valid token and no Origin, and no permissive CORS headers
        let health = http_roundtrip(
            addr,
            &format!(
                "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Lumen-Token: {token}\r\nConnection: close\r\n\r\n"
            ),
        );
        assert!(health.starts_with("HTTP/1.1 200 OK"));
        assert!(health.contains("\"service\":\"lumen-companion\""));
        assert!(!health.contains("Access-Control-Allow-Origin"));

        let body = r#"{"url":"https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js","source":"https://example.com","type":"script"}"#;
        let check_req = format!(
            "POST /api/shield/check HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Lumen-Token: {token}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let check_resp = http_roundtrip(addr, &check_req);
        assert!(check_resp.starts_with("HTTP/1.1 200 OK"));
        assert!(check_resp.contains("\"blocked\":true"));
        assert!(check_resp.contains("\"trackers_blocked\":1"));

        let ask_body = r#"{"prompt":"shield"}"#;
        let ask_req = format!(
            "POST /api/firefly/ask HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Lumen-Token: {token}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            ask_body.len(),
            ask_body
        );
        let ask_resp = http_roundtrip(addr, &ask_req);
        assert!(ask_resp.starts_with("HTTP/1.1 200 OK"));
        assert!(ask_resp.contains("blocked 1 trackers"));
    }

    #[test]
    fn decodes_chunked_bodies_and_rejects_malformed() {
        let chunked = "5\r\nHello\r\n7\r\n, world\r\n1;ext=1\r\n!\r\n0\r\n\r\n";
        assert_eq!(decode_chunked_body(chunked).unwrap(), "Hello, world!");

        let empty_chunked = "0\r\n\r\n";
        assert_eq!(decode_chunked_body(empty_chunked).unwrap(), "");

        assert!(decode_chunked_body("ZZ\r\nbad\r\n0\r\n\r\n").is_err());
        assert!(decode_chunked_body("10\r\nshort\r\n0\r\n\r\n").is_err());
    }

    #[test]
    fn queries_mock_ollama_server_and_proxies_tags() {
        let ollama_listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let ollama_addr = ollama_listener.local_addr().unwrap();

        std::thread::spawn(move || {
            for _ in 0..2 {
                if let Ok((mut stream, _)) = ollama_listener.accept() {
                    let mut buf = [0u8; 2048];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    if req.starts_with("GET /api/tags") {
                        let part1 = r#"{"models":[{"name":"llama3.2"}]}"#;
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:x}\r\n{}\r\n0\r\n\r\n",
                            part1.len(),
                            part1
                        );
                        let _ = stream.write_all(resp.as_bytes());
                    } else {
                        let body = r#"{"response":"Lumen is glowing!"}"#;
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            body.len(),
                            body
                        );
                        let _ = stream.write_all(resp.as_bytes());
                    }
                    let _ = stream.flush();
                }
            }
        });

        let state = CompanionState {
            shield: Mutex::new(LumenShield::new()),
            ollama_url: Some(format!("http://{}", ollama_addr)),
            ollama_model: Some("llama3.2".to_string()),
            auth_token: "test-token".to_string(),
        };

        let reply = answer_firefly_query(&state, "How are you?");
        assert_eq!(reply.reply, "Lumen is glowing!");
        assert_eq!(reply.source, "ollama");
        assert_eq!(reply.emotion, "happy");

        // Reject https:// clearly
        let https_err = query_ollama("https://127.0.0.1:11434", "llama3.2", "hi").unwrap_err();
        assert!(https_err.contains("https://"));

        // Proxy GET /api/ollama/tags via companion server with ?baseUrl=
        let comp_listener = bind_server(0).unwrap();
        let comp_addr = comp_listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let _ = serve(comp_listener, CompanionState::with_token(Some("tag-tok".to_string())));
        });

        let tags_req = format!(
            "GET /api/ollama/tags?baseUrl=http%3A%2F%2F127.0.0.1%3A{} HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Lumen-Token: tag-tok\r\nConnection: close\r\n\r\n",
            ollama_addr.port()
        );
        let tags_resp = http_roundtrip(comp_addr, &tags_req);
        assert!(tags_resp.starts_with("HTTP/1.1 200 OK"));
        assert!(tags_resp.contains("llama3.2"));

        // Reject non-local baseUrl
        let ssrf_req = "GET /api/ollama/tags?baseUrl=http://example.com:11434 HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Lumen-Token: tag-tok\r\nConnection: close\r\n\r\n";
        let ssrf_resp = http_roundtrip(comp_addr, ssrf_req);
        assert!(ssrf_resp.starts_with("HTTP/1.1 400 Bad Request"));
    }
}
