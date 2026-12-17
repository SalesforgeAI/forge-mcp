import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../dist/server.js";
import { SalesforgeClient } from "../dist/client.js";

/** Connect the real MCP server to a client for tool schema and invocation tests. */
async function setup(t) {
  const server = createServer({ salesforge: new SalesforgeClient("test-api-key") });
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

/** Record every request the tools send and answer each one with an empty object. */
function mockFetch(t) {
  const calls = [];
  const fetchMock = t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: String(url), method: init.method });
    return new Response("{}", { status: 200 });
  });
  return { calls, fetchMock };
}

const workspace = "https://multichannel-api.salesforge.ai/public/multichannel/workspaces/w%2F1";
const range = { workspaceId: "w/1", fromDate: "2026-11-01" };

const scopedTools = {
  get_email_analytics: "email",
  list_email_sender_analytics: "email/senders",
  list_email_mailbox_analytics: "email/mailboxes",
  get_linkedin_analytics: "linkedin",
  list_linkedin_sender_analytics: "linkedin/senders",
  get_sales_funnel: "sales-funnel",
};
const sequenceTools = {
  get_email_node_analytics: "email/nodes",
  get_linkedin_node_analytics: "linkedin/nodes",
};

test("analytics metrics tools are read-only and require their scope and dates", async (t) => {
  const client = await setup(t);
  const tools = new Map((await client.listTools()).tools.map((tool) => [tool.name, tool]));

  for (const name of [...Object.keys(scopedTools), ...Object.keys(sequenceTools)]) {
    const tool = tools.get(name);
    assert.ok(tool, name);
    assert.equal(tool.annotations?.readOnlyHint, true, name);
  }
  for (const name of Object.keys(scopedTools).filter((name) => name !== "get_sales_funnel")) {
    assert.deepEqual(tools.get(name).inputSchema.required, ["workspaceId", "fromDate"], name);
  }
  for (const name of Object.keys(sequenceTools)) {
    assert.deepEqual(tools.get(name).inputSchema.required, ["workspaceId", "sequenceId", "fromDate"], name);
  }
  assert.deepEqual(tools.get("get_sales_funnel").inputSchema.required, ["workspaceId"]);
});

test("analytics metrics tools read the workspace without sequenceId and the sequence with it", async (t) => {
  const client = await setup(t);
  const { calls } = mockFetch(t);

  for (const [name, route] of Object.entries(scopedTools)) {
    const workspaceResult = await client.callTool({ name, arguments: range });
    assert.ok(!workspaceResult.isError, JSON.stringify(workspaceResult));
    assert.deepEqual(calls.at(-1), { url: `${workspace}/analytics/${route}?fromDate=2026-11-01`, method: "GET" }, name);

    const sequenceResult = await client.callTool({ name, arguments: { ...range, sequenceId: 7 } });
    assert.ok(!sequenceResult.isError, JSON.stringify(sequenceResult));
    assert.deepEqual(calls.at(-1), { url: `${workspace}/sequences/7/analytics/${route}?fromDate=2026-11-01`, method: "GET" }, name);
  }
  for (const [name, route] of Object.entries(sequenceTools)) {
    const result = await client.callTool({ name, arguments: { ...range, sequenceId: 7 } });
    assert.ok(!result.isError, JSON.stringify(result));
    assert.deepEqual(calls.at(-1), { url: `${workspace}/sequences/7/analytics/${route}?fromDate=2026-11-01`, method: "GET" }, name);
  }
});

