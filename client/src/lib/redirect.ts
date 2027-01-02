/** A same-site page to return to after sign-in or profile choice, or null. */
export function nextPath(): string | null {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && /^\/(?![\/\\])/.test(next) && !/^\/(login|register)\b/.test(next) ? next : null;
}

export const withNext = (to: string, next: string | null) => (next ? `${to}?next=${encodeURIComponent(next)}` : to);
