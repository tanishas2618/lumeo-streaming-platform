export type Episode = {
  introStart?: number;
  introEnd?: number; id: string; number: number; name: string; runtime?: number; summary: string; hasVideo?: boolean };
export type Season = { number: number; episodes: Episode[] };

export type Title = {
  id: string;
  slug: string;
  type: "movie" | "series";
  title: string;
  year: number;
  maturity: string;
  runtime?: number;
  genres: string[];
  synopsis: string;
  cast: string[];
  posterUrl?: string;
  backdropUrl?: string;
  featured?: boolean;
  hasVideo?: boolean;
};

export type TitleDetail = { title: Title; seasons?: Season[] };
export type Paged<T> = { items: T[]; page: number; limit: number; total: number; totalPages: number };

export type User = { id: string; name: string; email: string; role: "user" | "admin" };
export type Profile = { id: string; name: string; isKids: boolean; avatarHue: number };

export type DeviceSession = {
  id: string;
  device: string;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
};

export type ResumeInfo = { positionSec: number; durationSec: number; completed: boolean; resumeAt: number; updatedAt: string | null };
export type ProgressItem = { kind: "movie" | "episode"; episodeId: string | null; positionSec: number; durationSec: number; completed: boolean; resumeAt: number; updatedAt: string };
export type ContinueItem = {
  title: Title;
  kind: "movie" | "episode";
  contentId: string;
  episode: { id: string; seasonNumber: number; number: number; name: string } | null;
  positionSec: number;
  durationSec: number;
  percent: number;
  updatedAt: string;
};