test("analytics metrics tools send filters as camelCase params and repeat ID lists", async (t) => {
  const client = await setup(t);
  const { calls } = mockFetch(t);

  await client.callTool({
    name: "list_linkedin_sender_analytics",
    arguments: {
      ...range, toDate: "2026-11-30", timezone: "Europe/Madrid", senderProfileIds: [4, 5],
      linkedinAccountIds: [9], cursor: "abc", limit: 100,
    },
  });
  let url = new URL(calls.at(-1).url);
  assert.deepEqual(url.searchParams.getAll("senderProfileIds"), ["4", "5"]);
  assert.deepEqual(url.searchParams.getAll("linkedinAccountIds"), ["9"]);
  for (const [key, value] of Object.entries({
    fromDate: "2026-11-01", toDate: "2026-11-30", timezone: "Europe/Madrid", cursor: "abc", limit: "100",
  })) {
    assert.equal(url.searchParams.get(key), value, key);
  }

  await client.callTool({
    name: "list_email_mailbox_analytics",
    arguments: { ...range, sequenceId: 7, senderProfileIds: [4], mailboxIds: ["mb_a", "mb_b"], limit: 500 },
  });
  url = new URL(calls.at(-1).url);
  assert.equal(url.pathname, "/public/multichannel/workspaces/w%2F1/sequences/7/analytics/email/mailboxes");
  assert.deepEqual(url.searchParams.getAll("mailboxIds"), ["mb_a", "mb_b"]);
  assert.deepEqual(url.searchParams.getAll("senderProfileIds"), ["4"]);
  assert.equal(url.searchParams.get("limit"), "500");
});

test("get_sales_funnel allows lifetime totals for one sequence only", async (t) => {
  const client = await setup(t);
  const { calls } = mockFetch(t);

  const lifetime = await client.callTool({ name: "get_sales_funnel", arguments: { workspaceId: "w/1", sequenceId: 7 } });
  assert.ok(!lifetime.isError, JSON.stringify(lifetime));
  assert.equal(new URL(calls.at(-1).url).pathname, "/public/multichannel/workspaces/w%2F1/sequences/7/analytics/sales-funnel");
  assert.equal(new URL(calls.at(-1).url).search, "");

  const callCount = calls.length;
  for (const args of [
    { workspaceId: "w/1" },
    { workspaceId: "w/1", toDate: "2026-11-30" },
    { workspaceId: "w/1", sequenceId: 7, toDate: "2026-11-30" },
  ]) {
    const result = await client.callTool({ name: "get_sales_funnel", arguments: args });
    assert.equal(result.isError, true, JSON.stringify(args));
  }
  assert.equal(calls.length, callCount);
});

test("analytics metrics tools reject invalid input before calling the API", async (t) => {
  const client = await setup(t);
  const { fetchMock } = mockFetch(t);
  const invalid = [
    ["get_email_analytics", { workspaceId: "w/1" }],
    ["get_email_analytics", { ...range, fromDate: "2026/11/01" }],
    ["get_email_analytics", { ...range, toDate: "2026-10-31" }],
    ["get_linkedin_analytics", { ...range, fromDate: "2026-01-01", toDate: "2026-02-01" }],
    ["get_email_analytics", { ...range, sequenceId: 0 }],
    ["get_email_analytics", { ...range, unknownFilter: true }],
    ["get_email_node_analytics", range],
    ["get_linkedin_node_analytics", range],
    ["list_email_sender_analytics", { ...range, senderProfileIds: [] }],
    ["list_email_sender_analytics", { ...range, senderProfileIds: [4, 4] }],
    ["list_email_sender_analytics", { ...range, limit: 101 }],
    ["list_email_mailbox_analytics", { ...range, mailboxIds: Array.from({ length: 101 }, (_, i) => `mb_${i}`) }],
    ["list_email_mailbox_analytics", { ...range, limit: 501 }],
    ["list_linkedin_sender_analytics", { ...range, linkedinAccountIds: [1.5] }],
    ["get_sales_funnel", { ...range, fromDate: "2026-01-01", toDate: "2026-02-01" }],
  ];
  for (const [name, args] of invalid) {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, true, `${name} ${JSON.stringify(args)}`);
  }
  assert.equal(fetchMock.mock.callCount(), 0);

  // A 31-day range and a single-day range are both valid.
  for (const args of [
    { ...range, fromDate: "2026-01-01", toDate: "2026-01-31" },
    { ...range, toDate: "2026-11-01" },
  ]) {
    const result = await client.callTool({ name: "get_email_analytics", arguments: args });
    assert.ok(!result.isError, JSON.stringify(result));
  }
});
