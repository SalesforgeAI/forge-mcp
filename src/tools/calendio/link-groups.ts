import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { buildQuery, enc, handleTool } from "../../helpers.js";
import { idSchema, pageSchema, sizeSchema } from "./schemas.js";
import { inWorkspace, workspaceSchema } from "./workspaces.js";
import { reads, adds, changes } from "../annotations.js";
import { anyObject, listedAs } from "../listing.js";

const groupId = idSchema.describe("Link group ID");

const time = z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/);

export function registerCalendioLinkGroupTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "calendio_list_link_groups",
    {
      ...reads("List Calendio link groups"),
      description: "List Calendio link groups (paginated). A group is a person (one host) or a round-robin team; its members show their calendar status.",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, page: pageSchema, size: sizeSchema }),
    },
    ({ workspaceId, page, size }) => handleTool(() => inWorkspace(client, workspaceId).get("/meeting-link-groups", buildQuery({ page, size }))),
  );

  server.registerTool(
    "calendio_get_link_group",
    {
      ...reads("Get Calendio link group"),
      description: "Get a Calendio link group (a person or a round-robin team) by ID, with its members and their calendar status",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: groupId }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).get(`/meeting-link-groups/${enc(id)}`)),
  );

  server.registerTool(
    "calendio_connect_calendar",
    {
      ...adds("Get Calendio calendar connection link", { openWorldHint: true }),
      description: "Start connecting a host's Google or Microsoft calendar to a person link group. A round-robin team has no calendar of its own: use each member's person group. Returns a consent URL that only the group's host can open, within 15 minutes.",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: groupId,
        provider: z.enum(["google", "microsoft"]),
      }),
    },
    ({ workspaceId, id, provider }) =>
      handleTool(() => inWorkspace(client, workspaceId).post(`/meeting-link-groups/${enc(id)}/calendar/authorization`, { provider })),
  );

  server.registerTool(
    "calendio_get_busy_times",
    {
      ...reads("Get Calendio busy times"),
      description: "Get the busy times on a link group's connected calendar between two date-times (at most 62 days apart)",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: groupId,
        from: z.iso.datetime({ offset: true }).describe("Start, ISO date-time"),
        to: z.iso.datetime({ offset: true }).describe("End, ISO date-time"),
      }),
    },
    ({ workspaceId, id, from, to }) =>
      handleTool(() => inWorkspace(client, workspaceId).get(`/meeting-link-groups/${enc(id)}/calendar/busy`, buildQuery({ from, to }))),
  );

  server.registerTool(
    "calendio_get_date_overrides",
    {
      ...reads("Get Calendio date overrides"),
      description: "Get a host's date overrides, by their person link group (a round-robin team has none): days with different hours, or days off",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: groupId }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).get(`/meeting-link-groups/${enc(id)}/date-overrides`)),
  );

  server.registerTool(
    "calendio_replace_date_overrides",
    {
      ...changes("Replace Calendio date overrides"),
      description: "Replaces a host's whole date-override list, by their person link group (a round-robin team has none). It applies to every meeting link the host takes bookings for. Read it first with calendio_get_date_overrides and send the merged list, because days left out lose their override. A date with no intervals is a day off.",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: groupId,
        timezone: z.string().max(64).describe("IANA timezone the times are in, e.g. Europe/Warsaw"),
        overrides: z
          .array(
            z.strictObject({
              date: z.iso.date().describe("YYYY-MM-DD"),
              intervals: listedAs(z.array(anyObject), z.array(z.strictObject({ start: time, end: time })))
                .describe("Hours available that day, each { start, end } as 24-hour HH:MM (24:00 allowed as an end). No intervals means a day off."),
            }),
          )
          .max(200),
      }),
    },
    ({ workspaceId, id, timezone, overrides }) =>
      handleTool(() => inWorkspace(client, workspaceId).put(`/meeting-link-groups/${enc(id)}/date-overrides`, { timezone, overrides })),
  );
}
