// Authentication, Authorization & Security Middleware for Adhi Mail API
import type { Context, Next } from "hono";
import type { Env } from "../types";
import { Database } from "../db/client";
import { verifySessionToken, hashApiKey, constantTimeEqual } from "../auth/tokens";
import {
  type UserContext,
  type Action,
  isPermanentOwner,
  PERMANENT_OWNER_EMAIL,
  PERMANENT_OWNER_USERNAME,
} from "../auth/roles";
import { authorize, type ResourceTarget, PolicyViolationError } from "../auth/policy";
import { rustAuthorize } from "../rust/bridge";

const AUTH_COOKIE = "adhi_session";

export interface ApiContext {
  Bindings: Env;
  Variables: {
    user: UserContext;
    requestId: string;
    db: Database;
  };
}

export async function securityHeadersMiddleware(c: Context<ApiContext>, next: Next) {
  const reqId = c.req.header("X-Request-Id") || crypto.randomUUID();
  c.set("requestId", reqId);
  c.set("db", new Database(c.env.DB));

  await next();

  c.header("X-Request-Id", reqId);
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function csrfProtectionMiddleware(c: Context<ApiContext>, next: Next) {
  if (SAFE_METHODS.has(c.req.method)) {
    return next();
  }

  // Only enforce Origin checks when browser cookie auth is present (API keys/Bearer tokens are immune to CSRF)
  const hasBearer = Boolean(c.req.header("Authorization") || c.req.header("X-Adhi-API-Key"));
  const hasSessionCookie = Boolean(parseCookie(c.req.header("Cookie"), AUTH_COOKIE));
  if (!hasBearer && hasSessionCookie) {
    const reqOrigin = new URL(c.req.url).origin;
    const originHeader = c.req.header("Origin");
    const refererHeader = c.req.header("Referer");

    let callerOrigin: string | null = null;
    if (originHeader) {
      callerOrigin = originHeader;
    } else if (refererHeader) {
      try {
        callerOrigin = new URL(refererHeader).origin;
      } catch {
        callerOrigin = null;
      }
    }

    const isAllowedLocal =
      callerOrigin !== null &&
      (callerOrigin.startsWith("http://localhost:") ||
        callerOrigin.startsWith("http://127.0.0.1:") ||
        callerOrigin === "http://localhost");

    if (callerOrigin && callerOrigin !== reqOrigin && !isAllowedLocal) {
      return c.json({ error: "Cross-site state mutation blocked", code: "CSRF_REJECTED" }, 403);
    }
  }

  return next();
}

export async function rateLimitMiddleware(c: Context<ApiContext>, next: Next) {
  // Rate limiting using KV (60 requests per minute per IP / token)
  const clientIp = c.req.header("cf-connecting-ip") || "127.0.0.1";
  const nowMinute = Math.floor(Date.now() / 60000);
  const rateLimitKey = `ratelimit:${clientIp}:${nowMinute}`;

  if (c.env.KV) {
    try {
      const current = await c.env.KV.get(rateLimitKey);
      const count = current ? parseInt(current, 10) : 0;
      if (count > 120) {
        return c.json({ error: "Rate limit exceeded. Please wait a minute.", code: "RATE_LIMITED" }, 429);
      }
      await c.env.KV.put(rateLimitKey, String(count + 1), { expirationTtl: 120 });
    } catch {
      // KV rate limit non-fatal if KV transiently unavailable
    }
  }

  await next();
}

function extractBearer(header: string | undefined): string | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (trimmed.startsWith("Bearer ")) return trimmed.slice(7).trim();
  return trimmed;
}

function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : null;
}

