import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool, buildQuery } from "../../helpers.js";
import { reads, changes, acts } from "../annotations.js";

export function registerPrimeforgeDomainTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "primeforge_list_domains",
    {
      ...reads("List Primeforge domains"),
      description: "List domains in PrimeForge",
      inputSchema: {
        workspaceId: z.string().optional().describe("Filter by workspace ID"),
        search: z.string().optional().describe("Search by domain name or ID"),
        limit: z.number().int().min(1).max(100).optional().describe("Max results per page"),
        offset: z.number().int().min(0).optional().describe("Offset for pagination"),
      },
    },
    ({ workspaceId, search, limit, offset }) =>
      handleTool(() =>
        client.get("/domains", buildQuery({ workspaceId, search, limit, offset })),
      ),
  );

  server.registerTool(
    "primeforge_get_domain",
    {
      ...reads("Get Primeforge domain"),
      description: "Get a PrimeForge domain by ID",
      inputSchema: {
        id: z.string().describe("Domain ID"),
      },
    },
    ({ id }) => handleTool(() => client.get(`/domains/${id}`)),
  );

  server.registerTool(
    "primeforge_search_domains",
    {
      ...reads("Search Primeforge domains for sale", { openWorldHint: true }),
      description: "Search available domains for purchase in PrimeForge",
      inputSchema: {
        domain: z.string().describe("Domain to search (FQDN)"),
        check_google_workspace: z.boolean().optional().describe("Check Google Workspace availability"),
        check_ms365_workspace: z.boolean().optional().describe("Check MS365 availability"),
      },
    },
    ({ domain, check_google_workspace, check_ms365_workspace }) =>
      handleTool(() => client.get("/domains/search-available", buildQuery({
        domain,
        check_google_workspace: check_google_workspace?.toString(),
        check_ms365_workspace: check_ms365_workspace?.toString(),
      }))),
  );

  server.registerTool(
    "primeforge_buy_domains",
    {
      ...acts("Buy Primeforge domains"),
      description: "Purchase domains in PrimeForge",
      inputSchema: {
        body: z.record(z.string(), z.any()).describe("Domain purchase payload with platform, contactDetails, workspaceId, and domains array"),
      },
    },
    ({ body }) => handleTool(() => client.post("/domains", body)),
  );

  server.registerTool(
    "primeforge_delete_domain",
    {
      ...changes("Delete Primeforge domain"),
      description: "Delete a PrimeForge domain",
      inputSchema: {
        id: z.string().describe("Domain ID"),
      },
    },
    ({ id }) => handleTool(() => client.delete(`/domains/${id}`)),
  );

  server.registerTool(
    "primeforge_get_domain_dns",
    {
      ...reads("Get Primeforge domain DNS"),
      description: "Get DNS records for a PrimeForge domain",
      inputSchema: {
        domainId: z.string().describe("Domain ID"),
      },
    },
    ({ domainId }) => handleTool(() => client.get(`/domains/${domainId}/dns`)),
  );

  server.registerTool(
    "primeforge_bulk_dns_update",
    {
      ...changes("Update Primeforge DNS in bulk", { openWorldHint: true }),
      description: "Bulk update DNS records across PrimeForge domains",
      inputSchema: {
        domains: z.array(z.string().min(1)).min(1).describe("Domain IDs (as returned by primeforge_list_domains), not domain names"),
        dmarcEmail: z.string().optional().describe("DMARC email"),
        forwardToDomain: z.string().optional().describe("URL to forward the domains to, e.g. https://example.com"),
      },
    },
    ({ ...body }) => handleTool(() => client.put("/domains/bulk-dns", body)),
  );

  server.registerTool(
    "primeforge_create_mailboxes_for_domain",
    {
      ...acts("Create Primeforge mailboxes"),
      description: "Create mailboxes for a PrimeForge domain",
      inputSchema: {
        domainId: z.string().describe("Domain ID"),
        workspaceId: z.string().describe("Workspace ID"),
        mailboxes: z.array(z.object({
          firstName: z.string(),
          lastName: z.string(),
          username: z.string(),
          signature: z.string().optional(),
          profilePictureUrl: z.string().optional(),
        })).describe("Mailboxes to create"),
      },
    },
    ({ domainId, workspaceId, mailboxes }) =>
      handleTool(() => client.post(`/domains/${domainId}/mailboxes`, { workspaceId, mailboxes })),
  );
}
