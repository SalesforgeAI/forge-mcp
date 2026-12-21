import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../dist/server.js";
import { SalesforgeClient } from "../dist/client.js";

/** Connect an MCP client to the Salesforge server without network listeners. */
async function setup(t) {
  const server = createServer({ salesforge: new SalesforgeClient("test-api-key") });
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

const core = "https://api.salesforge.ai/public/v2/workspaces/w%2F1";
const mc = "https://multichannel-api.salesforge.ai/public/multichannel/workspaces/w%2F1";
const token = "{{calendio:meeting}}";

test("meeting link tools map MCP inputs to the public API", async (t) => {
  const client = await setup(t);
  const calls = [];
  let status = 200;
  const response = { ok: true };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    // The body is kept as sent, so a null and a missing field can be told apart.
    calls.push({ url, method: init.method, body: init.body });
    return new Response(status === 202 ? null : JSON.stringify(response), { status });
  });
  const perHost = { mode: "per_host", links: [{ hostId: "h1", linkId: "l1" }, { hostId: "h2", linkId: null }] };
  const cases = [
    ["list_calendio_hosts", {}, "GET", `${core}/calendio/hosts`],
    ["get_sequence_meeting_links", { sequenceId: "7/1" }, "GET", `${mc}/sequences/7%2F1/meeting-links`],
    ["update_sequence_meeting_links", { sequenceId: "7", mode: "single", hostId: "h1", linkId: "l1" }, "PUT", `${mc}/sequences/7/meeting-links`, { mode: "single", hostId: "h1", linkId: "l1" }],
    ["update_sequence_meeting_links", { sequenceId: "7", mode: "single", hostId: "h1", linkId: null }, "PUT", `${mc}/sequences/7/meeting-links`, { mode: "single", hostId: "h1", linkId: null }],
    ["update_sequence_meeting_links", { sequenceId: "7", mode: "team", teamId: "t1", linkId: "l2" }, "PUT", `${mc}/sequences/7/meeting-links`, { mode: "team", teamId: "t1", linkId: "l2" }],
    ["update_sequence_meeting_links", { sequenceId: "7", ...perHost }, "PUT", `${mc}/sequences/7/meeting-links`, perHost],
    ["create_contact_meeting_link", { contactId: "c/1", meetingLinkId: "l1" }, "POST", `${core}/contacts/c%2F1/meeting-links`, { meetingLinkId: "l1" }],
    ["create_contact_meeting_link", { contactId: "c1", meetingLinkId: "l1", threadId: "t1" }, "POST", `${core}/contacts/c1/meeting-links`, { meetingLinkId: "l1", threadId: "t1" }],
    ["list_contact_meetings", { contactId: "c/1" }, "GET", `${core}/contacts/c%2F1/meetings`],
    ["get_sender_profile", { senderProfileId: "412" }, "GET", `${mc}/sender-profiles/412`],
    ["create_sender_profile", { name: "Sender", calendioHostId: "h1" }, "POST", `${mc}/sender-profiles`, { name: "Sender", calendioHostId: "h1" }],
    ["bulk_create_sender_profiles", { profiles: [{ name: "A", calendioHostId: "h1" }, { name: "B" }] }, "POST", `${mc}/sender-profiles/bulk`, { profiles: [{ name: "A", calendioHostId: "h1" }, { name: "B" }] }],
    ["update_sender_profile", { senderProfileId: "412", updates: { calendioHostId: "h1" } }, "PATCH", `${mc}/sender-profiles/412`, { calendioHostId: "h1" }],
    ["update_sender_profile", { senderProfileId: "412", updates: { calendioHostId: null } }, "PATCH", `${mc}/sender-profiles/412`, { calendioHostId: null }],
    ["update_sender_profile", { senderProfileId: "412", updates: { name: "Anna" } }, "PATCH", `${mc}/sender-profiles/412`, { name: "Anna" }],
    ["reply_to_linkedin_thread", { threadId: "t1", accountId: 42, message: `Pick a time: ${token}`, meetingLinkId: "l1" }, "POST", `${core}/threads/t1/linkedin/reply`, { accountId: 42, message: `Pick a time: ${token}`, meetingLinkId: "l1" }],
    ["reply_to_linkedin_thread", { threadId: "t1", accountId: 42, message: token }, "POST", `${core}/threads/t1/linkedin/reply`, { accountId: 42, message: token }],
    ["reply_to_email", { mailboxId: "m1", emailId: "e1", body: token, meetingLinkId: "l1" }, "POST", `${core}/mailboxes/m1/emails/e1/reply`, { content: token, meetingLinkId: "l1" }, 202],
    ["reply_to_email", { mailboxId: "m1", emailId: "e1", body: token }, "POST", `${core}/mailboxes/m1/emails/e1/reply`, { content: token }, 202],
  ];
  const listed = (await client.listTools()).tools;
  for (const [name, args, method, url, body, responseStatus = 200] of cases) {
    assert.ok(listed.some((tool) => tool.name === name), name);
    status = responseStatus;
    const result = await client.callTool({ name, arguments: { workspaceId: "w/1", ...args } });
    assert.ok(!result.isError, JSON.stringify(result));
    if (responseStatus === 200) assert.deepEqual(JSON.parse(result.content[0].text), response);
    assert.deepEqual(calls.at(-1), { url, method, body: body && JSON.stringify(body) }, `${name} ${JSON.stringify(args)}`);
  }
  assert.equal(calls.length, cases.length);
  assert.ok(!listed.some(({ name }) => /launch.*valid|valid.*launch/.test(name)));
});

