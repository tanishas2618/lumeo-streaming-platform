"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth/AuthProvider";

/** Tells server-rendered pages whether the chosen profile is a Kids profile. */
export function KidsMode() {
  const { activeProfile } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!activeProfile) return;
    const next = activeProfile.isKids ? "1" : "0";
    if (document.cookie.includes(`lumeo_kids=${next}`)) return;
    document.cookie = `lumeo_kids=${next}; path=/; SameSite=Lax`;
    router.refresh();
  }, [activeProfile, router]);
  return null;
}
