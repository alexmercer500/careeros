export interface ApiIssue {
  path: (string | number)[];
  message: string;
}

export interface SubmitResult<T = unknown> {
  ok: boolean;
  /** The response body of a successful request that returned one. */
  data?: T;
  message?: string;
  issues?: ApiIssue[];
}

/** Same-origin JSON helper. The browser sends Origin on non-GET requests. */
export async function submitJson<T = unknown>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<SubmitResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    return { ok: false, message: "CareerOS could not be reached. Check that it is running." };
  }

  if (response.status === 204) return { ok: true };

  const payload = (await response.json().catch(() => null)) as
    | { error?: { message?: string; issues?: ApiIssue[] } }
    | null;

  if (!response.ok) {
    return {
      ok: false,
      message: payload?.error?.message ?? "The request could not be completed.",
      issues: payload?.error?.issues,
    };
  }

  return { ok: true, data: payload as T };
}

export function fieldError(issues: ApiIssue[] | undefined, field: string): string | undefined {
  return issues?.find((issue) => issue.path[0] === field)?.message;
}

export function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function lines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** Returns "invalid" so callers can show a field error instead of sending NaN. */
export function optionalNumber(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : "invalid";
}

export function requireNumber(value: string, label: string): number {
  const parsed = optionalNumber(value);
  if (parsed === null || parsed === "invalid") {
    throw new Error(`${label} must be a non-negative number.`);
  }
  return parsed;
}

export function recordPath(collection: string, id?: string): string {
  return id ? `/api/v1/${collection}/${id}` : `/api/v1/${collection}`;
}
