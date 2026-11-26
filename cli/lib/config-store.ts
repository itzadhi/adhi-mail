// CLI Configuration Store (~/.adhimailrc)
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";

export interface CliConfig {
  apiUrl: string;
  apiKey?: string;
  sessionToken?: string;
  currentMailbox?: string;
  format?: "pretty" | "json";
}

const DEFAULT_CONFIG: CliConfig = {
  apiUrl: "https://mail.itzadhi.in/api/v1",
  format: "pretty",
};

function getConfigPath(): string {
  return path.join(os.homedir(), ".adhimailrc");
}

export function loadConfig(): CliConfig {
  const p = getConfigPath();
  if (!fs.existsSync(p)) {
    return { ...DEFAULT_CONFIG };
  }
  try {
    const raw = fs.readFileSync(p, "utf-8");
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(updates: Partial<CliConfig>): CliConfig {
  const current = loadConfig();
  const updated = { ...current, ...updates };
  const p = getConfigPath();
  fs.writeFileSync(p, JSON.stringify(updated, null, 2), { mode: 0o600 });
  return updated;
}
