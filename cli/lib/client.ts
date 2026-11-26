// HTTP API Client for adhimail CLI
import { loadConfig } from "./config-store";

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
  apiKey?: string;
  token?: string;
}

export interface ApiResponse<T = any> {
  status: number;
  ok: boolean;
  data: T;
  headers: Headers;
  latencyMs: number;
}

export class ApiClient {
  private baseUrl: string;
  private apiKey?: string;
  private sessionToken?: string;

  constructor(opts?: { baseUrl?: string; apiKey?: string; sessionToken?: string }) {
    const config = loadConfig();
    this.baseUrl = (opts?.baseUrl || config.apiUrl).replace(/\/$/, "");
    this.apiKey = opts?.apiKey || config.apiKey;
    this.sessionToken = opts?.sessionToken || config.sessionToken;
  }

  async request<T = any>(opts: RequestOptions): Promise<ApiResponse<T>> {
    let url = `${this.baseUrl}${opts.path.startsWith("/") ? opts.path : `/${opts.path}`}`;

    if (opts.query) {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.query)) {
        if (v !== undefined) sp.append(k, String(v));
      }
      const qs = sp.toString();
      if (qs) url += (url.includes("?") ? "&" : "?") + qs;
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "adhimail-cli/1.0",
      ...(opts.headers || {}),
    };

    const key = opts.apiKey || this.apiKey;
    const token = opts.token || this.sessionToken;

    if (key) {
      headers["Authorization"] = `Bearer ${key}`;
      headers["X-Adhi-API-Key"] = key;
    } else if (token) {
      headers["Cookie"] = `adhi_session=${token}`;
      headers["Authorization"] = `Bearer ${token}`;
    }

    const start = Date.now();
    let res: Response;
    try {
      res = await fetch(url, {
        method: opts.method || "GET",
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
    } catch (err) {
      throw new Error(`Network error connecting to ${url}: ${(err as Error).message}`);
    }
    const latencyMs = Date.now() - start;

    let data: any = null;
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      data = await res.json().catch(() => null);
    } else {
      data = await res.text().catch(() => "");
    }

    return {
      status: res.status,
      ok: res.ok,
      data,
      headers: res.headers,
      latencyMs,
    };
  }
}
