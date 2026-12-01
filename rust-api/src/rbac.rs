// Rust RBAC & Workspace > Mailbox > Alias Authorization Engine

pub struct AuthVerdict {
    pub allowed: bool,
    pub reason: &'static str,
}

pub fn can_role_perform_action(role: &str, action: &str) -> bool {
    match role {
        "owner" => true,
        "admin" => !matches!(action, "workspace:manage" | "admins:manage"),
        "member" => matches!(
            action,
            "mailboxes:read"
                | "mailboxes:send"
                | "mailboxes:delete_item"
                | "aliases:manage"
                | "rules:manage"
                | "api_keys:manage_own"
        ),
        "viewer" => action == "mailboxes:read",
        _ => false,
    }
}

pub fn authorize(
    role: &str,
    status: &str,
    is_owner: bool,
    action: &str,
    mailbox_perm: &str,
    target_user_id: &str,
    scopes_csv: &str,
) -> AuthVerdict {
    if status != "active" {
        return AuthVerdict {
            allowed: false,
            reason: "Account is suspended or revoked",
        };
    }

    if is_owner || role == "owner" {
        return AuthVerdict {
            allowed: true,
            reason: "Owner allowed",
        };
    }

    if role == "api_only" {
        if scopes_csv.is_empty() {
            return AuthVerdict {
                allowed: false,
                reason: "API key has no scopes granted",
            };
        }
        let ok = scopes_csv
            .split(',')
            .map(str::trim)
            .any(|s| s == "*" || s == action);
        return if ok {
            AuthVerdict {
                allowed: true,
                reason: "API key scope matched",
            }
        } else {
            AuthVerdict {
                allowed: false,
                reason: "API key lacks required scope",
            }
        };
    }

    if action == "users:manage"
        && (target_user_id == "usr_owner_itzadhi206"
            || target_user_id.eq_ignore_ascii_case("itz.adhi206")
            || target_user_id.eq_ignore_ascii_case("itz.adhi206@gmail.com"))
    {
        return AuthVerdict {
            allowed: false,
            reason: "Cannot modify or delete the permanent Owner",
        };
    }

    if !mailbox_perm.is_empty() {
        if mailbox_perm == "deny" {
            return AuthVerdict {
                allowed: false,
                reason: "Explicit deny on mailbox",
            };
        }
        if role == "admin" {
            return AuthVerdict {
                allowed: true,
                reason: "Admin mailbox access",
            };
        }
        if mailbox_perm == "none" {
            return AuthVerdict {
                allowed: false,
                reason: "User is not assigned to mailbox",
            };
        }
        if mailbox_perm == "read_only" && action != "mailboxes:read" {
            return AuthVerdict {
                allowed: false,
                reason: "Read-only permission on mailbox",
            };
        }
    }

    if can_role_perform_action(role, action) {
        AuthVerdict {
            allowed: true,
            reason: "Authorized",
        }
    } else {
        AuthVerdict {
            allowed: false,
            reason: "Insufficient role permissions",
        }
    }
}
