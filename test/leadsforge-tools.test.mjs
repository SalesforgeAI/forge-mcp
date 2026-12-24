import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../dist/server.js";
import { ApiClient } from "../dist/api-client.js";

/** Connect an MCP client to a leadsforge-only server without network listeners. */
async function setup(t) {
  const server = createServer({
    leadsforge: new ApiClient("test-api-key", "https://api.leadsforge.ai/public/v1", "Leadsforge"),
  });
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

const base = "https://api.leadsforge.ai/public/v1";
const v2 = "https://api.leadsforge.ai/public/v2";

const expected = [
  "leadsforge_count_search_results",
  "leadsforge_draft_followers_filters",
  "leadsforge_enrich_business_owners",
  "leadsforge_enrich_email_sync",
  "leadsforge_enrich_emails",
  "leadsforge_enrich_linkedin",
  "leadsforge_enrich_phone_sync",
  "leadsforge_enrich_phones",
  "leadsforge_get_balance",
  "leadsforge_get_company_followers_job",
  "leadsforge_get_company_followers_results",
  "leadsforge_get_department_filters",
  "leadsforge_get_employee_range_filters",
  "leadsforge_get_enrichment_job",
  "leadsforge_get_enrichment_results",
  "leadsforge_get_followers_filters",
  "leadsforge_get_lookalikes_location_filters",
  "leadsforge_get_maps_category_filters",
  "leadsforge_get_maps_owner_job",
  "leadsforge_get_maps_owner_results",
  "leadsforge_get_maps_search_job",
  "leadsforge_get_maps_search_results",
  "leadsforge_get_search_company_type_filters",
  "leadsforge_get_search_department_filters",
  "leadsforge_get_search_funding_type_filters",
  "leadsforge_get_search_industry_filters",
  "leadsforge_get_search_revenue_range_filters",
  "leadsforge_get_search_seniority_filters",
  "leadsforge_get_seniority_filters",
  "leadsforge_list_enrichment_jobs",
  "leadsforge_list_maps_owner_jobs",
  "leadsforge_list_maps_search_jobs",
  "leadsforge_preview_lookalikes",
  "leadsforge_search",
  "leadsforge_search_company_followers",
  "leadsforge_search_local_businesses",
  "leadsforge_search_lookalikes",
];

test("every leadsforge public API endpoint is exposed as a tool", async (t) => {
  const client = await setup(t);
  const names = (await client.listTools()).tools
    .filter((tool) => tool.name.startsWith("leadsforge_"))
    .map((tool) => tool.name)
    .sort();
  assert.deepEqual(names, expected);
});

test("leadsforge tools map inputs to the public API contracts", async (t) => {
  const client = await setup(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: new URL(url), method: init.method, body: init.body && JSON.parse(init.body), headers: init.headers });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  const cases = [
    ["leadsforge_count_search_results", { companyDomains: { include: ["salesforge.ai"] }, excludeEmails: ["ada@example.com"] },
      "POST", `${base}/search/count`, {}, { companyDomains: { include: ["salesforge.ai"] }, excludeEmails: ["ada@example.com"] }],
    ["leadsforge_search", { leadLinkedInURLs: ["https://www.linkedin.com/in/ada"], matchedEntityIDs: { personIDs: ["p1"] }, excludeDomains: ["ibm.com"], leadJobTitles: { include: ["CTO"], exactMatch: true } },
      "POST", `${base}/search`, {}, { leadLinkedInURLs: ["https://www.linkedin.com/in/ada"], matchedEntityIDs: { personIDs: ["p1"] }, excludeDomains: ["ibm.com"], leadJobTitles: { include: ["CTO"], exactMatch: true } }],
    ["leadsforge_get_search_industry_filters", { search: "software" },
      "GET", `${base}/search/filters/industries`, { search: "software", limit: "100" }],
    ["leadsforge_enrich_email_sync", { linkedinURL: "https://www.linkedin.com/in/ada", externalID: "crm-42" },
      "POST", `${base}/enrichment/email`, {}, { linkedinURL: "https://www.linkedin.com/in/ada", externalID: "crm-42" }],
    ["leadsforge_list_enrichment_jobs", { status: "completed" },
      "GET", `${base}/enrichment/jobs`, { limit: "25", status: "completed" }],
    ["leadsforge_preview_lookalikes", { domains: ["salesforge.ai"] },
      "POST", `${base}/lookalikes/preview`, {}, { domains: ["salesforge.ai"] }],
    ["leadsforge_preview_lookalikes", { domains: ["salesforge.ai"], locations: [{ id: "1407", type: "state" }, { id: "145907", type: "city", name: "Austin, Texas, US" }] },
      "POST", `${base}/lookalikes/preview`, {}, { domains: ["salesforge.ai"], locations: [{ id: "1407", type: "state" }, { id: "145907", type: "city", name: "Austin, Texas, US" }] }],
    ["leadsforge_get_lookalikes_location_filters", {},
      "GET", `${base}/lookalikes/filters/locations`, {}],
    ["leadsforge_get_lookalikes_location_filters", { search: " austin, tx " },
      "GET", `${base}/lookalikes/filters/locations/search`, { search: "austin, tx" }],
    ["leadsforge_search_company_followers", { companyUrl: "https://www.linkedin.com/company/salesforge", limit: 100, levels: ["CXO"], icpFilters: [{ type: "REGION", values: [{ id: "102095887", text: "California" }, { id: "105646813" }] }, { type: "CURRENT_TITLE", values: [{ text: "Intern", exclude: true }] }] },
      "POST", `${v2}/company-followers/search`, {}, { companyUrl: "https://www.linkedin.com/company/salesforge", limit: 100, levels: ["CXO"], icpFilters: [{ type: "REGION", values: [{ id: "102095887", text: "California" }, { id: "105646813" }] }, { type: "CURRENT_TITLE", values: [{ text: "Intern", exclude: true }] }] }],
    ["leadsforge_get_company_followers_job", { jobID: "fsj_1" },
      "GET", `${v2}/company-followers/jobs/fsj_1`, {}],
    ["leadsforge_get_company_followers_results", { jobID: "fsj_1" },
      "GET", `${v2}/company-followers/jobs/fsj_1/results`, { limit: "100" }],
    ["leadsforge_get_followers_filters", {}, "GET", `${v2}/company-followers/filters`, {}],
    ["leadsforge_draft_followers_filters", { description: "sales directors in California" },
      "POST", `${v2}/company-followers/filters/draft`, {}, { description: "sales directors in California" }],
    ["leadsforge_search_local_businesses", { categories: ["dentist"], lat: 52.37, lng: 4.9, radiusKm: 10, limit: 50 },
      "POST", `${base}/maps-discovery/search`, {}, { categories: ["dentist"], lat: 52.37, lng: 4.9, radiusKm: 10, limit: 50 }],
    ["leadsforge_enrich_business_owners", { searchJobID: "job-1", businessIDs: ["b1"], maxResults: 2, wantEmail: true },
      "POST", `${base}/maps-discovery/enrich-owners`, {}, { searchJobID: "job-1", businessIDs: ["b1"], maxResults: 2, wantEmail: true }],
    ["leadsforge_get_maps_owner_results", { jobID: "job-1", limit: 200, offset: 5000 },
      "GET", `${base}/maps-discovery/owner-jobs/job-1/results`, { limit: "200", offset: "5000" }],
    ["leadsforge_get_maps_category_filters", {}, "GET", `${base}/maps-discovery/filters/categories`, {}],
  ];

  for (const [name, args, method, url, query, body] of cases) {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result)}`);
    const call = calls.at(-1);
    assert.equal(call.method, method, name);
    assert.equal(call.url.origin + call.url.pathname, url, name);
    assert.deepEqual(Object.fromEntries(call.url.searchParams), query, name);
    assert.deepEqual(call.body, body, name);
  }
});

test("an idempotency key travels as a header, never in the body", async (t) => {
  const client = await setup(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: new URL(url), body: JSON.parse(init.body), headers: init.headers });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  const cases = [
    ["leadsforge_enrich_emails", { personIDs: ["p1"], idempotencyKey: "key-1" }, `${base}/enrichment/emails`, { personIDs: ["p1"] }],
    ["leadsforge_search_lookalikes", { domains: ["salesforge.ai"], idempotencyKey: "key-2" }, `${base}/lookalikes/search`, { domains: ["salesforge.ai"], page: 1, pageSize: 25 }],
    ["leadsforge_search_company_followers", { companyUrl: "https://www.linkedin.com/company/salesforge", limit: 10, idempotencyKey: "key-3" }, `${v2}/company-followers/search`, { companyUrl: "https://www.linkedin.com/company/salesforge", limit: 10 }],
    ["leadsforge_search_local_businesses", { categories: ["dentist"], lat: 1, lng: 2, radiusKm: 5, limit: 10, idempotencyKey: "key-4" }, `${base}/maps-discovery/search`, { categories: ["dentist"], lat: 1, lng: 2, radiusKm: 5, limit: 10 }],
    ["leadsforge_enrich_business_owners", { searchJobID: "j1", businessIDs: ["b1"], maxResults: 1, idempotencyKey: "key-5" }, `${base}/maps-discovery/enrich-owners`, { searchJobID: "j1", businessIDs: ["b1"], maxResults: 1 }],
  ];

  for (const [name, args, url, body] of cases) {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result)}`);
    const call = calls.at(-1);
    assert.equal(call.url.href, url, name);
    assert.deepEqual(call.body, body, name);
    assert.equal(call.headers["Idempotency-Key"], args.idempotencyKey, name);
  }

  const without = await client.callTool({ name: "leadsforge_enrich_emails", arguments: { personIDs: ["p1"] } });
  assert.ok(!without.isError);
  assert.equal(calls.at(-1).headers["Idempotency-Key"], undefined);
});

