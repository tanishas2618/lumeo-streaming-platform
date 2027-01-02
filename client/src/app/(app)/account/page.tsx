"use client";

import { PasswordSection } from "@/components/account/PasswordSection";
import { ProfilesSection } from "@/components/account/ProfilesSection";
import { SessionsSection } from "@/components/account/SessionsSection";
import { SubscriptionSection } from "@/components/account/SubscriptionSection";
import { useAuth } from "@/components/auth/AuthProvider";

export default function AccountPage() {
  const { user, subscribed } = useAuth();
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 pb-10 pt-28 md:px-0">
      <header>
        <h1 className="font-display text-3xl font-semibold">Account</h1>
        {user && <p className="mt-1 text-ink-muted">{user.name} · {user.email}</p>}
      </header>
      <SubscriptionSection />
      {subscribed && <ProfilesSection />}
      <SessionsSection />
      <PasswordSection />
    </main>
  );
}
