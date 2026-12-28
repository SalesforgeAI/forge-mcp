import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import test, { type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import express from "express";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { createHttpApp } from "../src/app.js";
import { createClientSessions } from "../src/client-session.js";
import { SalesforgeClient } from "../src/client.js";
import { createResourceServer } from "../src/oauth/resource-server.js";
import { buildProductClients } from "../src/product-clients.js";
import { PRODUCTS, toolProduct } from "../src/products.js";
import { createServer } from "../src/server.js";

const SECRET = "resource-server-secret";

interface Issuer {
  url: string;
  sign(claims?: Record<string, unknown>, audience?: string): Promise<string>;
  /** Grants the issuer still honours, by grant id, with their keys. */
  grants: Map<string, Record<string, { key: string; keyId: string }>>;
  rejected: Array<{ product: string; keyId: string }>;
  credentialCalls: number;
}

/** A stand-in for auth-api: its JWKS and the two internal routes a resource server calls. */
async function startIssuer(t: TestContext): Promise<Issuer> {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk: JWK = { ...await exportJWK(publicKey), kid: "k1", alg: "ES256", use: "sig" };
  const app = express();
  app.use(express.json());
  let url = "";
  const issuer: Issuer = {
    get url() { return url; },
    grants: new Map(),
    rejected: [],
    credentialCalls: 0,
    async sign(claims = {}, audience) {
      return new SignJWT({ client_id: "c", scope: "full_access", account_id: "a1", grant_id: "grt_1", ...claims })
        .setProtectedHeader({ alg: "ES256", typ: "at+jwt", kid: "k1" })
        .setIssuer(url).setSubject("u1").setAudience(audience ?? resourceUrl).setIssuedAt().setExpirationTime("1h")
        .sign(privateKey);
    },
  };

  app.get("/.well-known/jwks.json", (_req, res) => { res.json({ keys: [jwk] }); });
  app.post("/internal/oauth/credentials", (req, res) => {
    issuer.credentialCalls++;
    if (req.headers.authorization !== `Bearer ${SECRET}`) return void res.status(401).json({ error: "unauthorized" });
    const grantId = JSON.parse(Buffer.from(String(req.body.token).split(".")[1], "base64url").toString()).grant_id;
    const credentials = issuer.grants.get(grantId);
    if (!credentials) return void res.status(401).json({ error: "invalid_token" });
    res.json({ grantId, userId: "u1", accountId: "a1", credentials });
  });
  app.post("/internal/oauth/credentials/rejected", (req, res) => {
    issuer.rejected.push({ product: req.body.product, keyId: req.body.keyId });
    res.status(204).end();
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return issuer;
}

const resourceUrl = "http://localhost:3000/mcp";

async function start(t: TestContext, { oauthOn = true, sessionSecret }: { oauthOn?: boolean; sessionSecret?: string } = {}) {
  const issuer = await startIssuer(t);
  const oauth = oauthOn ? createResourceServer({
    issuer: issuer.url, resource: resourceUrl, jwksUrl: `${issuer.url}/.well-known/jwks.json`,
    credentialsUrl: issuer.url, credentialsSecret: SECRET, scopes: ["full_access"],
  }) : undefined;
  const server = createHttpApp(oauth, sessionSecret ? createClientSessions(sessionSecret) : undefined).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, issuer };
}

async function withClient<T>(base: string, headers: Record<string, string>, use: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers } }));
  try {
    return await use(client);
  } finally {
    await client.close();
  }
}

const listTools = (base: string, headers: Record<string, string>) =>
  withClient(base, headers, async (client) => (await client.listTools()).tools.map((tool) => tool.name));

const post = (base: string, headers: Record<string, string> = {}) =>
  fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: "{}" });

test("unauthenticated /mcp gets a challenge pointing at metadata that names the issuer", async (t) => {
  const { base, issuer } = await start(t);
  const response = await post(base);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("www-authenticate"),
    'Bearer resource_metadata="http://localhost:3000/.well-known/oauth-protected-resource/mcp", scope="full_access"');

  for (const path of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"]) {
    const metadata = await fetch(`${base}${path}`);
    assert.equal(metadata.headers.get("access-control-allow-origin"), "*");
    const body = await metadata.json() as Record<string, unknown>;
    assert.equal(body.resource, resourceUrl);
    assert.deepEqual(body.authorization_servers, [issuer.url]);
    assert.deepEqual(body.scopes_supported, ["full_access"]);
    assert.equal(body.resource_name, "Forge MCP");
  }
  assert.equal((await fetch(`${base}/.well-known/oauth-authorization-server`)).status, 404,
    "this server is not an authorization server");
});

