import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ListToolsRequestSchema, type ListToolsResult } from "@modelcontextprotocol/sdk/types.js";

/**
 * Whether a schema keyword only repeats what apps know without it: the dialect, the regular expression of a named
 * format, and the bounds of every whole number. The tools still check their input against all of them.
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
    default:
      return false;
  }
}

function compactSchema<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map(compactSchema) as T;
  if (typeof schema !== "object" || schema === null) return schema;
  return Object.fromEntries(Object.entries(schema)
    .filter(([keyword, value]) => !isRedundant(keyword, value, schema))
    .map(([keyword, value]) => [keyword, compactSchema(value)])) as T;
}

/** Drops `execution` too when it says the tool can't run as a task, which is what leaving it out means. */
function compact({ tools, ...result }: ListToolsResult): ListToolsResult {
  return {
    ...result,
    tools: tools.map(({ execution, ...tool }) => ({
      ...tool,
      inputSchema: compactSchema(tool.inputSchema),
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
