"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "./AuthProvider";

/**
 * Keeps signed-out visitors (and visitors without a chosen profile) out of the app.
 * The children are still rendered on the server so the page is fast, but they stay
 * hidden until the session is confirmed. This is a UX guard: the API enforces access.
 */
export function RequireAuth({ children, requireProfile = true }: { children: React.ReactNode; requireProfile?: boolean }) {
  const { status, activeProfile } = useAuth();
  const router = useRouter();

  const needsLogin = status === "anon";
  const needsProfile = status === "authed" && requireProfile && !activeProfile;

  useEffect(() => {
    if (needsLogin) router.replace("/login");
    else if (needsProfile) router.replace("/profiles");
  }, [needsLogin, needsProfile, router]);

  const ready = status === "authed" && !needsProfile;

  return (
    <>
      {!ready && (
        <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading">
          <span className="size-8 animate-spin rounded-full border-2 border-ink-faint border-t-accent" />
        </div>
      )}
      <div hidden={!ready}>{children}</div>
    </>
  );
}
