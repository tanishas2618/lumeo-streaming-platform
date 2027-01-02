"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { nextPath, withNext } from "@/lib/redirect";
import { useAuth } from "./AuthProvider";

/** Sends signed-in users on from sign-in and sign-up. Reset and verification links stay usable. */
export function RedirectIfAuthed({ children }: { children: React.ReactNode }) {
  const { status, subscribed } = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (status !== "authed" || (path !== "/login" && path !== "/register")) return;
    router.replace(subscribed ? withNext("/profiles", nextPath()) : "/billing");
  }, [status, subscribed, path, router]);
  return <>{children}</>;
}
