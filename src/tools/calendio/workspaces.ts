import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { handleTool } from "../../helpers.js";
import { idSchema } from "./schemas.js";
import { reads } from "../annotations.js";

/** Every Calendio tool takes it: a connection's key works in several workspaces, a workspace's own key in one. */
export const workspaceSchema = idSchema
  .optional()
  .describe("Calendio workspace to act in, from calendio_list_workspaces. Leave out only when it lists one");

/** The client for one workspace's requests; without an id, Calendio uses the key's only workspace. */
export function inWorkspace(client: ApiClient, workspaceId?: string): ApiClient {
  return workspaceId ? client.withHeaders({ "X-Calendio-Workspace": workspaceId }) : client;
}

export function registerCalendioWorkspaceTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "calendio_list_workspaces",
    {
      ...reads("List Calendio workspaces"),
      description: "List the Calendio workspaces this connection can act in. When there are several, ask the user which one to use and send its id as workspaceId to the other calendio tools. IDs of links, groups and webhooks belong to one workspace, so use the same workspaceId for them.",
      inputSchema: z.strictObject({}),
    },
    () => handleTool(() => client.get("/workspaces")),
  );
}
