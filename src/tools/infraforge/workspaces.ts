import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool, buildQuery, enc } from "../../helpers.js";
import { reads, changes, acts } from "../annotations.js";

export function registerInfraforgeWorkspaceTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "infraforge_list_workspaces",
    {
      ...reads("List Infraforge workspaces"),
      description: "List InfraForge workspaces",
      inputSchema: {},
    },
    () => handleTool(() => client.get("/workspaces")),
  );

  server.registerTool(
    "infraforge_create_workspace",
    {
      ...acts("Create Infraforge workspace"),
      description: "Create an InfraForge workspace",
      inputSchema: {
        name: z.string().describe("Workspace name (1-50 chars)"),
        attachUniqueIp: z.boolean().optional().describe("Attach a unique IP"),
      },
    },
    (body) => handleTool(() => client.post("/workspaces", body)),
  );

  server.registerTool(
    "infraforge_update_workspace",
    {
      ...changes("Update Infraforge workspace"),
      description: "Update an InfraForge workspace",
      inputSchema: {
        workspaceID: z.string().describe("Workspace ID"),
        name: z.string().optional().describe("New name"),
      },
    },
    ({ workspaceID, ...body }) =>
      handleTool(() => client.patch(`/workspaces/${workspaceID}`, body)),
  );

  server.registerTool(
    "infraforge_delete_workspace",
    {
      ...changes("Delete Infraforge workspace"),
      description: "Delete an InfraForge workspace",
      inputSchema: {
        workspaceID: z.string().describe("Workspace ID"),
      },
    },
    ({ workspaceID }) => handleTool(() => client.delete(`/workspaces/${workspaceID}`)),
  );

  server.registerTool(
    "infraforge_export_mailboxes",
    {
      ...reads("Export Infraforge mailboxes"),
      description:
        "Get the active mailboxes of an InfraForge workspace as a CSV that another platform can import. " +
        "The CSV includes each mailbox's password.",
      inputSchema: {
        workspaceID: z.string().describe("Workspace ID"),
        exportType: z.enum([
          "sf", "sl", "inst", "reach", "first_quadrant", "luna", "reply_io", "mailivery", "woodpecker", "superagi",
          "pipelime", "masterinbox",
        ]).describe("Platform to format the CSV for: sf is Salesforge, sl is Smartlead, inst is Instantly"),
        includedIds: z.array(z.string()).optional().describe("Mailbox IDs to export (default: all)"),
        excludedIds: z.array(z.string()).optional().describe("Mailbox IDs to leave out"),
      },
    },
    ({ workspaceID, ...body }) =>
      handleTool(async () => ({
        csv: await client.postForText(`/workspaces/${enc(workspaceID)}/mailboxes/export`, body),
      })),
  );

  server.registerTool(
    "infraforge_export_to_salesforge",
    {
      ...acts("Export Infraforge mailboxes to Salesforge"),
      description: "Export InfraForge mailboxes to Salesforge",
      inputSchema: {
        body: z.record(z.string(), z.any()).describe("Export payload with mailbox IDs"),
      },
    },
    ({ body }) => handleTool(() => client.post("/mailboxes/export-to-salesforge", body)),
  );
}
