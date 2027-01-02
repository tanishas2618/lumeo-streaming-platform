"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "./AuthProvider";
import { Button } from "@/components/ui/Button";
import { withNext } from "@/lib/redirect";

/**
 * Keeps signed-out visitors (and visitors without a chosen profile) out of the app.
 * The children are still rendered on the server so the page is fast, but they stay
 * hidden until the session is confirmed. This is a UX guard: the API enforces access.
 */
export function RequireAuth({ children, requireProfile = true, requireSubscription = true }: { children: React.ReactNode; requireProfile?: boolean; requireSubscription?: boolean }) {
  const { status, activeProfile, subscribed, signedOut } = useAuth();
  const router = useRouter();
  const path = usePathname();
  // Account management stays reachable without a plan; payment pages opt out of the plan check themselves.
  const open = path.startsWith("/account");

  const needsLogin = status === "anon";
  const needsPlan = status === "authed" && requireSubscription && !subscribed && !open;
  const needsProfile = status === "authed" && !needsPlan && !open && requireProfile && !activeProfile;

  useEffect(() => {
    const here = window.location.pathname + window.location.search;
    if (needsLogin) router.replace(signedOut ? "/login" : withNext("/login", here));
    else if (needsPlan) router.replace("/billing");
    else if (needsProfile) router.replace(withNext("/profiles", path === "/browse" ? null : here));
  }, [needsLogin, needsPlan, needsProfile, signedOut, path, router]);

  const ready = status === "authed" && !needsPlan && !needsProfile;

  if (status === "error") {
    return (
      <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p>We cannot reach Lumeo right now.</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }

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
