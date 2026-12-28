import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SalesforgeClient } from "../client.js";
import { handleTool, enc } from "../helpers.js";
import { reads, acts } from "./annotations.js";

const validationStatusesSchema = z.enum([
  "safe",
  "invalid",
  "disabled",
  "disposable",
  "inbox_full",
  "catch_all",
  "role_account",
  "spamtrap",
  "unknown",
  "unvalidated",
  "linkedin_only",
]);

export const validationFiltersSchema = z
  .object({
    esps: z.array(z.string()).optional().describe("Email service providers to include."),
    notInESPs: z.array(z.string()).optional(),
    validationStatuses: z.array(validationStatusesSchema).optional(),
    tagIds: z.array(z.string()).optional(),
    leadIds: z.array(z.string()).optional().describe("Contact IDs to include."),
    customVars: z.array(z.string()).optional().describe("Custom variable values to include."),
    notInCustomVars: z.array(z.string()).optional(),
    notInLeadIds: z.array(z.string()).optional(),
    customVarIds: z.array(z.string()).optional(),
    notInCustomVarIds: z.array(z.string()).optional(),
    notInTagIds: z.array(z.string()).optional(),
    searchQuery: z.string().optional(),
    selectionScope: z
      .enum(["all", "not_in_sequence", "in_sequence"])
      .optional()
      .describe("Workspace-wide sequence membership filter."),
    excludeContacted: z.boolean().optional(),
    numberOfContactsToAdd: z.number().int().positive().optional().describe("Maximum contacts to select before applying limit."),
    deleted: z.boolean().optional().describe("Whether to include deleted contacts."),
    hasValidLinkedIn: z.boolean().optional(),
    withEmailOnly: z.boolean().optional().describe("Whether to require contacts with an email address."),
    hasEmail: z.boolean().optional(),
  })
  .strict()
  .refine(filters => Object.keys(filters).length > 0, "At least one validation filter is required.");

export function registerValidationTools(server: McpServer, client: SalesforgeClient) {
  server.registerTool(
    "start_email_validation",
    {
      ...acts("Start email validation"),
      description:
        "Starts an asynchronous email validation run for workspace contacts. Candidate membership is resolved and persisted before the 201 response. selected is exact, and skipped.duplicate is exact, supported counts. A non-empty selection returns pending; an empty selection returns failed with failureCode validation_scope_empty. The legacy strict option is omitted and deprecated. HTTP 402 means validation credits are unavailable. Retain the validationJobID and poll get_validation_results; its result is authoritative for validation outcomes, and failed runs must not be automatically resubmitted.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        filters: validationFiltersSchema.describe("Filters that select the contacts, at least one. The notIn ones leave contacts out."),
        limit: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            "Maximum contacts to validate. When numberOfContactsToAdd is also set in filters, Multichannel uses the smaller value.",
          ),
      },
    },
    ({ workspaceId, filters, limit }) =>
      handleTool(() =>
        client.mcPost(`/multichannel/workspaces/${enc(workspaceId)}/validations`, {
          filters,
          limit,
        }),
      ),
  );

  server.registerTool(
    "get_validation_results",
    {
      ...reads("Get validation results"),
      description:
        "Polls an asynchronous validation run by its validationJobID. It is pending or in_progress until it ends as completed, partially_completed or failed, when its counts are final. Don't resubmit a failed run automatically. To enroll its contacts, pass the ID as validationRunId to preflight_enrollments.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID"),
        runId: z.string().describe("Validation run ID"),
      },
    },
    ({ workspaceId, runId }) =>
      handleTool(() =>
        client.mcGet(`/multichannel/workspaces/${enc(workspaceId)}/validations/${enc(runId)}/results`),
      ),
  );
}