test("without OAuth the server keeps today's 401 and serves no metadata", async (t) => {
  const { base } = await start(t, { oauthOn: false });
  const response = await post(base);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("www-authenticate"), null);
  assert.equal((await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).status, 404);
});

test("a token opens /mcp with only its grant's products; header keys still win", async (t) => {
  const { base, issuer } = await start(t);
  issuer.grants.set("grt_1", { salesforge: { key: "sf-key", keyId: "k-sf" }, mailforge: { key: "mf-key", keyId: "k-mf" } });
  const token = await issuer.sign();

  const tools = await listTools(base, { Authorization: `Bearer ${token}` });
  assert.ok(tools.includes("get_me"));
  assert.ok(tools.includes("mailforge_list_workspaces"));
  assert.ok(!tools.some((name) => name.startsWith("primeforge_")));
  assert.equal(issuer.credentialCalls, 1, "credentials are cached per token across requests");

  const headerTools = await listTools(base, { "X-Primeforge-Key": "pf-key", Authorization: `Bearer ${token}` });
  assert.ok(headerTools.some((name) => name.startsWith("primeforge_")));
  assert.ok(!headerTools.includes("mailforge_list_workspaces"), "header keys take precedence over a bearer token");
});

test("a bearer-token request tells the product the MCP client, through the header, a session token or the User-Agent", async (t) => {
  const { base, issuer } = await start(t, { sessionSecret: "test signing secret shared by two HTTP replicas" });
  issuer.grants.set("grt_1", { mailforge: { key: "mf-key", keyId: "k-mf" } });
  const auth = { Authorization: `Bearer ${await issuer.sign()}` };

  const received: Array<string | null> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    if (new URL(input instanceof Request ? input.url : input).host !== "api.mailforge.ai") return realFetch(input, init);
    received.push(new Headers(init?.headers).get("X-MCP-Client"));
    return Promise.resolve(new Response("{}", { status: 200 }));
  };
  t.after(() => { globalThis.fetch = realFetch; });

  // The session token issued on initialize is bound to the plaintext managed keys and survives a header-less call.
  await withClient(base, { ...auth, "User-Agent": "Some-Tool/1" }, (client) => client.callTool({ name: "mailforge_list_workspaces", arguments: {} }));
  await withClient(base, { ...auth, "X-MCP-Client": "my-agent" }, (client) => client.callTool({ name: "mailforge_list_workspaces", arguments: {} }));
  assert.deepEqual(received, ["test", "my-agent"], "the handshake name carries to the call; the explicit header wins");
});

