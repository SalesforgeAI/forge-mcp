import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { buildQuery, enc, handleTool } from "../../helpers.js";
import { idSchema, pageSchema, sizeSchema } from "./schemas.js";
import { inWorkspace, workspaceSchema } from "./workspaces.js";
import { reads, changes } from "../annotations.js";

export function registerCalendioMeetingLinkTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "calendio_list_meeting_links",
    {
      ...reads("List Calendio meeting links"),
      description: "List Calendio meeting links (paginated, oldest first). A lead link needs a meetingLinkId from here.",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        page: pageSchema,
        size: sizeSchema,
        groupId: idSchema.optional().describe("Only this link group's meeting links"),
      }),
    },
    ({ workspaceId, page, size, groupId }) =>
      handleTool(() => inWorkspace(client, workspaceId).get("/meeting-links", buildQuery({ page, size, groupId }))),
  );

  server.registerTool(
    "calendio_set_meeting_link_active",
    {
      ...changes("Turn Calendio meeting link on or off"),
      description: "Turn a Calendio meeting link on or off. An inactive link takes no bookings.",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: idSchema.describe("Meeting link ID"),
        isActive: z.boolean(),
      }),
    },
    ({ workspaceId, id, isActive }) => handleTool(() => inWorkspace(client, workspaceId).put(`/meeting-links/${enc(id)}/active`, { isActive })),
  );

  server.registerTool(
    "calendio_list_availabilities",
    {
      ...reads("List Calendio availabilities"),
      description: "List Calendio availabilities (weekly working-hour schedules) used by meeting links (paginated)",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        page: pageSchema,
        size: sizeSchema,
        search: z.string().optional().describe("Search by name"),
      }),
    },
    ({ workspaceId, page, size, search }) =>
      handleTool(() => inWorkspace(client, workspaceId).get("/availabilities", buildQuery({ page, size, search }))),
  );
}
