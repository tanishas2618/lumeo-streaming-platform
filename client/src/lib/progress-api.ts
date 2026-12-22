import { API_URL, apiFetch } from "./api";
import type { ContinueItem, ProgressItem, ResumeInfo } from "./types";

export type Kind = "movie" | "episode";
type Content = { profileId: string; kind: Kind; contentId: string };

export const progressApi = {
  /** Saves the playback position. `clientTs` lets the server ignore a request that arrives late. */
  save: (input: Content & { positionSec: number; durationSec: number }, opts: { keepalive?: boolean } = {}) =>
    apiFetch<{ saved: boolean; completed: boolean }>("/api/progress", {
      method: "POST",
      body: JSON.stringify({ ...input, clientTs: Date.now() }),
      keepalive: opts.keepalive,
    }),
  get: (c: Content) => apiFetch<ResumeInfo>(`/api/progress?${new URLSearchParams(c)}`),
  forTitle: (profileId: string, slug: string) =>
    apiFetch<{ items: ProgressItem[] }>(`/api/progress/title/${encodeURIComponent(slug)}?profileId=${profileId}`).then((r) => r.items),
};

export const continueApi = {
  list: (profileId: string) => apiFetch<{ items: ContinueItem[] }>(`/api/continue-watching?profileId=${profileId}`).then((r) => r.items),
  remove: (profileId: string, titleId: string) => apiFetch<{ removed: number }>(`/api/continue-watching/${titleId}?profileId=${profileId}`, { method: "DELETE" }),
};

/** The video element loads this URL directly; the browser sends the sign-in cookie and Range headers. */
export function streamUrl(kind: Kind, contentId: string): string {
  return `${API_URL}/api/stream/${kind === "movie" ? "movies" : "episodes"}/${encodeURIComponent(contentId)}`;
}
