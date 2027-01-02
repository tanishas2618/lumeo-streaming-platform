export const API_URL =
  process.env.NODE_ENV === "production"
    ? ""
    : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000");

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: Record<string, string>,
  ) {
    super(message);
  }
}

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    const baseUrl =
      typeof window === "undefined"
        ? (process.env.BACKEND_URL ?? API_URL)
        : API_URL;

    return await fetch(`${baseUrl}${path}`, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError("Cannot reach the server. Please check your connection and try again.", 0);
  }
}

// These calls never trigger a refresh: they are how a session is created or renewed.
const NO_REFRESH = new Set(["/api/auth/login", "/api/auth/register", "/api/auth/refresh"]);

// Only one refresh may run at a time. Refresh tokens rotate, so two parallel
// refreshes would look like token theft to the server and end the session.
let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= send("/api/auth/refresh", { method: "POST" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// Lets the app react when a session or plan ends while a page is open.
function announce(name: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(name));
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);

  // Expired access token: refresh once, then retry the original request.
  if (res.status === 401 && !NO_REFRESH.has(path)) {
    if (await refreshSession()) res = await send(path, init);
    else announce("lumeo:session-expired");
  }
  if (res.status === 402) announce("lumeo:plan-required");

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.message ?? "Something went wrong.", res.status, data?.details);
  return data as T;
}
