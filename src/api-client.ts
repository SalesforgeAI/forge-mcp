import { clientHeaderName } from "./client-session.js";
import { loggedFetch } from "./logging.js";

/** Reads the MCP client name at request time, because an HTTP client name is only known once the request is parsed. */
export type ClientNameSource = () => string | undefined;

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public body: string,
    public product: string,
  ) {
    super(`${product} API error ${statusCode}: ${body}`);
    this.name = "ApiError";
  }
}

/** The error a tool shows when a product rejects a managed key, instead of the product's raw 401 body. */
export function revokedKeyMessage(product: string): string {
  return `${product} no longer accepts this connection's API key. Connect this app to your Forge account again to restore access.`;
}

/** The response's JSON, or an empty object when it has no body: a 204 never has one, and a 202 may not. */
function parseJson(text: string) {
  return text ? JSON.parse(text) : {};
}

/**
 * `onUnauthorized` is set for OAuth connections only: their key is a managed one, so a 401 means the product no
 * longer has it. Reports it and drops the body; the caller then throws with revokedKeyMessage.
 */
export function isRevokedKey(resp: Response, onUnauthorized?: () => void): boolean {
  if (resp.status !== 401 || !onUnauthorized) return false;
  onUnauthorized();
  void resp.body?.cancel().catch(() => undefined);
  return true;
}

export class ApiClient {
  constructor(
    private apiKey: string,
    private baseUrl: string,
    private product: string,
    private onUnauthorized?: () => void,
    private headers?: Record<string, string>,
    private getClientName?: ClientNameSource,
  ) {}

  /** The same client, sending these headers too. */
  withHeaders(headers: Record<string, string>): ApiClient {
    return new ApiClient(this.apiKey, this.baseUrl, this.product, this.onUnauthorized, { ...this.headers, ...headers }, this.getClientName);
  }

  /** The same client on another version of the product's API, e.g. /public/v1 to /public/v2. */
  withVersion(version: string): ApiClient {
    const baseUrl = this.baseUrl.replace(/\/v\d+\/?$/, `/${version}`);
    return new ApiClient(this.apiKey, baseUrl, this.product, this.onUnauthorized, this.headers, this.getClientName);
  }

  async get<T>(path: string, query?: Record<string, string | string[]>): Promise<T> {
    return this.request<T>("GET", path, query);
  }

  async post<T>(
    path: string,
    body?: unknown,
    query?: Record<string, string | string[]>,
    headers?: Record<string, string>,
  ): Promise<T> {
    return this.request<T>("POST", path, query, body, headers);
  }

  /** For an endpoint that answers with plain text, such as a CSV, instead of JSON. */
  async postForText(path: string, body?: unknown): Promise<string> {
    return this.request("POST", path, undefined, body, { Accept: "text/plain" }, (text) => text);
  }

  async patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PATCH", path, undefined, body);
  }

  async put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PUT", path, undefined, body);
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>("DELETE", path);
  }

  private async request<T>(
    method: string,
    path: string,
    query?: Record<string, string | string[]>,
    body?: unknown,
    extraHeaders?: Record<string, string>,
    parse: (text: string) => T = parseJson,
  ): Promise<T> {
    let url = `${this.baseUrl}${path}`;
    if (query) {
      const params = new URLSearchParams();
      for (const [key, val] of Object.entries(query)) {
        if (val === undefined || val === "") continue;
        if (Array.isArray(val)) {
          for (const item of val) {
            if (item !== undefined && item !== "") params.append(key, item);
          }
          continue;
        }
        params.set(key, val);
      }
      const qs = params.toString();
      if (qs) url += `?${qs}`;
    }

    const headers: Record<string, string> = {
      Authorization: this.apiKey,
      Accept: "application/json",
      "X-Source": "forge-mcp",
      ...this.headers,
      ...extraHeaders,
    };

    const clientName = clientHeaderName(this.getClientName?.());
    if (clientName) headers["X-MCP-Client"] = clientName;

    const init: RequestInit = { method, headers };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    return loggedFetch(this.product, url, init, async (resp) => {
      if (isRevokedKey(resp, this.onUnauthorized)) throw new ApiError(401, revokedKeyMessage(this.product), this.product);
      if (!resp.ok) {
        const text = await resp.text();
        throw new ApiError(resp.status, text, this.product);
      }

      return parse(await resp.text());
    });
  }
}
