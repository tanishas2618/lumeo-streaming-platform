"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/Button";
import { billingApi } from "@/lib/billing-api";

type View = "pending" | "active" | "failed" | "timeout" | "invalid";
const POLL_MS = 2500;
const MAX_TRIES = 30; // about 75 seconds

/**
 * Closing Razorpay Checkout proves nothing. This page only asks our server, whose answer
 * changes after it has verified the payment with Razorpay.
 */
function Verify() {
  const orderId = useSearchParams().get("order_id");
  const router = useRouter();
  const { refreshSubscription } = useAuth();
  const [view, setView] = useState<View>(orderId ? "pending" : "invalid");
  const [plan, setPlan] = useState("");
  const [going, setGoing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const r = await billingApi.checkoutStatus(orderId);
        if (cancelled) return;
        setPlan(r.plan);
        if (r.state === "active") {
          await refreshSubscription();
          if (!cancelled) setView("active");
          return;
        }
        if (r.state === "failed") return setView("failed");
      } catch {
        // A network hiccup is not a verdict: keep checking.
      }
      if (cancelled) return;
      if (++tries >= MAX_TRIES) return setView("timeout");
      timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [orderId, refreshSubscription, attempt]);

  const retry = () => {
    setView("pending");
    setAttempt((n) => n + 1);
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-16 text-center" role="status" aria-live="polite">
      {view === "pending" && (<>
        <span className="size-12 animate-spin rounded-full border-2 border-line border-t-accent" />
        <h1 className="mt-8 font-display text-3xl font-semibold">Confirming your payment</h1>
        <p className="mt-3 text-ink-muted">This usually takes a few seconds. Please keep this page open. You have not been charged twice and you will not be asked to pay again.</p>
      </>)}
      {view === "active" && (<>
        <span className="flex size-16 items-center justify-center rounded-full bg-success/15 text-success"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg></span>
        <h1 className="mt-8 font-display text-3xl font-semibold">Payment successful</h1>
        <p className="mt-3 text-ink-muted">Your test payment was confirmed and your <span className="capitalize text-ink">{plan}</span> plan is active. Next, choose who is watching.</p>
        <Button size="lg" className="mt-8 w-full sm:w-auto" loading={going} onClick={() => { setGoing(true); router.replace("/profiles"); }}>Continue to profiles</Button>
      </>)}
      {view === "failed" && (<>
        <h1 className="font-display text-3xl font-semibold">Payment did not go through</h1>
        <p className="mt-3 text-ink-muted">Nothing was activated. This was a test payment, so no money was taken. Choose a plan to try again.</p>
        <Link href="/billing" className="mt-8"><Button size="lg">Back to plans</Button></Link>
      </>)}
      {view === "timeout" && (<>
        <h1 className="font-display text-3xl font-semibold">Still confirming</h1>
        <p className="mt-3 text-ink-muted">We have not received confirmation from Razorpay yet. If you completed the payment, it will activate automatically once it arrives. Nothing is lost.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Button onClick={retry}>Check again</Button><Link href="/billing"><Button variant="secondary">Back to plans</Button></Link></div>
      </>)}
      {view === "invalid" && (<>
        <h1 className="font-display text-3xl font-semibold">Nothing to confirm</h1>
        <p className="mt-3 text-ink-muted">This page needs a checkout from Razorpay.</p>
        <Link href="/billing" className="mt-8"><Button size="lg">Choose a plan</Button></Link>
      </>)}
    </div>
  );
}

export default function SuccessPage() {
  return (
    <Suspense fallback={null}>
      <Verify />
    </Suspense>
  );
}
