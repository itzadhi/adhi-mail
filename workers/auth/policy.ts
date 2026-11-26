import {
  type Action,
  type UserContext,
  canPerformWorkspaceAction,
  isPermanentOwner,
} from "./roles";

export interface ResourceTarget {
  type: "workspace" | "mailbox" | "alias" | "user" | "audit";
  id?: string;
  mailboxId?: string;
}

export class PolicyViolationError extends Error {
  public status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.name = "PolicyViolationError";
    this.status = status;
  }
}

/**
 * Enforces permissions across Workspace > Mailbox > Alias hierarchy.
 * Explicit deny overrides inherited allow.
 */
export function authorize(
  user: UserContext,
  action: Action,
  target?: ResourceTarget,
): void {
  // Suspended or revoked accounts are always rejected
  if (user.status !== "active") {
    throw new PolicyViolationError("Account is suspended or revoked", 403);
  }

  // Owner check
  if (user.role === "owner" || user.isPermanentOwner) {
    return; // Owner is always authorized for all operations
  }

  // API-only user validation
  if (user.isApiOnly || user.role === "api_only") {
    if (!user.apiKeyScopes) {
      throw new PolicyViolationError("API key has no scopes granted", 403);
    }
    const hasScope = user.apiKeyScopes.some(
      (scope) => scope === "*" || scope === action,
    );
    if (!hasScope) {
      throw new PolicyViolationError(`API key lacks required scope: ${action}`, 403);
    }
    return;
  }

  // Immutable Owner Protection: No one can demote, suspend, or delete the permanent Owner
  if (target?.type === "user" && target.id) {
    if (action === "users:manage") {
      // Check if target is permanent owner
      if (
        target.id === "usr_owner_itzadhi206" ||
        target.id.toLowerCase() === "itz.adhi206" ||
        target.id.toLowerCase() === "itz.adhi206@gmail.com"
      ) {
        throw new PolicyViolationError("Cannot modify or delete the permanent Owner", 403);
      }
    }
  }

  // Mailbox-level hierarchy check
  if (target?.mailboxId) {
    const mailboxPermission = user.assignedMailboxes?.get(target.mailboxId);

    // Rule: Explicit deny overrides an inherited allow
    if (mailboxPermission === "deny") {
      throw new PolicyViolationError(`Explicit deny on mailbox: ${target.mailboxId}`, 403);
    }

    // Admins have access to all mailboxes unless explicitly denied
    if (user.role === "admin") {
      return;
    }

    // Members & Viewers must be assigned to the mailbox
    if (!mailboxPermission) {
      throw new PolicyViolationError(
        `User is not assigned to mailbox: ${target.mailboxId}`,
        403,
      );
    }

    if (mailboxPermission === "read_only" && action !== "mailboxes:read") {
      throw new PolicyViolationError(
        `Read-only permission on mailbox: ${target.mailboxId}`,
        403,
      );
    }
  }

  // Workspace-level role check
  if (!canPerformWorkspaceAction(user.role, action)) {
    throw new PolicyViolationError(
      `Role '${user.role}' cannot perform action '${action}'`,
      403,
    );
  }
}
