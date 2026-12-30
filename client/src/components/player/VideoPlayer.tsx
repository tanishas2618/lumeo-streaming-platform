"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { BackIcon, ExitFullscreenIcon, Forward10Icon, FullscreenIcon, MuteIcon, PauseIcon, PlayIcon, Rewind10Icon, VolumeIcon } from "./icons";

type VideoPlayerProps = {
  introStart?: number;
  introEnd?: number;
  onNext?: () => void;
  src: string;
  title: string;
  subtitle?: string;
  /** Second to start from (0 = beginning). */
  startAt: number;
  /** Called every ~10s while playing, and on pause, seek, end and when the page is hidden. */
  onSave: (state: { position: number; duration: number }) => void | Promise<void>;
  onBack: () => void;
  /** Renews the sign-in session. Called when the stream request fails, e.g. after the session expired. */
  onRecover: () => Promise<void>;
};

const SAVE_EVERY_MS = 10_000;
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const MAX_AUTO_RETRIES = 2;

export function VideoPlayer({ src, title, subtitle, startAt, onSave, onBack, onRecover, introStart, introEnd, onNext }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const [countdown, setCountdown] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [waiting, setWaiting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [resumeNote, setResumeNote] = useState(startAt > 0);
  const [attempt, setAttempt] = useState(0);

  // Values that must survive re-renders and be readable from event handlers and cleanups.
  const seekOnLoad = useRef(startAt);
  const lastTime = useRef(startAt);
  const lastDuration = useRef(0);
  const lastSavedPos = useRef(-1);
  const lastSaveAt = useRef(0);
  const saveInFlight = useRef(false);
  const autoRetries = useRef(0);
  const recovering = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  });

  // ---- saving progress ----
  const save = useCallback(() => {
    if (lastDuration.current <= 0 || saveInFlight.current) return;
    if (Math.abs(lastTime.current - lastSavedPos.current) < 0.5) return;

    const position = lastTime.current;
    const savedDuration = lastDuration.current;

    saveInFlight.current = true;
    lastSaveAt.current = Date.now();

    void Promise.resolve(onSaveRef.current({ position, duration: savedDuration }))
      .then(() => {
        lastSavedPos.current = position;
      })
      .catch(() => {
        // Leave the position unsaved so a later save event can retry it.
      })
      .finally(() => {
        saveInFlight.current = false;
      });
  }, []);

  useEffect(() => {
    const onHidden = () => document.visibilityState === "hidden" && save();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", save);
      save(); // leaving the page
    };
  }, [save]);

  // ---- controls visibility ----
  const poke = useCallback(() => {
    setControlsVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setControlsVisible(false);
    }, 3000);
  }, []);
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  useEffect(() => {
    if (!resumeNote) return;
    const t = setTimeout(() => setResumeNote(false), 7000);
    return () => clearTimeout(t);
  }, [resumeNote]);

  // ---- actions ----
  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
    } else {
      v.pause();
    }
  }, []);

  const seekTo = useCallback((t: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.min(Math.max(0, t), v.duration);
  }, []);
  const seekBy = useCallback((d: number) => videoRef.current && seekTo(videoRef.current.currentTime + d), [seekTo]);

  const toggleMute = useCallback(() => {
    if (videoRef.current) videoRef.current.muted = !videoRef.current.muted;
  }, []);
  const changeVolume = useCallback((v: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = Math.min(1, Math.max(0, v));
    el.muted = el.volume === 0;
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current?.requestFullscreen?.();
  }, []);
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const cycleRate = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = SPEEDS[(SPEEDS.indexOf(v.playbackRate) + 1) % SPEEDS.length];
  }, []);

  // ---- recovery (expired session, dropped connection) ----
  const recover = useCallback(async () => {
    if (recovering.current) return;
    recovering.current = true;
    setWaiting(true);
    setError(null);
    try {
      await onRecover();
      seekOnLoad.current = lastTime.current; // come back to where we were
      setAttempt((a) => a + 1); // reloads the video with a fresh request
    } catch {
      setError("Playback was interrupted. Check your connection and try again.");
    } finally {
      recovering.current = false;
    }
  }, [onRecover]);

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range")) return;
      const onButton = t.tagName === "BUTTON";
      switch (e.key) {
        case " ":
        case "k":
          if (onButton) return; // let the focused button handle its own activation
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowLeft":
          e.preventDefault();
          seekBy(-10);
          break;
        case "ArrowRight":
          e.preventDefault();
          seekBy(10);
          break;
        case "ArrowUp":
          e.preventDefault();
          changeVolume((videoRef.current?.volume ?? 1) + 0.1);
          break;
        case "ArrowDown":
          e.preventDefault();
          changeVolume((videoRef.current?.volume ?? 1) - 0.1);
          break;
        case "m":
          toggleMute();
          break;
        case "f":
          toggleFullscreen();
          break;
        default:
          return;
      }
      poke();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seekBy, changeVolume, toggleMute, toggleFullscreen, poke]);

  const pct = duration > 0 ? (time / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (bufferedEnd / duration) * 100 : 0;
  const showControls = controlsVisible || !playing || Boolean(error);

  useEffect(() => {
    if (countdown === null) return;
    const t = setTimeout(() => (countdown > 0 ? setCountdown(countdown - 1) : onNext?.()), 1000);
    return () => clearTimeout(t);
  }, [countdown, onNext]);

  return (
    <div
      ref={wrapRef}
      onMouseMove={poke}
      onTouchStart={poke}
      className={cn("relative h-screen w-full select-none overflow-hidden bg-black text-white", !showControls && "cursor-none")}
    >
      <video
        key={attempt}
        ref={videoRef}
        src={`${src}${attempt ? `&r=${attempt}` : ""}`}
        crossOrigin="use-credentials"
        playsInline
        preload="auto"
        className="size-full object-contain"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          lastDuration.current = v.duration;
          setDuration(v.duration);
          if (seekOnLoad.current > 0 && seekOnLoad.current < v.duration - 1) v.currentTime = seekOnLoad.current;
          seekOnLoad.current = 0;
          v.play().catch(() => setNeedsTap(true)); // browsers may block autoplay
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          lastTime.current = v.currentTime;
          setTime(v.currentTime);
          const b = v.buffered;
          setBufferedEnd(b.length ? b.end(b.length - 1) : 0);
          if (!v.paused && Date.now() - lastSaveAt.current >= SAVE_EVERY_MS) save();
        }}
        onPlay={() => {
          setPlaying(true);
          setCountdown(null);
        }}
        onPause={() => {
          setPlaying(false);
          save();
        }}
        onPlaying={() => {
          setWaiting(false);
          setNeedsTap(false);
          autoRetries.current = 0;
          poke();
        }}
        onCanPlay={() => setWaiting(false)}
        onWaiting={() => setWaiting(true)}
        onSeeked={save}
        onEnded={() => {
          lastTime.current = lastDuration.current;
          setPlaying(false);
          save();
          if (onNext) setCountdown(8);
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume);
          setMuted(e.currentTarget.muted);
        }}
        onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
        onError={() => {
          if (autoRetries.current < MAX_AUTO_RETRIES) {
            autoRetries.current += 1;
            void recover();
          } else {
            setError("This video could not be played.");
          }
        }}
      />

      {/* top bar */}
      <div className={cn("pointer-events-none absolute inset-x-0 top-0 flex items-center gap-4 bg-gradient-to-b from-black/80 to-transparent p-4 transition-opacity duration-300 md:p-6", !showControls && "opacity-0")}>
        <button type="button" onClick={onBack} aria-label="Back" className="pointer-events-auto rounded-full p-2 hover:bg-white/15">
          <BackIcon />
        </button>
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-semibold">{title}</p>
          {subtitle && <p className="truncate text-sm text-white/70">{subtitle}</p>}
        </div>
      </div>

      {/* centre: spinner, big play, errors */}
      {waiting && !error && !needsTap && (
        <div role="status" aria-label="Buffering" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="size-12 animate-spin rounded-full border-4 border-white/25 border-t-accent" />
        </div>
      )}
      {needsTap && !error && (
        <button type="button" onClick={togglePlay} aria-label="Play" className="absolute inset-0 m-auto flex size-20 items-center justify-center rounded-full bg-black/60 hover:bg-black/80">
          <PlayIcon className="size-10" />
        </button>
      )}
      {error && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/85 px-6 text-center">
          <p className="font-display text-xl font-semibold">Playback problem</p>
          <p className="max-w-sm text-white/70">{error}</p>
          <div className="flex gap-3">
            <Button
              onClick={() => {
                autoRetries.current = 0;
                void recover();
              }}
            >
              Try again
            </Button>
            <Button variant="secondary" onClick={onBack}>Go back</Button>
          </div>
        </div>
      )}

      {resumeNote && !error && (
        <div className="absolute bottom-28 left-4 flex items-center gap-3 rounded-card bg-black/75 px-4 py-2.5 text-sm md:left-6">
          <span>Resuming from {formatTime(startAt)}</span>
          <button
            type="button"
            className="font-medium text-accent underline underline-offset-4"
            onClick={() => {
              seekTo(0);
              setResumeNote(false);
            }}
          >
            Start over
          </button>
        </div>
      )}

      {introEnd !== undefined && time >= (introStart ?? 0) && time < introEnd && !error && (
        <Button className="absolute bottom-28 right-4 md:right-6" onClick={() => seekTo(introEnd)}>Skip intro</Button>
      )}
      {countdown !== null && (
        <div className="absolute bottom-28 right-4 z-10 flex items-center gap-3 rounded-card bg-black/85 p-4 md:right-6">
          <span role="status">Next episode in {countdown}s</span>
          <Button onClick={onNext}>Play now</Button>
          <Button variant="secondary" onClick={() => setCountdown(null)}>Cancel</Button>
        </div>
      )}

      {/* bottom controls */}
      <div className={cn("absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-4 pb-4 pt-12 transition-opacity duration-300 md:px-6", !showControls && "pointer-events-none opacity-0")}>
        <div className="group/seek relative flex h-5 items-center">
          <div className="relative h-1 w-full rounded-full bg-white/25 transition-all group-hover/seek:h-1.5">
            <div className="absolute inset-y-0 left-0 rounded-full bg-white/35" style={{ width: `${bufferedPct}%` }} />
            <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
          <input
            type="range"
            aria-label="Seek"
            aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(time, duration || 0)}
            onChange={(e) => seekTo(Number(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                e.stopPropagation(); // do not also trigger the global shortcut
                seekBy(e.key === "ArrowLeft" ? -10 : 10);
              }
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        <div className="mt-1 flex items-center gap-1 md:gap-2">
          <button type="button" onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} className="rounded-full p-2 hover:bg-white/15">
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button type="button" onClick={() => seekBy(-10)} aria-label="Back 10 seconds" className="rounded-full p-2 hover:bg-white/15">
            <Rewind10Icon />
          </button>
          <button type="button" onClick={() => seekBy(10)} aria-label="Forward 10 seconds" className="rounded-full p-2 hover:bg-white/15">
            <Forward10Icon />
          </button>
          <div className="group/vol hidden items-center md:flex">
            <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} className="rounded-full p-2 hover:bg-white/15">
              {muted || volume === 0 ? <MuteIcon /> : <VolumeIcon />}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              className="h-1 w-0 cursor-pointer accent-[var(--color-accent)] transition-all group-hover/vol:w-24 focus-visible:w-24"
            />
          </div>
          <p className="ml-2 text-sm tabular-nums text-white/80">
            {formatTime(time)} / {formatTime(duration)}
          </p>
          <div className="ml-auto flex items-center gap-1 md:gap-2">
            <button type="button" onClick={cycleRate} aria-label={`Playback speed ${rate}x`} className="rounded-control px-2.5 py-1.5 text-sm font-medium tabular-nums hover:bg-white/15">
              {rate}x
            </button>
            <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} className="rounded-full p-2 hover:bg-white/15">
              {fullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
