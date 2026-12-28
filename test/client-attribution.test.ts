import assert from "node:assert/strict";
import test from "node:test";
import { ApiClient } from "../src/api-client.js";
import { SalesforgeClient } from "../src/client.js";
import { buildProductClients } from "../src/product-clients.js";
import { PRODUCTS } from "../src/products.js";

/** Run `use` with fetch replaced by a recorder of each request's X-MCP-Client header. */
async function recordClientHeaders(use: () => Promise<unknown>): Promise<Array<string | null>> {
  const received: Array<string | null> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    received.push(new Headers(init?.headers).get("X-MCP-Client"));
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    await use();
  } finally {
    globalThis.fetch = realFetch;
  }
  return received;
}

test("every product's client reports the MCP client name read at request time", async () => {
  let name: string | undefined;
  const clients = buildProductClients(
    Object.fromEntries(PRODUCTS.map((product) => [product, `${product}-key`])),
    { getClientName: () => name },
  );
  const calls = () => Promise.all([
    clients.salesforge!.coreGet("/x"),
    clients.salesforge!.mcGet("/x"),
    ...PRODUCTS.filter((product) => product !== "salesforge").map((product) => (clients[product] as ApiClient).get("/x")),
  ]);

  assert.deepEqual(await recordClientHeaders(calls), Array(PRODUCTS.length + 1).fill(null));
  name = "claude-code";
  assert.deepEqual(await recordClientHeaders(calls), Array(PRODUCTS.length + 1).fill("claude-code"));
});

test("derived ApiClients keep reporting the MCP client name", async () => {
  const client = new ApiClient("key", "https://example.test/public/v1", "Test", undefined, undefined, () => "cursor");
  const received = await recordClientHeaders(() => Promise.all([
    client.withHeaders({ "X-Extra": "1" }).get("/x"),
    client.withVersion("v2").get("/x"),
    client.withHeaders({ "X-Extra": "1" }).withVersion("v2").get("/x"),
  ]));
  assert.deepEqual(received, ["cursor", "cursor", "cursor"]);
});

test("raw Salesforge downloads report the MCP client name, and an unusable name sends no header", async () => {
  const named = new SalesforgeClient("key", undefined, () => "codex");
  const unnamed = new SalesforgeClient("key", undefined, () => "<>$%");
  assert.deepEqual(await recordClientHeaders(() => named.coreGetRaw("/x")), ["codex"]);
  assert.deepEqual(await recordClientHeaders(() => unnamed.coreGetRaw("/x")), [null]);
});
