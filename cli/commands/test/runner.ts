// Test Collection Runner for adhimail test run
import * as fs from "node:fs";
import { ApiClient } from "../../lib/client";
import { c } from "../../lib/format";

export interface TestCase {
  name: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
  authRole?: "owner" | "admin" | "member" | "viewer" | "api_only" | "unauthenticated";
  apiKey?: string;
  sessionToken?: string;
  retries?: number;
  assert?: {
    status?: number;
    maxLatencyMs?: number;
    headers?: Record<string, string>;
    jsonPath?: Record<string, any>;
  };
  saveVars?: Record<string, string>; // { varName: "data.property" }
}

export interface TestCollection {
  name: string;
  variables?: Record<string, string>;
  tests: TestCase[];
}

export interface TestResult {
  name: string;
  passed: boolean;
  status: number;
  expectedStatus?: number;
  latencyMs: number;
  errors: string[];
}

function resolveVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);
}

function getByPath(obj: any, path: string): any {
  const parts = path.split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

export async function runTestCollection(
  filePath: string,
  opts: { reporter?: "pretty" | "json" | "junit"; parallel?: number } = {}
): Promise<boolean> {
  if (!fs.existsSync(filePath)) {
    console.error(c(`Test collection file not found: ${filePath}`, "red"));
    return false;
  }

  const raw = fs.readFileSync(filePath, "utf-8");
  let collection: TestCollection;
  try {
    collection = JSON.parse(raw);
  } catch (err) {
    console.error(c(`Failed to parse test collection: ${(err as Error).message}`, "red"));
    return false;
  }

  const client = new ApiClient();
  const vars: Record<string, string> = { ...(collection.variables || {}) };
  const results: TestResult[] = [];

  const reporter = opts.reporter || "pretty";
  if (reporter === "pretty") {
    console.log(c(`\nRunning test suite: ${collection.name} (${collection.tests.length} tests)\n`, "bold"));
  }

  for (const test of collection.tests) {
    const interpolatedPath = resolveVars(test.path, vars);
    let interpolatedBody = test.body;
    if (typeof test.body === "string") {
      interpolatedBody = resolveVars(test.body, vars);
    } else if (typeof test.body === "object" && test.body !== null) {
      interpolatedBody = JSON.parse(resolveVars(JSON.stringify(test.body), vars));
    }

    let attempt = 0;
    const maxAttempts = (test.retries || 0) + 1;
    let lastRes: any = null;
    const errors: string[] = [];

    while (attempt < maxAttempts) {
      attempt++;
      try {
        lastRes = await client.request({
          method: test.method,
          path: interpolatedPath,
          body: interpolatedBody,
          headers: test.headers,
          apiKey: test.apiKey ? resolveVars(test.apiKey, vars) : undefined,
          token: test.sessionToken ? resolveVars(test.sessionToken, vars) : undefined,
        });

        // Run assertions
        if (test.assert?.status && lastRes.status !== test.assert.status) {
          errors.push(`Status mismatch: expected ${test.assert.status}, got ${lastRes.status}`);
        }
        if (test.assert?.maxLatencyMs && lastRes.latencyMs > test.assert.maxLatencyMs) {
          errors.push(`Latency exceeded: ${lastRes.latencyMs}ms > max ${test.assert.maxLatencyMs}ms`);
        }
        if (test.assert?.jsonPath) {
          for (const [pathKey, expectedVal] of Object.entries(test.assert.jsonPath)) {
            const actualVal = getByPath(lastRes.data, pathKey);
            if (actualVal !== expectedVal) {
              errors.push(`JSONPath [${pathKey}] mismatch: expected ${expectedVal}, got ${actualVal}`);
            }
          }
        }

        if (errors.length === 0) break; // Passed
      } catch (err) {
        errors.push(`Request failed: ${(err as Error).message}`);
      }
    }

    const passed = errors.length === 0;

    // Save vars if specified
    if (passed && test.saveVars && lastRes) {
      for (const [varName, pathKey] of Object.entries(test.saveVars)) {
        vars[varName] = String(getByPath(lastRes.data, pathKey));
      }
    }

    results.push({
      name: test.name,
      passed,
      status: lastRes?.status || 0,
      expectedStatus: test.assert?.status,
      latencyMs: lastRes?.latencyMs || 0,
      errors,
    });

    if (reporter === "pretty") {
      if (passed) {
        console.log(`  ${c("✓", "green")} ${test.name} ${c(`(${lastRes?.latencyMs}ms)`, "gray")}`);
      } else {
        console.log(`  ${c("✖", "red")} ${test.name} ${c(`[Status ${lastRes?.status || "error"}]`, "yellow")}`);
        for (const err of errors) {
          console.log(`    ${c("↳", "red")} ${err}`);
        }
      }
    }
  }

  const allPassed = results.every((r) => r.passed);

  if (reporter === "json") {
    console.log(JSON.stringify({ suite: collection.name, passed: allPassed, results }, null, 2));
  } else if (reporter === "junit") {
    outputJunit(collection.name, results);
  } else {
    const passedCount = results.filter((r) => r.passed).length;
    const failedCount = results.length - passedCount;
    console.log("\n" + c("─".repeat(50), "gray"));
    console.log(
      `Results: ${c(`${passedCount} passed`, passedCount > 0 ? "green" : "gray")}, ${c(`${failedCount} failed`, failedCount > 0 ? "red" : "gray")}`
    );
  }

  return allPassed;
}

function outputJunit(suiteName: string, results: TestResult[]): void {
  const tests = results.length;
  const failures = results.filter((r) => !r.passed).length;
  console.log(`<?xml version="1.0" encoding="UTF-8"?>`);
  console.log(`<testsuites name="${suiteName}" tests="${tests}" failures="${failures}">`);
  console.log(`  <testsuite name="${suiteName}" tests="${tests}" failures="${failures}">`);
  for (const r of results) {
    console.log(`    <testcase name="${r.name}" time="${(r.latencyMs / 1000).toFixed(3)}">`);
    if (!r.passed) {
      console.log(`      <failure message="${r.errors.join("; ")}">${r.errors.join("\n")}</failure>`);
    }
    console.log(`    </testcase>`);
  }
  console.log(`  </testsuite>`);
  console.log(`</testsuites>`);
}
