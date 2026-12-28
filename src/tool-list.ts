import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ListToolsRequestSchema, type ListToolsResult } from "@modelcontextprotocol/sdk/types.js";

function isEmpty(value: unknown): boolean {
  return typeof value === "object" && value !== null && Object.keys(value).length === 0;
}

/**
 * Whether apps can do without a schema keyword: the dialect, the regular expression of a named format, the bounds of
 * every whole number, that names are text, and that a text can't be empty or unknown fields are refused, which the
 * error says when it happens. The tools still check their input against all of them.
 */
function isRedundant(keyword: string, value: unknown, schema: object): boolean {
  switch (keyword) {
    case "$schema":
      return typeof value === "string";
    case "pattern":
      return typeof value === "string" && "format" in schema && typeof schema.format === "string";
    case "maximum":
      return value === Number.MAX_SAFE_INTEGER;
    case "minimum":
      return value === Number.MIN_SAFE_INTEGER;
    case "minLength":
      return value === 1;
    case "propertyNames":
      return JSON.stringify(value) === '{"type":"string"}';
    case "additionalProperties":
      return value === false || isEmpty(value);
    default:
      return false;
  }
}

/** Removes the description of an input when it only repeats the input's name, such as "Workspace ID" of workspaceId. */
function describeOnce(name: string, input: unknown): unknown {
  if (typeof input !== "object" || input === null || !("description" in input)) return input;
  const { description, ...rest } = input;
  const letters = (text: unknown) => String(text).toLowerCase().replace(/[^a-z0-9]/g, "");
  return letters(description) === letters(name) ? rest : input;
}

function compactSchema<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map(compactSchema) as T;
  if (typeof schema !== "object" || schema === null) return schema;
  return Object.fromEntries(Object.entries(schema)
    .filter(([keyword, value]) => !isRedundant(keyword, value, schema))
    .map(([keyword, value]) => [keyword, compactSchema(keyword === "properties" && typeof value === "object" && value !== null
      ? Object.fromEntries(Object.entries(value).map(([name, input]) => [name, describeOnce(name, input)]))
      : value)])) as T;
}

/**
 * Drops `execution` too when it says the tool can't run as a task, which is what leaving it out means, and
 * `idempotentHint` of read-only tools, which has no meaning for them.
 */
function compact({ tools, ...result }: ListToolsResult): ListToolsResult {
  return {
    ...result,
    tools: tools.map(({ execution, annotations: { idempotentHint, ...annotations } = {}, ...tool }) => ({
      ...tool,
      inputSchema: compactSchema(tool.inputSchema),
      annotations: { ...annotations, ...(!annotations.readOnlyHint && { idempotentHint }) },
      ...(execution && execution.taskSupport !== "forbidden" && { execution }),
    })),
  };
}

/**
 * Makes the server list its tools without the redundant parts the SDK writes for each of them, since the app
 * directories refuse a list that is too large. Call it before registering tools: the SDK sets its list handler along
 * with the first one.
 */
export function compactToolList({ server }: McpServer): void {
  const setRequestHandler = server.setRequestHandler.bind(server);
  server.setRequestHandler = (schema, handler) => setRequestHandler(schema, (schema as unknown) === ListToolsRequestSchema
    ? async (request, extra) => compact(await handler(request, extra) as ListToolsResult)
    : handler);
}
