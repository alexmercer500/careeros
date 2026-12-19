/**
 * Maps PostgreSQL integrity violations to API errors.
 *
 * Core rules pre-check the common cases (dates, verification transitions), so
 * this is the backstop for anything the database still rejects.
 */
import { ApiError } from "../errors";

function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === "string") return candidate.code;
    current = candidate.cause;
  }
  return undefined;
}

export function mapDbError(error: unknown): never {
  const code = pgErrorCode(error);

  if (code === "23514") {
    throw new ApiError(409, "constraint_violation", "The change violates a data-integrity rule");
  }
  if (code === "23503") {
    throw new ApiError(409, "foreign_key_violation", "A referenced record does not exist");
  }
  if (code === "23505") {
    throw new ApiError(409, "duplicate_record", "That record already exists");
  }

  throw error;
}
