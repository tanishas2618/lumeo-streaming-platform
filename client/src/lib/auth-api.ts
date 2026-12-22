import { apiFetch } from "./api";
import type { User } from "./types";

type UserResponse = { user: User };

export const authApi = {
  login: (body: { email: string; password: string }) =>
    apiFetch<UserResponse>("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
  register: (body: { name: string; email: string; password: string }) =>
    apiFetch<UserResponse>("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),
  me: () => apiFetch<UserResponse>("/api/auth/me"),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    apiFetch<null>("/api/auth/change-password", { method: "POST", body: JSON.stringify(body) }),
  logout: () => apiFetch<null>("/api/auth/logout", { method: "POST" }),
};
