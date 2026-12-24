import type { Title } from "./types";

export function titleMeta(t: Title): string {
  return [t.year, t.genres[0], t.type === "series" ? "Series" : "Movie"].filter(Boolean).join(" · ");
}

export function formatRuntime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Deterministic dark gradient per title, shown when a title has no artwork yet. */
export function artStyle(seed: string): React.CSSProperties {
  let hue = 0;

  for (const ch of seed) {
    hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  }

  return {
    backgroundImage: `linear-gradient(135deg, hsl(${hue} 42% 24%), hsl(${(hue + 45) % 360} 38% 7%))`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
}