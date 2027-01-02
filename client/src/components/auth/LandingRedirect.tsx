"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "./AuthProvider";

/** Signed-in visitors skip the marketing page. */
export function LandingRedirect() {
  const { status, subscribed } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === "authed") router.replace(subscribed ? "/browse" : "/billing");
  }, [status, subscribed, router]);
  return null;
}
