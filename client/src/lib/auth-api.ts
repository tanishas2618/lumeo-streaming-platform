import { apiFetch } from "./api";
import type { User } from "./types";

type UserResponse = { user: User };
type MessageResponse = { message: string };

export const authApi = {
  login: (body: { email: string; password: string }) =>
    apiFetch<UserResponse>("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),

  register: (body: { name: string; email: string; password: string }) =>
    apiFetch<UserResponse>("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),

  me: () => apiFetch<UserResponse>("/api/auth/me"),

  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    apiFetch<null>("/api/auth/change-password", { method: "POST", body: JSON.stringify(body) }),

  forgotPassword: (email: string) =>
    apiFetch<MessageResponse>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, newPassword: string) =>
    apiFetch<MessageResponse>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    }),

  verifyEmail: (token: string) =>
    apiFetch<MessageResponse>("/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),

  resendVerification: (email: string) =>
    apiFetch<MessageResponse>("/api/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  logout: () => apiFetch<null>("/api/auth/logout", { method: "POST" }),
};
