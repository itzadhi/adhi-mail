// CLI Resource Commands: mailboxes, aliases, messages, threads, rules, webhooks, users, keys, audit, send, search, tail, request
import { ApiClient } from "../lib/client";
import { c, printTable, output as formatOutput } from "../lib/format";

export class ResourceCommands {
  private client = new ApiClient();

  // --- Mailboxes ---
  async mailboxes(sub: string, args: string[], isJson: boolean): Promise<void> {
    if (sub === "list" || !sub) {
      const res = await this.client.request({ method: "GET", path: "/mailboxes" });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);

      const rows = res.data.mailboxes.map((m: any) => [
        m.id,
        m.name,
        m.email,
        m.isDefault ? "Yes" : "No",
        m.createdAt.slice(0, 10),
      ]);
      printTable(["ID", "Name", "Email", "Default", "Created"], rows);
    } else if (sub === "get") {
      const id = args[0];
      if (!id) return console.error(c("Usage: adhimail mailboxes get <id>", "red"));
      const res = await this.client.request({ method: "GET", path: `/mailboxes/${id}` });
      if (!res.ok) return this.handleError(res, isJson);
      formatOutput(res.data, isJson);
    } else if (sub === "create") {
      const [email, name] = args;
      if (!email || !name) return console.error(c("Usage: adhimail mailboxes create <email> <name>", "red"));
      const res = await this.client.request({
        method: "POST",
        path: "/mailboxes",
        body: { email, name },
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);
      console.log(c(`✓ Created mailbox ${res.data.name} (${res.data.email})`, "green"));
    } else if (sub === "delete") {
      const id = args[0];
      if (!id) return console.error(c("Usage: adhimail mailboxes delete <id>", "red"));
      const res = await this.client.request({ method: "DELETE", path: `/mailboxes/${id}` });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Deleted mailbox ${id}`, "green"));
    }
  }

  // --- Messages & Send ---
  async messages(sub: string, args: string[], isJson: boolean): Promise<void> {
    const mailboxId = args[0] || "adhi@itzadhi.in";
    if (sub === "list" || !sub) {
      const res = await this.client.request({
        method: "GET",
        path: `/mailboxes/${mailboxId}/messages`,
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);

      const rows = res.data.messages.map((m: any) => [
        m.id.slice(0, 8),
        m.sender,
        m.subject.slice(0, 30),
        m.devType || "-",
        m.date.slice(0, 16).replace("T", " "),
      ]);
      printTable(["ID", "From", "Subject", "Dev Type", "Date"], rows);
    } else if (sub === "get") {
      const id = args[1];
      if (!id) return console.error(c("Usage: adhimail messages get <mailboxId> <messageId>", "red"));
      const res = await this.client.request({
        method: "GET",
        path: `/mailboxes/${mailboxId}/messages/${id}`,
      });
      if (!res.ok) return this.handleError(res, isJson);
      formatOutput(res.data, isJson);
    } else if (sub === "delete") {
      const id = args[1];
      if (!id) return console.error(c("Usage: adhimail messages delete <mailboxId> <messageId>", "red"));
      const res = await this.client.request({
        method: "DELETE",
        path: `/mailboxes/${mailboxId}/messages/${id}`,
      });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Deleted message ${id}`, "green"));
    }
  }

  async send(args: string[], isJson: boolean): Promise<void> {
    // Usage: adhimail send <mailboxId> <to> <subject> <body>
    const [mailboxId, to, subject, ...bodyParts] = args;
    if (!mailboxId || !to || !subject) {
      console.error(c("Usage: adhimail send <mailboxId> <to> <subject> <body>", "red"));
      return;
    }
    const bodyText = bodyParts.join(" ") || "Sent from adhimail CLI";

    const res = await this.client.request({
      method: "POST",
      path: `/mailboxes/${mailboxId}/messages`,
      body: { to, subject, bodyText },
    });

    if (!res.ok) return this.handleError(res, isJson);
    if (isJson) return formatOutput(res.data, true);
    console.log(c(`✓ Sent email to ${to} (Message ID: ${res.data.id})`, "green"));
  }

  // --- Aliases ---
  async aliases(sub: string, args: string[], isJson: boolean): Promise<void> {
    const mailboxId = args[0] || "adhi@itzadhi.in";
    if (sub === "list" || !sub) {
      const res = await this.client.request({
        method: "GET",
        path: `/mailboxes/${mailboxId}/aliases`,
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);

      const rows = res.data.aliases.map((a: any) => [
        a.id.slice(0, 8),
        a.name,
        a.aliasEmail,
        a.expiresAt ? a.expiresAt.slice(0, 10) : "Never",
        a.isActive ? "Active" : "Inactive",
      ]);
      printTable(["ID", "Name", "Alias Email", "Expires", "Status"], rows);
    } else if (sub === "create") {
      const [mbId, prefix, name] = args;
      if (!mbId || !prefix) return console.error(c("Usage: adhimail aliases create <mailboxId> <prefix> [name]", "red"));
      const res = await this.client.request({
        method: "POST",
        path: `/mailboxes/${mbId}/aliases`,
        body: { prefix, name: name || prefix },
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);
      console.log(c(`✓ Created project alias ${res.data.aliasEmail}`, "green"));
    } else if (sub === "delete") {
      const [mbId, aliasId] = args;
      if (!mbId || !aliasId) return console.error(c("Usage: adhimail aliases delete <mailboxId> <aliasId>", "red"));
      const res = await this.client.request({
        method: "DELETE",
        path: `/mailboxes/${mbId}/aliases/${aliasId}`,
      });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Deleted alias ${aliasId}`, "green"));
    }
  }

  // --- Rules ---
  async rules(sub: string, args: string[], isJson: boolean): Promise<void> {
    const mailboxId = args[0] || "adhi@itzadhi.in";
    if (sub === "list" || !sub) {
      const res = await this.client.request({
        method: "GET",
        path: `/mailboxes/${mailboxId}/rules`,
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);

      const rows = res.data.rules.map((r: any) => [
        r.id.slice(0, 8),
        r.name,
        r.priority,
        r.conditions.length,
        r.actions.map((a: any) => a.type).join(", "),
      ]);
      printTable(["ID", "Name", "Priority", "Conditions", "Actions"], rows);
    } else if (sub === "delete") {
      const [mbId, ruleId] = args;
      const res = await this.client.request({
        method: "DELETE",
        path: `/mailboxes/${mbId}/rules/${ruleId}`,
      });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Deleted rule ${ruleId}`, "green"));
    }
  }

  // --- Webhooks ---
  async webhooks(sub: string, args: string[], isJson: boolean): Promise<void> {
    if (sub === "list" || !sub) {
      const res = await this.client.request({ method: "GET", path: "/webhooks" });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);

      const rows = res.data.webhooks.map((w: any) => [
        w.id.slice(0, 8),
        w.name,
        w.url,
        w.events.join(", "),
        w.isActive ? "Yes" : "No",
      ]);
      printTable(["ID", "Name", "URL", "Events", "Active"], rows);
    } else if (sub === "create") {
      const [name, url, ...events] = args;
      if (!name || !url) return console.error(c("Usage: adhimail webhooks create <name> <url> [events...]", "red"));
      const res = await this.client.request({
        method: "POST",
        path: "/webhooks",
        body: { name, url, events: events.length > 0 ? events : ["message.received"] },
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);
      console.log(c(`✓ Created webhook ${res.data.name}`, "green"));
      console.log(c(`Signing Secret: ${res.data.secret}`, "yellow"));
      console.log(c("Notice: Save this secret now; it will not be displayed again.", "gray"));
    } else if (sub === "delete") {
      const id = args[0];
      const res = await this.client.request({ method: "DELETE", path: `/webhooks/${id}` });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Deleted webhook ${id}`, "green"));
    }
  }

  // --- Users & Roles ---
  async users(sub: string, args: string[], isJson: boolean): Promise<void> {
    if (sub === "list" || !sub) {
      const res = await this.client.request({ method: "GET", path: "/users" });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);

      const rows = res.data.users.map((u: any) => [
        u.id.slice(0, 8),
        u.username,
        u.email,
        u.role,
        u.status,
      ]);
      printTable(["ID", "Username", "Email", "Role", "Status"], rows);
    } else if (sub === "invite") {
      const [email, role] = args;
      if (!email || !role) return console.error(c("Usage: adhimail users invite <email> <role>", "red"));
      const res = await this.client.request({
        method: "POST",
        path: "/users/invite",
        body: { email, role },
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);
      console.log(c(`✓ Invited ${res.data.email} as ${res.data.role}!`, "green"));
      console.log(`Invite URL: ${c(res.data.inviteUrl, "cyan")}`);
    } else if (sub === "role") {
      const [id, role] = args;
      const res = await this.client.request({
        method: "PATCH",
        path: `/users/${id}/role`,
        body: { role },
      });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Updated user role to ${role}`, "green"));
    } else if (sub === "status") {
      const [id, status] = args;
      const res = await this.client.request({
        method: "PATCH",
        path: `/users/${id}/status`,
        body: { status },
      });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Updated user status to ${status}`, "green"));
    }
  }

  // --- Keys ---
  async keys(sub: string, args: string[], isJson: boolean): Promise<void> {
    if (sub === "list" || !sub) {
      const res = await this.client.request({ method: "GET", path: "/api-keys" });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);

      const rows = res.data.keys.map((k: any) => [
        k.id.slice(0, 8),
        k.name,
        k.prefix,
        k.scopes.join(", "),
        k.lastUsedAt ? k.lastUsedAt.slice(0, 10) : "Never",
      ]);
      printTable(["ID", "Name", "Prefix", "Scopes", "Last Used"], rows);
    } else if (sub === "create") {
      const [name, ...scopes] = args;
      if (!name) return console.error(c("Usage: adhimail keys create <name> [scopes...]", "red"));
      const res = await this.client.request({
        method: "POST",
        path: "/api-keys",
        body: { name, scopes: scopes.length > 0 ? scopes : ["mailboxes:read", "mailboxes:send"] },
      });
      if (!res.ok) return this.handleError(res, isJson);
      if (isJson) return formatOutput(res.data, true);
      console.log(c(`✓ Created API key: ${res.data.name}`, "green"));
      console.log(c(`Key: ${res.data.key}`, "yellow"));
      console.log(c("Notice: Save this key now; it will never be displayed again.", "gray"));
    } else if (sub === "delete") {
      const id = args[0];
      const res = await this.client.request({ method: "DELETE", path: `/api-keys/${id}` });
      if (!res.ok) return this.handleError(res, isJson);
      console.log(c(`✓ Revoked API key ${id}`, "green"));
    }
  }

  // --- Audit ---
  async audit(args: string[], isJson: boolean): Promise<void> {
    const res = await this.client.request({ method: "GET", path: "/audit" });
    if (!res.ok) return this.handleError(res, isJson);
    if (isJson) return formatOutput(res.data, true);

    const rows = res.data.logs.map((l: any) => [
      l.id.slice(0, 8),
      l.action,
      l.resourceType,
      l.resourceId.slice(0, 12),
      l.ipAddress || "-",
      l.createdAt.slice(0, 16).replace("T", " "),
    ]);
    printTable(["ID", "Action", "Type", "Resource", "IP", "Timestamp"], rows);
  }

  // --- Search ---
  async search(args: string[], isJson: boolean): Promise<void> {
    const [mailboxId, ...queryParts] = args;
    const query = queryParts.join(" ");
    if (!mailboxId || !query) {
      console.error(c("Usage: adhimail search <mailboxId> <query>", "red"));
      return;
    }

    const res = await this.client.request({
      method: "GET",
      path: `/mailboxes/${mailboxId}/search`,
      query: { q: query },
    });

    if (!res.ok) return this.handleError(res, isJson);
    if (isJson) return formatOutput(res.data, true);

    console.log(c(`Found ${res.data.total} matching messages for "${query}":\n`, "bold"));
    const rows = res.data.results.map((m: any) => [
      m.id.slice(0, 8),
      m.sender,
      m.subject.slice(0, 35),
      m.date.slice(0, 10),
    ]);
    printTable(["ID", "From", "Subject", "Date"], rows);
  }

  // --- Tail ---
  async tail(args: string[]): Promise<void> {
    const mailboxId = args[0] || "adhi@itzadhi.in";
    console.log(c(`Tailing inbound messages for ${mailboxId}... (Ctrl+C to exit)`, "cyan"));

    let lastSeen = new Date().toISOString();
    while (true) {
      try {
        const res = await this.client.request({
          method: "GET",
          path: `/mailboxes/${mailboxId}/messages`,
          query: { limit: 5 },
        });

        if (res.ok && res.data.messages) {
          for (const msg of res.data.messages) {
            if (msg.date > lastSeen) {
              console.log(
                `[${c(msg.date.slice(11, 19), "gray")}] ${c(msg.sender, "green")} -> ${c(msg.subject, "bold")} ${msg.devType ? c(`[${msg.devType}]`, "magenta") : ""}`
              );
              lastSeen = msg.date;
            }
          }
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  // --- Request (curl-like with auto-auth) ---
  async request(args: string[], isJson: boolean): Promise<void> {
    // Usage: adhimail request <METHOD> <PATH> [BODY_JSON]
    const method = (args[0] || "GET").toUpperCase() as any;
    const path = args[1] || "/mailboxes";
    const bodyStr = args[2];
    let body = undefined;
    if (bodyStr) {
      try {
        body = JSON.parse(bodyStr);
      } catch {
        console.error(c("Error: Body must be valid JSON", "red"));
        return;
      }
    }

    const res = await this.client.request({ method, path, body });
    if (isJson || typeof res.data === "object") {
      console.log(JSON.stringify(res.data, null, 2));
    } else {
      console.log(res.data);
    }
  }

  private handleError(res: any, isJson: boolean): void {
    if (isJson) {
      formatOutput({ error: res.data?.error || "Request failed", status: res.status }, true);
    } else {
      console.error(c(`Error (${res.status}): ${res.data?.error || "Request failed"}`, "red"));
    }
  }
}
