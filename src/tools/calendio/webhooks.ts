import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { buildQuery, enc, handleTool } from "../../helpers.js";
import { idSchema, pageSchema, sizeSchema } from "./schemas.js";
import { inWorkspace, workspaceSchema } from "./workspaces.js";
import { reads, adds, changes } from "../annotations.js";

const webhookId = idSchema.describe("Webhook endpoint ID");

export function registerCalendioWebhookTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "calendio_list_webhooks",
    {
      ...reads("List Calendio webhooks"),
      description: "List Calendio webhook endpoints (paginated)",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, page: pageSchema, size: sizeSchema }),
    },
    ({ workspaceId, page, size }) => handleTool(() => inWorkspace(client, workspaceId).get("/webhook-endpoints", buildQuery({ page, size }))),
  );

  server.registerTool(
    "calendio_create_webhook",
    {
      ...adds("Create Calendio webhook", { openWorldHint: true }),
      description: "Create a Calendio webhook endpoint. The response holds the signing secret, and Calendio never shows it again.",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        url: z.url({ protocol: /^https$/ }).describe("https:// URL that receives the events"),
        events: z
          .array(z.enum([
            "link.viewed",
            "meeting.booked",
            "meeting.rescheduled",
            "meeting.cancelled",
            "meeting.host-changed",
            "meeting.held",
            "meeting.no-show",
            "meeting.outcome-corrected",
          ]))
          .min(1),
        description: z.string().optional(),
      }),
    },
    ({ workspaceId, url, events, description }) =>
      handleTool(() => inWorkspace(client, workspaceId).post("/webhook-endpoints", { url, events, description })),
  );

  server.registerTool(
    "calendio_get_webhook",
    {
      ...reads("Get Calendio webhook"),
      description: "Get a Calendio webhook endpoint by ID",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: webhookId }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).get(`/webhook-endpoints/${enc(id)}`)),
  );

  server.registerTool(
    "calendio_delete_webhook",
    {
      ...changes("Delete Calendio webhook"),
      description: "Delete a Calendio webhook endpoint",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: webhookId }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).delete(`/webhook-endpoints/${enc(id)}`)),
  );
}
