import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { buildQuery, enc, handleTool } from "../../helpers.js";
import { idSchema, pageSchema, sizeSchema } from "./schemas.js";
import { inWorkspace, workspaceSchema } from "./workspaces.js";
import { reads } from "../annotations.js";

const dateTime = z.iso.datetime({ offset: true }).optional();

export function registerCalendioMeetingTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "calendio_get_meeting",
    {
      ...reads("Get Calendio meeting"),
      description:
        "Get a Calendio meeting by the ID webhooks send (data.meeting.id), with its lead link. Works for rescheduled and cancelled ones; rescheduledTo is the meeting that replaced it.",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: idSchema.describe("Meeting ID") }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).get(`/meetings/${enc(id)}`)),
  );

  server.registerTool(
    "calendio_list_meetings",
    {
      ...reads("List Calendio meetings"),
      description: [
        "List Calendio meetings (paginated, earliest start first by default): every one booked, not only each lead's current one. All filters given apply.",
        "Date filters take ISO date-times; each From is included, each To is not.",
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        page: pageSchema,
        size: sizeSchema,
        inviteeEmail: z.string().optional().describe("Exact email the meeting was booked with"),
        search: z.string().optional().describe("Search the lead's name, email or company"),
        hostId: z.array(z.string()).optional().describe("Only these hosts (host.id of a meeting)"),
        meetingLinkId: z.array(idSchema).optional().describe("Only these meeting links"),
        teamId: z.array(idSchema).optional().describe("Only meeting links of these round robin teams (link group IDs)"),
        from: dateTime.describe("Starts at or after"),
        to: dateTime.describe("Starts before"),
        createdFrom: dateTime,
        createdTo: dateTime,
        updatedFrom: dateTime,
        updatedTo: dateTime,
        status: z.array(z.enum(["booked", "rescheduled", "cancelled"])).optional()
          .describe("rescheduled: replaced by another meeting, which is booked"),
        outcome: z.array(z.enum(["pending", "held", "no-show", "unknown"])).optional(),
        order: z.enum(["starts", "starts-desc", "updated", "updated-desc"]).optional(),
      }),
    },
    ({ workspaceId, ...query }) => handleTool(() => inWorkspace(client, workspaceId).get("/meetings", buildQuery(query))),
  );
}
