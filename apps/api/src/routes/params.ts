import { z } from "zod";
import { ApiError } from "../errors";

const uuidSchema = z.string().uuid();

/** Invalid ids are treated as "not found" so existence is never leaked. */
export function parseUuid(raw: string, notFoundMessage: string): string {
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) throw ApiError.notFound(notFoundMessage);
  return parsed.data;
}
