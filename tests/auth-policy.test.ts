import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canPerformWorkspaceAction,
  isPermanentOwner,
  PERMANENT_OWNER_USERNAME,
  PERMANENT_OWNER_EMAIL,
  type UserContext,
} from "../workers/auth/roles.ts";
import { authorize, PolicyViolationError } from "../workers/auth/policy.ts";

describe("Role Matrix & Permission Hierarchy", () => {
  it("recognizes permanent owner by username or email", () => {
    assert.equal(isPermanentOwner({ username: PERMANENT_OWNER_USERNAME }), true);
    assert.equal(isPermanentOwner({ email: PERMANENT_OWNER_EMAIL }), true);
    assert.equal(isPermanentOwner({ username: "someone_else" }), false);
  });

  it("allows permanent Owner full workspace permissions", () => {
    const ownerContext: UserContext = {
      id: "usr_owner_itzadhi206",
      username: PERMANENT_OWNER_USERNAME,
      email: PERMANENT_OWNER_EMAIL,
      role: "owner",
      status: "active",
      isPermanentOwner: true,
    };

    assert.doesNotThrow(() => authorize(ownerContext, "workspace:manage"));
    assert.doesNotThrow(() => authorize(ownerContext, "admins:manage"));
    assert.doesNotThrow(() => authorize(ownerContext, "users:manage"));
    assert.doesNotThrow(() => authorize(ownerContext, "mailboxes:create"));
  });

  it("enforces Admin boundary: cannot touch Owner, cannot manage Admins, cannot delete workspace", () => {
    const adminContext: UserContext = {
      id: "usr_admin_1",
      username: "admin1",
      email: "admin1@itzadhi.in",
      role: "admin",
      status: "active",
      isPermanentOwner: false,
    };

    // Admin can manage members and mailboxes
    assert.doesNotThrow(() => authorize(adminContext, "users:manage", { type: "user", id: "usr_member_1" }));
    assert.doesNotThrow(() => authorize(adminContext, "mailboxes:create"));

    // Admin CANNOT delete workspace or manage other admins
    assert.throws(
      () => authorize(adminContext, "workspace:manage"),
      (err: Error) => err instanceof PolicyViolationError
    );
    assert.throws(
      () => authorize(adminContext, "admins:manage"),
      (err: Error) => err instanceof PolicyViolationError
    );

    // Admin CANNOT modify or delete permanent owner
    assert.throws(
      () => authorize(adminContext, "users:manage", { type: "user", id: "usr_owner_itzadhi206" }),
      (err: Error) => err instanceof PolicyViolationError
    );
  });

  it("enforces Member boundary: assigned mailboxes only, own rules, no user management", () => {
    const assigned = new Map<string, "admin" | "read_write" | "read_only" | "deny">();
    assigned.set("assigned@itzadhi.in", "read_write");

    const memberContext: UserContext = {
      id: "usr_member_1",
      username: "member1",
      email: "member1@itzadhi.in",
      role: "member",
      status: "active",
      isPermanentOwner: false,
      assignedMailboxes: assigned,
    };

    // Allowed on assigned mailbox
    assert.doesNotThrow(() =>
      authorize(memberContext, "mailboxes:send", { type: "mailbox", mailboxId: "assigned@itzadhi.in" })
    );

    // Rejected on unassigned mailbox
    assert.throws(
      () =>
        authorize(memberContext, "mailboxes:read", { type: "mailbox", mailboxId: "unassigned@itzadhi.in" }),
      (err: Error) => err instanceof PolicyViolationError
    );

    // Rejected on user management
    assert.throws(
      () => authorize(memberContext, "users:manage"),
      (err: Error) => err instanceof PolicyViolationError
    );
  });

  it("enforces explicit deny overriding inherited allow", () => {
    const assigned = new Map<string, "admin" | "read_write" | "read_only" | "deny">();
    assigned.set("denied@itzadhi.in", "deny");

    const adminContext: UserContext = {
      id: "usr_admin_1",
      username: "admin1",
      email: "admin1@itzadhi.in",
      role: "admin",
      status: "active",
      isPermanentOwner: false,
      assignedMailboxes: assigned,
    };

    // Explicit deny overrides admin allow
    assert.throws(
      () =>
        authorize(adminContext, "mailboxes:read", { type: "mailbox", mailboxId: "denied@itzadhi.in" }),
      (err: Error) => err instanceof PolicyViolationError
    );
  });

  it("enforces Viewer read-only restrictions", () => {
    const assigned = new Map<string, "admin" | "read_write" | "read_only" | "deny">();
    assigned.set("team@itzadhi.in", "read_only");

    const viewerContext: UserContext = {
      id: "usr_viewer_1",
      username: "viewer1",
      email: "viewer1@itzadhi.in",
      role: "viewer",
      status: "active",
      isPermanentOwner: false,
      assignedMailboxes: assigned,
    };

    // Allowed to read
    assert.doesNotThrow(() =>
      authorize(viewerContext, "mailboxes:read", { type: "mailbox", mailboxId: "team@itzadhi.in" })
    );

    // Rejected from sending
    assert.throws(
      () =>
        authorize(viewerContext, "mailboxes:send", { type: "mailbox", mailboxId: "team@itzadhi.in" }),
      (err: Error) => err instanceof PolicyViolationError
    );
  });

  it("enforces API-only scoped access", () => {
    const apiContext: UserContext = {
      id: "usr_service_1",
      username: "service-bot",
      email: "bot@itzadhi.in",
      role: "api_only",
      status: "active",
      isPermanentOwner: false,
      isApiOnly: true,
      apiKeyScopes: ["mailboxes:read"],
    };

    // Allowed scoped action
    assert.doesNotThrow(() => authorize(apiContext, "mailboxes:read"));

    // Denied out-of-scope action
    assert.throws(
      () => authorize(apiContext, "mailboxes:send"),
      (err: Error) => err instanceof PolicyViolationError
    );
  });
});
