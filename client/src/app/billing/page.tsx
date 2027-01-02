"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { billingApi, type Billing, type PaymentRow, type Plan } from "@/lib/billing-api";
import { cn } from "@/lib/cn";
import { openRazorpay } from "@/lib/razorpay-checkout";

const inr = (paise: number) => `₹${paise / 100}`;
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "");
const POPULAR = "standard";

function Check() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-0.5 shrink-0 text-accent"><path d="M20 6 9 17l-5-5" /></svg>
  );
}

function BillingContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { subscribed, user } = useAuth();
  const { push } = useToast();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [choice, setChoice] = useState(POPULAR);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, b, h] = await Promise.all([billingApi.plans(), billingApi.get(), billingApi.payments()]);
        if (cancelled) return;
        setPlans(p);
        setBilling(b);
        setPayments(h);
        setLoadFailed(false);
        if (b.status === "active" && b.plan) setChoice(b.plan);
      } catch {
        if (!cancelled) setLoadFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tick]);

  const active = billing?.status === "active";
  const rank = (id: string) => plans.findIndex((p) => p.id === id);
  const chosen = plans.find((p) => p.id === choice);
  const downgrade = active && !!chosen && rank(chosen.id) < rank(billing!.plan!);
  const same = active && chosen?.id === billing?.plan;

  async function run(key: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(key);
    setError("");
    try {
      await fn();
      if (done) push(done);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  // The server creates and prices the order. The browser result is only a claim until the server verifies it.
  const checkout = () =>
    run("checkout", async () => {
      const order = await billingApi.checkout(choice);
      if (!order.keyId) throw new Error("Razorpay did not return a checkout order. Please try again.");
      const result = await openRazorpay(
        {
          key: order.keyId,
          order_id: order.orderId,
          amount: order.amountPaise,
          currency: order.currency,
          name: "Lumeo (Test Mode)",
          description: `${chosen?.name ?? order.plan} plan, simulated payment`,
          prefill: { name: user?.name, email: user?.email },
        },
        setError,
      );
      if (!result) {
        push("Checkout closed. No plan was activated.");
        return;
      }
      setError("");
      try {
        await billingApi.verify({ orderId: result.razorpay_order_id, paymentId: result.razorpay_payment_id, signature: result.razorpay_signature });
      } catch {
        // The success page keeps asking the server; the webhook can still confirm the payment.
      }
      router.push(`/billing/success?order_id=${encodeURIComponent(order.orderId)}`);
    });

  return (
    <div className="space-y-10">
      <section className="mx-auto max-w-2xl pt-4 text-center">
        {!active && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Step 2 of 3</p>}
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight md:text-5xl">
          {active ? "Your plan" : "Choose the plan that’s right for you"}
        </h1>
        <p className="mt-3 text-ink-muted">
          {active
            ? `You are on ${billing?.plan}. ${billing?.cancelAtPeriodEnd ? `It ends on ${day(billing?.currentPeriodEnd)}.` : `Paid through ${day(billing?.currentPeriodEnd)}.`}${billing?.pendingPlan ? ` You will move to ${billing.pendingPlan} when you next renew.` : ""}`
            : billing?.status === "expired"
              ? `Your ${billing.plan} plan ended on ${day(billing?.currentPeriodEnd)}. Pick a plan to keep watching.`
              : `Welcome${user?.name ? `, ${user.name.split(" ")[0]}` : ""}. Pick a plan to start watching. 30 days of access, no automatic renewal.`}
        </p>
      </section>

      {params.get("checkout") === "cancelled" && (
        <p role="status" className="mx-auto max-w-2xl rounded-card border border-line bg-surface px-4 py-3 text-center text-sm text-ink-muted">Checkout was cancelled. You have not been charged.</p>
      )}
      {error && <p role="alert" className="mx-auto max-w-2xl rounded-card border border-danger/60 bg-danger/10 px-4 py-3 text-center text-sm">{error}</p>}
      {loadFailed && <p role="alert" className="text-center text-danger">Could not load plans. <button className="underline" onClick={reload}>Retry</button></p>}

      <div role="radiogroup" aria-label="Subscription plans" className="grid gap-4 md:grid-cols-3">
        {plans.length === 0 && !loadFailed && [0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-raised" />)}
        {plans.map((p) => {
          const selected = choice === p.id;
          const current = active && billing?.plan === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={selected} onClick={() => setChoice(p.id)}
              className={cn("relative flex flex-col rounded-2xl border p-6 text-left transition duration-200 focus-visible:outline-accent",
                selected ? "border-accent bg-raised shadow-pop ring-1 ring-accent" : "border-line bg-surface hover:border-ink-faint")}>
              {p.id === POPULAR && <span className="absolute -top-3 left-6 rounded-full bg-accent px-3 py-0.5 text-xs font-semibold text-accent-ink">Most popular</span>}
              {current && <span className="absolute right-5 top-5 rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-muted">Current plan</span>}
              <h2 className="font-display text-xl font-semibold">{p.name}</h2>
              <p className="mt-4 font-display text-4xl font-semibold">{inr(p.pricePaise)}<span className="ml-1 text-sm font-normal text-ink-muted">/ 30 days</span></p>
              <ul className="mt-6 space-y-3 text-sm text-ink-muted">
                <li className="flex gap-2"><Check />{p.quality} video quality</li>
                <li className="flex gap-2"><Check />{p.maxStreams} {p.maxStreams === 1 ? "screen" : "screens"} at once</li>
                <li className="flex gap-2"><Check />{p.maxDevices} signed-in {p.maxDevices === 1 ? "device" : "devices"}</li>
                <li className="flex gap-2"><Check />Kids profiles and parental controls</li>
              </ul>
            </button>
          );
        })}
      </div>

      {plans.length > 0 && (
        <div className="mx-auto flex max-w-md flex-col items-center gap-3">
          {downgrade ? (
            <Button size="lg" className="w-full" variant="secondary" loading={busy === "downgrade"} onClick={() => run("downgrade", () => billingApi.downgrade(choice), "Downgrade scheduled for your next renewal.")}>Downgrade at renewal</Button>
          ) : same ? (
            <>
              <Button size="lg" className="w-full" disabled>This is your current plan</Button>
              {subscribed && <Link href="/profiles" className="text-sm text-accent underline">Continue to profiles</Link>}
            </>
          ) : (
            <Button size="lg" className="w-full" loading={busy === "checkout"} onClick={checkout}>
              {active ? `Upgrade to ${chosen?.name}` : `Continue with ${chosen?.name ?? "plan"}`}
            </Button>
          )}
          <p className="text-center text-xs text-ink-faint">
            Checkout by Razorpay in <b>Test Mode</b>. Payments are simulated and no real money is charged. Use Razorpay’s test payment details.
          </p>
        </div>
      )}

      {active && !billing?.cancelAtPeriodEnd && (
        <div className="text-center">
          <button type="button" onClick={() => setConfirmCancel(true)} className="text-sm text-ink-muted underline hover:text-danger">Cancel plan</button>
        </div>
      )}

      <section className="mx-auto max-w-3xl">
        <h2 className="mb-3 font-display text-lg font-semibold">Payment history</h2>
        {payments.length === 0 ? (
          <p className="text-sm text-ink-muted">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>{day(p.createdAt)} · <span className="capitalize">{p.plan}</span>{p.provider?.endsWith("_test") || p.provider === "mock" ? " · Test" : ""}</span>
                <span className={p.status === "failed" ? "text-danger" : p.status === "paid" ? "text-success" : "text-ink-muted"}>{inr(p.amountPaise)} · {p.status === "created" ? "not completed" : p.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog open={confirmCancel} title="Cancel your plan?" danger confirmLabel="Cancel plan"
        description="You can keep watching until the end of the period you have paid for."
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => { setConfirmCancel(false); void run("cancel", () => billingApi.cancel(), "Plan cancelled. It stays active until the period ends."); }} />
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-raised" />}>
      <BillingContent />
    </Suspense>
  );
}
