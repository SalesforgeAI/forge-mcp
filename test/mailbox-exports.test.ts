import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildProductClients } from "../src/product-clients.js";
import { createServer } from "../src/server.js";

/** Connects a client whose API requests all get this response, and records what the tools send. */
async function setup(t: TestContext, response: () => Response) {
  const requests: { path: string; body: unknown }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string | URL, init?: RequestInit) => {
    requests.push({ path: new URL(url).pathname, body: JSON.parse(String(init?.body)) });
    return response();
  });
  const server = createServer(buildProductClients({ infraforge: "test-key", primeforge: "test-key" }));
  const client = new Client({ name: "test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  t.after(() => client.close());

  /** Calls a tool and returns its text, with whether it failed. */
  async function call(name: string, args: Record<string, unknown>) {
    const result = await client.callTool({ name, arguments: args });
    return { failed: result.isError === true, text: (result.content as { text: string }[])[0].text };
  }
  return { requests, call };
}

test("infraforge_export_mailboxes returns the CSV the API answers with", async (t) => {
  const csv = 'address,firstName\nann@example.com,"Ann ""A"""\n';
  const { requests, call } = await setup(t, () => new Response(csv));
  const result = await call("infraforge_export_mailboxes", { workspaceID: "wks_1", exportType: "sf", includedIds: ["mlb_1"] });
  assert.equal(result.failed, false, result.text);
  assert.deepEqual(JSON.parse(result.text), { csv });
  assert.deepEqual(requests, [
    { path: "/public/workspaces/wks_1/mailboxes/export", body: { exportType: "sf", includedIds: ["mlb_1"] } },
  ]);
});

test("infraforge_export_mailboxes shows the API's error", async (t) => {
  const { call } = await setup(t, () => new Response('{"message":"workspace not found"}', { status: 404 }));
  const result = await call("infraforge_export_mailboxes", { workspaceID: "wks_1", exportType: "sf" });
  assert.equal(result.failed, true);
  assert.match(result.text, /404.*workspace not found/);
});

test("primeforge_export_mailboxes sends the platform and the login there", async (t) => {
  const { requests, call } = await setup(t, () => new Response(null, { status: 202 }));
  const body = {
    platform: "emailbison", email: "ann@example.com", password: "test-password", workspace: "Sales",
    appUrl: "https://bison.example.com", clientId: "client_1", excludedIds: ["mbx_1"],
  };
  const result = await call("primeforge_export_mailboxes", { workspaceId: "wks_1", ...body });
  assert.equal(result.failed, false, result.text);
  assert.deepEqual(requests, [{ path: "/public/workspaces/wks_1/exports", body }]);
});

test("primeforge_export_to_salesforge sends the Salesforge workspace and login", async (t) => {
  const { requests, call } = await setup(t, () => new Response(null, { status: 202 }));
  const body = { workspaceSlug: "Sales", email: "ann@example.com", password: "test-password", includedIds: ["mbx_1"] };
  const result = await call("primeforge_export_to_salesforge", { workspaceId: "wks_1", ...body });
  assert.equal(result.failed, false, result.text);
  assert.deepEqual(requests, [{ path: "/public/workspaces/wks_1/exports/salesforge", body }]);
});

test("exports the API would reject never reach it", async (t) => {
  const { requests, call } = await setup(t, () => new Response(null, { status: 202 }));
  const login = { email: "ann@example.com", password: "test-password" };
  for (const [name, args] of [
    ["infraforge_export_mailboxes", { workspaceID: "wks_1", exportType: "salesforge" }],
    ["primeforge_export_mailboxes", { workspaceId: "wks_1", platform: "smartlead", email: login.email }],
    ["primeforge_export_mailboxes", { workspaceId: "wks_1", platform: "other", ...login }],
    ["primeforge_export_to_salesforge", { workspaceId: "wks_1", ...login }],
  ] as const) {
    assert.equal((await call(name, args)).failed, true, name);
  }
  assert.deepEqual(requests, []);
});
