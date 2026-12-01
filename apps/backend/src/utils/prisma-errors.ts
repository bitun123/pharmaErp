/**
 * True when `error` is a Prisma unique-constraint violation (P2002), optionally on one specific field.
 * Used to turn a lost race on a unique index into a friendly 409.
 */
export const isUniqueViolation = (error: unknown, field?: string): boolean => {
  const e = error as { code?: string; meta?: { target?: unknown } } | null;
  if (e?.code !== "P2002") return false;
  if (!field) return true;
  const target = e.meta?.target;
  return Array.isArray(target) ? target.includes(field) : String(target ?? "").includes(field);
};
