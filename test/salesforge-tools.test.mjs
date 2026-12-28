import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../dist/server.js";
import { SalesforgeClient } from "../dist/client.js";

/** Connect an MCP client to the server without network listeners. */
async function setup(t, clients = { salesforge: new SalesforgeClient("test-api-key") }) {
  const server = createServer(clients);
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

const core = "https://api.salesforge.ai/public/v2/workspaces/w%2F1";
const mc = "https://multichannel-api.salesforge.ai/public/multichannel/workspaces/w%2F1";

const sequenceTree = {
  name: "Tree",
  timezone: "Europe/London",
  settings: { openTrackingEnabled: true, oooAutoResumeEnabled: false, oooAutoResumeBufferDays: 0 },
  schedule: { monday: { enabled: true, from: 9, to: 17 } },
  steps: [
    { ref: "intro", type: "action", actionId: 3, variants: [{ metadata: { subject: "Hi", message: "Hello" }, exposureInPercentage: 100, isEnabled: true }] },
    {
      ref: "bounced",
      type: "condition",
      conditionId: 6,
      branches: {
        no: [{ ref: "follow-up", type: "action", actionId: 3, waitInMinutes: 1440 }],
        yes: [],
      },
    },
  ],
};

test("SF-9461 Salesforge tools map MCP inputs to public API contracts", async (t) => {
  const client = await setup(t);
  const calls = [];
  let response = { ok: true };
  let status = 200;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body), headers: init.headers });
    return new Response(status === 202 || status === 204 ? null : JSON.stringify(response), { status });
  });
  const cases = [
    ["delete_contact", { contactId: "c/1" }, "DELETE", `${core}/contacts/c%2F1`, undefined, 204],
    ["bulk_delete_contacts", { contactIds: ["c1", "c2"] }, "POST", `${core}/contacts/bulk-delete`, { contactIds: ["c1", "c2"] }, 204],
    ["list_tags", { limit: 20, offset: 0, search: "A & B", caseSensitive: false }, "GET", `${core}/tags?limit=20&offset=0&search=A+%26+B&caseSensitive=false`],
    ["create_sender_profile", { name: "Sender", mailboxIds: ["m1"], linkedinAccountId: 42 }, "POST", `${mc}/sender-profiles`, { name: "Sender", mailboxIds: ["m1"], linkedinAccountId: 42 }],
    ["list_sender_profiles", {}, "GET", `${mc}/sender-profiles`],
    ["list_sender_profiles", { page: 2, limit: 100 }, "GET", `${mc}/sender-profiles?page=2&limit=100`],
    ["list_sequence_sender_profiles", { sequenceId: "7", page: 2, limit: 100 }, "GET", `${mc}/sequences/7/sender-profiles?page=2&limit=100`],
    ["bulk_create_sender_profiles", { profiles: [{ name: "Sender" }] }, "POST", `${mc}/sender-profiles/bulk`, { profiles: [{ name: "Sender" }] }],
    ["connect_linkedin_account", { email: "a@example.com", password: "secret", skipSenderProfile: true, proxy: { host: "socks5://proxy.example.com", port: 1080, username: "u", password: "p" } }, "POST", `${mc}/linkedin/accounts`, { email: "a@example.com", password: "secret", skipSenderProfile: true, proxy: { host: "socks5://proxy.example.com", port: 1080, username: "u", password: "p" } }],
    ["connect_linkedin_account", { cookies: [{ name: "li_at", value: "test-li-at", domain: ".www.linkedin.com" }], userAgent: "test-browser/1.0" }, "POST", `${mc}/linkedin/accounts`, { cookies: [{ name: "li_at", value: "test-li-at", domain: ".www.linkedin.com" }], userAgent: "test-browser/1.0" }],
    ["get_linkedin_account", { linkedinAccountId: 42 }, "GET", `${mc}/linkedin/accounts/42`],
    ["submit_linkedin_account_otp", { linkedinAccountId: 42, code: "012345" }, "POST", `${mc}/linkedin/accounts/42/otp`, { code: "012345" }],
    ["list_dnc_entries", { limit: 50, offset: 100 }, "GET", `${core}/dnc?limit=50&offset=100`],
    ["remove_dnc_entries", { dncs: ["a@example.com", "example.com"] }, "POST", `${core}/dnc/bulk/remove`, { dncs: ["a@example.com", "example.com"] }, 204],
    ["create_sequence_with_steps", sequenceTree, "POST", `${mc}/sequences/tree`, sequenceTree, 201],
    ["update_sequence_settings", { sequenceId: "7", settings: { oooAutoResumeEnabled: true, oooAutoResumeBufferDays: 5 } }, "PATCH", `${mc}/sequences/7/settings`, { oooAutoResumeEnabled: true, oooAutoResumeBufferDays: 5 }],
    ["list_primebox_threads", { isUnread: true }, "GET", `${core}/threads?isUnread=true`],
    ["update_thread", { threadId: "t/1", isUnread: false }, "PATCH", `${core}/threads/t%2F1`, { isUnread: false }],
    ["update_thread", { threadId: "t1", labelId: null }, "PATCH", `${core}/threads/t1`, { labelId: null }],
    ["update_thread_label", { threadId: "t/1", labelId: "lbl1" }, "PATCH", `${core}/threads/t%2F1`, { labelId: "lbl1" }],
    ["delete_thread", { threadId: "t/1" }, "DELETE", `${core}/threads/t%2F1`, undefined, 204],
    ["forward_email", { mailboxId: "m/1", emailId: "e/1", to: ["a@example.com"], cc: ["b@example.com"], bcc: ["c@example.com"], body: "<p>FYI</p>" }, "POST", `${core}/mailboxes/m%2F1/emails/e%2F1/forward`, { tos: ["a@example.com"], ccs: ["b@example.com"], bccs: ["c@example.com"], content: "<p>FYI</p>" }, 202, { status: "accepted", message: "Forward queued for sending" }],
  ];
  const listed = (await client.listTools()).tools;
  const hints = (name) => listed.find((tool) => tool.name === name).annotations;
  assert.deepEqual(hints("update_thread"), { title: "Update thread", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true });
  assert.deepEqual(hints("delete_thread"), { title: "Delete thread", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });
  assert.deepEqual(hints("forward_email"), { title: "Forward email", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true });
  for (const [name, args, method, url, body, responseStatus = 200, expected = responseStatus === 204 ? {} : response] of cases) {
    assert.ok(listed.some((tool) => tool.name === name), name);
    status = responseStatus;
    const result = await client.callTool({ name, arguments: { workspaceId: "w/1", ...args } });
    assert.ok(!result.isError, JSON.stringify(result));
    assert.deepEqual(JSON.parse(result.content[0].text), expected);
    const call = calls.at(-1);
    assert.deepEqual({ url: call.url, method: call.method, body: call.body }, { url, method, body }, name);
    assert.equal(call.headers.Authorization, "test-api-key");
    assert.equal(call.headers["X-Source"], "forge-mcp");
  }
  status = 200;
  response = { results: [{ index: 0, profile: { id: 1 } }, { index: 1, error: "Already attached" }] };
  const partial = await client.callTool({ name: "bulk_create_sender_profiles", arguments: { workspaceId: "w1", profiles: [{ name: "A" }, { name: "B" }] } });
  assert.deepEqual(JSON.parse(partial.content[0].text), response);
  assert.ok(!listed.some(({ name }) => /^(delete_linkedin_account|disconnect_mailbox)$/.test(name)));
});

