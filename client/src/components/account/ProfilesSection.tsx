"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { profilesApi } from "@/lib/profiles-api";
import type { Profile } from "@/lib/types";

export function ProfilesSection() {
  const { profiles, activeProfile, reloadProfiles } = useAuth();
  const { push } = useToast();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [toDelete, setToDelete] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [parentPin, setParentPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [savingPin, setSavingPin] = useState(false);

  async function saveName(p: Profile) {
    if (!name.trim()) return setError("Enter a name");
    setBusy(true);
    setError("");

    try {
      await profilesApi.update(p.id, { name: name.trim() });
      await reloadProfiles();
      setEditingId(null);
      push("Profile renamed.");
    } catch (err) {
      setError(err instanceof ApiError ? (err.details?.name ?? err.message) : "Could not rename the profile.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setBusy(true);

    try {
      await profilesApi.remove(toDelete.id);
      await reloadProfiles();
      push(`Deleted ${toDelete.name}.`);
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not delete the profile.", "error");
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  }

  async function saveParentPin(e: React.FormEvent) {
    e.preventDefault();
    setPinError("");

    if (!currentPassword) {
      setPinError("Enter your current account password.");
      return;
    }

    if (!/^\d{4,6}$/.test(parentPin)) {
      setPinError("Parent PIN must contain 4 to 6 digits.");
      return;
    }

    if (parentPin !== confirmPin) {
      setPinError("The Parent PINs do not match.");
      return;
    }

    setSavingPin(true);

    try {
      await profilesApi.setParentPin(currentPassword, parentPin);
      setCurrentPassword("");
      setParentPin("");
      setConfirmPin("");
      push("Parent PIN configured successfully.");
    } catch (err) {
      setPinError(err instanceof ApiError ? err.message : "Could not configure the Parent PIN.");
    } finally {
      setSavingPin(false);
    }
  }

  return (
    <>
      <section aria-labelledby="profiles-h" className="rounded-card border border-line bg-surface p-6">
        <h2 id="profiles-h" className="font-display text-xl font-semibold">Profiles</h2>
        <p className="mt-1 text-sm text-ink-muted">Rename or remove profiles. Add new ones from the profile screen.</p>

        <ul className="mt-4 divide-y divide-line">
          {profiles.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-control font-semibold text-canvas"
                style={{ background: `hsl(${p.avatarHue} 70% 60%)` }}
                aria-hidden="true"
              >
                {p.name.charAt(0).toUpperCase()}
              </span>

              {editingId === p.id ? (
                <form
                  className="flex flex-1 flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveName(p);
                  }}
                >
                  <label htmlFor={`rename-${p.id}`} className="sr-only">Profile name</label>
                  <input
                    id={`rename-${p.id}`}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={30}
                    autoFocus
                    className="h-9 min-w-0 flex-1 rounded-control border border-line bg-canvas px-3 focus:border-accent focus:outline-none"
                  />
                  <Button type="submit" size="sm" loading={busy}>Save</Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingId(null);
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                  {error && <p role="alert" className="w-full text-sm text-danger">{error}</p>}
                </form>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {p.name}
                      {p.isKids && <span className="ml-2 text-xs uppercase tracking-wider text-accent">Kids</span>}
                    </p>
                    {p.id === activeProfile?.id && (
                      <p className="text-xs text-ink-faint">Currently watching</p>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEditingId(p.id);
                      setName(p.name);
                      setError("");
                    }}
                  >
                    Rename
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={profiles.length <= 1}
                    title={profiles.length <= 1 ? "You must keep at least one profile" : undefined}
                    onClick={() => setToDelete(p)}
                  >
                    Delete
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>

        <ConfirmDialog
          open={toDelete !== null}
          title={`Delete ${toDelete?.name ?? "profile"}?`}
          description="Its watchlist and viewing history will be removed. This cannot be undone."
          confirmLabel="Delete profile"
          danger
          loading={busy}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      </section>

      <section aria-labelledby="parent-pin-h" className="mt-6 rounded-card border border-line bg-surface p-6">
        <h2 id="parent-pin-h" className="font-display text-xl font-semibold">Parent PIN</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Protect adult profiles with a 4 to 6 digit PIN. Kids profiles do not require this PIN.
        </p>

        <form onSubmit={saveParentPin} className="mt-5 max-w-md space-y-4">
          <div>
            <label htmlFor="current-password" className="mb-1.5 block text-sm font-medium text-ink-muted">
              Current account password
            </label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-11 w-full rounded-control border border-line bg-canvas px-3 focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="new-parent-pin" className="mb-1.5 block text-sm font-medium text-ink-muted">
              New Parent PIN
            </label>
            <input
              id="new-parent-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={parentPin}
              onChange={(e) => setParentPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              className="h-11 w-full rounded-control border border-line bg-canvas px-3 focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="confirm-parent-pin" className="mb-1.5 block text-sm font-medium text-ink-muted">
              Confirm Parent PIN
            </label>
            <input
              id="confirm-parent-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              className="h-11 w-full rounded-control border border-line bg-canvas px-3 focus:border-accent focus:outline-none"
            />
          </div>

          {pinError && <p role="alert" className="text-sm text-danger">{pinError}</p>}

          <Button type="submit" loading={savingPin}>Save Parent PIN</Button>
        </form>
      </section>
    </>
  );
}
