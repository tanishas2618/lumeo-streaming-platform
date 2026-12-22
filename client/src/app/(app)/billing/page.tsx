"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { billingApi, type Billing, type Checkout, type PaymentRow, type Plan } from "@/lib/billing-api";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: () => void) => void };
  }
}

const inr = (paise: number) => `₹${paise / 100}`;
const loadScript = () =>
  new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });

export default function BillingPage() {
  const { user } = useAuth();
  const { push } = useToast();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, b, h] = await Promise.all([billingApi.plans(), billingApi.get(), billingApi.payments()]);
    setPlans(p);
    setBilling(b);
    setPayments(h);
  }, []);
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

  const subscribe = (plan: Plan) =>
    run(plan.id, async () => {
      const c: Checkout = await billingApi.checkout(plan.id);

      if (c.mockMode) {
        const success = window.confirm(
          "DEVELOPMENT MOCK CHECKOUT\n\nNo money will be charged.\n\nChoose OK to simulate payment success, or Cancel to simulate payment failure.",
        );
        await billingApi.mockComplete(c.orderId, success ? "success" : "failure");
        await load();
        if (!success) push("Mock payment failed. No money was charged.");
        return;
      }

      if (!(await loadScript()) || !window.Razorpay) {
        throw new Error("Could not load the payment window. Check your connection.");
      }

      await new Promise<void>((resolve, reject) => {
        const rz = new window.Razorpay!({
          key: c.keyId,
          order_id: c.orderId,
          amount: c.amountPaise,
          currency: c.currency,
          name: "Lumeo",
          description: `${plan.name} plan`,
          prefill: { name: user?.name, email: user?.email },
          theme: { color: "#f2a93b" },
          handler: (r: RazorpayResponse) => {
            billingApi
              .verify({ orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature })
              .then(() => resolve(), reject);
          },
          modal: { ondismiss: () => resolve() },
        });
        rz.on("payment.failed", () => reject(new Error("The payment failed. You were not charged.")));
        rz.open();
      });
      await load();
    });

  const active = billing?.status === "active";
  const rank = (id: string) => plans.findIndex((p) => p.id === id);
  const end = billing?.currentPeriodEnd ? new Date(billing.currentPeriodEnd).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "";

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 pb-12 pt-28 md:px-0">
      <header>
        <h1 className="font-display text-3xl font-semibold">Billing</h1>
        <p className="mt-1 text-ink-muted">
          {active ? `You are on ${billing!.plan}. ${billing!.cancelAtPeriodEnd ? `It ends on ${end}.` : `Paid through ${end}.`}` : billing?.status === "expired" ? `Your ${billing.plan} plan ended on ${end}.` : "Choose a plan to start watching."}
          {active && billing!.pendingPlan && ` You will move to ${billing!.pendingPlan} when you next renew.`}
        </p>
        <p className="mt-1 text-sm text-ink-faint">Test mode: no real money is charged. Plans last 30 days and do not renew by themselves.</p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const current = active && billing!.plan === p.id;
          const cheaper = active && rank(p.id) < rank(billing!.plan!);
          return (
            <div key={p.id} className="flex flex-col rounded-card border border-line bg-surface p-5">
              <h2 className="font-display text-xl font-semibold">{p.name}</h2>
              <p className="mt-1 text-2xl">{inr(p.pricePaise)}<span className="text-sm text-ink-muted"> / 30 days</span></p>
              <ul className="my-4 flex-1 space-y-1 text-sm text-ink-muted">
                <li>{p.quality} video</li>
                <li>{p.maxDevices} signed-in {p.maxDevices === 1 ? "device" : "devices"}</li>
                <li>{p.maxStreams} {p.maxStreams === 1 ? "screen" : "screens"} at once</li>
              </ul>
              {current ? (
                <Button variant="secondary" disabled>Current plan</Button>
              ) : cheaper ? (
                <Button variant="secondary" loading={busy === p.id} onClick={() => run(p.id, async () => void setBilling(await billingApi.downgrade(p.id)))}>Downgrade at renewal</Button>
              ) : (
                <Button loading={busy === p.id} onClick={() => subscribe(p)}>{active ? "Upgrade" : billing?.status === "expired" ? "Renew" : "Subscribe"}</Button>
              )}
            </div>
          );
        })}
      </section>

      {active && !billing!.cancelAtPeriodEnd && (
        <Button variant="danger" loading={busy === "cancel"} onClick={() => confirm("Cancel your plan? You can keep watching until it ends.") && run("cancel", async () => void setBilling(await billingApi.cancel()))}>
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
                <span>{new Date(p.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })} · {p.plan}</span>
                <span>{inr(p.amountPaise)} · {p.status === "created" ? "not completed" : p.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