test("invalid account and contact inputs never reach the API", async (t) => {
  const client = await setup(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected request"); });
  const cases = [
    ["bulk_delete_contacts", { contactIds: [] }],
    ["bulk_delete_contacts", { contactIds: Array(1001).fill("c") }],
    ["list_sender_profiles", { limit: 101 }],
    ["list_sequence_sender_profiles", { sequenceId: "7", page: 0 }],
    ["bulk_create_sender_profiles", { profiles: [] }],
    ["bulk_create_sender_profiles", { profiles: Array(101).fill({ name: "A" }) }],
    ["create_sender_profile", { name: "A", linkedinAccountId: 0 }],
    ["connect_linkedin_account", { email: "a@example.com" }],
    ["connect_linkedin_account", { cookies: [] }],
    ["connect_linkedin_account", { email: "a@example.com", password: "secret", cookies: [{ name: "li_at", value: "test-li-at" }] }],
    ["get_linkedin_account", { linkedinAccountId: 1.5 }],
    ["submit_linkedin_account_otp", { linkedinAccountId: 42, code: "123" }],
    ["list_tags", { limit: 101 }],
    ["update_thread", { threadId: "t1" }],
    ["forward_email", { mailboxId: "m1", emailId: "e1", to: [] }],
    ["list_dnc_entries", { limit: 1001 }],
    ["remove_dnc_entries", { dncs: [] }],
    ["remove_dnc_entries", { dncs: Array(1001).fill("example.com") }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", steps: [] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", steps: [{ type: "action", actionId: 3, waitDays: 2 }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", steps: [{ type: "action", actionId: 3, variants: [{ metadata: { subject: "Hi" }, exposurePercentage: 100, isEnabled: true }] }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", settings: { open_tracking_enabled: true }, steps: [{ type: "action", actionId: 3 }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", schedule: { mondy: { enabled: true, from: 9, to: 17 } }, steps: [{ type: "action", actionId: 3 }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", steps: [{ type: "condition", conditionId: 6, branches: { no: [{ type: "action", actionId: 3, waitDays: 1 }] } }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", steps: [{ type: "delay" }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", steps: [{ type: "condition", conditionId: 6, branches: { no: [{ type: "action", actionId: 3, waitInMinutes: -1 }] } }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", settings: { oooAutoResumeBufferDays: -1 }, steps: [{ type: "action", actionId: 3 }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", settings: { oooAutoResumeBufferDays: 1.5 }, steps: [{ type: "action", actionId: 3 }] }],
    ["create_sequence_with_steps", { name: "Tree", timezone: "UTC", settings: { oooAutoResumeEnabled: "false" }, steps: [{ type: "action", actionId: 3 }] }],
  ];
  for (const [name, args] of cases) {
    const result = await client.callTool({ name, arguments: { workspaceId: "w1", ...args } });
    assert.equal(result.isError, true, name);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("Salesforge tools require a configured Salesforge client", async (t) => {
  const client = await setup(t, {});
  assert.equal(client.getServerCapabilities().tools, undefined);
});
