import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { clientLabelFromUserAgent, createClientSessions, sanitizeClientLabel, sessionKeys } from "../dist/client-session.js";

/** Wait for a lifecycle event with a bounded deadline. */
async function waitFor(logs, event, count = 1) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const matches = logs.filter((entry) => entry.event === event);
    if (matches.length >= count) return matches.at(-1);
    await delay(20);
  }
  assert.fail(`Missing ${event}: ${JSON.stringify(logs)}`);
}

/** Run the HTTP entry point with instrumented SDK cleanup and register teardown. */
async function startServer(t, mode = "", sessionSecret = "") {
  const logs = [];
  let pending = "";
  const child = spawn(process.execPath, ["test/fixtures/http-server.mjs"], {
    env: { ...process.env, PORT: "0", LOG_LEVEL: "debug", TEST_MODE: mode, MCP_CLIENT_SESSION_SECRET: sessionSecret },
    stdio: ["ignore", "ignore", "pipe"],
  });
  child.stderr.on("data", (chunk) => {
    pending += chunk;
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines) {
      try { logs.push(JSON.parse(line)); } catch { /* Native diagnostics are not lifecycle events. */ }
    }
  });
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, "exit");
    child.kill();
    await exited;
  });
  const listening = await waitFor(logs, "http.server.listening");
  return { logs, url: new URL(`http://127.0.0.1:${listening.port}/mcp`) };
}

const headers = {
  "X-Salesforge-Key": "test-key", "Content-Type": "application/json", Accept: "application/json, text/event-stream",
};

/** Call get_me with the given headers and return the client name the upstream API received. */
async function upstreamClient(url, extraHeaders) {
  const response = await fetch(url, {
    method: "POST",
    headers: { ...headers, ...extraHeaders },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_me", arguments: {} } }),
  });
  assert.equal(response.status, 200);
  return JSON.parse((await response.json()).result.content[0].text).client;
}

test("client session tokens never expose provider credentials and are bound to them", () => {
  const sessions = createClientSessions("test signing secret shared by two HTTP replicas");
  const token = sessions.issue("codex", ["provider-credential"]);
  assert.equal(Buffer.from(token.split(".")[0], "base64url").toString().includes("provider-credential"), false);
  assert.equal(sessions.resolve(token, ["provider-credential"]), "codex");
  assert.equal(sessions.resolve(token, ["other-credential"]), undefined);
  assert.equal(sessions.resolve(`${token}=`, ["provider-credential"]), undefined);
  assert.equal(sessions.resolve(`${Buffer.from("evil").toString("base64url")}.${token.split(".")[1]}`, ["provider-credential"]), undefined);
});

