import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchesRule, type RuleDefinition } from "../workers/inbound/rules.ts";

describe("Rules Engine Evaluation", () => {
  it("matches sender contains condition", () => {
    const rule: RuleDefinition = {
      id: "rule_1",
      name: "GitHub notifications",
      priority: 1,
      isActive: true,
      conditions: [{ field: "sender", operator: "contains", value: "github.com" }],
      actions: [{ type: "label", label: "Dev" }],
    };

    assert.equal(
      matchesRule(rule, {
        sender: "notifications@github.com",
        recipient: "me@itzadhi.in",
        subject: "New comment on PR",
        bodyText: "looks good to me",
        headers: {},
      }),
      true
    );

    assert.equal(
      matchesRule(rule, {
        sender: "friend@gmail.com",
        recipient: "me@itzadhi.in",
        subject: "Hello",
        bodyText: "hi",
        headers: {},
      }),
      false
    );
  });

  it("matches regex condition on subject", () => {
    const rule: RuleDefinition = {
      id: "rule_2",
      name: "Security Alert Regex",
      priority: 1,
      isActive: true,
      conditions: [{ field: "subject", operator: "regex", value: "\\[Security\\].*Critical" }],
      actions: [{ type: "label", label: "Urgent" }],
    };

    assert.equal(
      matchesRule(rule, {
        sender: "sec@cloud.com",
        recipient: "me@itzadhi.in",
        subject: "[Security] Critical vulnerability detected",
        bodyText: "patch immediately",
        headers: {},
      }),
      true
    );
  });

  it("matches header condition", () => {
    const rule: RuleDefinition = {
      id: "rule_3",
      name: "CI Automated Header",
      priority: 1,
      isActive: true,
      conditions: [{ field: "header", headerName: "x-ci-status", operator: "equals", value: "failed" }],
      actions: [{ type: "label", label: "CI-Failed" }],
    };

    assert.equal(
      matchesRule(rule, {
        sender: "ci@build.internal",
        recipient: "me@itzadhi.in",
        subject: "Build finished",
        bodyText: "exit code 1",
        headers: { "x-ci-status": "failed" },
      }),
      true
    );
  });
});
