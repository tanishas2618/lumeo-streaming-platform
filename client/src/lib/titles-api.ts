import { ApiError, apiFetch } from "./api";
import type { Paged, Title, TitleDetail } from "./types";

type ListParams = { type?: "movie" | "series"; genre?: string; q?: string; page?: number; limit?: number };

const kidsCookie = () => typeof document !== "undefined" && document.cookie.includes("lumeo_kids=1");

function qs(params: ListParams & { kids?: "1" }, kids = kidsCookie()): string {
  if (kids) params = { ...params, kids: "1" };
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

// The catalogue is public data, so these calls work on the server and in the browser.
const fresh: RequestInit = { cache: "no-store" };

export const titlesApi = {
  list: (params: ListParams = {}, kids?: boolean) => apiFetch<Paged<Title>>(`/api/titles${qs(params, kids)}`, fresh),
  featured: (kids?: boolean) => apiFetch<{ title: Title | null }>(`/api/titles/featured${qs({}, kids)}`, fresh).then((r) => r.title),
  genres: () => apiFetch<{ genres: string[] }>(`/api/titles/genres${qs({})}`, fresh).then((r) => r.genres),
  detail: async (slug: string, kids?: boolean): Promise<TitleDetail | null> => {
    try {
      return await apiFetch<TitleDetail>(`/api/titles/${encodeURIComponent(slug)}${qs({}, kids)}`, fresh);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },
};