test("every tool's name says which product it belongs to", async () => {
  for (const product of PRODUCTS) {
    const server = createServer(buildProductClients({ [product]: "key" }));
    const client = new Client({ name: "test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const { tools } = await client.listTools();
    await client.close();
    assert.ok(tools.length > 0);
    assert.deepEqual(tools.filter((tool) => toolProduct(tool.name) !== product).map((tool) => tool.name), [], product);
  }
  for (const name of ["__proto__", "constructor", ""]) assert.equal(toolProduct(name), undefined);
});

test("a tool of a disconnected product says so instead of not found, and stays out of the tool list", async (t) => {
  const { base, issuer } = await start(t);
  issuer.grants.set("grt_1", { mailforge: { key: "mf-key", keyId: "k-mf" } });
  const token = { Authorization: `Bearer ${await issuer.sign()}` };
  const call = (headers: Record<string, string>, name: string) => withClient(base, headers, async (client) => {
    const result = await client.callTool({ name, arguments: { workspaceId: "w1" } });
    assert.equal(result.isError, true);
    return JSON.stringify(result.content);
  });

  assert.match(await call(token, "calendio_list_meeting_links"), /Calendio isn't connected to this app\. .* choose Calendio\./);
  assert.match(await call(token, "list_sequences"), /Salesforge isn't connected to this app/);
  assert.match(await call(token, "mailforge_no_such_tool"), /mailforge_no_such_tool not found/);
  assert.match(await call(token, "__proto__"), /__proto__ (not found|disabled)/);
  assert.match(await call({ "X-Mailforge-Key": "mf-key" }, "calendio_list_meeting_links"), /calendio_list_meeting_links not found/,
    "a header-key client chose its products itself");
  assert.ok((await listTools(base, token)).every((name) => name.startsWith("mailforge_")));
});

test("Calendio opens with its key header, with or without OAuth, and through a token", async (t) => {
  for (const oauthOn of [true, false]) {
    const { base } = await start(t, { oauthOn });
    const tools = await listTools(base, { "X-Calendio-Key": "cal-key" });
    assert.ok(tools.length > 0 && tools.every((name) => name.startsWith("calendio_")), `OAuth on: ${oauthOn}`);

    const preflight = await fetch(`${base}/mcp`, { method: "OPTIONS" });
    assert.match(preflight.headers.get("access-control-allow-headers")!, /\bX-Calendio-Key\b/);
  }

  const { base, issuer } = await start(t);
  issuer.grants.set("grt_1", { mailforge: { key: "mf-key", keyId: "k-mf" }, calendio: { key: "cal-key", keyId: "k-cal" } });
  const tools = await listTools(base, { Authorization: `Bearer ${await issuer.sign()}` });
  assert.ok(tools.includes("mailforge_list_workspaces"));
  assert.ok(tools.includes("calendio_list_workspaces"));
});

test("a Calendio workspace refusal is shown to the caller and never reported as a deleted key", async (t) => {
  const { base, issuer } = await start(t);
  issuer.grants.set("grt_1", { calendio: { key: "cal-key", keyId: "k-cal" } });
  const token = await issuer.sign();

  let refusal = { status: 400, _tag: "workspace-required" };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => new URL(input instanceof Request ? input.url : input).host === "api.calendio.ai"
    ? Promise.resolve(new Response(JSON.stringify({ _tag: refusal._tag }), { status: refusal.status }))
    : realFetch(input, init);
  t.after(() => { globalThis.fetch = realFetch; });

  const call = () => withClient(base, { Authorization: `Bearer ${token}` },
    (client) => client.callTool({ name: "calendio_list_meeting_links", arguments: {} }));
  for (refusal of [{ status: 400, _tag: "workspace-required" }, { status: 404, _tag: "workspace-not-found" }]) {
    const result = await call();
    assert.equal(result.isError, true);
    assert.match(JSON.stringify(result.content), new RegExp(refusal._tag));
  }
  assert.equal(issuer.credentialCalls, 1, "the key stays cached");
  assert.deepEqual(issuer.rejected, []);
});

test("tokens for another audience, from another issuer key, or for an ended grant get invalid_token", async (t) => {
  const { base, issuer } = await start(t);
  issuer.grants.set("grt_1", { salesforge: { key: "sf-key", keyId: "k-sf" } });

  const cases = [
    await issuer.sign({}, "https://other.example.com/mcp"),
    (await issuer.sign()).slice(0, -4) + "AAAA",
    "not-a-jwt",
    await issuer.sign({ grant_id: "grt_gone" }),
  ];
  for (const token of cases) {
    const response = await post(base, { Authorization: `Bearer ${token}` });
    assert.equal(response.status, 401);
    assert.match(response.headers.get("www-authenticate")!, /^Bearer error="invalid_token", resource_metadata=/);
  }
});

test("a product's 401 is reported to the issuer and the token's credentials are fetched again", async (t) => {
  const { base, issuer } = await start(t);
  issuer.grants.set("grt_1", { mailforge: { key: "mf-key", keyId: "k-mf" } });
  const token = await issuer.sign();

  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => new URL(input instanceof Request ? input.url : input).host === "api.mailforge.ai"
    ? Promise.resolve(new Response("unauthorized", { status: 401 }))
    : realFetch(input, init);
  t.after(() => { globalThis.fetch = realFetch; });

  const result = await withClient(base, { Authorization: `Bearer ${token}` },
    (client) => client.callTool({ name: "mailforge_list_workspaces", arguments: {} }));
  assert.equal(result.isError, true);
  assert.match(JSON.stringify(result.content), /no longer accepts this connection's API key/);

  for (let attempt = 0; attempt < 50 && issuer.rejected.length === 0; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.deepEqual(issuer.rejected, [{ product: "mailforge", keyId: "k-mf" }]);

  const calls = issuer.credentialCalls;
  await listTools(base, { Authorization: `Bearer ${token}` });
  assert.equal(issuer.credentialCalls, calls + 1, "a rejected key drops the cached credentials");
});

test("Salesforge reports a 401 once for a managed key, and passes it through for a header key", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response("unauthorized", { status: 401 }));
  let reported = 0;

  await assert.rejects(new SalesforgeClient("managed", () => { reported++; }).mcGet("/multichannel/workspaces"),
    /no longer accepts this connection's API key/);
  assert.equal(reported, 1);
  await assert.rejects(new SalesforgeClient("header").coreGet("/workspaces"), /error 401: unauthorized/);
  assert.equal(reported, 1);
  assert.equal(fetchMock.mock.callCount(), 2, "a 401 is not retried");
});