test("an MCP client name follows its key-bound session across HTTP replicas", { timeout: 15000 }, async (t) => {
  const secret = "test signing secret shared by two HTTP replicas";
  const [first, second] = await Promise.all([startServer(t, "client-header", secret), startServer(t, "client-header", secret)]);
  const client = new Client({ name: "claude-code", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(first.url, {
    requestInit: { headers },
    fetch: async (_input, init) => {
      const replica = new Headers(init?.headers).has("Mcp-Session-Id") ? second : first;
      return fetch(replica.url, init);
    },
  });
  t.after(() => client.close());
  await client.connect(transport);
  assert.ok(transport.sessionId);
  const result = await client.callTool({ name: "get_me", arguments: {} });
  assert.equal(result.isError, undefined);
  assert.deepEqual(JSON.parse(result.content[0].text), { accountId: "test-account", client: "claude-code" });

  // Tampered, foreign-key and malformed session ids are served, never 404, and fall back to the User-Agent label.
  const [payload, signature] = transport.sessionId.split(".");
  const middle = Math.floor(signature.length / 2);
  const flipped = signature.slice(0, middle) + (signature[middle] === "A" ? "B" : "A") + signature.slice(middle + 1);
  for (const [bad, extra] of [
    [`${payload}.${flipped}`, {}],
    [transport.sessionId, { "X-Salesforge-Key": "different-key" }],
    ["not-a-token", {}],
  ]) {
    assert.equal(await upstreamClient(second.url, { "Mcp-Session-Id": bad, "User-Agent": "Cursor/1.2 (mac)", ...extra }), "cursor");
  }
});

test("attribution precedence: X-MCP-Client header, then session token, then User-Agent", { timeout: 15000 }, async (t) => {
  const { url } = await startServer(t, "client-header", "test signing secret shared by two HTTP replicas");
  const sessions = createClientSessions("test signing secret shared by two HTTP replicas");
  const session = sessions.issue("from-token", sessionKeys({ salesforge: "test-key" }));
  const userAgent = { "User-Agent": "Some-Tool/9.9 (linux)" };

  assert.equal(await upstreamClient(url, { ...userAgent, "Mcp-Session-Id": session, "X-MCP-Client": "  my-agent/2 " }), "my-agent/2");
  assert.equal(await upstreamClient(url, { ...userAgent, "Mcp-Session-Id": session }), "from-token");
  assert.equal(await upstreamClient(url, userAgent), "some-tool");
  // Unsafe characters are stripped and the label is capped; a header with nothing usable is dropped.
  assert.equal(await upstreamClient(url, { "X-MCP-Client": `ok<script>${"a".repeat(100)}` }), `okscript${"a".repeat(56)}`);
  assert.equal(await upstreamClient(url, { ...userAgent, "Mcp-Session-Id": session, "X-MCP-Client": "<>$%" }), "from-token");
});

test("sanitizeClientLabel keeps a short safe charset and requires an alphanumeric", () => {
  assert.equal(sanitizeClientLabel("my-agent/2.0 @x+y"), "my-agent/2.0 @x+y");
  assert.equal(sanitizeClientLabel("a\r\nX-Evil: 1\tb"), "aX-Evil 1b");
  assert.equal(sanitizeClientLabel("agent\u00e9\u{1F600}"), "agent");
  assert.equal(sanitizeClientLabel("  \t "), undefined);
  assert.equal(sanitizeClientLabel("a".repeat(100)), "a".repeat(64));
  for (const value of ["...", "-", "/", "<>", undefined]) assert.equal(sanitizeClientLabel(value), undefined);
});

test("clientLabelFromUserAgent uses the product token but not generic browser, library or runtime tokens", () => {
  assert.equal(clientLabelFromUserAgent("Cursor/1.2 (mac)"), "cursor");
  assert.equal(clientLabelFromUserAgent("MyAgent"), "myagent");
  for (const value of ["Mozilla/5.0 (X11)", "node", "undici", "curl/8.0", "python-requests/2.31", "PostmanRuntime/7", "...", "(compatible; Foo/1)", "", undefined]) {
    assert.equal(clientLabelFromUserAgent(value), undefined, String(value));
  }
});

test("without a session secret the header wins, the User-Agent is the fallback, and stray session ids are ignored", { timeout: 15000 }, async (t) => {
  const { url } = await startServer(t, "client-header");
  const userAgent = { "User-Agent": "Some-Tool/9.9 (linux)" };
  assert.equal(await upstreamClient(url, { ...userAgent, "X-MCP-Client": "my-agent" }), "my-agent");
  assert.equal(await upstreamClient(url, userAgent), "some-tool");
  assert.equal(await upstreamClient(url, { ...userAgent, "Mcp-Session-Id": "stray.token" }), "some-tool");
  assert.equal(await upstreamClient(url, { "Mcp-Session-Id": "stray.token", "User-Agent": "node" }), null);
});

test("preflight allows the attribution headers", { timeout: 15000 }, async (t) => {
  const { url } = await startServer(t);
  const allowed = (await fetch(url, { method: "OPTIONS" })).headers.get("access-control-allow-headers");
  assert.match(allowed, /X-MCP-Client/);
  assert.match(allowed, /Mcp-Session-Id/);
  assert.match((await fetch(url, { method: "OPTIONS" })).headers.get("access-control-expose-headers"), /Mcp-Session-Id/);
});

test("GET/HEAD reject SSE before server creation; OPTIONS and SDK POST operations work", { timeout: 15000 }, async (t) => {
  const { logs, url } = await startServer(t);
  for (const method of ["GET", "HEAD"]) {
    for (const requestHeaders of [{}, headers]) {
      const response = await fetch(url, { method, headers: requestHeaders });
      assert.equal(response.status, 405);
      assert.equal(response.headers.get("allow"), "POST, DELETE, OPTIONS");
      assert.equal(await response.text(), "");
    }
  }
  const options = await fetch(url, { method: "OPTIONS" });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("access-control-allow-methods"), "POST, DELETE, OPTIONS");
  assert.equal(logs.filter((entry) => entry.event === "mcp.server.created").length, 0);

  const client = new Client({ name: "lifecycle-test", version: "1.0.0" });
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
  const tools = await client.listTools();
  assert.ok(tools.tools.some((tool) => tool.name === "get_me"));
  const result = await client.callTool({ name: "get_me", arguments: {} });
  assert.equal(result.isError, undefined);
  assert.deepEqual(JSON.parse(result.content[0].text), { accountId: "test-account" });
  // Initialization, initialized notification, tool listing, and tool call each own resources.
  await waitFor(logs, "test.server.close", 4);
  assert.equal(logs.filter((entry) => entry.event === "test.transport.close").length, 4);
  assert.equal(logs.filter((entry) => entry.event === "test.server.close").length, 4);
  assert.equal(logs.filter((entry) => entry.event === "mcp.cleanup.failed").length, 0);
});

for (const mode of ["connect-error", "handle-error", "transport-close-error", "server-close-error"]) {
  test(`resources are cleaned up for ${mode}`, { timeout: 10000 }, async (t) => {
    const { logs, url } = await startServer(t, mode);
    const response = await fetch(url, {
      method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    assert.equal(response.status, mode.endsWith("close-error") ? 200 : 500);
    await response.text();
    await waitFor(logs, "test.server.close");
    if (mode.endsWith("close-error")) await waitFor(logs, "mcp.cleanup.failed");
    assert.equal(logs.filter((entry) => entry.event === "test.transport.close").length, 1);
    assert.equal(logs.filter((entry) => entry.event === "test.server.close").length, 1);
  });
}

test("disconnect closes resources while handling is pending, without double cleanup", { timeout: 10000 }, async (t) => {
  const { logs, url } = await startServer(t, "disconnect");
  const request = http.request(url, { method: "POST", headers });
  request.on("error", () => {});
  t.after(() => request.destroy());
  request.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }));
  await waitFor(logs, "test.handler.pending");
  request.destroy();
  await waitFor(logs, "test.server.close");
  await waitFor(logs, "mcp.request.completed");
  assert.equal(logs.filter((entry) => entry.event === "test.transport.close").length, 1);
  assert.equal(logs.filter((entry) => entry.event === "test.server.close").length, 1);
});
