import { apiFetch } from "./api";
import type { DeviceSession } from "./types";

export const sessionsApi = {
  list: () => apiFetch<{ sessions: DeviceSession[] }>("/api/sessions").then((r) => r.sessions),
  revoke: (id: string) => apiFetch<null>(`/api/sessions/${id}`, { method: "DELETE" }),
  revokeOthers: () => apiFetch<{ revoked: number }>("/api/sessions/revoke-others", { method: "POST" }),
  revokeAll: () => apiFetch<{ revoked: number }>("/api/sessions/revoke-all", { method: "POST" }),
};
