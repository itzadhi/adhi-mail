import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseDevNotification } from "../workers/inbound/dev-notifications.ts";

describe("Developer Notification Parser", () => {
  it("extracts 6-digit OTP codes", () => {
    const res = parseDevNotification(
      "Your verification code",
      "no-reply@auth.com",
      "Use 482910 to verify your identity.",
      "<p>Use 482910 to verify your identity.</p>"
    );
    assert.equal(res.metadata.otpCode, "482910");
  });

  it("ignores random 6-digit numbers and CSS colors that are not OTPs", () => {
    const res = parseDevNotification(
      "Monthly Newsletter",
      "news@example.com",
      "Order #482910 shipped to zip 560001.",
      '<p style="color:#123456">Order #482910 shipped to zip 560001.</p>'
    );
    assert.equal(res.metadata.otpCode, undefined);
    assert.equal(res.type, null);
  });

  it("extracts magic links", () => {
    const res = parseDevNotification(
      "Sign in to Cloudflare",
      "no-reply@cloudflare.com",
      "Click here: https://dash.cloudflare.com/login?token=abc123xyz to sign in.",
      '<a href="https://dash.cloudflare.com/login?token=abc123xyz">Sign in</a>'
    );
    assert.equal(res.metadata.magicLink, "https://dash.cloudflare.com/login?token=abc123xyz");
  });

  it("parses GitHub PR notifications and extract metadata", () => {
    const res = parseDevNotification(
      "[itzadhi/adhi-mail] Pull Request #42: Modernize email pipeline",
      "notifications@github.com",
      "Check out this PR at https://github.com/itzadhi/adhi-mail/pull/42",
      '<a href="https://github.com/itzadhi/adhi-mail/pull/42">PR #42</a>',
      { "x-github-reason": "subscribed" }
    );
    assert.equal(res.type, "github");
    assert.equal(res.metadata.provider, "github");
    assert.equal(res.metadata.actionType, "pr");
    assert.equal(res.metadata.prNumber, 42);
    assert.equal(res.metadata.repo, "itzadhi/adhi-mail");
  });

  it("parses Sentry alert and extracts stack traces", () => {
    const body = `Error: Unhandled rejection in database connection
    at Database.connect (/src/db/client.ts:42:15)
    at Worker.fetch (/src/index.ts:10:8)`;

    const res = parseDevNotification(
      "Issue ALERT: Unhandled rejection in database connection",
      "alerts@sentry.io",
      body,
      `<pre>${body}</pre>`
    );
    assert.equal(res.type, "sentry");
    assert.equal(res.metadata.provider, "sentry");
    assert.ok(res.metadata.stackTrace?.includes("Database.connect"));
  });

  it("parses Vercel deployment status", () => {
    const res = parseDevNotification(
      "Deployment failed on branch main",
      "notifications@vercel.com",
      "Your deployment failed due to a build error.",
      "<p>Failed</p>"
    );
    assert.equal(res.type, "vercel");
    assert.equal(res.metadata.status, "failed");
  });
});
