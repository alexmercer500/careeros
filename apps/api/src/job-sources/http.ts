export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type FeedErrorKind = "not_found" | "unavailable" | "invalid_response";

const MESSAGES: Record<FeedErrorKind, string> = {
  not_found: "This company's job board no longer exists.",
  unavailable: "The job board could not be reached.",
  invalid_response: "The job board sent a reply CareerOS could not read.",
};

export class FeedError extends Error {
  readonly kind: FeedErrorKind;

  constructor(kind: FeedErrorKind, options?: { cause?: unknown }) {
    super(MESSAGES[kind], options);
    this.name = "FeedError";
    this.kind = kind;
  }
}

const MAX_BYTES = 40 * 1024 * 1024;

async function readLimited(response: Response): Promise<string> {
  if (!response.body) return "";
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    bytes += chunk.byteLength;
    if (bytes > MAX_BYTES) throw new FeedError("invalid_response");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * Fetches JSON from a public job board API. Callers only ever pass fixed hosts;
 * redirects are refused so a board cannot send the request somewhere else.
 */
export async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  timeoutMs = 60_000,
): Promise<unknown> {
  let body: string;
  try {
    const response = await fetchImpl(url, {
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404) throw new FeedError("not_found");
    if (!response.ok) throw new FeedError("unavailable");
    body = await readLimited(response);
  } catch (error) {
    if (error instanceof FeedError) throw error;
    throw new FeedError("unavailable", { cause: error });
  }

  try {
    return JSON.parse(body);
  } catch (error) {
    throw new FeedError("invalid_response", { cause: error });
  }
}
