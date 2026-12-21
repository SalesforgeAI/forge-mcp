import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SalesforgeClient } from "../client.js";
import { handleTool, enc, buildQuery } from "../helpers.js";
import { reads, adds, changes } from "./annotations.js";

const pageInputs = {
  page: z.number().int().positive().optional().describe("Page number (default 1)"),
  limit: z.number().int().min(1).max(100).optional().describe("Page size (default 20, maximum 100)"),
};

function profilesPath(workspaceId: string, profileId?: string) {
  const base = `/multichannel/workspaces/${enc(workspaceId)}/sender-profiles`;
  return profileId ? `${base}/${enc(profileId)}` : base;
}

function seqProfilesPath(workspaceId: string, sequenceId: string) {
  return `/multichannel/workspaces/${enc(workspaceId)}/sequences/${enc(sequenceId)}/sender-profiles`;
}

export function registerSenderProfileTools(server: McpServer, client: SalesforgeClient) {
  const profile = z.object({
    name: z.string().min(1),
    mailboxIds: z.array(z.string()).optional().describe("Existing mailbox IDs in this workspace"),
    linkedinAccountId: z.number().int().positive().optional().describe("Existing LinkedIn account ID in this workspace, not already attached to a profile"),
    calendioHostId: z.string().min(1).optional().describe("The sender's Calendio host, from list_calendio_hosts"),
  });
  server.registerTool("create_sender_profile", {
    ...adds("Create sender profile"),
    description: "Create a sender profile, optionally attaching existing mailboxes and/or a LinkedIn account connected with skipSenderProfile=true.",
    inputSchema: { workspaceId: z.string().min(1), ...profile.shape },
  }, ({ workspaceId, ...body }) => handleTool(() => client.mcPost(profilesPath(workspaceId), body)));

  server.registerTool("bulk_create_sender_profiles", {
    ...adds("Create sender profiles in bulk"),
    description: "Create 1–100 sender profiles. Entries are processed independently; inspect each result for success or failure.",
    inputSchema: { workspaceId: z.string().min(1), profiles: z.array(profile).min(1).max(100) },
  }, ({ workspaceId, profiles }) =>
    handleTool(() => client.mcPost(`${profilesPath(workspaceId)}/bulk`, { profiles })));

  server.registerTool(
    "list_sender_profiles",
    {
      ...reads("List sender profiles"),
      description: "List sender profiles in a workspace, one page at a time. If pagination.hasNext is true, request the next page.",
      inputSchema: { workspaceId: z.string().describe("Workspace ID"), ...pageInputs },
    },
    ({ workspaceId, page, limit }) =>
      handleTool(() => client.mcGet(profilesPath(workspaceId), buildQuery({ page, limit }))),
  );

  server.registerTool(
    "get_sender_profile",
    {
      ...reads("Get sender profile"),
      description: "Get a sender profile by ID, including its calendioHostId.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        senderProfileId: z.string().describe("Sender profile ID"),
      },
    },
    ({ workspaceId, senderProfileId }) =>
      handleTool(() => client.mcGet(profilesPath(workspaceId, senderProfileId))),
  );

  const dailyLimit = z.number().int().min(0).max(50).optional();
  server.registerTool(
    "update_sender_profile",
    {
      ...changes("Update sender profile"),
      description: "Update a sender profile name, mailboxIds, Calendio host, or LinkedIn daily limits, or attach an existing LinkedIn account to an unlinked profile. Repeating the same account ID is allowed; replacing another account is rejected. Omitted fields remain unchanged.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        senderProfileId: z.string().describe("Sender profile ID"),
        updates: z.object({
          name: z.string().optional(),
          mailboxIds: z.array(z.string()).optional().describe("Omit to preserve mailboxes; use [] to clear"),
          linkedinAccountId: z.number().int().positive().nullable().optional().describe("Existing unassigned account in this workspace; omitted or null leaves the association unchanged"),
          calendioHostId: z.string().min(1).nullable().optional().describe("The sender's Calendio host, from list_calendio_hosts; null clears it"),
          linkedinDailyLimits: z.object({
            message: dailyLimit,
            inmailMessage: dailyLimit,
            connectionRequest: dailyLimit,
            profileView: dailyLimit,
            postLike: dailyLimit,
            follow: dailyLimit,
            comment: dailyLimit,
          }).strict().optional().describe("Max LinkedIn actions per day, 0-50 each; omitted actions keep their limit. Needs a LinkedIn account already linked, or attached in the same call"),
        }).strict().describe("Fields to update"),
      },
    },
    ({ workspaceId, senderProfileId, updates }) =>
      handleTool(() => client.mcPatch(profilesPath(workspaceId, senderProfileId), updates)),
  );

  server.registerTool(
    "delete_sender_profile",
    {
      ...changes("Delete sender profile", { openWorldHint: true }),
      description: "Delete a sender profile and its attached LinkedIn account, if any.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        senderProfileId: z.string().describe("Sender profile ID"),
      },
    },
    ({ workspaceId, senderProfileId }) =>
      handleTool(() => client.mcDelete(profilesPath(workspaceId, senderProfileId))),
  );

  server.registerTool(
    "list_sequence_sender_profiles",
    {
      ...reads("List sequence sender profiles"),
      description: "List sender profiles assigned to a multichannel sequence, one page at a time. If pagination.hasNext is true, request the next page.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        sequenceId: z.string().describe("Sequence ID"),
        ...pageInputs,
      },
    },
    ({ workspaceId, sequenceId, page, limit }) =>
      handleTool(() => client.mcGet(seqProfilesPath(workspaceId, sequenceId), buildQuery({ page, limit }))),
  );

  server.registerTool(
    "assign_sender_profiles_to_sequence",
    {
      ...changes("Assign sender profiles to sequence"),
      description: "Set the sender profiles of a multichannel sequence. They replace the current ones: a profile left out is removed from the sequence. Use list_sequence_sender_profiles to get the current ones.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        sequenceId: z.string().describe("Sequence ID"),
        senderProfileIds: z.array(z.number().int()).min(1).describe("IDs (integers) of every sender profile the sequence should have"),
      },
    },
    ({ workspaceId, sequenceId, senderProfileIds }) =>
      handleTool(() => client.mcPost(seqProfilesPath(workspaceId, sequenceId), { senderProfileIds })),
  );

  server.registerTool(
    "remove_sender_profiles_from_sequence",
    {
      ...changes("Remove sender profiles from sequence"),
      description: "Remove sender profiles from a multichannel sequence",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        sequenceId: z.string().describe("Sequence ID"),
        senderProfileIds: z.array(z.number().int()).min(1).max(50).describe("Sender profile IDs (integers) to remove"),
      },
    },
    ({ workspaceId, sequenceId, senderProfileIds }) =>
      handleTool(() =>
        client.mcPost(`${seqProfilesPath(workspaceId, sequenceId)}/remove`, { senderProfileIds }),
      ),
  );
}
