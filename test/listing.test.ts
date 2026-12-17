import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildProductClients } from "../src/product-clients.js";
import { PRODUCTS } from "../src/products.js";
import { createServer } from "../src/server.js";

/** Calls a tool with input that should be refused before any request, and returns the error. */
async function refusal(name: string, args: Record<string, unknown>): Promise<string> {
  const server = createServer(buildProductClients(Object.fromEntries(PRODUCTS.map((product) => [product, "test-key"]))));
  const client = new Client({ name: "test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const result = await client.callTool({ name, arguments: args });
  await client.close();
  assert.equal(result.isError, true);
  return (result.content as Array<{ text: string }>)[0]!.text.replace(/\s+/g, " ");
}

const tree = { workspaceId: "w", name: "Tree", timezone: "UTC" };
const node = { workspaceId: "w", sequenceId: "1", branchId: 1, actionId: 3 };
const id = "6f1b1f5e-6d8e-4a53-9f4f-0f6f2b1c9d10";

for (const [what, tool, args, expected] of [
  ["a step in a branch", "create_sequence_with_steps",
    { ...tree, steps: [{ type: "condition", conditionId: 1, branches: { yes: [{ type: "acton" }] } }] },
    /"path": \[ "steps", 0, "branches", "yes", 0, "type" \]/],
  ["an unknown field of a variant", "create_sequence_with_steps",
    { ...tree, steps: [{ type: "action", actionId: 3, variants: [{ metadata: { body: "Hi" }, exposureInPercentage: 100, isEnabled: true }] }] },
    /"keys": \[ "body" \], "path": \[ "steps", 0, "variants", 0, "metadata" \]/],
  ["a day of a schedule", "update_sequence_schedule",
    { workspaceId: "w", sequenceId: "1", timezone: "UTC", schedule: { monday: { enabled: true, from: 9, to: 24 } } },
    /"path": \[ "schedule", "monday", "to" \]/],
  ["an unknown day of a schedule", "update_sequence_schedule",
    { workspaceId: "w", sequenceId: "1", timezone: "UTC", schedule: { mon: { enabled: true, from: 9, to: 17 } } },
    /"keys": \[ "mon" \]/],
  ["a variant's text", "create_action_node",
    { ...node, variants: [{ metadata: { subject: 1 }, exposureInPercentage: 100 }] },
    /"path": \[ "variants", 0, "metadata", "subject" \]/],
  ["the hours of a date override", "calendio_replace_date_overrides",
    { id, timezone: "UTC", overrides: [{ date: "2026-12-24", intervals: [{ start: "9:00", end: "12:00" }] }] },
    /"path": \[ "overrides", 0, "intervals", 0, "start" \]/],
  ["a search filter", "leadsforge_search", { leadSeniorities: { includes: ["owner"] } }, /"keys": \[ "includes" \]/],
  ["a count filter", "leadsforge_count_search_results", { leadTenure: { min: "1" } }, /"path": \[ "leadTenure", "min" \]/],
] as const) {
  test(`an input the tool list shows in brief is checked in full: ${what}`, async () => {
    assert.match(await refusal(tool, args), expected);
  });
}
