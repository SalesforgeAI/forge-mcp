import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient, ApiError } from "../../api-client.js";
import { buildQuery, enc, handleTool } from "../../helpers.js";
import { idSchema, pageSchema, sizeSchema } from "./schemas.js";
import { inWorkspace, workspaceSchema } from "./workspaces.js";
import { reads, changes, acts } from "../annotations.js";

const leadSchema = z.strictObject({
  email: z
    .string()
    .optional()
    .describe("Lead email; one link per email per meeting link. Without one, the lead gives theirs when they book"),
  phone: z
    .string()
    .optional()
    .describe("Lead's WhatsApp number with its country code, e.g. +48600700800, for the meeting reminder"),
  lead: z
    .strictObject({
      first_name: z.string().optional(),
      last_name: z.string().optional(),
      company: z.string().optional(),
      company_logo: z.string().optional().describe("https:// URL"),
      job_title: z.string().optional(),
      industry: z.string().optional(),
    })
    .optional()
    .describe("Fills the booking page's {{first_name}}, {{company}}… variables"),
  externalLeadId: z
    .string()
    .optional()
    .describe("Your id for the lead. For a Salesforge contact use sf:lead:<contact id>"),
  context: z.record(z.string(), z.unknown()).optional().describe("Your own JSON data, up to 4 KB, sent back on webhooks"),
  linkedinUrl: z.string().optional().describe("Lead's LinkedIn profile, e.g. https://linkedin.com/in/anna"),
  personalize: z
    .boolean()
    .optional()
    .describe("Write the lead an AI booking page from linkedinUrl, which it requires. Costs 1 AI credit"),
});

type Lead = z.infer<typeof leadSchema>;

export type LeadLinkResult =
  | { ok: true; leadLink: unknown }
  | { ok: false; index: number; email?: string; error: string };

/** A longer wait would outlast the tool call's time limit in many MCP clients. */
const MAX_RETRY_WAIT_MS = 10_000;

export async function createLeadLinks(
  client: ApiClient,
  meetingLinkId: string,
  leads: Lead[],
  sleep: (ms: number) => Promise<void> = realSleep,
): Promise<{ results: LeadLinkResult[] }> {
  const createOne = async (lead: Lead) => {
    const create = () => client.post("/lead-links", { meetingLinkId, ...lead });
    try {
      return await create();
    } catch (error) {
      const wait = retryAfterMs(error);
      if (wait === undefined || wait > MAX_RETRY_WAIT_MS) throw error;
      await sleep(wait);
      return create();
    }
  };

  const results: LeadLinkResult[] = [];
  let notAttempted: string | undefined;
  for (const [index, lead] of leads.entries()) {
    const failed = (error: string) => results.push({ ok: false, index, email: lead.email, error });
    if (notAttempted !== undefined) {
      failed(notAttempted);
      continue;
    }
    try {
      results.push({ ok: true, leadLink: await createOne(lead) });
    } catch (error) {
      if (index === 0 && isWorkspaceRefused(error)) throw error;
      failed(error instanceof Error ? error.message : String(error));
      // Calendio rejects a rate-limited request before running it, so the leads after it would only fail the same way.
      const wait = retryAfterMs(error);
      if (wait !== undefined) {
        notAttempted = `Not attempted: Calendio's rate limit was hit. Wait ${Math.ceil(wait / 1000)} s, then send the leads with ok: false again.`;
      }
    }
  }
  return { results };
}

export function registerCalendioLeadLinkTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "calendio_create_lead_links",
    {
      ...acts("Create Calendio lead links"),
      description: [
        "Create a personal Calendio booking link for each lead on one meeting link (get meetingLinkId from calendio_list_meeting_links).",
        "A lead with an email is safe to repeat: an email already linked to that meeting link gets its existing link back, updated with the lead details sent this time. A lead without an email gets a new link on every call, so never send one that succeeded again.",
        "For a lead from Salesforge, set externalLeadId to sf:lead:<Salesforge contact id>; Salesforge only acts on meeting events with that prefix.",
        "personalize writes the lead an AI booking page from their linkedinUrl for 1 AI credit each; ask the user before using it on many leads.",
        "Returns { results } in the same order as leads; each is { ok: true, leadLink } or { ok: false, index, email, error }, and one failure does not stop the rest.",
        "If Calendio's rate limit is hit, the leads left come back ok: false and not attempted; wait as their error says, then send only those again.",
        "leadLink.url is the lead's personal booking link. Store it on the Salesforge contact as a custom variable (e.g. bulk_update_contacts with customVars booking_link, sending the contact's current name, company and position too) and use {{booking_link}} in sequence emails.",
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        meetingLinkId: idSchema.describe("Meeting link the leads book"),
        leads: z.array(leadSchema).min(1).max(100).describe("Leads to create links for (1-100)"),
      }),
    },
    ({ workspaceId, meetingLinkId, leads }) => handleTool(() => createLeadLinks(inWorkspace(client, workspaceId), meetingLinkId, leads)),
  );

  server.registerTool(
    "calendio_list_lead_links",
    {
      ...reads("List Calendio lead links"),
      description: [
        "List Calendio lead links (paginated, oldest first by default) with each lead's current meeting.",
        "meetingOutcome needed matches meetings that ended and still need an outcome. Set it with calendio_set_meeting_outcome.",
        "meetingTime upcoming with order starts gives the agenda of coming meetings.",
        "meetingStatus not-booked with order viewed-desc gives the leads who opened their link and did not book; viewCount shows how often each opened it.",
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        page: pageSchema,
        size: sizeSchema,
        search: z.string().optional().describe("Search the lead's name, email or company"),
        meetingLinkId: z.array(idSchema).optional().describe("Only these meeting links"),
        meetingStatus: z
          .array(z.enum(["not-booked", "booked", "rescheduled", "cancelled", "proposed", "cancelled-by-lead"]))
          .optional()
          .describe("Only these current meeting statuses (not-booked: none yet; proposed: booked, with a new time the lead has not answered; cancelled-by-lead: cancelled by the lead)"),
        meetingOutcome: z.array(z.enum(["needed", "pending", "held", "no-show", "unknown"])).optional()
          .describe("Only these current meeting outcomes"),
        meetingTime: z.enum(["upcoming", "past"]).optional()
          .describe("Meeting not ended yet (upcoming) or ended (past); unbooked links match neither"),
        order: z.enum(["created", "created-desc", "starts", "starts-desc", "viewed-desc"]).optional()
          .describe("created (default), created-desc, starts (soonest meeting first), starts-desc, viewed-desc (opened by the lead most recently first)"),
      }),
    },
    ({ workspaceId, page, size, search, meetingLinkId, meetingStatus, meetingOutcome, meetingTime, order }) =>
      handleTool(() =>
        inWorkspace(client, workspaceId).get(
          "/lead-links",
          buildQuery({ page, size, search, meetingLinkId, meetingStatus, meetingOutcome, meetingTime, order }),
        ),
      ),
  );

  server.registerTool(
    "calendio_get_lead_link",
    {
      ...reads("Get Calendio lead link"),
      description: "Get a Calendio lead link by ID, with its current meeting",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: idSchema.describe("Lead link ID") }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).get(`/lead-links/${enc(id)}`)),
  );

  server.registerTool(
    "calendio_delete_lead_link",
    {
      ...changes("Delete Calendio lead link"),
      description: "Delete a Calendio lead link; its booking URL stops working",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: idSchema.describe("Lead link ID") }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).delete(`/lead-links/${enc(id)}`)),
  );

  server.registerTool(
    "calendio_set_meeting_outcome",
    {
      ...changes("Set Calendio meeting outcome"),
      description: "Set the outcome of a lead link's current meeting: held, no-show or unknown. pending undoes an outcome set by mistake.",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: idSchema.describe("Lead link ID"),
        outcome: z.enum(["pending", "held", "no-show", "unknown"]),
      }),
    },
    ({ workspaceId, id, outcome }) => handleTool(() => inWorkspace(client, workspaceId).put(`/lead-links/${enc(id)}/meeting/outcome`, { outcome })),
  );

  server.registerTool(
    "calendio_get_lead_link_analytics",
    {
      ...reads("Get Calendio lead link analytics"),
      description: [
        "Get the funnel of Calendio lead links: how many were made, and how many leads opened their page, booked, cancelled, met (held) or did not come (noShow).",
        "It counts the lead links made between from and to, and what became of them since; leave both out to count every link.",
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        breakdown: z
          .enum(["total", "by-meeting-link", "by-host", "by-page"])
          .optional()
          .describe("total (the whole workspace, default), by-meeting-link, by-host, or by-page (the page template against AI-written pages)"),
        from: z.iso.datetime({ offset: true }).optional().describe("Only links made from this ISO date-time on"),
        to: z.iso.datetime({ offset: true }).optional().describe("Only links made before this ISO date-time; must be after from"),
      }),
    },
    ({ workspaceId, breakdown = "total", from, to }) =>
      handleTool(() => inWorkspace(client, workspaceId).get(`/analytics/lead-links/${breakdown}`, buildQuery({ from, to }))),
  );
}

/** Whether Calendio refused the choice of workspace, which every lead of the call shares. */
function isWorkspaceRefused(error: unknown): boolean {
  return error instanceof ApiError && /"_tag":\s*"workspace-(?:required|not-found)"/.test(error.body);
}

function retryAfterMs(error: unknown): number | undefined {
  if (!(error instanceof ApiError) || error.statusCode !== 429) return undefined;
  let seconds = 1;
  try {
    const parsed = JSON.parse(error.body)?.retryAfterSeconds;
    if (typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0) seconds = parsed;
  } catch {
    // An unparsable body keeps the 1 s default.
  }
  return seconds * 1000;
}

function realSleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}
