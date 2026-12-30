import { apiFetch } from "./api";
import type { Title } from "./types";

export const watchlistApi = {
  list: (profileId: string) =>
    apiFetch<{ items: Title[] }>(
      `/api/watchlist?profileId=${encodeURIComponent(profileId)}`
    ).then((r) => r.items),

  add: (profileId: string, titleId: string) =>
    apiFetch<{ added: boolean }>("/api/watchlist", {
      method: "POST",
      body: JSON.stringify({ profileId, titleId }),
    }),

  remove: (profileId: string, titleId: string) =>
    apiFetch<{ removed: boolean }>(
      `/api/watchlist/${encodeURIComponent(titleId)}?profileId=${encodeURIComponent(profileId)}`,
      { method: "DELETE" }
    ),
};
