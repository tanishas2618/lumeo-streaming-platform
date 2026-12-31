"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { VideoPlayer } from "@/components/player/VideoPlayer";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { authApi } from "@/lib/auth-api";
import { playbackApi, progressApi, streamUrl, type Kind, type PlaybackLease } from "@/lib/progress-api";
import { titlesApi } from "@/lib/titles-api";

type Ready = { status: "ready"; kind: Kind; contentId: string; title: string; subtitle?: string; startAt: number; introStart?: number; introEnd?: number; nextId?: string };
type State =
  | { status: "loading" }
  | { status: "error"; message: string; subscriptionRequired?: boolean }
  | Ready;

export function WatchClient() {
  const { slug } = useParams<{ slug: string }>();
  const episodeId = useSearchParams().get("ep");
  const router = useRouter();
  const { activeProfile } = useAuth();
  const profileId = activeProfile?.id;
  const [state, setState] = useState<State>({ status: "loading" });
  const [lease, setLease] = useState<PlaybackLease | null>(null);
  const leaseRef = useRef<PlaybackLease | null>(null);
  const heartbeatInFlight = useRef(false);

  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;
    const fail = (message: string) => !cancelled && setState({ status: "error", message });

    (async () => {
      try {
        const detail = await titlesApi.detail(slug);
        if (!detail) return fail("This title does not exist.");
        const { title, seasons } = detail;

        let kind: Kind = "movie";
        let contentId = title.slug;
        let subtitle: string | undefined;
        let hasVideo = Boolean(title.hasVideo);
        let extra: Pick<Ready, "introStart" | "introEnd" | "nextId"> = {};

        if (title.type === "series") {
          const all = (seasons ?? []).flatMap((s) => s.episodes.map((e) => ({ ...e, season: s.number })));
          const found = all.find((e) => e.id === episodeId);
          if (!found) {
            router.replace(`/title/${slug}`); // pick an episode first
            return;
          }
          kind = "episode";
          contentId = found.id;
          extra = { introStart: found.introStart, introEnd: found.introEnd, nextId: all.slice(all.indexOf(found) + 1).find((e) => e.hasVideo)?.id };
          subtitle = `Season ${found.season}, Episode ${found.number} · ${found.name}`;
          hasVideo = Boolean(found.hasVideo);
        }
        if (!hasVideo) return fail("This video is not available yet.");

        const resume = await progressApi.get({ profileId, kind, contentId });
        if (!cancelled) setState({ status: "ready", kind, contentId, title: title.title, subtitle, startAt: resume.resumeAt, ...extra });
      } catch (err) {
        fail(err instanceof Error ? err.message : "Could not load the video.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, episodeId, profileId, router]);

  const playbackStatus = state.status;
  const playbackKind = state.status === "ready" ? state.kind : null;
  const playbackContentId = state.status === "ready" ? state.contentId : null;

  useEffect(() => {
    if (!profileId || playbackStatus !== "ready" || !playbackKind || !playbackContentId) {
      return;
    }

    let cancelled = false;
    let currentLease: PlaybackLease | null = null;

    void playbackApi.start({
      profileId,
      kind: playbackKind,
      contentId: playbackContentId,
    }).then((created) => {
      if (cancelled) {
        void playbackApi.release(created).catch(() => undefined);
        return;
      }
      currentLease = created;
      leaseRef.current = created;
      setLease(created);
    }).catch((err) => {
      if (!cancelled) {
        setState({
          status: "error",
          message:
            err instanceof ApiError && err.status === 402
              ? "An active subscription is required to watch this title."
              : err instanceof Error
                ? err.message
                : "Could not start playback.",
          subscriptionRequired: err instanceof ApiError && err.status === 402,
        });
      }
    });

    return () => {
      cancelled = true;
      const activeLease = leaseRef.current ?? currentLease;
      leaseRef.current = null;
      if (activeLease) void playbackApi.release(activeLease).catch(() => undefined);
      setLease(null);
    };
  }, [profileId, playbackStatus, playbackKind, playbackContentId]);

  useEffect(() => {
    if (!lease) return;

    let cancelled = false;

    const timer = window.setInterval(async () => {
      if (cancelled || heartbeatInFlight.current) return;

      heartbeatInFlight.current = true;

      try {
        await playbackApi.heartbeat(lease);
      } catch (err) {
        if (cancelled) return;

        if (err instanceof ApiError) {
          if (err.status === 401) {
            router.replace("/login");
          } else if (err.status === 403 || err.status === 429) {
            setState({
              status: "error",
              message: err.message || "Playback is no longer allowed.",
            });
          } else if (err.status === 404) {
            console.warn("Playback lease expired; waiting for player recovery.");
          } else if (err.status === 0) {
            console.warn("Temporary network issue during playback heartbeat.");
          } else {
            console.warn("Playback heartbeat failed:", err);
          }
        } else {
          console.warn("Playback heartbeat failed:", err);
        }
      } finally {
        heartbeatInFlight.current = false;
      }
    }, 30_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [lease, router]);
  const goBack = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.push(`/title/${slug}`);
  }, [router, slug]);

  const ready = state.status === "ready" ? state : null;
  const recover = useCallback(async () => {
    try {
      await authApi.me();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.replace("/login");
      throw err;
    }

    if (!lease || !profileId || !ready) {
      throw new Error("Playback session is unavailable.");
    }

    try {
      await playbackApi.heartbeat(lease);
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 404) {
        throw err;
      }

      await playbackApi.release(lease).catch(() => undefined);

      const replacement = await playbackApi.start({
        profileId,
        kind: ready.kind,
        contentId: ready.contentId,
      });

      leaseRef.current = replacement;
      setLease(replacement);
    }
  }, [router, lease, profileId, ready]);

  const { push } = useToast();
  const lastSaveErrorAt = useRef(0);

  const save = useCallback(
    ({ position, duration }: { position: number; duration: number }): Promise<void> => {
      if (!profileId || !ready) return Promise.resolve();

      return progressApi
        .save(
          { profileId, kind: ready.kind, contentId: ready.contentId, positionSec: position, durationSec: duration },
          { keepalive: true },
        )
        .then(() => undefined)
        .catch((err) => {
          console.warn("Could not save progress:", err);

          const now = Date.now();
          if (now - lastSaveErrorAt.current >= 30_000) {
            lastSaveErrorAt.current = now;
            push("Playback progress could not be saved. It will be retried.", "error");
          }

          throw err;
        });
    },
    [profileId, ready, push],
  );

  if (state.status === "error") {
    return (
      <main className="flex h-screen flex-col items-center justify-center gap-4 px-6 text-center text-white">
        <h1 className="font-display text-2xl font-semibold">
          {state.subscriptionRequired ? "Subscription required" : "Cannot play this"}
        </h1>
        <p className="max-w-sm text-white/70">{state.message}</p>
        {state.subscriptionRequired && (
          <Button onClick={() => router.push("/billing")}>View Plans</Button>
        )}
        <Button variant="secondary" onClick={goBack}>Go back</Button>
      </main>
    );
  }
  if (!ready || !lease) {
    return (
      <div className="flex h-screen items-center justify-center" role="status" aria-label="Loading video">
        <span className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-accent" />
      </div>
    );
  }
  return (
    <VideoPlayer
      key={ready.contentId}
      src={`${streamUrl(ready.kind, ready.contentId)}?profile=${profileId}&lease=${lease.leaseId}&token=${lease.token}`}
      introStart={ready.introStart}
      introEnd={ready.introEnd}
      onNext={ready.nextId ? () => router.replace(`/watch/${slug}?ep=${ready.nextId}`) : undefined}
      title={ready.title}
      subtitle={ready.subtitle}
      startAt={ready.startAt}
      onSave={save}
      onBack={goBack}
      onRecover={recover}
    />
  );
}
