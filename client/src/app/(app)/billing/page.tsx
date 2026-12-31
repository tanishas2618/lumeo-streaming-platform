"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { billingApi, type Billing, type PaymentRow, type Plan } from "@/lib/billing-api";

const inr = (paise: number) => `${String.fromCharCode(0x20b9)}${paise / 100}`;

export default function BillingPage() {
  const { push } = useToast();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);


  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        const [p, b, h] = await Promise.all([
          billingApi.plans(),
          billingApi.get(),
          billingApi.payments(),
        ]);

        if (!cancelled) {
          setPlans(p);
          setBilling(b);
          setPayments(h);
        }
      } catch {
        // Keep the page available if billing data cannot be loaded.
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      push(err instanceof Error ? err.message : "Something went wrong", "error");
    } finally {
      setBusy(null);
    }
  };

  const active = billing?.status === "active";
  const rank = (id: string) => plans.findIndex((p) => p.id === id);
  const end = billing?.currentPeriodEnd
    ? new Date(billing.currentPeriodEnd).toLocaleDateString("en-IN", { dateStyle: "medium" })
    : "";

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 pb-12 pt-28 md:px-0">
      <header>
        <h1 className="font-display text-3xl font-semibold">Billing</h1>
        <p className="mt-1 text-ink-muted">
          {active
            ? `You are on ${billing!.plan}. ${billing!.cancelAtPeriodEnd ? `It ends on ${end}.` : `Paid through ${end}.`}`
            : billing?.status === "expired"
              ? `Your ${billing.plan} plan ended on ${end}.`
              : "Choose a plan to start watching."}
          {active && billing!.pendingPlan && ` You will move to ${billing!.pendingPlan} when you next renew.`}
        </p>
        <p className="mt-1 text-sm text-ink-faint">
          New plan purchases are currently unavailable. Your existing subscription remains active until its end date.
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const current = active && billing!.plan === p.id;
          const cheaper = active && rank(p.id) < rank(billing!.plan!);

          return (
            <div key={p.id} className="flex flex-col rounded-card border border-line bg-surface p-5">
              <h2 className="font-display text-xl font-semibold">{p.name}</h2>
              <p className="mt-1 text-2xl">
                {inr(p.pricePaise)}
                <span className="text-sm text-ink-muted"> / 30 days</span>
              </p>
              <ul className="my-4 flex-1 space-y-1 text-sm text-ink-muted">
                <li>{p.quality} video</li>
                <li>{p.maxDevices} signed-in {p.maxDevices === 1 ? "device" : "devices"}</li>
                <li>{p.maxStreams} {p.maxStreams === 1 ? "screen" : "screens"} at once</li>
              </ul>
              {current ? (
                <Button variant="secondary" disabled>Current plan</Button>
              ) : cheaper ? (
                <Button
                  variant="secondary"
                  loading={busy === p.id}
                  onClick={() => run(p.id, async () => void setBilling(await billingApi.downgrade(p.id)))}
                >
                  Downgrade at renewal
                </Button>
              ) : (
                <Button variant="secondary" disabled>
                  Payments unavailable
                </Button>
              )}
            </div>
          );
        })}
      </section>

      {active && !billing!.cancelAtPeriodEnd && (
        <Button
          variant="danger"
          loading={busy === "cancel"}
          onClick={() =>
            confirm("Cancel your plan? You can keep watching until it ends.") &&
            run("cancel", async () => void setBilling(await billingApi.cancel()))
          }
        >
          Cancel plan
        </Button>
      )}

      <section>
        <h2 className="mb-3 font-display text-xl font-semibold">Payment history</h2>
        {payments.length === 0 ? (
          <p className="text-ink-muted">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-card border border-line">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>
                  {new Date(p.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })} · {p.plan}
                </span>
                <span>
                  {inr(p.amountPaise)} · {p.status === "created" ? "not completed" : p.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
