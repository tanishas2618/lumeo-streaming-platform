"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { sessionsApi } from "@/lib/sessions-api";
import { timeAgo } from "@/lib/format";
import type { DeviceSession } from "@/lib/types";

type Pending = "others" | "all" | null;

export function SessionsSection() {
  const router = useRouter();
  const { logout } = useAuth();
  const { push } = useToast();
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setSessions(await sessionsApi.list());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your devices.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    sessionsApi
      .list()
      .then((list) => !cancelled && setSessions(list))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Could not load your devices."));
    return () => {
      cancelled = true;
    };
  }, []);

  async function endOne(s: DeviceSession) {
    try {
      await sessionsApi.revoke(s.id);
      push(`Signed out ${s.device}.`);
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not sign out that device.", "error");
    }
  }

  async function confirm() {
    setBusy(true);
    try {
      if (pending === "others") {
        const { revoked } = await sessionsApi.revokeOthers();
        push(revoked === 0 ? "No other devices were signed in." : `Signed out ${revoked} other ${revoked === 1 ? "device" : "devices"}.`);
        await load();
      } else if (pending === "all") {
        await sessionsApi.revokeAll();
        await logout();
        router.replace("/login");
      }
    } catch (err) {
      push(err instanceof Error ? err.message : "Something went wrong.", "error");
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  const others = sessions?.filter((s) => !s.current).length ?? 0;

  return (
    <section aria-labelledby="devices-h" className="rounded-card border border-line bg-surface p-6">
      <h2 id="devices-h" className="font-display text-xl font-semibold">Devices</h2>
      <p className="mt-1 text-sm text-ink-muted">Where your account is signed in. We email you when a new device signs in.</p>

      {error ? (
        <div role="alert" className="mt-4 text-sm text-danger">
          {error} <button type="button" className="underline" onClick={() => void load()}>Try again</button>
        </div>
      ) : sessions === null ? (
        <div className="mt-4 space-y-3" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {s.device}
                  {s.current && <span className="ml-2 rounded-sm bg-accent px-1.5 py-0.5 text-xs font-medium text-accent-ink">This device</span>}
                </p>
                <p className="text-sm text-ink-muted">
                  Active {timeAgo(s.lastUsedAt)}
                  {" · Expires "}
                  {new Date(s.expiresAt).toLocaleString()}
                  {s.ip && ` · ${s.ip}`}
                </p>
              </div>
              {!s.current && <Button size="sm" variant="secondary" onClick={() => void endOne(s)}>Sign out</Button>}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="secondary" disabled={others === 0} onClick={() => setPending("others")}>Sign out other devices</Button>
        <Button variant="danger" onClick={() => setPending("all")}>Sign out everywhere</Button>
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={pending === "all" ? "Sign out everywhere?" : "Sign out other devices?"}
        description={pending === "all" ? "Every device, including this one, will be signed out." : "Every device except this one will be signed out."}
        confirmLabel={pending === "all" ? "Sign out everywhere" : "Sign out others"}
        danger={pending === "all"}
        loading={busy}
        onConfirm={() => void confirm()}
        onCancel={() => setPending(null)}
      />
    </section>
  );
}
