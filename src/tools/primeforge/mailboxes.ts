import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool, buildQuery } from "../../helpers.js";
import { reads, changes, acts } from "../annotations.js";

export function registerPrimeforgeMailboxTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "primeforge_list_mailboxes",
    {
      ...reads("List Primeforge mailboxes"),
      description: "List PrimeForge mailboxes",
      inputSchema: {
        workspaceId: z.string().optional().describe("Filter by workspace ID"),
        domainId: z.string().optional().describe("Filter by domain ID"),
        email: z.string().optional().describe("Filter by mailbox email"),
        limit: z.number().int().min(1).max(100).optional().describe("Max results per page"),
        offset: z.number().int().min(0).optional().describe("Offset for pagination"),
      },
    },
    ({ workspaceId, domainId, email, limit, offset }) =>
      handleTool(() =>
        client.get("/mailboxes", buildQuery({ workspaceId, domainId, email, limit, offset })),
      ),
  );

  server.registerTool(
    "primeforge_get_mailboxes_by_ids",
    {
      ...reads("Get Primeforge mailboxes by ID"),
      description: "Get PrimeForge mailboxes by IDs",
      inputSchema: {
        mailboxIds: z.array(z.string().min(1)).min(1).max(100).describe("Mailbox IDs"),
      },
    },
    ({ mailboxIds }) =>
      handleTool(() => client.post("/mailboxes/get-by-ids", { mailboxIds })),
  );

  server.registerTool(
    "primeforge_get_mailboxes_by_addresses",
    {
      ...reads("Get Primeforge mailboxes by address"),
      description: "Get PrimeForge mailboxes by email addresses",
      inputSchema: {
        addresses: z.array(z.string().min(1)).min(1).max(100).describe("Mailbox email addresses"),
      },
    },
    ({ addresses }) =>
      handleTool(() => client.post("/mailboxes/get-by-addresses", { addresses })),
  );

  server.registerTool(
    "primeforge_get_mailbox",
    {
      ...reads("Get Primeforge mailbox"),
      description: "Get a PrimeForge mailbox by ID",
      inputSchema: {
        id: z.string().describe("Mailbox ID"),
      },
    },
    ({ id }) => handleTool(() => client.get(`/mailboxes/${id}`)),
  );

  server.registerTool(
    "primeforge_update_mailbox",
    {
      ...changes("Update Primeforge mailbox", { openWorldHint: true }),
      description: "Update a PrimeForge mailbox",
      inputSchema: {
        id: z.string().describe("Mailbox ID"),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        signature: z.string().optional(),
        forwardingEmail: z.string().optional(),
        profilePictureUrl: z.string().optional(),
      },
    },
    ({ id, ...body }) => handleTool(() => client.patch(`/mailboxes/${id}`, body)),
  );

  server.registerTool(
    "primeforge_delete_mailbox",
    {
      ...changes("Delete Primeforge mailbox"),
      description: "Delete a PrimeForge mailbox",
      inputSchema: {
        id: z.string().describe("Mailbox ID"),
      },
    },
    ({ id }) => handleTool(() => client.delete(`/mailboxes/${id}`)),
  );

  server.registerTool(
    "primeforge_list_prewarmed_mailboxes",
    {
      ...reads("List pre-warmed Primeforge mailboxes for sale"),
      description: "List available pre-warmed mailboxes for purchase",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/mailboxes/pre-warmed")),
  );

  server.registerTool(
    "primeforge_purchase_prewarmed_mailboxes",
    {
      ...acts("Buy pre-warmed Primeforge mailboxes"),
      description: "Purchase pre-warmed mailboxes",
      inputSchema: {
        body: z.record(z.string(), z.any()).describe("Purchase payload"),
      },
    },
    ({ body }) => handleTool(() => client.post("/mailboxes/pre-warmed", body)),
  );
}
