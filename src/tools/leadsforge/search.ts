import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool, buildQuery } from "../../helpers.js";
import { reads } from "../annotations.js";
import { anyObject, listedAs, undescribed } from "../listing.js";

const includeExclude = listedAs(anyObject, z.strictObject({
  include: z.array(z.string()).optional(),
  exclude: z.array(z.string()).optional(),
})).optional();

const minMax = listedAs(anyObject, z.strictObject({
  min: z.number().optional(),
  max: z.number().optional(),
})).optional();

/** What the filters listed as any object take, for the descriptions of the tools that have them. */
const filterNote = "Object filters take { include?: [...], exclude?: [...] } with text values unless they say otherwise, and ranges take { min?, max? }.";

const searchFilters = {
  leadLocations: includeExclude.describe("Contact location filter, e.g. { include: ['United States'] }"),
  companyLocations: includeExclude.describe("Company HQ location filter"),
  companyNiches: includeExclude.describe("Company niche filter"),
  companyBusinessModels: includeExclude.describe("Company business model filter, e.g. { include: ['b2b'] }"),
  leadLanguages: z
    .strictObject({
      include: z.array(z.string()).optional(),
      exclude: z.array(z.string()).optional(),
      primaryOnly: z.boolean().optional(),
    })
    .optional()
    .describe("Contact language filter. primaryOnly=true matches only the contact's primary language"),
  companyIndustries: includeExclude.describe("LinkedIn's standard industries (exact match, lowercase). For other terms, such as 'lead generation', use companyKeywords"),
  leadSeniorities: includeExclude.describe("Seniority filter, e.g. { include: ['c_suite','owner','founder','director','vp','manager','head'] }"),
  leadDepartments: includeExclude.describe("Department filter, e.g. { include: ['c_suite','master_sales'] }"),
  leadJobTitles: z
    .strictObject({
      include: z.array(z.string()).optional(),
      exclude: z.array(z.string()).optional(),
      exactMatch: z.boolean().optional(),
    })
    .optional()
    .describe("Job title filter. exactMatch=true matches the whole title instead of a phrase inside it"),
  leadIDs: includeExclude.describe("Filter by specific lead/person IDs"),
  companyIDs: includeExclude.describe("Filter by specific company IDs"),
  companyDomains: includeExclude.describe("Company domain filter"),
  companyNames: includeExclude.describe("Company name filter"),
  companyFundingRounds: includeExclude.describe("Funding round filter"),
  companyTypes: includeExclude.describe("Company type filter"),
  companyRequired: z.boolean().optional().describe("If true, only return leads with a matched company"),
  companyKeywords: z
    .strictObject({
      include: z.array(z.string()).optional(),
      exclude: z.array(z.string()).optional(),
      matchAll: z.boolean().optional(),
    })
    .optional()
    .describe("Company keyword filter. matchAll=true requires all includes to match"),
  companyTechnologies: z
    .strictObject({
      any: z.array(z.string()).optional(),
      all: z.array(z.string()).optional(),
    })
    .optional()
    .describe("Company technology filter"),
  companyEmployeeNumberRange: minMax.describe("Matches the company's LinkedIn size band (0-1, 2-10, 11-50, 51-200, 201-500, 501-1000, 1001-5000, 5001-10000, 10001+) overlapping the range, except a band ending at min when min is above 1 and below max; use band edges, e.g. { min: 51, max: 200 }. A company with no band matches on its employee count. In results, company.employeeRange is the band; employeeCount counts LinkedIn profiles and can fall outside it. NOT bucket strings."),
  leadTenure: minMax.describe("Tenure in months"),
  companyFoundedYearRange: minMax.describe("Founded year range"),
  companyYearsInBusinessRange: minMax.describe("Years in business range"),
  companyRevenueRanges: z.array(z.string()).optional().describe("Revenue category codes"),
  maxContactsPerCompany: z.number().optional().describe("0-100"),
  leadLinkedInURLs: z.array(z.string()).optional().describe("Find these exact people by their LinkedIn profile URLs"),
  matchedEntityIDs: z
    .strictObject({
      companyIDs: z.array(z.string()).optional(),
      personIDs: z.array(z.string()).optional(),
    })
    .optional()
    .describe("Match a contact if its company is in companyIDs OR the contact is in personIDs. With only one side filled it is the same as companyIDs.include or leadIDs.include"),
  excludeEmails: z.array(z.string()).optional().describe("Skip contacts with these email addresses, e.g. people you already own"),
  excludeDomains: z.array(z.string()).optional().describe("Skip contacts at these company domains"),
  excludeLinkedInURLs: z.array(z.string()).optional().describe("Skip contacts with these LinkedIn profile URLs"),
};

export function registerLeadsforgeSearchTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "leadsforge_get_balance",
    {
      ...reads("Get Leadsforge credit balance"),
      description: "Get LeadsForge credit balance",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/balance")),
  );

  server.registerTool(
    "leadsforge_search",
    {
      ...reads("Search Leadsforge leads", { openWorldHint: true }),
      description:
        "Search for leads in LeadsForge. Free up to a monthly number of calls, then 1 credit per call, pages included. Returns lead previews only — emails/LinkedIn require a follow-up call to leadsforge_enrich_emails / leadsforge_enrich_linkedin with the returned person IDs. " + filterNote,
      inputSchema: z.strictObject({
        ...searchFilters,
        limit: z.number().optional().describe("Max results (1-2000)"),
        cursor: z.string().optional().describe("Pagination cursor from previous response. When set, filters are ignored."),
      }),
    },
    ({ cursor, ...body }) =>
      handleTool(() =>
        cursor
          ? client.post("/search", {}, buildQuery({ cursor }))
          : client.post("/search", body),
      ),
  );

  server.registerTool(
    "leadsforge_count_search_results",
    {
      ...reads("Count Leadsforge leads", { openWorldHint: true }),
      description: "Count leads matching a filter set without returning them. Free up to a monthly number of calls, then 1 credit per call. Use it to size an audience before searching. Same filters as leadsforge_search, which explains them, without limit or cursor. " + filterNote,
      inputSchema: z.strictObject(undescribed(searchFilters)),
    },
    (body) => handleTool(() => client.post("/search/count", body)),
  );

  server.registerTool(
    "leadsforge_get_search_industry_filters",
    {
      ...reads("Get Leadsforge search industry filters"),
      description: "Search the industry values accepted by companyIndustries in leadsforge_search. Values are exact and case sensitive, send them verbatim.",
      inputSchema: z.strictObject({
        search: z.string().optional().describe("Filter industries by name"),
        limit: z.number().optional().describe("Max values (1-100; defaults to 100)"),
        offset: z.number().optional().describe("Offset"),
      }),
    },
    ({ search, limit, offset }) =>
      handleTool(() => client.get("/search/filters/industries", buildQuery({ search, limit: limit ?? 100, offset }))),
  );

  server.registerTool(
    "leadsforge_get_search_seniority_filters",
    {
      ...reads("Get Leadsforge search seniority filters"),
      description: "Get the seniority values accepted by leadSeniorities in leadsforge_search",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/search/filters/seniorities")),
  );

  server.registerTool(
    "leadsforge_get_search_department_filters",
    {
      ...reads("Get Leadsforge search department filters"),
      description: "Get the department values accepted by leadDepartments in leadsforge_search",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/search/filters/departments")),
  );

  server.registerTool(
    "leadsforge_get_search_company_type_filters",
    {
      ...reads("Get Leadsforge search company type filters"),
      description: "Get the company type values accepted by companyTypes in leadsforge_search",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/search/filters/company-types")),
  );

  server.registerTool(
    "leadsforge_get_search_funding_type_filters",
    {
      ...reads("Get Leadsforge search funding type filters"),
      description: "Get the funding round values accepted by companyFundingRounds in leadsforge_search",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/search/filters/funding-types")),
  );

  server.registerTool(
    "leadsforge_get_search_revenue_range_filters",
    {
      ...reads("Get Leadsforge search revenue range filters"),
      description: "Get the revenue range values accepted by companyRevenueRanges in leadsforge_search",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/search/filters/revenue-ranges")),
  );
}
