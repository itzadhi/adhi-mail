#!/usr/bin/env node
// adhimail CLI - The developer-first command-line tool for Adhi Mail

import { loginCommand, logoutCommand, whoamiCommand } from "../commands/auth";
import { ResourceCommands } from "../commands/resources";
import { loadConfig, saveConfig } from "../lib/config-store";
import { c } from "../lib/format";
import { runTestCollection } from "../commands/test/runner";
import { generateTestCollection } from "../commands/test/generator";
import { testPermissions } from "../commands/test/permissions";

const VERSION = "1.0.0";

const HELP_TEXT = `
${c("adhimail", "bold")} v${VERSION} - Professional Developer Email Platform CLI

${c("USAGE", "bold")}
  $ adhimail <command> [subcommand] [arguments] [flags]

${c("AUTHENTICATION", "bold")}
  login [email]           Sign in via email verification code (OTP)
  logout                  Log out and clear session credentials
  whoami                  Display active user profile and roles

${c("CONFIGURATION", "bold")}
  config get <key>        Read a config setting (apiUrl, apiKey, format)
  config set <key> <val>  Update a config setting
  config list             List all current configuration values

${c("MAILBOX & EMAIL OPERATIONS", "bold")}
  mailboxes [list|get|create|delete]
  messages [list|get|delete] <mailboxId> [id]
  send <mailboxId> <to> <subject> <body>
  search <mailboxId> <query>
  tail [mailboxId]        Stream live incoming events in real-time

${c("DEVELOPER PRODUCTIVITY", "bold")}
  aliases [list|create|delete] <mailboxId> [prefix]
  rules [list|delete] <mailboxId> [ruleId]
  webhooks [list|create|delete] [name] [url]
  users [list|invite|role|status]
  keys [list|create|delete] [name] [scopes...]
  audit                   Inspect privileged audit log entries
  request <METHOD> <PATH> [BODY_JSON]  Execute raw authenticated request

${c("TESTING SUITE", "bold")}
  test run <file.json>    Execute API test collection with assertions & latency checks
  test generate [output]  Generate test collection from OpenAPI 3.1 specification
  test permissions        Verify complete permission matrix across all 5 roles

${c("FLAGS", "bold")}
  --json                  Output raw JSON response
  --help, -h              Show this help reference
  --version, -v           Show version information
`;

async function main() {
  const args = process.argv.slice(2);
  const isJson = args.includes("--json");
  const filteredArgs = args.filter((a) => a !== "--json" && a !== "-j");

  const cmd = filteredArgs[0]?.toLowerCase();
  const sub = filteredArgs[1]?.toLowerCase();
  const rest = filteredArgs.slice(2);

  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(HELP_TEXT);
    process.exit(0);
  }

  if (cmd === "--version" || cmd === "-v" || cmd === "version") {
    console.log(`adhimail v${VERSION}`);
    process.exit(0);
  }

  const resources = new ResourceCommands();

  try {
    switch (cmd) {
      case "login":
        await loginCommand(filteredArgs.slice(1), isJson);
        break;

      case "logout":
        await logoutCommand(isJson);
        break;

      case "whoami":
        await whoamiCommand(isJson);
        break;

      case "config":
        if (sub === "get" && rest[0]) {
          const cfg = loadConfig();
          console.log((cfg as any)[rest[0]] ?? "");
        } else if (sub === "set" && rest[0] && rest[1]) {
          saveConfig({ [rest[0]]: rest[1] });
          console.log(c(`✓ Config ${rest[0]} updated`, "green"));
        } else {
          console.log(JSON.stringify(loadConfig(), null, 2));
        }
        break;

      case "mailboxes":
        await resources.mailboxes(sub, rest, isJson);
        break;

      case "messages":
        await resources.messages(sub, rest, isJson);
        break;

      case "send":
        await resources.send(filteredArgs.slice(1), isJson);
        break;

      case "aliases":
        await resources.aliases(sub, rest, isJson);
        break;

      case "rules":
        await resources.rules(sub, rest, isJson);
        break;

      case "webhooks":
        await resources.webhooks(sub, rest, isJson);
        break;

      case "users":
        await resources.users(sub, rest, isJson);
        break;

      case "keys":
        await resources.keys(sub, rest, isJson);
        break;

      case "audit":
        await resources.audit(filteredArgs.slice(1), isJson);
        break;

      case "search":
        await resources.search(filteredArgs.slice(1), isJson);
        break;

      case "tail":
        await resources.tail(filteredArgs.slice(1));
        break;

      case "request":
        await resources.request(filteredArgs.slice(1), isJson);
        break;

      case "test":
        if (sub === "run") {
          const testFile = rest[0] || "adhimail-tests.json";
          const reporter = filteredArgs.includes("--junit") ? "junit" : isJson ? "json" : "pretty";
          const passed = await runTestCollection(testFile, { reporter });
          process.exit(passed ? 0 : 1);
        } else if (sub === "generate") {
          await generateTestCollection(rest[0] || "adhimail-tests.json");
        } else if (sub === "permissions") {
          const passed = await testPermissions();
          process.exit(passed ? 0 : 1);
        } else {
          console.error(c("Usage: adhimail test [run|generate|permissions]", "red"));
          process.exit(1);
        }
        break;

      default:
        console.error(c(`Unknown command '${cmd}'. Run 'adhimail --help' for available commands.`, "red"));
        process.exit(1);
    }
  } catch (err) {
    if (isJson) {
      console.log(JSON.stringify({ error: (err as Error).message }, null, 2));
    } else {
      console.error(c(`Error: ${(err as Error).message}`, "red"));
    }
    process.exit(1);
  }
}

main();
