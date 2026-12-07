import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_LIFETIME_MS = 60 * 60 * 1000;

/** Limit MCP client display names to printable HTTP header characters. */
export function clientHeaderName(name: string | undefined): string | undefined {
  return name?.replace(/[^\x20-\x7e]/g, "").trim().slice(0, 128) || undefined;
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
    /** Encode a client name and an expiry without including any provider key in the token. */
    issue(name: string, keys: ReadonlyArray<string | undefined>, now = Date.now()): string {
      const payload = Buffer.from(JSON.stringify([name, now + SESSION_LIFETIME_MS])).toString("base64url");
      return `${payload}.${sign(payload, keys).toString("base64url")}`;
    },

    /** Resolve the name only if the token is intact, current and bound to these keys. */
    resolve(token: string, keys: ReadonlyArray<string | undefined>, now = Date.now()): string | undefined {
      if (token.length > 512) return undefined;
      const [payload, signature, extra] = token.split(".");
      if (!payload || !signature || extra !== undefined) return undefined;

      const provided = Buffer.from(signature, "base64url");
      const expected = sign(payload, keys);
      if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return undefined;

      const [name, expiresAt] = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as [string, number];
      return expiresAt > now ? clientHeaderName(name) : undefined;
    },
  };
}
