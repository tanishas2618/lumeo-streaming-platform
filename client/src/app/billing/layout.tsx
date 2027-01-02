"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { useAuth } from "@/components/auth/AuthProvider";
import { Logo } from "@/components/layout/Logo";

/** Payment pages sit outside the app shell: a signed-in user without a plan must be able to reach them. */
function Shell({ children }: { children: React.ReactNode }) {
  const { subscribed, logout } = useAuth();
  const router = useRouter();
  return (
    <div className="relative min-h-screen overflow-hidden bg-canvas">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_at_top,rgba(242,169,59,0.16),transparent_65%)]" />
      <header className="relative z-10 mx-auto flex h-20 max-w-6xl items-center justify-between px-4 md:px-8">
        <Logo href={subscribed ? "/browse" : "/billing"} />
        <nav className="flex items-center gap-5 text-sm">
          {subscribed && <Link href="/browse" className="text-ink-muted hover:text-ink">Browse</Link>}
          <Link href="/account" className="text-ink-muted hover:text-ink">Account</Link>
          <button type="button" onClick={async () => { await logout(); router.replace("/login"); }} className="font-medium text-ink hover:text-accent">Sign out</button>
        </nav>
      </header>
      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-20 pt-6 md:px-8">{children}</main>
    </div>
  );
}

export default function BillingLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth requireProfile={false} requireSubscription={false}>
      <Shell>{children}</Shell>
    </RequireAuth>
  );
}
