// CLI Auth Commands: login, logout, whoami
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { ApiClient } from "../lib/client";
import { saveConfig, loadConfig } from "../lib/config-store";
import { c, output as formatOutput } from "../lib/format";

export async function loginCommand(args: string[], isJson: boolean): Promise<void> {
  const client = new ApiClient();
  let email = args[0];

  if (!email) {
    const rl = readline.createInterface({ input, output });
    email = await rl.question(c("Enter your email address: ", "cyan"));
    rl.close();
  }

  if (!email) {
    console.error(c("Email is required", "red"));
    process.exit(1);
  }

  console.log(c(`Requesting login code for ${email}...`, "gray"));
  const reqRes = await client.request({
    method: "POST",
    path: "/auth/request-otp",
    body: { email },
  });

  if (!reqRes.ok) {
    console.error(c(`Error: ${reqRes.data?.error || "Failed to request code"}`, "red"));
    process.exit(1);
  }

  if (reqRes.data?.debugCode) {
    console.log(c(`[Dev Mode] Verification code: ${reqRes.data.debugCode}`, "yellow"));
  } else {
    console.log(c("A 6-digit verification code has been sent to your email.", "green"));
  }

  const rl = readline.createInterface({ input, output });
  const code = await rl.question(c("Enter the 6-digit code: ", "cyan"));
  rl.close();

  const verifyRes = await client.request({
    method: "POST",
    path: "/auth/verify-otp",
    body: { email, code },
  });

  if (!verifyRes.ok) {
    console.error(c(`Login failed: ${verifyRes.data?.error || "Invalid code"}`, "red"));
    process.exit(1);
  }

  const { user, token } = verifyRes.data;
  saveConfig({ sessionToken: token });

  if (isJson) {
    formatOutput({ success: true, user, token }, true);
  } else {
    console.log(c(`\n✓ Successfully signed in as ${user.displayName || user.username} (${user.email})!`, "green"));
    console.log(c(`Role: ${user.role} ${user.isPermanentOwner ? "[Permanent Owner]" : ""}`, "gray"));
  }
}

export async function logoutCommand(isJson: boolean): Promise<void> {
  const client = new ApiClient();
  await client.request({ method: "POST", path: "/auth/logout" }).catch(() => {});
  saveConfig({ sessionToken: undefined, apiKey: undefined });

  if (isJson) {
    formatOutput({ success: true, message: "Logged out" }, true);
  } else {
    console.log(c("✓ Successfully logged out and cleared credentials.", "green"));
  }
}

export async function whoamiCommand(isJson: boolean): Promise<void> {
  const client = new ApiClient();
  const config = loadConfig();

  const res = await client.request({ method: "GET", path: "/auth/me" });
  if (!res.ok) {
    if (isJson) {
      formatOutput({ authenticated: false, error: res.data?.error || "Not authenticated" }, true);
    } else {
      console.log(c("Not logged in. Run 'adhimail login' to authenticate.", "yellow"));
    }
    return;
  }

  const user = res.data.user;
  if (isJson) {
    formatOutput({ authenticated: true, user, apiUrl: config.apiUrl }, true);
  } else {
    console.log(c("Authentication Status:", "bold"));
    console.log(`  User:     ${c(user.username, "cyan")} (${user.email})`);
    console.log(`  Role:     ${c(user.role, "green")} ${user.isPermanentOwner ? c("[Permanent Owner]", "magenta") : ""}`);
    console.log(`  API URL:  ${c(config.apiUrl, "gray")}`);
    if (config.apiKey) console.log(`  Auth:     API Key (${config.apiKey.slice(0, 12)}...)`);
    else if (config.sessionToken) console.log(`  Auth:     Session Token`);
  }
}
