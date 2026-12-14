import type { ActionError } from "@/components/editable-table";

/** Postgres/PostgREST error → code shown to the user. */
export function mapDbError(
  error: { code?: string; message?: string } | null,
  op: "write" | "delete" = "write",
): ActionError {
  switch (error?.code) {
    case "42501":
      return "forbidden";
    case "23505":
      return "duplicate";
    case "23503":
      return op === "delete" ? "inUse" : "invalid";
    case "23514":
    case "22P02":
    case "22007":
      return "invalid";
    default:
      return "generic";
  }
}
