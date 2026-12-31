import { API_URL, apiFetch } from "./api";

export type Row = { id: string } & Record<string, unknown>;
export type AdminPage = { items: Row[]; page: number; total: number; totalPages: number };

export const adminApi = {
  list: (kind: string, params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
    return apiFetch<AdminPage>(`/api/admin/${kind}?${qs}`);
  },
  stats: () => apiFetch<Stats>("/api/admin/stats"),
  bulkTitles: (ids: string[], action: "publish" | "unpublish" | "delete") => apiFetch<{ affected: number }>("/api/admin/titles/bulk", { method: "POST", body: JSON.stringify({ ids, action }) }),
  createTitle: (body: Record<string, unknown>) => apiFetch("/api/admin/titles", { method: "POST", body: JSON.stringify(body) }),
  setRole: (id: string, role: "user" | "admin") => apiFetch(`/api/admin/users/${id}/role`, { method: "PATCH", body: JSON.stringify({ role }) }),
  exportUrl: (kind: string) => `${API_URL}/api/admin/export/${kind}`,
};

export type Episode = { id: string; number: number; name: string; summary?: string; runtime?: number; introStart?: number; introEnd?: number; hasVideo: boolean };
export type SeasonRow = { id: string; number: number; episodes: Episode[] };
const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

/** Multipart upload with progress. Uses XMLHttpRequest because fetch cannot report upload progress. */
export function upload(path: string, file: File, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}${path}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status < 300) return resolve();
      try {
        reject(new Error(JSON.parse(xhr.responseText).message ?? "Upload failed"));
      } catch {
        reject(new Error("Upload failed"));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    const fd = new FormData();
    fd.append("file", file);
    xhr.send(fd);
  });
}

export const contentApi = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  title: (id: string) => apiFetch<{ title: Row & Record<string, any> }>(`/api/admin/titles/${id}`).then((r) => r.title),
  update: (id: string, body: Record<string, unknown>) => apiFetch(`/api/admin/titles/${id}`, json("PATCH", body)),
  seasons: (id: string) => apiFetch<{ seasons: SeasonRow[] }>(`/api/admin/titles/${id}/seasons`).then((r) => r.seasons),
  addSeason: (id: string, number: number) => apiFetch(`/api/admin/titles/${id}/seasons`, json("POST", { number })),
  deleteSeason: (id: string) => apiFetch(`/api/admin/seasons/${id}`, json("DELETE")),
  addEpisode: (seasonId: string, body: Record<string, unknown>) => apiFetch(`/api/admin/seasons/${seasonId}/episodes`, json("POST", body)),
  updateEpisode: (id: string, body: Record<string, unknown>) => apiFetch(`/api/admin/episodes/${id}`, json("PATCH", body)),
  deleteEpisode: (id: string) => apiFetch(`/api/admin/episodes/${id}`, json("DELETE")),
};

export type Stats = {
  totals: { users: number; titles: number; movies: number; series: number; publishedTitles: number; unpublishedTitles: number; activeSubscriptions: number; revenuePaise: number; revenueLast30Paise: number; paidPayments: number; failedPayments: number };
  viewsByDay: { day: string; count: number }[];
  revenueByDay: { day: string; paise: number }[];
  popular: { title: string; viewers: number }[];
  plans: { plan: string; count: number }[];
  logins: { day: string; success: boolean; count: number }[];
};
