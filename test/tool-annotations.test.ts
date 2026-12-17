import assert from "node:assert/strict";
import test, { before } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { buildProductClients } from "../src/product-clients.js";
import { PRODUCTS, toolProduct } from "../src/products.js";
import { createServer } from "../src/server.js";

/**
 * Anthropic's directory takes 250 KB for the tool list and the listing's own text together, and 100 KB for one tool.
 * The list stays further below that, to leave room for the text.
 */
const MAX_TOOL_LIST_BYTES = 235_000;
const MAX_TOOL_BYTES = 100_000;

let tools: Tool[];

/** Lists the tools as an app connected to every product gets them. */
before(async () => {
  const server = createServer(buildProductClients(Object.fromEntries(PRODUCTS.map((product) => [product, "test-key"]))));
  const client = new Client({ name: "test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  ({ tools } = await client.listTools());
  await client.close();
});

/** The names of the tools that break a rule, so a failure says which ones to fix. */
function breaking(rule: (tool: Tool) => boolean): string[] {
  return tools.filter((tool) => !rule(tool)).map((tool) => tool.name);
}

test("the tools of every product are listed", () => {
  assert.deepEqual(new Set(tools.map((tool) => toolProduct(tool.name))), new Set(PRODUCTS));
});

test("every tool has a title and says what it does to the user's account", () => {
  assert.deepEqual(breaking(({ title, annotations }) => !!title && annotations?.title === title), []);
  for (const hint of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"] as const) {
    assert.deepEqual(breaking(({ annotations }) => typeof annotations?.[hint] === "boolean"), [], hint);
  }
});

test("no read-only tool is destructive", () => {
  assert.deepEqual(breaking(({ annotations }) => !(annotations?.readOnlyHint && annotations.destructiveHint)), []);
});

test("names and titles fit the app directories", () => {
  assert.deepEqual(breaking(({ name }) => /^[A-Za-z0-9_-]{1,64}$/.test(name)), []);
  assert.equal(new Set(tools.map((tool) => tool.title)).size, tools.length);
});

test("the tool list is small enough for the app directories", () => {
  const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
  assert.ok(size(tools) <= MAX_TOOL_LIST_BYTES, `the list takes ${size(tools)} bytes, shorten descriptions to get it under ${MAX_TOOL_LIST_BYTES}`);
  assert.deepEqual(breaking((tool) => size(tool) <= MAX_TOOL_BYTES), []);
});

test("the tool list leaves out what the SDK repeats for every tool", () => {
  assert.deepEqual(breaking((tool) => !("execution" in tool) && !("$schema" in tool.inputSchema)), []);
  const { workspaceId, fromDate } = tools.find(({ name }) => name === "get_email_analytics")!.inputSchema.properties as Record<string, object>;
  assert.deepEqual(workspaceId, { type: "string", minLength: 1, description: "Workspace ID" });
  assert.deepEqual(fromDate, { type: "string", format: "date", description: "First day of the range, inclusive (YYYY-MM-DD)" });
});
