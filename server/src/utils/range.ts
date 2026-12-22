export type RangeResult =
  | { kind: "none" } // no usable Range header: send the whole file
  | { kind: "range"; start: number; end: number } // inclusive byte offsets
  | { kind: "unsatisfiable" }; // answer 416

/**
 * Parses a single HTTP byte range (RFC 9110). Forms: "bytes=0-99", "bytes=500-", "bytes=-100".
 * Anything malformed or multi-range is ignored, which the RFC allows (the whole file is sent).
 */
export function parseRange(header: string | undefined, size: number): RangeResult {
  if (!header) return { kind: "none" };
  const m = /^bytes=(.+)$/i.exec(header.trim());
  if (!m) return { kind: "none" };
  const spec = m[1].trim();
  if (spec.includes(",")) return { kind: "none" };
  const parts = /^(\d*)-(\d*)$/.exec(spec);
  if (!parts) return { kind: "none" };
  const [, from, to] = parts;
  if (from === "" && to === "") return { kind: "none" };

  if (from === "") {
    // suffix: the last N bytes
    const n = Number(to);
    if (n === 0 || size === 0) return { kind: "unsatisfiable" };
    return { kind: "range", start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(from);
  if (start >= size) return { kind: "unsatisfiable" };
  const end = to === "" ? size - 1 : Number(to);
  if (end < start) return { kind: "none" };
  return { kind: "range", start, end: Math.min(end, size - 1) };
}
