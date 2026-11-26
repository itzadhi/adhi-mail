// Role definitions and permission matrix for Adhi Mail
// Hierarchy: Workspace > Mailbox > Alias
// Explicit deny overrides inherited allow

export type Role = "owner" | "admin" | "member" | "viewer" | "api_only";

export type Action =
  | "workspace:manage"        // delete workspace, billing, change workspace settings
  | "admins:manage"           // create/modify other admins
  | "users:manage"            // invite, suspend, revoke members/viewers/api-only
  | "users:view"              // list users in workspace
  | "audit:view"              // view audit log
  | "mailboxes:create"        // create new mailbox
  | "mailboxes:delete"        // delete existing mailbox
  | "mailboxes:manage"        // update mailbox settings
  | "mailboxes:read"          // read emails, folders, threads, attachments
  | "mailboxes:send"          // send outbound email
  | "mailboxes:delete_item"   // delete email/folder/draft
  | "aliases:manage"          // create/edit/delete aliases
  | "rules:manage"            // create/edit/delete rules
  | "webhooks:manage"         // create/edit/delete webhooks
  | "api_keys:manage"         // create/delete API keys
  | "api_keys:manage_own";    // create/delete personal API keys

export interface UserContext {
  id: string;
  email: string;
  username: string;
  role: Role;
  status: "active" | "suspended" | "revoked";
  isPermanentOwner: boolean;
  assignedMailboxes?: Map<string, "admin" | "read_write" | "read_only" | "deny">;
  apiKeyScopes?: string[];
  isApiOnly?: boolean;
}

export const PERMANENT_OWNER_USERNAME = "itz.adhi206";
export const PERMANENT_OWNER_EMAIL = "itz.adhi206@gmail.com";

/**
 * Checks if a user is the seeded immutable permanent owner.
 */
export function isPermanentOwner(user: { username?: string; email?: string }): boolean {
  const username = user.username?.toLowerCase() || "";
  const email = user.email?.toLowerCase() || "";
  return username === PERMANENT_OWNER_USERNAME || email === PERMANENT_OWNER_EMAIL;
}

/**
 * Validates whether an action is permissible given the user's role at workspace level.
 */
export function canPerformWorkspaceAction(role: Role, action: Action): boolean {
  switch (role) {
    case "owner":
      // Owner can do everything
      return true;

    case "admin":
      // Admin: cannot touch Owner, cannot create/modify Admins, cannot change workspace settings / delete workspace
      if (action === "workspace:manage" || action === "admins:manage") {
        return false;
      }
      return true;

    case "member":
      // Member can manage own rules/labels/aliases/keys, read/send mail in assigned mailboxes
      if (
        action === "mailboxes:read" ||
        action === "mailboxes:send" ||
        action === "mailboxes:delete_item" ||
        action === "aliases:manage" ||
        action === "rules:manage" ||
        action === "api_keys:manage_own"
      ) {
        return true;
      }
      return false;

    case "viewer":
      // Viewer: read-only access to assigned mailboxes/threads/search
      return action === "mailboxes:read";

    case "api_only":
      // API-only users have no ambient UI role; permissions governed strictly by API key scopes
      return false;

    default:
      return false;
  }
}
