import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool, buildQuery, enc } from "../../helpers.js";
import { reads, adds, changes, acts } from "../annotations.js";

/** The user's login on the platform an export adds the mailboxes to. */
const platformLogin = {
  email: z.string().email().describe("Email the user logs in to the platform with"),
  password: z.string().min(1).describe("Password the user logs in to the platform with. Ask the user for it"),
};

const exportedMailboxes = {
  includedIds: z.array(z.string()).optional().describe("Mailbox IDs to export (default: all)"),
  excludedIds: z.array(z.string()).optional().describe("Mailbox IDs to leave out"),
};

export function registerPrimeforgeWorkspaceTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "primeforge_list_workspaces",
    {
      ...reads("List Primeforge workspaces"),
      description: "List PrimeForge workspaces",
      inputSchema: {
        limit: z.number().int().min(1).max(100).optional().describe("Max results per page"),
        offset: z.number().int().min(0).optional().describe("Offset for pagination"),
      },
    },
    ({ limit, offset }) =>
      handleTool(() => client.get("/workspaces", buildQuery({ limit, offset }))),
  );

  server.registerTool(
    "primeforge_create_workspace",
    {
      ...adds("Create Primeforge workspace"),
      description: "Create a PrimeForge workspace",
      inputSchema: {
        name: z.string().describe("Workspace name (1-50 chars)"),
      },
    },
    ({ name }) => handleTool(() => client.post("/workspaces", { name })),
  );

  server.registerTool(
    "primeforge_get_workspace",
    {
      ...reads("Get Primeforge workspace"),
      description: "Get a PrimeForge workspace by ID",
      inputSchema: {
        id: z.string().describe("Workspace ID"),
      },
    },
    ({ id }) => handleTool(() => client.get(`/workspaces/${id}`)),
  );

  server.registerTool(
    "primeforge_delete_workspace",
    {
      ...changes("Delete Primeforge workspace"),
      description: "Delete a PrimeForge workspace",
      inputSchema: {
        id: z.string().describe("Workspace ID"),
      },
    },
    ({ id }) => handleTool(() => client.delete(`/workspaces/${id}`)),
  );

  server.registerTool(
    "primeforge_set_domain_forwarding",
    {
      ...changes("Set Primeforge domain forwarding", { openWorldHint: true }),
      description:
        "Set the forwarding URL for domains in a PrimeForge workspace, so visitors to those domains are sent to that URL. " +
        "The domains must belong to the given workspace: IDs from other workspaces are skipped, and the call fails if none of them match.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID the domains belong to"),
        domainIds: z.array(z.string().min(1)).min(1).describe("Domain IDs (as returned by primeforge_list_domains), not domain names"),
        forwardingUrl: z.string().url().optional().describe("URL to forward the domains to, e.g. https://example.com. Leave it out to remove their forwarding"),
      },
    },
    // The API takes the workspace from the body, not only from the path.
    ({ workspaceId, domainIds, forwardingUrl }) =>
      handleTool(() =>
        client.post(`/workspaces/${enc(workspaceId)}/domains/forwarding`, { workspaceId, domainIds, forwardingUrl }),
      ),
  );

  server.registerTool(
    "primeforge_export_mailboxes",
    {
      ...acts("Export Primeforge mailboxes"),
      description:
        "Add the active mailboxes of a PrimeForge workspace to the user's account on a sending platform, by logging in " +
        "to it with the email and password given. The export runs in the background. Lemlist can answer with " +
        "verificationRequired: that export has to be done in the PrimeForge app, which asks for the code Lemlist sends.",
      inputSchema: {
        workspaceId: z.string().describe("PrimeForge workspace ID"),
        platform: z.enum([
          "salesforge", "warmforge", "instantly", "smartlead", "emailbison", "lemlist", "replyio", "snovio",
          "woodpecker", "plusvibe",
        ]).describe("Platform to export to"),
        ...platformLogin,
        workspace: z.string().optional().describe("Name of the workspace on the platform. Required for salesforge, warmforge, instantly, emailbison and plusvibe"),
        appUrl: z.string().optional().describe("URL of the platform's app. Required for emailbison, not used for others"),
        clientId: z.string().optional().describe("Client ID on the platform. Required for emailbison, not used for others"),
        ...exportedMailboxes,
      },
    },
    ({ workspaceId, ...body }) =>
      handleTool(() => client.post(`/workspaces/${enc(workspaceId)}/exports`, body)),
  );

  server.registerTool(
    "primeforge_export_to_salesforge",
    {
      ...acts("Export Primeforge mailboxes to Salesforge"),
      description:
        "Add the active mailboxes of a PrimeForge workspace to a Salesforge workspace, by logging in to Salesforge with " +
        "the email and password given. The export runs in the background.",
      inputSchema: {
        workspaceId: z.string().describe("PrimeForge workspace ID"),
        workspaceSlug: z.string().min(1).describe("Name of the Salesforge workspace to export to"),
        ...platformLogin,
        ...exportedMailboxes,
      },
    },
    ({ workspaceId, ...body }) =>
      handleTool(() => client.post(`/workspaces/${enc(workspaceId)}/exports/salesforge`, body)),
  );
}
