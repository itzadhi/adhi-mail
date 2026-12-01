// Rust HTTP REST Route Matcher & Response Builder for /api/*

pub fn match_route(method: &str, path: &str) -> &'static str {
    let clean = path.split('?').next().unwrap_or(path);
    match (method, clean) {
        ("GET", "/api/v1/health") | ("GET", "/api/health") => "health",
        ("GET", "/api/v1/config") | ("GET", "/api/config") => "config",
        _ if clean.starts_with("/api/v1/auth") || clean.starts_with("/api/auth") => "auth",
        _ if clean.starts_with("/api/v1/users") => "users",
        _ if clean.starts_with("/api/v1/mailboxes") => {
            if clean.contains("/aliases") {
                "aliases"
            } else if clean.contains("/rules") {
                "rules"
            } else if clean.contains("/threads") {
                "threads"
            } else if clean.contains("/search") {
                "search"
            } else if clean.contains("/messages") || clean.contains("/emails") || clean.contains("/drafts") {
                "messages"
            } else {
                "mailboxes"
            }
        }
        _ if clean.starts_with("/api/v1/webhooks") => "webhooks",
        _ if clean.starts_with("/api/v1/api-keys") => "api_keys",
        _ if clean.starts_with("/api/v1/audit") => "audit",
        _ if clean.starts_with("/api/docs") => "docs",
        _ => "not_found",
    }
}

pub fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {}
            c => out.push(c),
        }
    }
    out
}

pub fn build_config_json(domains_csv: &str) -> String {
    let domains: Vec<String> = domains_csv
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("\"{}\"", json_escape(s)))
        .collect();
    let list = if domains.is_empty() {
        "\"itzadhi.in\"".to_string()
    } else {
        domains.join(",")
    };
    format!(
        "{{\"domains\":[{}],\"emailAddresses\":[],\"runtime\":\"rust-wasm\"}}",
        list
    )
}