export async function authMiddleware(c: Context<ApiContext>, next: Next) {
  const db = c.get("db") || new Database(c.env.DB);
  const authHeader = c.req.header("Authorization") || c.req.header("X-Adhi-API-Key");
  const bearerToken = extractBearer(authHeader);
  const sessionCookie = parseCookie(c.req.header("Cookie"), AUTH_COOKIE);
  const cfAccessEmail = c.req.header("cf-access-authenticated-user-email");

  let userContext: UserContext | null = null;

  // 0. Check Cloudflare Access (Zero Trust)
  if (cfAccessEmail) {
    const email = cfAccessEmail.toLowerCase().trim();
    let userRow = await db.getUserByEmail(email);
    if (!userRow && email === PERMANENT_OWNER_EMAIL) {
      userRow = await db.getUserById("usr_owner_itzadhi206");
    }
    if (userRow && userRow.status === "active") {
      userContext = {
        id: userRow.id,
        email: userRow.email,
        username: userRow.username,
        role: userRow.role,
        status: userRow.status,
        isPermanentOwner: isPermanentOwner(userRow),
      };
    }
  }

  // 1. Check Superuser ADHI_API_KEY
  if (bearerToken && c.env.ADHI_API_KEY && constantTimeEqual(bearerToken, c.env.ADHI_API_KEY)) {
    userContext = {
      id: "usr_owner_itzadhi206",
      email: PERMANENT_OWNER_EMAIL,
      username: PERMANENT_OWNER_USERNAME,
      role: "owner",
      status: "active",
      isPermanentOwner: true,
      apiKeyScopes: ["*"],
    };
  }

  // 2. Check Database Scoped API Key
  if (!userContext && bearerToken && c.env.ADHI_AUTH_SECRET) {
    const keyHash = await hashApiKey(c.env.ADHI_AUTH_SECRET, bearerToken);
    const keyRecord = await db.getApiKeyByHash(keyHash);
    if (keyRecord) {
      if (!keyRecord.expires_at || new Date(keyRecord.expires_at).getTime() > Date.now()) {
        const userRow = await db.getUserById(keyRecord.user_id);
        if (userRow && userRow.status === "active") {
          let scopes: string[] = [];
          try {
            scopes = JSON.parse(keyRecord.scopes_json);
          } catch {
            scopes = [];
          }

          userContext = {
            id: userRow.id,
            email: userRow.email,
            username: userRow.username,
            role: userRow.role,
            status: userRow.status,
            isPermanentOwner: isPermanentOwner(userRow),
            apiKeyScopes: scopes,
            isApiOnly: userRow.role === "api_only",
          };

          // Touch last used async
          c.executionCtx?.waitUntil(
            db.touchApiKey(keyRecord.id, c.req.header("cf-connecting-ip") || "unknown")
          );
        }
      }
    }
  }

  // 3. Check Session Cookie (including global session revocation check)
  if (!userContext && sessionCookie && c.env.ADHI_AUTH_SECRET) {
    const session = await verifySessionToken(c.env.ADHI_AUTH_SECRET, sessionCookie);
    if (session) {
      let revoked = false;
      if (c.env.KV) {
        try {
          const revokedBefore = await c.env.KV.get(`revoked_before:${session.userId}`);
          if (revokedBefore && (session.iat ?? 0) < parseInt(revokedBefore, 10)) {
            revoked = true;
          }
        } catch {
          // ignore transient KV error
        }
      }
      if (!revoked) {
        const userRow = await db.getUserById(session.userId);
        if (userRow && userRow.status === "active") {
          userContext = {
            id: userRow.id,
            email: userRow.email,
            username: userRow.username,
            role: userRow.role,
            status: userRow.status,
            isPermanentOwner: isPermanentOwner(userRow),
          };
        }
      }
    }
  }

  // 4. Default Deny: If not authenticated, return 401
  if (!userContext) {
    return c.json({ error: "Authentication required", code: "UNAUTHORIZED" }, 401);
  }

  // 5. Load mailbox-level permissions (Workspace > Mailbox > Alias hierarchy)
  if (!userContext.isPermanentOwner && userContext.role !== "owner") {
    try {
      const perms = await c.env.DB.prepare(
        "SELECT mailbox_id, permission FROM mailbox_members WHERE user_id = ?1"
      )
        .bind(userContext.id)
        .all<{ mailbox_id: string; permission: string }>();

      const map = new Map<string, "admin" | "read_write" | "read_only" | "deny">();
      for (const row of perms.results || []) {
        const perm =
          row.permission === "allow"
            ? "read_write"
            : (row.permission as "admin" | "read_write" | "read_only" | "deny");
        map.set(row.mailbox_id, perm);
      }
      userContext.assignedMailboxes = map;
    } catch {
      userContext.assignedMailboxes = new Map();
    }
  }

  c.set("user", userContext);
  await next();
}

export function requirePermission(action: Action, getTarget?: (c: Context<ApiContext>) => ResourceTarget) {
  return async (c: Context<ApiContext>, next: Next) => {
    const user = c.get("user");
    if (!user) {
      return c.json({ error: "Authentication required", code: "UNAUTHORIZED" }, 401);
    }

    const target = getTarget ? getTarget(c) : undefined;
    try {
      const mbPerm = target?.mailboxId
        ? (user.assignedMailboxes?.get(target.mailboxId) || "none")
        : "";
      const verdict = rustAuthorize({
        role: user.role,
        status: user.status,
        isOwner: user.isPermanentOwner,
        action,
        mailboxPerm: mbPerm,
        targetUserId: target?.type === "user" ? target.id : "",
        scopes: user.apiKeyScopes,
      });
      if (!verdict.allowed) {
        return c.json({ error: verdict.reason, code: "FORBIDDEN" }, 403);
      }
      authorize(user, action, target);
    } catch (err) {
      if (err instanceof PolicyViolationError) {
        return c.json({ error: err.message, code: "FORBIDDEN" }, err.status as any);
      }
      return c.json({ error: "Access denied", code: "FORBIDDEN" }, 403);
    }

    await next();
  };
}
