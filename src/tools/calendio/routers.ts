import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiClient } from "../../api-client.js";
import { buildQuery, enc, handleTool } from "../../helpers.js";
import { idSchema, pageSchema, sizeSchema } from "./schemas.js";
import { inWorkspace, workspaceSchema } from "./workspaces.js";
import { reads, changes } from "../annotations.js";
import { anyObject, listedAs } from "../listing.js";

const routerId = idSchema.describe("Router ID");

const destination = z.strictObject({
  kind: z.enum(["meeting_link", "team", "catch_all", "url", "not_a_fit"]),
  meetingLinkId: idSchema.optional(),
  meetingLinkGroupId: idSchema.optional(),
  url: z.string().optional(),
  message: z.string().optional(),
});

const question = z.strictObject({
  key: z.string(),
  label: z.string(),
  kind: z.enum(["text", "number", "country", "single", "multi"]),
  options: z.array(z.string()).default([]),
});

const condition = z.strictObject({
  source: z.enum(["question", "param", "email", "domain", "free_mail", "company_size", "industry", "country"]),
  key: z.string().default(""),
  operator: z.enum(["eq", "neq", "contains", "in", "gt", "lt"]),
  value: z.string().default(""),
});

const rule = z.strictObject({
  id: idSchema.optional(),
  combinator: z.enum(["and", "or"]),
  conditions: z.array(condition).min(1),
  destination,
});

const answers = z.record(z.string(), z.string());

/** The public API takes answers and link values as lists of { key, value }. */
const pairs = (values: Record<string, string> = {}) => Object.entries(values).map(([key, value]) => ({ key, value }));

export function registerCalendioRouterTools(server: McpServer, client: ApiClient) {
  server.registerTool(
    "calendio_list_routers",
    {
      ...reads("List Calendio routers"),
      description: "List Calendio routers (paginated), each with its public url and all-time visitors, routed, booked and notAFit",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, page: pageSchema, size: sizeSchema }),
    },
    ({ workspaceId, page, size }) => handleTool(() => inWorkspace(client, workspaceId).get("/routers", buildQuery({ page, size }))),
  );

  server.registerTool(
    "calendio_get_router",
    {
      ...reads("Get Calendio router"),
      description: "Get a Calendio router with its questions, rules (with ids) and fallback; with analytics, also its counts per rule and day",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: routerId,
        analytics: z.boolean().optional(),
        timeZone: z.string().optional().describe("IANA zone for analytics days, default UTC"),
      }),
    },
    ({ workspaceId, id, analytics, timeZone }) =>
      handleTool(async () => {
        const api = inWorkspace(client, workspaceId);
        const router = await api.get(`/routers/${enc(id)}`);
        if (!analytics) return router;
        return { router, analytics: await api.get(`/routers/${enc(id)}/analytics`, buildQuery({ timeZone })) };
      }),
  );

  server.registerTool(
    "calendio_save_router",
    {
      ...changes("Save Calendio router"),
      description: "Create a Calendio router, or with id replace all of one but its url. A router is one public link: it asks the lead's work email and its questions, then its rules run top to bottom and the first match sends the lead to its destination; everyone else goes to fallback. "
        + "questions: [{ key (kebab-case), label, kind: text|number|country|single|multi, options (single, multi) }]. "
        + "rules: [{ id (from calendio_get_router, keeps its counts), combinator: and|or, conditions: [{ source, key, operator, value }], destination }]. "
        + "source: question (key = its key), param (key = link parameter), email, domain, or free_mail (eq = free address, neq = work address, no value). operator: eq|neq|contains|in (comma list)|gt|lt. "
        + "destination and fallback: { kind: meeting_link + meetingLinkId | team or catch_all + meetingLinkGroupId | url + url | not_a_fit + message }.",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: routerId.optional(),
        name: z.string().describe("Unique in the workspace; a new router's url comes from it"),
        heading: z.string().optional().describe("Page title; empty shows the name"),
        subheading: z.string().optional().describe("Line under the title"),
        questions: listedAs(z.array(anyObject), z.array(question)),
        rules: listedAs(z.array(anyObject), z.array(rule)),
        fallback: listedAs(anyObject, destination),
      }),
    },
    ({ workspaceId, id, ...router }) =>
      handleTool(() => {
        const api = inWorkspace(client, workspaceId);
        return id ? api.put(`/routers/${enc(id)}`, router) : api.post("/routers", router);
      }),
  );

  server.registerTool(
    "calendio_test_router",
    {
      ...reads("Try a lead on Calendio router"),
      description: "Where a lead would go, storing nothing: the index of the first rule they match (null for the fallback) and its destination",
      inputSchema: z.strictObject({
        workspaceId: workspaceSchema,
        id: routerId,
        email: z.string().optional(),
        answers: answers.optional().describe("Question key to answer"),
        params: answers.optional().describe("Link parameter to value"),
      }),
    },
    ({ workspaceId, id, email, answers, params }) =>
      handleTool(() => inWorkspace(client, workspaceId).post(`/routers/${enc(id)}/test`, {
        ...(email === undefined ? {} : { email }),
        answers: pairs(answers),
        params: pairs(params),
      })),
  );

  server.registerTool(
    "calendio_delete_router",
    {
      ...changes("Delete Calendio router"),
      description: "Delete a Calendio router. Its public link stops opening",
      inputSchema: z.strictObject({ workspaceId: workspaceSchema, id: routerId }),
    },
    ({ workspaceId, id }) => handleTool(() => inWorkspace(client, workspaceId).delete(`/routers/${enc(id)}`)),
  );
}
