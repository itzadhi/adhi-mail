// OpenAPI Test Collection Generator for adhimail test generate
import * as fs from "node:fs";
import { ApiClient } from "../../lib/client";
import { c } from "../../lib/format";

export async function generateTestCollection(outputPath = "adhimail-tests.json"): Promise<void> {
  const client = new ApiClient();
  console.log(c("Fetching OpenAPI specification from /docs/openapi.json...", "cyan"));

  const res = await client.request({ method: "GET", path: "/docs/openapi.json" });
  if (!res.ok || !res.data?.paths) {
    console.error(c(`Failed to fetch OpenAPI specification: ${res.data?.error || "Unknown error"}`, "red"));
    return;
  }

  const spec = res.data;
  const tests: any[] = [];

  for (const [routePath, methods] of Object.entries(spec.paths as Record<string, any>)) {
    for (const [method, op] of Object.entries(methods)) {
      if (typeof op !== "object" || !op) continue;
      const opObj = op as any;

      // Construct sample path replacing {params} with defaults
      const samplePath = routePath
        .replace("{mailboxId}", "adhi@itzadhi.in")
        .replace("{id}", "sample-id")
        .replace("{threadId}", "sample-thread")
        .replace("{aliasId}", "sample-alias")
        .replace("{attachmentId}", "sample-att");

      const testCase: any = {
        name: `${method.toUpperCase()} ${routePath} - ${opObj.summary || "Endpoint test"}`,
        method: method.toUpperCase(),
        path: samplePath,
        assert: {
          status: method.toLowerCase() === "post" ? 201 : 200,
          maxLatencyMs: 1500,
        },
      };

      if (method.toLowerCase() === "post" && opObj.requestBody) {
        testCase.body = {};
      }

      tests.push(testCase);
    }
  }

  const collection = {
    name: "Adhi Mail Generated API Suite",
    variables: {
      baseUrl: "https://mail.itzadhi.in/api/v1",
    },
    tests,
  };

  fs.writeFileSync(outputPath, JSON.stringify(collection, null, 2));
  console.log(c(`✓ Generated test suite with ${tests.length} tests at ${outputPath}`, "green"));
}
