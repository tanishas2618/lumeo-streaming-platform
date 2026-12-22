import { apiFetch } from "./api";
import type { Profile } from "./types";

type ProfileList = {
  profiles: Profile[];
  activeProfileId: string | null;
};

export const profilesApi = {
  list: () => apiFetch<ProfileList>("/api/profiles"),

  create: (body: { name: string; isKids: boolean }) =>
    apiFetch<{ profile: Profile }>("/api/profiles", {
      method: "POST",
      body: JSON.stringify(body),
    }).then((r) => r.profile),

  update: (id: string, body: { name?: string; isKids?: boolean }) =>
    apiFetch<{ profile: Profile }>(`/api/profiles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }).then((r) => r.profile),

  remove: (id: string) =>
    apiFetch<null>(`/api/profiles/${id}`, { method: "DELETE" }),

  select: (id: string, pin?: string) =>
    apiFetch<{ profile: Profile; activeProfileId: string }>(
      `/api/profiles/${id}/select`,
      {
        method: "POST",
        body: JSON.stringify(pin ? { pin } : {}),
      },
    ),

  setParentPin: (currentPassword: string, pin: string) =>
    apiFetch<{ configured: boolean }>("/api/profiles/parent-pin", {
      method: "PUT",
      body: JSON.stringify({ currentPassword, pin }),
    }),
};
