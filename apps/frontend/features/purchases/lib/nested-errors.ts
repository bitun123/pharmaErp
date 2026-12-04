import type { ZodTypeAny } from "zod";

/**
 * Helpers for forms with a list of rows ("items.2.quantity"). The shared zodResolver keeps only the first path
 * segment, so a row's errors would be lost. These keep the whole path.
 */

export type FlatErrors = Record<string, { type: string; message: string }>;

/** Runs the schema and returns the first message per full path, for example "items.2.quantity". */
export async function collectSchemaErrors(schema: ZodTypeAny, raw: unknown): Promise<FlatErrors> {
  const result = await schema.safeParseAsync(raw);
  const errors: FlatErrors = {};
  if (result.success) return errors;
  for (const issue of result.error.issues) {
    const path = issue.path.join(".");
    if (path && !errors[path]) errors[path] = { type: issue.code, message: issue.message };
  }
  return errors;
}

type Node = Record<string, unknown>;

/** "items.2.quantity" -> { items: [ , , { quantity } ] }, the shape react-hook-form reads errors from. */
export function nestErrors(flat: FlatErrors): Node {
  const root: Node = {};
  for (const [path, error] of Object.entries(flat)) {
    const keys = path.split(".");
    let node = root;
    keys.forEach((key, index) => {
      if (index === keys.length - 1) {
        node[key] = error;
        return;
      }
      if (node[key] === undefined) node[key] = /^\d+$/.test(keys[index + 1]!) ? [] : {};
      node = node[key] as Node;
    });
  }
  return root;
}
