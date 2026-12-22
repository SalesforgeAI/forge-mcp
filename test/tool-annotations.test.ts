import assert from "node:assert/strict";
import test, { before } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { buildProductClients } from "../src/product-clients.js";
import { PRODUCTS, toolProduct } from "../src/products.js";
import { createServer } from "../src/server.js";

/**
 * Anthropic's directory takes 250 KB for the tool list and the listing's own text together, and refuses schemas that
 * nest very deep. It doesn't say how it counts, so the list stays well below that even when written with spaces.
 */
const MAX_TOOL_LIST_BYTES = 215_000;
const MAX_SCHEMA_DEPTH = 7;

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
  for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint"] as const) {
    assert.deepEqual(breaking(({ annotations }) => typeof annotations?.[hint] === "boolean"), [], hint);
  }
  assert.deepEqual(breaking(({ annotations }) => annotations?.readOnlyHint || typeof annotations?.idempotentHint === "boolean"), []);
});

test("no read-only tool is destructive", () => {
  assert.deepEqual(breaking(({ annotations }) => !(annotations?.readOnlyHint && annotations.destructiveHint)), []);
});

test("names and titles fit the app directories", () => {
  assert.deepEqual(breaking(({ name }) => /^[A-Za-z0-9_-]{1,64}$/.test(name)), []);
  assert.equal(new Set(tools.map((tool) => tool.title)).size, tools.length);
});

/** The levels of objects and lists in a JSON value. */
function depth(value: unknown): number {
  return typeof value === "object" && value !== null ? 1 + Math.max(0, ...Object.values(value).map(depth)) : 0;
}

/** JSON with a space after every comma and colon. A field without a value is left out, as it is when the list is sent. */
function spaced(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(spaced).join(", ")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  return `{${Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => `${JSON.stringify(key)}: ${spaced(item)}`).join(", ")}}`;
}

test("the tool list is small enough for the app directories", () => {
  const size = Buffer.byteLength(spaced(tools));
  assert.ok(size <= MAX_TOOL_LIST_BYTES, `the list takes ${size} bytes, shorten descriptions to get it under ${MAX_TOOL_LIST_BYTES}`);
});

test("no tool's schema nests too deep for the app directories", () => {
  assert.deepEqual(breaking(({ inputSchema }) => depth(inputSchema) <= MAX_SCHEMA_DEPTH), []);
  assert.deepEqual(breaking(({ inputSchema }) => !JSON.stringify(inputSchema).includes('"$ref"')), []);
});

test("the tool list leaves out what apps know without it", () => {
  assert.deepEqual(breaking((tool) => !("execution" in tool) && !("$schema" in tool.inputSchema)), []);
  assert.deepEqual(breaking(({ annotations }) => !(annotations?.readOnlyHint && "idempotentHint" in annotations)), []);
  const { workspaceId, fromDate } = tools.find(({ name }) => name === "get_email_analytics")!.inputSchema.properties as Record<string, object>;
  assert.deepEqual(workspaceId, { type: "string" });
  assert.deepEqual(fromDate, { type: "string", format: "date", description: "First day, inclusive (YYYY-MM-DD)" });
});
