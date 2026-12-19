const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  bull: "•",
  middot: "·",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  trade: "™",
  reg: "®",
  copy: "©",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, body: string) => {
    if (body[0] !== "#") return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
    const hex = body[1]?.toLowerCase() === "x";
    const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code)
      : "";
  });
}

/** Tidies whitespace and removes NUL, which PostgreSQL text cannot store. */
export function cleanText(value: string): string {
  return value
    .replaceAll("\u0000", "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Reduces posting HTML to readable plain text. The result is only ever rendered
 * as text, so markup from a third party never reaches the page.
 */
export function htmlToText(html: string): string {
  return cleanText(
    decodeEntities(
      html
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
        .replace(/<li\b[^>]*>\s*/gi, "\n• ")
        .replace(/<br\b[^>]*>/gi, "\n")
        .replace(/<\/?(p|div|h[1-6]|ul|ol|tr|table|section)\b[^>]*>/gi, "\n")
        .replace(/<\/?[a-z][^>]*>/gi, ""),
    ),
  )
    .replace(/• ?\n+(?!• )/g, "• ")
    .replace(/\n\n(?=• )/g, "\n");
}
