// Pure-Rust Developer Notification Parser (strict OTP extraction + CI/CD provider detection)

const OTP_KEYWORDS: &[&str] = &[
    "otp",
    "verification",
    "verify",
    "passcode",
    "security code",
    "login code",
    "one-time",
    "2fa",
    "two-factor",
    "pin",
];

pub fn extract_otp(text: &str) -> Option<String> {
    let lower = text.to_ascii_lowercase();
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_digit() {
            let start = i;
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            let len = i - start;
            let prev_ok = start == 0 || !bytes[start - 1].is_ascii_alphanumeric();
            let next_ok = i == bytes.len() || !bytes[i].is_ascii_alphanumeric();
            // Reject CSS hex (#123456)
            let not_hex = start == 0 || bytes[start - 1] != b'#';
            if (4..=8).contains(&len) && prev_ok && next_ok && not_hex {
                let win_start = start.saturating_sub(48);
                let win_end = (i + 48).min(lower.len());
                let window = &lower[win_start..win_end];
                if OTP_KEYWORDS.iter().any(|kw| window.contains(kw)) {
                    return Some(text[start..i].to_string());
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

pub fn parse_dev_notification_json(subject: &str, from: &str, body: &str) -> String {
    let from_l = from.to_ascii_lowercase();
    let subj_l = subject.to_ascii_lowercase();
    let body_l = body.to_ascii_lowercase();

    let provider = if from_l.contains("github.com") || body_l.contains("github.com/") {
        Some("github")
    } else if from_l.contains("gitlab") {
        Some("gitlab")
    } else if from_l.contains("sentry.io") {
        Some("sentry")
    } else if from_l.contains("vercel") || from_l.contains("zeit.co") {
        Some("vercel")
    } else if from_l.contains("cloudflare") {
        Some("cloudflare")
    } else if from_l.contains("pagerduty") {
        Some("pagerduty")
    } else if from_l.contains("jira") || from_l.contains("atlassian") {
        Some("jira")
    } else {
        None
    };

    let status = if subj_l.contains("failed") || subj_l.contains("error") {
        Some("failed")
    } else if subj_l.contains("passed") || subj_l.contains("success") || subj_l.contains("deployed") {
        Some("success")
    } else if provider == Some("sentry") || provider == Some("pagerduty") {
        Some("triggered")
    } else {
        None
    };

    let combined = format!("{}\n{}", subject, body);
    let otp = extract_otp(&combined);

    let p_json = provider.map(|p| format!("\"{}\"", p)).unwrap_or_else(|| "null".to_string());
    let s_json = status.map(|s| format!("\"{}\"", s)).unwrap_or_else(|| "null".to_string());
    let o_json = otp.map(|o| format!("\"{}\"", o)).unwrap_or_else(|| "null".to_string());

    format!(
        "{{\"provider\":{},\"status\":{},\"otpCode\":{}}}",
        p_json, s_json, o_json
    )
}
