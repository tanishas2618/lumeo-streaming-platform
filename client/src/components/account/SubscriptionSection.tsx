"use client";

import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { billingApi, type Billing } from "@/lib/billing-api";

export function SubscriptionSection() {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    billingApi.get().then(setBilling, () => setFailed(true));
  }, []);

  let summary = failed ? "Subscription details could not be loaded." : "Loading…";
  if (billing) {
    summary = "You have no active plan.";
    if (billing.status === "active" && billing.plan && billing.currentPeriodEnd) {
      const until = new Date(billing.currentPeriodEnd).toLocaleDateString("en-IN", { dateStyle: "medium" });
      summary = `${billing.plan[0].toUpperCase()}${billing.plan.slice(1)} plan, ${billing.cancelAtPeriodEnd ? "ends" : "active until"} ${until}.`;
    }
  }

  return (
    <section className="rounded-card border border-line bg-surface p-6">
      <h2 className="font-display text-xl font-semibold">Subscription</h2>
      <p className="mt-2 text-ink-muted">{summary}</p>
      <ButtonLink href="/billing" variant="secondary" size="sm" className="mt-4">Plans and billing history</ButtonLink>
    </section>
  );
}
