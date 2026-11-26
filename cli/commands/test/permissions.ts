// Permission Matrix Tester for adhimail test permissions
import { c, printTable } from "../../lib/format";
import { authorize, PolicyViolationError } from "../../../workers/auth/policy";
import type { UserContext, Action } from "../../../workers/auth/roles";

interface PermissionTestEndpoint {
  name: string;
  action: Action;
  mailboxId?: string;
}

const ENDPOINTS_TO_TEST: PermissionTestEndpoint[] = [
  { name: "View Audit Log", action: "audit:view" },
  { name: "Invite Users", action: "users:manage" },
  { name: "List Users", action: "users:view" },
  { name: "Create Mailbox", action: "mailboxes:create" },
  { name: "Read Assigned Mailbox", action: "mailboxes:read", mailboxId: "primary@itzadhi.in" },
  { name: "Send from Mailbox", action: "mailboxes:send", mailboxId: "primary@itzadhi.in" },
  { name: "Manage Webhooks", action: "webhooks:manage" },
  { name: "Manage Aliases", action: "aliases:manage", mailboxId: "primary@itzadhi.in" },
  { name: "Manage Personal Keys", action: "api_keys:manage_own" },
];

export async function testPermissions(): Promise<boolean> {
  console.log(c("\nTesting Role Permission Matrix against Hierarchy...\n", "bold"));

  const assignedMap = new Map<string, "admin" | "read_write" | "read_only" | "deny">();
  assignedMap.set("primary@itzadhi.in", "read_write");

  const roles: { name: string; context: UserContext }[] = [
    {
      name: "Owner (itz.adhi206)",
      context: {
        id: "usr_owner_itzadhi206",
        username: "itz.adhi206",
        email: "itz.adhi206@gmail.com",
        role: "owner",
        status: "active",
        isPermanentOwner: true,
      },
    },
    {
      name: "Admin",
      context: {
        id: "usr_admin",
        username: "admin-user",
        email: "admin@itzadhi.in",
        role: "admin",
        status: "active",
        isPermanentOwner: false,
      },
    },
    {
      name: "Member",
      context: {
        id: "usr_member",
        username: "member-user",
        email: "member@itzadhi.in",
        role: "member",
        status: "active",
        isPermanentOwner: false,
        assignedMailboxes: assignedMap,
      },
    },
    {
      name: "Viewer",
      context: {
        id: "usr_viewer",
        username: "viewer-user",
        email: "viewer@itzadhi.in",
        role: "viewer",
        status: "active",
        isPermanentOwner: false,
        assignedMailboxes: new Map([["primary@itzadhi.in", "read_only"]]),
      },
    },
    {
      name: "API-Only (read-only key)",
      context: {
        id: "usr_api_service",
        username: "service-bot",
        email: "bot@itzadhi.in",
        role: "api_only",
        status: "active",
        isPermanentOwner: false,
        isApiOnly: true,
        apiKeyScopes: ["mailboxes:read"],
      },
    },
  ];

  const tableHeaders = ["Endpoint Action", ...roles.map((r) => r.name)];
  const tableRows: (string | number)[][] = [];

  let totalTests = 0;
  let passedTests = 0;

  for (const ep of ENDPOINTS_TO_TEST) {
    const row: (string | number)[] = [ep.name];

    for (const role of roles) {
      totalTests++;
      let allowed = false;
      try {
        authorize(role.context, ep.action, {
          type: ep.mailboxId ? "mailbox" : "workspace",
          mailboxId: ep.mailboxId,
        });
        allowed = true;
      } catch (err) {
        if (err instanceof PolicyViolationError) {
          allowed = false;
        } else {
          allowed = false;
        }
      }

      // Expected matrix rules:
      // Owner: always true
      // Admin: true for all in list
      // Member: true for read, send, aliases, personal keys; false for audit, invite, users, create mailbox, webhooks
      // Viewer: true only for read
      // API-only: true only for mailboxes:read
      let expected = false;
      if (role.context.role === "owner") expected = true;
      else if (role.context.role === "admin") expected = true;
      else if (role.context.role === "member") {
        expected = ["mailboxes:read", "mailboxes:send", "aliases:manage", "api_keys:manage_own"].includes(ep.action);
      } else if (role.context.role === "viewer") {
        expected = ep.action === "mailboxes:read";
      } else if (role.context.role === "api_only") {
        expected = ep.action === "mailboxes:read";
      }

      const isMatch = allowed === expected;
      if (isMatch) passedTests++;

      const mark = allowed ? c("ALLOW", "green") : c("DENY", "gray");
      row.push(isMatch ? mark : c(`FAIL (${allowed ? "ALLOW" : "DENY"})`, "red"));
    }

    tableRows.push(row);
  }

  printTable(tableHeaders, tableRows);

  console.log("\n" + c("─".repeat(50), "gray"));
  const allMatch = passedTests === totalTests;
  console.log(
    `Permission Matrix: ${c(`${passedTests}/${totalTests} assertions passed`, allMatch ? "green" : "red")}\n`
  );

  return allMatch;
}
