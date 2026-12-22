"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { VideoPlayer } from "@/components/player/VideoPlayer";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api";
import { authApi } from "@/lib/auth-api";
import { progressApi, streamUrl, type Kind } from "@/lib/progress-api";
import { titlesApi } from "@/lib/titles-api";

type Ready = { status: "ready"; kind: Kind; contentId: string; title: string; subtitle?: string; startAt: number; introStart?: number; introEnd?: number; nextId?: string };
type State = { status: "loading" } | { status: "error"; message: string } | Ready;

export function WatchClient() {
  const { slug } = useParams<{ slug: string }>();
  const episodeId = useSearchParams().get("ep");
  const router = useRouter();
  const { activeProfile } = useAuth();
  const profileId = activeProfile?.id;
  const [state, setState] = useState<State>({ status: "loading" });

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

  const goBack = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.push(`/title/${slug}`);
  }, [router, slug]);

  const recover = useCallback(async () => {
    try {
      await authApi.me(); // refreshes the session when the access token has expired
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.replace("/login");
      throw err;
    }
  }, [router]);

  const ready = state.status === "ready" ? state : null;
  const save = useCallback(
    ({ position, duration }: { position: number; duration: number }) => {
      if (!profileId || !ready) return;
      progressApi
        .save({ profileId, kind: ready.kind, contentId: ready.contentId, positionSec: position, durationSec: duration }, { keepalive: true })
        .catch((err) => console.warn("Could not save progress:", err));
    },
    [profileId, ready],
  );

  if (state.status === "error") {
    return (
      <main className="flex h-screen flex-col items-center justify-center gap-4 px-6 text-center text-white">
        <h1 className="font-display text-2xl font-semibold">Cannot play this</h1>
        <p className="max-w-sm text-white/70">{state.message}</p>
        <Button onClick={goBack}>Go back</Button>
      </main>
    );
  }
  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center" role="status" aria-label="Loading video">
        <span className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-accent" />
      </div>
    );
  }
  return (
    <VideoPlayer
      key={ready.contentId}
      src={`${streamUrl(ready.kind, ready.contentId)}?profile=${profileId}`}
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
