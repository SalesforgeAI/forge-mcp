import { createHmac, timingSafeEqual } from "node:crypto";
import { PRODUCTS, type Product } from "./products.js";

/** Leading User-Agent tokens of generic browsers, HTTP libraries and runtimes, which identify no MCP client. */
const GENERIC_USER_AGENTS: ReadonlySet<string> = new Set([
  "mozilla", "node", "undici", "curl", "wget", "axios", "got", "node-fetch", "python-requests", "python-httpx",
  "python-urllib3", "aiohttp", "okhttp", "go-http-client", "java", "apache-httpclient", "postmanruntime", "insomnia",
]);

/**
 * Reduce a client label to a short, safe charset: characters outside `[A-Za-z0-9._ /@+-]` are removed, the
 * result is trimmed and capped at 64 characters. Returns undefined when no alphanumeric character remains.
 */
export function sanitizeClientLabel(value: string | undefined): string | undefined {
  const label = value?.replace(/[^A-Za-z0-9._ /@+-]/g, "").trim().slice(0, 64).trim();
  return label && /[A-Za-z0-9]/.test(label) ? label : undefined;
}

/** Normalize an MCP client display name with the same rules as every other attribution label. */
export function clientHeaderName(name: string | undefined): string | undefined {
  return sanitizeClientLabel(name);
}

/**
 * Derive a lowercase client label from the leading product token of a User-Agent header. Returns undefined
 * when the header has no alphanumeric leading token or the token is a generic browser, HTTP library or runtime.
 */
export function clientLabelFromUserAgent(userAgent: string | undefined): string | undefined {
  const label = sanitizeClientLabel(userAgent?.match(/^[A-Za-z0-9][^\s/]*/)?.[0])?.toLowerCase();
  return label && !GENERIC_USER_AGENTS.has(label) ? label : undefined;
}

/** The presented provider keys, tagged by product so a token binds to which product each key belongs to. */
export function sessionKeys(keys: Partial<Record<Product, string | undefined>>): string[] {
  return PRODUCTS.flatMap((product) => (keys[product] ? [`${product}=${keys[product]}`] : []));
}

/** Issue stateless client identity tokens bound to the supplied provider keys. */
export function createClientSessions(secret: string) {
  if (Buffer.byteLength(secret) < 32) {
    throw new Error("MCP_CLIENT_SESSION_SECRET must be at least 32 bytes");
  }

  /** Sign the session payload and the ordered set of presented provider keys. */
  function sign(payload: string, keys: ReadonlyArray<string | undefined>): Buffer {
    return createHmac("sha256", secret)
      .update(JSON.stringify([payload, keys]))
      .digest();
  }

  return {
    /** Encode a client name, without any provider key, into a token bound to those keys. */
    issue(name: string, keys: ReadonlyArray<string | undefined>): string {
      const payload = Buffer.from(clientHeaderName(name) ?? "", "utf8").toString("base64url");
      return `${payload}.${sign(payload, keys).toString("base64url")}`;
    },

    /** Resolve the name only if the token is intact and bound to these keys. */
    resolve(token: string, keys: ReadonlyArray<string | undefined>): string | undefined {
      if (token.length > 512) return undefined;
      const [payload, signature, extra] = token.split(".");
      if (!payload || !signature || extra !== undefined) return undefined;

      const provided = Buffer.from(signature, "base64url");
      const expected = sign(payload, keys);
      const wellFormed = provided.toString("base64url") === signature && provided.length === expected.length;
      if (!wellFormed || !timingSafeEqual(provided, expected)) return undefined;

      return clientHeaderName(Buffer.from(payload, "base64url").toString("utf8"));
    },
  };
}
