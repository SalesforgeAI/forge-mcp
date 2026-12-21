import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SalesforgeClient } from "../client.js";
import { handleTool, enc } from "../helpers.js";
import { reads, adds, changes } from "./annotations.js";
import { anyObject, listedAs } from "./listing.js";

function sequenceMeetingLinksPath(workspaceId: string, sequenceId: string) {
  return `/multichannel/workspaces/${enc(workspaceId)}/sequences/${enc(sequenceId)}/meeting-links`;
}

function contactPath(workspaceId: string, contactId: string) {
  return `/workspaces/${enc(workspaceId)}/contacts/${enc(contactId)}`;
}

const pick = z.string().min(1).nullable().optional();

const hostLinks = z.array(z.strictObject({ hostId: z.string().min(1), linkId: z.string().min(1).nullable() }));

/** The meeting link input of the reply tools. */
export const replyMeetingLinkId = z.string().min(1).optional()
  .describe("From list_calendio_hosts. {{calendio:meeting}} in the text becomes the contact's personal link for it. Omitted: the sender's only active link is used, or the reply is refused");

export function registerMeetingLinkTools(server: McpServer, client: SalesforgeClient) {
  server.registerTool(
    "list_calendio_hosts",
    {
      ...reads("List Calendio hosts"),
      description: "List the workspace's Calendio hosts, round robin teams and their meeting links, with the IDs the meeting link tools and calendioHostId take. status says if Calendio is ready, not_included in the plan or not_set_up.",
      inputSchema: { workspaceId: z.string().describe("Workspace ID") },
    },
    ({ workspaceId }) => handleTool(() => client.coreGet(`/workspaces/${enc(workspaceId)}/calendio/hosts`)),
  );

  server.registerTool(
    "get_sequence_meeting_links",
    {
      ...reads("Get sequence meeting links"),
      description: "Get the Calendio meeting link a multichannel sequence sends for {{calendio:meeting}}: the choice with automatic picks, the senders' hosts and the steps that hold the token.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        sequenceId: z.string().describe("Sequence ID"),
      },
    },
    ({ workspaceId, sequenceId }) =>
      handleTool(() => client.mcGet(sequenceMeetingLinksPath(workspaceId, sequenceId))),
  );

  server.registerTool(
    "update_sequence_meeting_links",
    {
      ...changes("Update sequence meeting links", { openWorldHint: true }),
      description: "Set the Calendio meeting link a multichannel sequence sends for {{calendio:meeting}}, with IDs from list_calendio_hosts. null clears a pick; an only host, team or active link is picked automatically. Resumes leads paused for a missing link.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        sequenceId: z.string().describe("Sequence ID"),
        mode: z.enum(["single", "team", "per_host"]).describe("single: hostId, linkId. team (round robin): teamId, linkId. per_host: links"),
        hostId: pick,
        teamId: pick,
        linkId: pick,
        links: listedAs(z.array(anyObject), hostLinks).optional().describe("[{ hostId, linkId or null }], one per sender's host"),
      },
    },
    ({ workspaceId, sequenceId, ...body }) =>
      handleTool(() => client.mcPut(sequenceMeetingLinksPath(workspaceId, sequenceId), body)),
  );

  server.registerTool(
    "create_contact_meeting_link",
    {
      ...adds("Create contact meeting link", { idempotentHint: true }),
      description: "Create a contact's personal Calendio link for a meeting link, or return the existing one, as { url, leadLinkId }. Bookings through it are tracked on the contact.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        contactId: z.string().describe("Contact ID"),
        meetingLinkId: z.string().min(1).describe("From list_calendio_hosts"),
        threadId: z.string().min(1).optional().describe("Thread of the contact to label when a meeting is booked"),
      },
    },
    ({ workspaceId, contactId, ...body }) =>
      handleTool(() => client.corePost(`${contactPath(workspaceId, contactId)}/meeting-links`, body)),
  );

  server.registerTool(
    "list_contact_meetings",
    {
      ...reads("List contact meetings"),
      description: "List a contact's Calendio meetings, newest first, one per personal link, with status, outcome, times, host and the sequence step that sent the link.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        contactId: z.string().describe("Contact ID"),
      },
    },
    ({ workspaceId, contactId }) =>
      handleTool(() => client.coreGet(`${contactPath(workspaceId, contactId)}/meetings`)),
  );
}
