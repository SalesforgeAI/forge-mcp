import { z } from "zod";

/** Any object, for an input whose description says what it takes. */
export const anyObject = z.record(z.string(), z.unknown());

/**
 * Lists an input as `listed` and checks it against all of `schema`. For inputs too deep for the app directories, which
 * refuse a tool list that nests far or takes too much space. The description has to name the fields that `listed`
 * leaves out, so `schema` should refuse unknown ones where a wrong name would otherwise go unnoticed.
 */
export function listedAs<T extends z.ZodType>(listed: z.ZodType, schema: T) {
  return listed.transform((value, ctx): z.output<T> => {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    for (const issue of result.error.issues) ctx.addIssue({ ...issue });
    return z.NEVER;
  });
}

/** The same inputs listed without their descriptions, for a tool that points to another one that explains them. */
export function undescribed<T extends z.ZodRawShape>(shape: T): T {
  return Object.fromEntries(Object.entries(shape).map(([name, input]) => [name, (input as z.ZodType).meta({ description: undefined })])) as unknown as T;
}
