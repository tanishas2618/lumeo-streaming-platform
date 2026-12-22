"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError } from "@/lib/api";
import { authApi } from "@/lib/auth-api";
import { profilesApi } from "@/lib/profiles-api";
import { clearProfileId, setProfileId, useProfileId } from "@/lib/profile-store";
import type { Profile, User } from "@/lib/types";

type Status = "loading" | "authed" | "anon";

type AuthContextValue = {
  status: Status;
  user: User | null;
  profiles: Profile[];
  activeProfile: Profile | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  selectProfile: (id: string, pin?: string) => Promise<void>;
  reloadProfiles: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const profileId = useProfileId();

  const startSession = useCallback(async (u: User) => {
    const list = await profilesApi.list();
    setUser(u);
    setProfiles(list.profiles);

    if (list.activeProfileId) {
      setProfileId(list.activeProfileId);
    } else {
      clearProfileId();
    }

    setStatus("authed");
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { user: u } = await authApi.me();
        if (!cancelled) await startSession(u);
      } catch (err) {
        if (!cancelled) {
          setStatus("anon");
          if (!(err instanceof ApiError && err.status === 401)) {
            console.warn("Could not restore session:", err);
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [startSession]);

  const login = useCallback(async (email: string, password: string) => {
    const { user: u } = await authApi.login({ email, password });
    await startSession(u);
  }, [startSession]);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const { user: u } = await authApi.register({ name, email, password });
    await startSession(u);
  }, [startSession]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // The cookie may already be invalid; sign out locally either way.
    }

    clearProfileId();
    setUser(null);
    setProfiles([]);
    setStatus("anon");
  }, []);

  const reloadProfiles = useCallback(async () => {
    const list = await profilesApi.list();
    setProfiles(list.profiles);

    if (list.activeProfileId) {
      setProfileId(list.activeProfileId);
    } else {
      clearProfileId();
    }
  }, []);

  const selectProfile = useCallback(async (id: string, pin?: string) => {
    const result = await profilesApi.select(id, pin);
    setProfileId(result.activeProfileId);
    setProfiles((current) =>
      current.map((profile) =>
        profile.id === result.profile.id ? result.profile : profile,
      ),
    );
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      profiles,
      activeProfile: profiles.find((p) => p.id === profileId) ?? null,
      login,
      register,
      logout,
      selectProfile,
      reloadProfiles,
    }),
    [status, user, profiles, profileId, login, register, logout, selectProfile, reloadProfiles],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
