import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

type Hints = Required<Omit<ToolAnnotations, "title">>;

/**
 * Builds the title and hints of one kind of tool, to spread into its registerTool config. Apps decide from the hints
 * when to ask the user first, so a tool that is destructive or reaches outside the user's Forge account for only some
 * inputs is marked so for all of them. `exceptions` are the hints in which a tool differs from its kind. The title goes
 * in both places apps read it from.
 */
function preset(hints: Hints) {
  return (title: string, exceptions: Partial<Hints> = {}) => ({
    title,
    annotations: { title, ...hints, ...exceptions },
  });
}

/** Looks something up and changes nothing. */
export const reads = preset({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });

/** Adds something and leaves what is there alone; a repeat adds another one. */
export const adds = preset({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });

/** Overwrites or deletes what is there; a repeat changes nothing more. */
export const changes = preset({ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });

/** Sends, buys or spends, which can't be taken back; a repeat does it again. */
export const acts = preset({ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true });