test("strict schemas reject unknown keys and name them so the agent can retry", async (t) => {
  const client = await setup(t);
  const cases = [
    ["leadsforge_search", { jobTitles: ["CTO"], industries: ["Tech"], limit: 10 }, ["jobTitles", "industries"]],
    ["leadsforge_search", { leadLocations: { includes: ["US"] } }, ["includes"]],
    ["leadsforge_count_search_results", { employeeRanges: ["1-10"] }, ["employeeRanges"]],
    ["leadsforge_search_company_followers", { companyUrl: "https://www.linkedin.com/company/x", limit: 10, level: ["cxo"] }, ["level"]],
    ["leadsforge_search_company_followers", { linkedinUrl: "https://www.linkedin.com/company/x", limit: 10, states: ["California"], metros: ["Greater Boston"], clientRequestID: "r1" }, ["linkedinUrl", "states", "metros", "clientRequestID"]],
    ["leadsforge_search_company_followers", { companyUrl: "https://www.linkedin.com/company/x", limit: 10, icpFilters: [{ type: "REGION", values: [{ id: "1", label: "x" }] }] }, ["label"]],
    ["leadsforge_enrich_emails", { people: [{ linkedin: "https://www.linkedin.com/in/x" }] }, ["linkedin"]],
    ["leadsforge_preview_lookalikes", { domains: ["salesforge.ai"], locations: [{ id: "1", type: "state", label: "Texas" }] }, ["label"]],
  ];
  for (const [name, args, badKeys] of cases) {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, true, `${name} should reject ${JSON.stringify(args)}`);
    assert.match(result.content[0].text, /[Uu]nrecognized key/, name);
    for (const key of badKeys) {
      assert.ok(result.content[0].text.includes(key), `${name} error should name ${key}`);
    }
  }
});

test("a followers filter value needs an id or a text", async (t) => {
  const client = await setup(t);
  const result = await client.callTool({ name: "leadsforge_search_company_followers", arguments: { companyUrl: "https://www.linkedin.com/company/x", limit: 10, icpFilters: [{ type: "REGION", values: [{ exclude: true }] }] } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /needs an id or a text/);
});

test("strict schemas accept the correct field names", async (t) => {
  const client = await setup(t);
  t.mock.method(globalThis, "fetch", async () => new Response("{}", { status: 200 }));
  const result = await client.callTool({
    name: "leadsforge_search",
    arguments: {
      leadJobTitles: { include: ["CTO"], exactMatch: true },
      leadLocations: { include: ["United States"] },
      companyEmployeeNumberRange: { min: 1, max: 50 },
      matchedEntityIDs: { personIDs: ["p1"] },
      limit: 10,
    },
  });
  assert.ok(!result.isError, JSON.stringify(result));
});
