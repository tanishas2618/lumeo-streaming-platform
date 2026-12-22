"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { cn } from "@/lib/cn";

const links = [
  { href: "/browse", label: "Home" },
  { href: "/search", label: "Search" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeProfile: profile, logout, user } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-colors duration-300",
        scrolled ? "bg-canvas/95 shadow-card" : "bg-gradient-to-b from-black/80 to-transparent",
      )}
    >
      <nav className="mx-auto flex h-16 max-w-[1600px] items-center gap-6 px-4 md:px-12" aria-label="Main">
        <Logo href="/browse" />
        <ul className="flex items-center gap-1">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={pathname === l.href ? "page" : undefined}
                className={cn(
                  "rounded-control px-3 py-2 text-sm transition-colors",
                  pathname === l.href ? "text-ink" : "text-ink-muted hover:text-ink",
                )}
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="relative ml-auto" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Profile menu"
            className="flex size-9 items-center justify-center rounded-control text-sm font-semibold text-canvas"
            style={{ background: `hsl(${profile?.avatarHue ?? 36} 70% 60%)` }}
          >
            {(profile?.name ?? "?").charAt(0).toUpperCase()}
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 mt-2 w-52 overflow-hidden rounded-card border border-line bg-surface shadow-pop">
              <p className="border-b border-line px-4 py-3 text-sm text-ink-muted">
                {profile ? `Watching as ${profile.name}` : "No profile selected"}
              </p>
              <Link role="menuitem" href="/profiles" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-sm hover:bg-raised">
                Switch profile
              </Link>
              <Link role="menuitem" href="/account" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-sm hover:bg-raised">
                Account
              </Link>
              <Link role="menuitem" href="/billing" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-sm hover:bg-raised">
                Billing
              </Link>
              {user?.role === "admin" && (
                <Link role="menuitem" href="/admin" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-sm hover:bg-raised">
                  Admin
                </Link>
              )}
              <button
                role="menuitem"
                type="button"
                onClick={async () => {
                  setMenuOpen(false);
                  await logout();
                  router.replace("/login");
                }}
                className="block w-full border-t border-line px-4 py-3 text-left text-sm hover:bg-raised"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
