import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sanitizeEmailHtml } from "../workers/lib/sanitize.ts";

describe("Email HTML Sanitizer", () => {
  it("strips script tags and executable javascript", () => {
    const malicious = `<div>Hello<script>alert('pwned')</script> World</div>`;
    const cleaned = sanitizeEmailHtml(malicious);
    assert.equal(cleaned.includes("<script>"), false);
    assert.equal(cleaned.includes("alert"), false);
  });

  it("strips event handlers", () => {
    const malicious = `<img src="valid.png" onload="alert('hack')" onerror="steal()"/>`;
    const cleaned = sanitizeEmailHtml(malicious);
    assert.equal(cleaned.includes("onload"), false);
    assert.equal(cleaned.includes("onerror"), false);
  });

  it("strips dangerous iframes and objects", () => {
    const malicious = `<iframe src="https://evil.com"></iframe><p>Safe text</p>`;
    const cleaned = sanitizeEmailHtml(malicious);
    assert.equal(cleaned.includes("<iframe"), false);
    assert.ok(cleaned.includes("Safe text"));
  });

  it("enforces safe link targets and rel attributes", () => {
    const html = `<a href="https://github.com">GitHub</a>`;
    const cleaned = sanitizeEmailHtml(html);
    assert.ok(cleaned.includes('rel="noopener noreferrer"'));
    assert.ok(cleaned.includes('target="_blank"'));
  });
});
