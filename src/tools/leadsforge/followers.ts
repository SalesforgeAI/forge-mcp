import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool, buildQuery, enc, idempotency } from "../../helpers.js";
import { reads, acts } from "../annotations.js";
import { anyObject, listedAs } from "../listing.js";

const icpFilter = z.strictObject({
  type: z.string(),
  values: z
    .array(
      z
        .strictObject({ id: z.string().optional(), text: z.string().optional(), exclude: z.boolean().optional() })
        .refine((value) => value.id || value.text, "each value needs an id or a text"),
    )
    .min(1),
});

export function registerLeadsforgeFollowersTools(server: McpServer, client: ApiClient) {
  const v2 = client.withVersion("v2");

  server.registerTool(
    "leadsforge_search_company_followers",
    {
      ...acts("Collect LinkedIn company followers"),
      description: "Pull the people who follow a LinkedIn company page. Async, returns a jobID: poll leadsforge_get_company_followers_job and read the people with leadsforge_get_company_followers_results. A job can take hours, up to 24h, and there is no list of followers jobs: keep the jobID, set webhookURL, or send the same idempotencyKey again to get the job back. Credits for `limit` are held up front; you pay only per follower collected. A filter value that can't be targeted returns 400. Countries match by name; for a state, city or metro area send an icpFilters REGION value with its place id from leadsforge_draft_followers_filters.",
      inputSchema: z.strictObject({
        companyUrl: z.string().describe("LinkedIn company page URL, e.g. https://www.linkedin.com/company/salesforge"),
        limit: z.number().describe("How many followers to collect (1-50000)"),
        countries: z.array(z.string()).optional().describe("Country names"),
        jobTitles: z.array(z.string()).optional().describe("Current job titles, any text"),
        departments: z.array(z.string()).optional().describe("Department names, e.g. Sales"),
        levels: z.array(z.string()).optional().describe("Seniority names, e.g. Director, Vice President, CXO"),
        icpFilters: listedAs(z.array(anyObject), z.array(icpFilter))
          .optional()
          .describe("Any filter from leadsforge_get_followers_filters: [{ type, values: [{ id?, text?, exclude? }] }]. type is the filter key, e.g. REGION, FUNCTION, SENIORITY_LEVEL. id is the value's LinkedIn id; CURRENT_TITLE and PAST_TITLE take text only. exclude: true drops people matching the value. The icpFilters from leadsforge_draft_followers_filters can be sent as they are"),
        webhookURL: z.string().optional().describe("URL to notify when the job is done"),
        idempotencyKey: z.string().optional().describe("Send the same key to retry safely: a repeat returns the first job"),
      }),
    },
    ({ idempotencyKey, ...body }) =>
      handleTool(() =>
        v2.post("/company-followers/search", body, undefined, idempotency(idempotencyKey)),
      ),
  );

  server.registerTool(
    "leadsforge_get_company_followers_job",
    {
      ...reads("Get Leadsforge company followers job"),
      description: "Get status and progress of a company followers job: in_progress (can last hours, up to 24h), then completed, no_results or failed",
      inputSchema: z.strictObject({
        jobID: z.string().describe("Company followers job ID"),
      }),
    },
    ({ jobID }) => handleTool(() => v2.get(`/company-followers/jobs/${enc(jobID)}`)),
  );

  server.registerTool(
    "leadsforge_get_company_followers_results",
    {
      ...reads("Get Leadsforge company followers results"),
      description: "Get the followers collected by a company followers job. Followers have no person ID. To find their emails or phones, pass them to leadsforge_enrich_emails or leadsforge_enrich_phones as people with linkedinURL = profileUrl, firstName, lastName and company = companyName (a URL alone that Leadsforge doesn't know comes back not_found), and externalID = objectUrn to match results back.",
      inputSchema: z.strictObject({
        jobID: z.string().describe("Company followers job ID"),
        limit: z.number().optional().describe("Max results (1-500; defaults to 100)"),
        offset: z.number().optional().describe("Offset"),
      }),
    },
    ({ jobID, limit, offset }) =>
      handleTool(() =>
        v2.get(`/company-followers/jobs/${enc(jobID)}/results`, buildQuery({ limit: limit ?? 100, offset })),
      ),
  );

  server.registerTool(
    "leadsforge_get_followers_filters",
    {
      ...reads("Get Leadsforge followers filters"),
      description: "Get every filter leadsforge_search_company_followers accepts in icpFilters, with value ids. Free.",
      inputSchema: {},
    },
    () => handleTool(() => v2.get("/company-followers/filters")),
  );

  server.registerTool(
    "leadsforge_draft_followers_filters",
    {
      ...reads("Draft Leadsforge followers filters", { openWorldHint: true }),
      description: "Turn a plain-English audience description into icpFilters for leadsforge_search_company_followers, e.g. \"sales directors in California, no interns\". Free, nothing is saved. assumptions says how it was read.",
      inputSchema: z.strictObject({
        description: z.string().describe("Who you want, in plain English (max 2000 chars)"),
      }),
    },
    (body) => handleTool(() => v2.post("/company-followers/filters/draft", body)),
  );
}
