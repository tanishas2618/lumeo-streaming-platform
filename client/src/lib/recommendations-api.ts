import { apiFetch } from "./api";
import type { Paged, Title } from "./types";

export type FeedbackType = "more_like_this" | "not_interested" | "already_watched";

export const recommendationsApi = {
  list: (profileId: string, page = 1, limit = 20) =>
    apiFetch<Paged<Title> & { aiRanked: boolean }>(`/api/recommendations?profileId=${profileId}&page=${page}&limit=${limit}`),

  similar: (profileId: string, titleId: string, limit = 12) =>
    apiFetch<{ items: Title[]; total: number }>(
      `/api/recommendations/similar/${titleId}?profileId=${profileId}&limit=${limit}`,
    ),

  feedback: (profileId: string, titleId: string, type: FeedbackType) =>
    apiFetch<{ saved: boolean }>("/api/recommendations/feedback", {
      method: "POST",
      body: JSON.stringify({ profileId, titleId, type }),
    }),
};
