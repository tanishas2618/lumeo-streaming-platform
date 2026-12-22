"use client";

import { useSyncExternalStore } from "react";

const KEY = "lumeo.profile";
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(id: string | null): void {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the selection lasts for this page view only */
  }
  listeners.forEach((l) => l());
}

export const setProfileId = (id: string) => write(id);
export const clearProfileId = () => write(null);

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useProfileId(): string | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
