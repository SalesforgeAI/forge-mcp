import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool, idempotency } from "../../helpers.js";
import { reads, acts } from "../annotations.js";

const lookalikeFilters = {
  domains: z.array(z.string()).describe("Company domains to find lookalikes for (1-10)"),
  locations: z.array(z.strictObject({
    id: z.string().describe("Location ID from leadsforge_get_lookalikes_location_filters"),
    type: z.enum(["region", "country", "state", "city"]),
    name: z.string().optional().describe("Label from the location search"),
  })).optional().describe("Same type: any matches; different types: all must match"),
  employeeRanges: z.array(z.string()).optional().describe("Employee range filters"),
  fundingStages: z.array(z.string()).optional().describe("Funding stage filters"),
  categories: z.array(z.string()).optional().describe("Category filters"),
};

export function registerLeadsforgeLookalikesTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "leadsforge_search_lookalikes",
    {
      ...acts("Find lookalike companies with Leadsforge"),
      description: "Search for companies similar to provided domains. Costs 1 credit per company returned. Use leadsforge_preview_lookalikes first for a look that is not charged per company.",
      inputSchema: z.strictObject({
        ...lookalikeFilters,
        page: z.number().optional().describe("Page number (min 1; defaults to 1 — server rejects omission)"),
        pageSize: z.number().optional().describe("Page size (1-100; defaults to 25)"),
        idempotencyKey: z.string().optional().describe("Send the same key to retry safely: a repeat returns the first job"),
      }),
    },
    ({ idempotencyKey, ...body }) =>
      handleTool(() =>
        client.post(
          "/lookalikes/search",
          { ...body, page: body.page ?? 1, pageSize: body.pageSize ?? 25 },
          undefined,
          idempotency(idempotencyKey),
        ),
      ),
  );

  server.registerTool(
    "leadsforge_preview_lookalikes",
    {
      ...reads("Preview lookalike companies with Leadsforge", { openWorldHint: true }),
      description: "Preview companies similar to provided domains, company details only. Free up to a monthly number of calls, then 1 credit per call. To get people at those companies, pass a returned domain into leadsforge_search as companyDomains.include.",
      inputSchema: z.strictObject(lookalikeFilters),
    },
    (body) => handleTool(() => client.post("/lookalikes/preview", body)),
  );

  server.registerTool(
    "leadsforge_get_seniority_filters",
    {
      ...reads("Get Leadsforge seniority filters"),
      description: "Get available seniority filter values for LeadsForge",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/lookalikes/filters/seniorities")),
  );

  server.registerTool(
    "leadsforge_get_department_filters",
    {
      ...reads("Get Leadsforge department filters"),
      description: "Get available department filter values for LeadsForge",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/lookalikes/filters/departments")),
  );

  server.registerTool(
    "leadsforge_get_employee_range_filters",
    {
      ...reads("Get Leadsforge employee range filters"),
      description: "Get available employee range filter values for LeadsForge",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/lookalikes/filters/employee-ranges")),
  );

  server.registerTool(
    "leadsforge_get_lookalikes_location_filters",
    {
      ...reads("Get Leadsforge lookalikes location filters"),
      description: "Location IDs for the lookalikes locations filter. No search: regions and countries. search: states and cities by name, e.g. austin, tx or london, uk",
      inputSchema: z.strictObject({
        search: z.string().trim().min(2).optional().describe("State or city, e.g. texas or austin, tx"),
      }),
    },
    ({ search }) =>
      handleTool(() =>
        search === undefined
          ? client.get("/lookalikes/filters/locations")
          : client.get("/lookalikes/filters/locations/search", { search }),
      ),
  );
}