test("invalid meeting link inputs never reach the API", async (t) => {
  const client = await setup(t);
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected request"); });
  const cases = [
    ["update_sequence_meeting_links", { sequenceId: "7" }],
    ["update_sequence_meeting_links", { sequenceId: "7", mode: "round_robin" }],
    ["update_sequence_meeting_links", { sequenceId: "7", mode: "single", hostId: "" }],
    ["update_sequence_meeting_links", { sequenceId: "7", mode: "per_host", links: [{ linkId: "l1" }] }],
    ["update_sequence_meeting_links", { sequenceId: "7", mode: "per_host", links: [{ hostId: "h1", linkId: "l1", teamId: "t1" }] }],
    ["create_contact_meeting_link", { contactId: "c1" }],
    ["create_contact_meeting_link", { contactId: "c1", meetingLinkId: "" }],
    ["create_sender_profile", { name: "A", calendioHostId: "" }],
    ["create_sender_profile", { name: "A", calendioHostId: null }],
    ["update_sender_profile", { senderProfileId: "412", updates: { calendioHostId: "" } }],
    ["reply_to_email", { mailboxId: "m1", emailId: "e1", body: token, meetingLinkId: "" }],
    ["reply_to_linkedin_thread", { threadId: "t1", accountId: 42, message: token, meetingLinkId: "" }],
  ];
  for (const [name, args] of cases) {
    const result = await client.callTool({ name, arguments: { workspaceId: "w1", ...args } });
    assert.equal(result.isError, true, `${name} ${JSON.stringify(args)}`);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("a refused launch returns its issues to the assistant", async (t) => {
  const client = await setup(t);
  const refusal = {
    message: "sequence is not ready to launch",
    data: { hasBlockingIssues: true, meetingLinks: { issues: [{ code: "missing_meeting_link", blocking: true, hosts: [{ id: "h2", name: "Tom" }] }] } },
  };
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(refusal), { status: 400 }));
  const result = await client.callTool({ name: "launch_sequence", arguments: { workspaceId: "w1", sequenceId: "7" } });
  assert.equal(result.isError, true);
  const text = result.content[0].text;
  assert.ok(text.startsWith("Error: Salesforge API error 400: "), text);
  assert.deepEqual(JSON.parse(text.slice(text.indexOf("{"))), refusal);
});
