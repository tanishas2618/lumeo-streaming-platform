"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { useAuth } from "@/components/auth/AuthProvider";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api";
import { nextPath } from "@/lib/redirect";
import { profilesApi } from "@/lib/profiles-api";
import type { Profile } from "@/lib/types";

const MAX_PROFILES = 5;

export default function ProfilesPage() {
  return (
    <RequireAuth requireProfile={false}>
      <ProfilePicker />
    </RequireAuth>
  );
}

function ProfilePicker() {
  const router = useRouter();
  const { profiles, selectProfile, reloadProfiles, logout } = useAuth();

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [isKids, setIsKids] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [pendingProfile, setPendingProfile] = useState<Profile | null>(null);
  const [pin, setPin] = useState("");
  const [selecting, setSelecting] = useState(false);

  useEffect(() => {
    if (!adding) return;
    document.getElementById("new-profile-name")?.focus();
  }, [adding]);

  async function choose(profile: Profile) {
    setError("");
    setSaving(true);

    try {
      await selectProfile(profile.id);
      router.push(nextPath() ?? "/browse");
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setPendingProfile(profile);
        setPin("");
      } else {
        setError(err instanceof ApiError ? err.message : "Could not open this profile.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmProfile(e: React.FormEvent) {
    e.preventDefault();

    if (!/^\d{4,6}$/.test(pin)) {
      setError("Enter a valid 4 to 6 digit Parent PIN.");
      return;
    }

    if (!pendingProfile) return;

    setSelecting(true);
    setError("");

    try {
      await selectProfile(pendingProfile.id, pin);
      router.push(nextPath() ?? "/browse");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify the Parent PIN.");
    } finally {
      setSelecting(false);
    }
  }

  async function addProfile(e: React.FormEvent) {
    e.preventDefault();

    if (!name.trim()) {
      setError("Enter a name");
      return;
    }

    setSaving(true);
    setError("");

    try {
      await profilesApi.create({ name: name.trim(), isKids });
      await reloadProfiles();
      setAdding(false);
      setName("");
      setIsKids(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? (err.details?.name ?? err.message)
          : "Could not add the profile.",
      );
    } finally {
      setSaving(false);
    }
  }

  function cancelPin() {
    setPendingProfile(null);
    setPin("");
    setError("");
  }

  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-8">
      <Logo />

      <div className="my-auto w-full text-center">
        {pendingProfile ? (
          <form
            onSubmit={confirmProfile}
            className="mx-auto mt-10 w-full max-w-sm space-y-4 rounded-card border border-line bg-surface p-6 text-left"
          >
            <h1 className="text-center font-display text-2xl font-semibold">
              Parent PIN
            </h1>

            <p className="text-center text-sm text-ink-muted">
              Enter the Parent PIN to open {pendingProfile.name}&apos;s profile.
            </p>

            <div>
              <label htmlFor="parent-pin" className="mb-1.5 block text-sm font-medium text-ink-muted">
                4 to 6 digit PIN
              </label>

              <input
                id="parent-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                  setError("");
                }}
                maxLength={6}
                className="h-11 w-full rounded-control border border-line bg-canvas px-3 focus:border-accent focus:outline-none"
                autoFocus
              />
            </div>

            {error && <p role="alert" className="text-sm text-danger">{error}</p>}

            <div className="flex gap-3">
              <Button type="submit" loading={selecting}>Continue</Button>
              <Button type="button" variant="ghost" onClick={cancelPin}>Cancel</Button>
            </div>
          </form>
        ) : (
          <>
            <h1 className="font-display text-3xl font-semibold">Who is watching?</h1>

            <ul className="mt-10 flex flex-wrap justify-center gap-6">
              {profiles.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => choose(p)}
                    className="group flex w-28 flex-col items-center gap-3 sm:w-32"
                  >
                    <span
                      className="flex size-24 items-center justify-center rounded-card font-display text-4xl font-semibold text-canvas transition group-hover:scale-105 group-hover:ring-2 group-hover:ring-ink sm:size-28"
                      style={{ background: `hsl(${p.avatarHue} 70% 60%)` }}
                      aria-hidden="true"
                    >
                      {p.name.charAt(0).toUpperCase()}
                    </span>

                    <span className="max-w-full truncate text-ink-muted transition-colors group-hover:text-ink">
                      {p.name}
                    </span>

                    {p.isKids && (
                      <span className="-mt-2 text-xs uppercase tracking-wider text-accent">
                        Kids
                      </span>
                    )}
                  </button>
                </li>
              ))}

              {profiles.length < MAX_PROFILES && !adding && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setAdding(true);
                    }}
                    className="group flex w-28 flex-col items-center gap-3 sm:w-32"
                  >
                    <span
                      className="flex size-24 items-center justify-center rounded-card border border-dashed border-ink-faint text-4xl text-ink-faint transition group-hover:border-ink group-hover:text-ink sm:size-28"
                      aria-hidden="true"
                    >
                      +
                    </span>

                    <span className="text-ink-muted transition-colors group-hover:text-ink">
                      Add profile
                    </span>
                  </button>
                </li>
              )}
            </ul>

            {error && <p role="alert" className="mt-5 text-sm text-danger">{error}</p>}

            {adding && (
              <form
                onSubmit={addProfile}
                className="mx-auto mt-10 w-full max-w-sm space-y-4 rounded-card border border-line bg-surface p-6 text-left"
              >
                <div>
                  <label htmlFor="new-profile-name" className="mb-1.5 block text-sm font-medium text-ink-muted">
                    Profile name
                  </label>

                  <input
                    id="new-profile-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={30}
                    className="h-11 w-full rounded-control border border-line bg-canvas px-3 focus:border-accent focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-3 text-sm text-ink-muted">
                  <input
                    type="checkbox"
                    checked={isKids}
                    onChange={(e) => setIsKids(e.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  Kids profile (only age-appropriate titles)
                </label>

                {error && <p role="alert" className="text-sm text-danger">{error}</p>}

                <div className="flex gap-3">
                  <Button type="submit" loading={saving}>Save</Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setAdding(false);
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </>
        )}

        <div className="mt-12">
          <Button
            variant="ghost"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
          >
            Sign out
          </Button>
        </div>
      </div>
    </main>
  );
}
