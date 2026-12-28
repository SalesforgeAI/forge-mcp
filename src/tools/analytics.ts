import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SalesforgeClient } from "../client.js";
import { handleTool, enc, buildQuery } from "../helpers.js";
import { reads } from "./annotations.js";

const MAX_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Count the days from `from` to `to`, both inclusive. */
function windowDays(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

const leadStatuses = [
  "active", "paused", "completed", "failed", "replied", "out_of_office", "unsubscribed",
  "dnc", "bounced", "bounce-shield", "company_limit_reached", "stop_on_reply",
] as const;

/** Longest range, both ends included, of the email, LinkedIn and sales funnel analytics. */
const MAX_METRICS_RANGE_DAYS = 31;

const trackingNote = "For a single sequence that doesn't track opens or clicks, those fields are 0.";
const pagingNote = "Paginated: while hasMore is true, call again with the same arguments and nextCursor as cursor.";

const workspaceId = z.string().min(1).describe("Workspace ID");
const sequenceId = z.number().int().positive().describe("Multichannel sequence ID");
const scopedSequenceId = sequenceId.optional().describe("Multichannel sequence ID. Omit it for the whole workspace");
const fromDate = z.iso.date().describe("First day, inclusive (YYYY-MM-DD)");
const toDate = z.iso.date().optional().describe(`Last day, inclusive (YYYY-MM-DD). Defaults to today in timezone. At most ${MAX_METRICS_RANGE_DAYS} days in all`);
const timezone = z.string().min(1).optional().describe("IANA time zone the days are in, e.g. America/New_York (default UTC)");
const cursor = z.string().min(1).optional().describe("nextCursor from the previous response. Omit for the first page");

/** An optional filter of 1-100 unique IDs. */
function idFilter<T extends z.ZodNumber | z.ZodString>(item: T, description: string) {
  return z.array(item).min(1).max(100)
    .refine((ids) => new Set(ids).size === ids.length, "IDs must be unique")
    .optional().describe(description);
}

const senderProfileIds = idFilter(z.number().int().positive(), "Only these sender profiles, 1-100 unique IDs");
const linkedinAccountIds = idFilter(z.number().int().positive(), "Only senders using these LinkedIn accounts, 1-100 unique IDs");
const mailboxIds = idFilter(z.string().min(1), "Only these mailboxes, 1-100 unique IDs");

/** Reject a range that ends before it starts or is too long. A range without toDate is checked by the API. */
function checkMetricsRange(range: { fromDate?: string; toDate?: string }, ctx: z.RefinementCtx) {
  if (!range.fromDate || !range.toDate) return;
  if (range.fromDate > range.toDate) {
    ctx.addIssue({ code: "custom", message: "toDate must be on or after fromDate", path: ["toDate"] });
  } else if (windowDays(range.fromDate, range.toDate) > MAX_METRICS_RANGE_DAYS) {
    ctx.addIssue({ code: "custom", message: `The range from fromDate to toDate can span at most ${MAX_METRICS_RANGE_DAYS} days`, path: ["toDate"] });
  }
}

/** Build an analytics path of the workspace, or of one of its sequences when sequenceId is set. */
function analyticsPath(workspace: string, sequence: number | undefined, route: string) {
  const scope = sequence === undefined ? "" : `/sequences/${sequence}`;
  return `/multichannel/workspaces/${enc(workspace)}${scope}/analytics/${route}`;
}

/** Read an analytics route, sending every filter as a query parameter and repeating array values. */
function getAnalytics(
  client: SalesforgeClient,
  workspace: string,
  sequence: number | undefined,
  route: string,
  filters: Record<string, string | number | Array<string | number> | undefined>,
) {
  const query = Object.fromEntries(
    Object.entries(filters).map(([key, value]) => [key, Array.isArray(value) ? value.map(String) : value]),
  );
  return handleTool(() => client.mcGet(analyticsPath(workspace, sequence, route), buildQuery(query)));
}

/** Register read-only multichannel analytics tools. */
export function registerAnalyticsTools(server: McpServer, client: SalesforgeClient) {
  server.registerTool(
    "list_sent_messages",
    {
      ...reads("List sent messages"),
      description: [
        "List sent emails and LinkedIn messages for 1-10 multichannel sequences within a date window of at most 30 days.",
        "Each message includes the contact, sender, subject, content, sentAt, and engagement: firstOpenedAt, openCount, clickCount, repliedAt, positiveReply, and bouncedAt. Open and click counts are always 0 for LinkedIn.",
        "Results are ordered by send time, oldest first unless order is desc. Paginated: while hasMore is true, call again with the same arguments and nextCursor as cursor. No total count is returned.",
        "engagement=opened, bounced and clicked apply to email only. engagement=replied excludes out-of-office email replies. Setting messageType returns LinkedIn messages only.",
        "Some older messages can be missing.",
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId: z.string().min(1).describe("Workspace ID"),
        sequenceIds: z.array(z.number().int().positive()).min(1).max(10)
          .refine((ids) => new Set(ids).size === ids.length, "sequenceIds must be unique")
          .describe("Numeric multichannel sequence IDs, 1-10 unique values"),
        fromDate: z.iso.date().describe("Start date, inclusive (YYYY-MM-DD)"),
        toDate: z.iso.date().describe("End date, inclusive (YYYY-MM-DD). Can be the same day as fromDate"),
        timezone: z.string().min(1).optional().describe("IANA time zone the dates are in, e.g. America/New_York (default UTC)"),
        channel: z.enum(["email", "linkedin"]).optional().describe("Only this channel (default: both)"),
        engagement: z.enum(["replied", "opened", "bounced", "clicked"]).optional().describe("Only messages with this engagement. opened, bounced and clicked apply to email only"),
        leadIds: z.array(z.string().min(1)).min(1).max(50)
          .refine((ids) => new Set(ids).size === ids.length, "leadIds must be unique")
          .optional().describe("Only messages sent to these contacts, 1-50 unique IDs"),
        messageType: z.enum(["message", "inmail", "connection_note"]).optional().describe("Only this kind of LinkedIn message. Emails are not returned when set"),
        leadStatus: z.enum(leadStatuses).optional().describe("Only leads with this status in the sequence"),
        senderProfileId: z.number().int().positive().optional().describe("Only messages sent from this sender profile"),
        order: z.enum(["asc", "desc"]).optional().describe("Sort by send time: asc is oldest first (default), desc is newest first"),
        cursor: z.string().min(1).optional().describe("nextCursor from the previous response. Omit for the first page"),
        limit: z.number().int().min(1).max(100).optional().describe("Messages per page (default 50, maximum 100)"),
      }).superRefine(({ fromDate, toDate }, ctx) => {
        if (fromDate > toDate) {
          ctx.addIssue({ code: "custom", message: "toDate must be on or after fromDate", path: ["toDate"] });
        } else if (windowDays(fromDate, toDate) > MAX_WINDOW_DAYS) {
          ctx.addIssue({ code: "custom", message: `The window from fromDate to toDate can span at most ${MAX_WINDOW_DAYS} days`, path: ["toDate"] });
        }
      }),
    },
    ({ workspaceId, sequenceIds, fromDate, toDate, leadIds, messageType, leadStatus, senderProfileId, ...rest }) =>
      handleTool(() => client.mcGet(
        `/multichannel/workspaces/${enc(workspaceId)}/analytics/messages`,
        buildQuery({
          ...rest,
          sequence_ids: sequenceIds.map(String),
          from_date: fromDate,
          to_date: toDate,
          lead_ids: leadIds,
          message_type: messageType,
          lead_status: leadStatus,
          sender_profile_id: senderProfileId,
        }),
      )),
  );

  server.registerTool(
    "get_email_analytics",
    {
      ...reads("Get email analytics"),
      description: [
        "Get email totals over a date range and one entry per day of the range, in the requested time zone: sent, contacted, opens, clicks, replies, positive replies, meetings booked, opt-outs and bounces, with their rates.",
        trackingNote,
      ].join(" "),
      inputSchema: z.strictObject({ workspaceId, sequenceId: scopedSequenceId, fromDate, toDate, timezone })
        .superRefine(checkMetricsRange),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "email", filters),
  );

  server.registerTool(
    "list_email_sender_analytics",
    {
      ...reads("List email analytics by sender"),
      description: [
        "List sender profiles with their email metrics over a date range, ordered by senderProfileId.",
        "Use list_email_mailbox_analytics for per-mailbox metrics.",
        trackingNote, pagingNote,
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId, sequenceId: scopedSequenceId, fromDate, toDate, timezone, senderProfileIds, cursor,
        limit: z.number().int().min(1).max(100).optional().describe("Senders per page (default 50, maximum 100)"),
      }).superRefine(checkMetricsRange),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "email/senders", filters),
  );

  server.registerTool(
    "list_email_mailbox_analytics",
    {
      ...reads("List email analytics by mailbox"),
      description: [
        "List mailboxes with email activity in a date range and their email metrics. No total count is returned.",
        trackingNote, pagingNote,
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId, sequenceId: scopedSequenceId, fromDate, toDate, timezone, mailboxIds, cursor,
        senderProfileIds: idFilter(z.number().int().positive(), "Only the mailboxes of these sender profiles, 1-100 unique IDs"),
        limit: z.number().int().min(1).max(500).optional().describe("Mailboxes per page (default 100, maximum 500)"),
      }).superRefine(checkMetricsRange),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "email/mailboxes", filters),
  );

  server.registerTool(
    "get_email_node_analytics",
    {
      ...reads("Get email analytics by step"),
      description: [
        "Get each email node of one multichannel sequence, with its variants and their metrics over a date range.",
        "Open and click fields are 0 when the sequence does not track them.",
      ].join(" "),
      inputSchema: z.strictObject({ workspaceId, sequenceId, fromDate, toDate, timezone }).superRefine(checkMetricsRange),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "email/nodes", filters),
  );

  server.registerTool(
    "get_linkedin_analytics",
    {
      ...reads("Get LinkedIn analytics"),
      description: "Get LinkedIn totals over a date range and one entry per day of the range, in the requested time zone.",
      inputSchema: z.strictObject({ workspaceId, sequenceId: scopedSequenceId, fromDate, toDate, timezone })
        .superRefine(checkMetricsRange),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "linkedin", filters),
  );

  server.registerTool(
    "list_linkedin_sender_analytics",
    {
      ...reads("List LinkedIn analytics by sender"),
      description: [
        "List sender profiles with their LinkedIn metrics over a date range, ordered by senderProfileId.",
        pagingNote,
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId, sequenceId: scopedSequenceId, fromDate, toDate, timezone, senderProfileIds, linkedinAccountIds, cursor,
        limit: z.number().int().min(1).max(100).optional().describe("Senders per page (default 50, maximum 100)"),
      }).superRefine(checkMetricsRange),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "linkedin/senders", filters),
  );

  server.registerTool(
    "get_linkedin_node_analytics",
    {
      ...reads("Get LinkedIn analytics by step"),
      description: "Get each LinkedIn node of one multichannel sequence, with its variants and their metrics over a date range.",
      inputSchema: z.strictObject({ workspaceId, sequenceId, fromDate, toDate, timezone }).superRefine(checkMetricsRange),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "linkedin/nodes", filters),
  );

  server.registerTool(
    "get_sales_funnel",
    {
      ...reads("Get sales funnel"),
      description: [
        "Get the sales funnel: contacts reached and replies by channel, positive replies, meetings booked and opportunities.",
        "For one sequence the funnel also has goals. contactsTotal is always a lifetime count. Opportunities count only the sequences that track them.",
      ].join(" "),
      inputSchema: z.strictObject({
        workspaceId, sequenceId: scopedSequenceId, timezone,
        fromDate: fromDate.optional().describe("First day, inclusive (YYYY-MM-DD). Required without sequenceId. With sequenceId, omit it and toDate for lifetime totals"),
        toDate: toDate.describe(`Last day, inclusive (YYYY-MM-DD). Requires fromDate. Defaults to today in timezone. At most ${MAX_METRICS_RANGE_DAYS} days in all`),
      }).superRefine((args, ctx) => {
        if (!args.fromDate && args.toDate) {
          ctx.addIssue({ code: "custom", message: "toDate requires fromDate. Omit both for lifetime totals", path: ["fromDate"] });
        } else if (!args.fromDate && args.sequenceId === undefined) {
          ctx.addIssue({ code: "custom", message: "fromDate is required without sequenceId. Lifetime totals are per sequence only", path: ["fromDate"] });
        }
        checkMetricsRange(args, ctx);
      }),
    },
    ({ workspaceId, sequenceId, ...filters }) => getAnalytics(client, workspaceId, sequenceId, "sales-funnel", filters),
  );
}
