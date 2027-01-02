const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

export type RazorpayResult = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

type Options = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill?: { name?: string; email?: string };
  handler: (result: RazorpayResult) => void;
  modal: { ondismiss: () => void };
};

type Instance = { open(): void; on(event: "payment.failed", cb: (r: { error?: { description?: string } }) => void): void };

declare global {
  interface Window {
    Razorpay?: new (options: Options) => Instance;
  }
}

let loading: Promise<void> | null = null;

function load(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    const fail = () => {
      loading = null;
      script.remove();
      reject(new Error("Could not load Razorpay Checkout. Check your connection and try again."));
    };
    script.onload = () => (window.Razorpay ? resolve() : fail());
    script.onerror = fail;
    document.body.appendChild(script);
  });
  return loading;
}

/** Resolves with the payment result or null on dismissal; rejects on payment failure. */
export async function openRazorpay(
  options: Omit<Options, "handler" | "modal">,
  onFailed: (message: string) => void,
): Promise<RazorpayResult | null> {
  // The server only issues test keys; this refuses anything else before a window opens.
  if (!options.key.startsWith("rzp_test_")) throw new Error("Only Razorpay Test Mode is permitted.");
  await load();
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay!({
      ...options,
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    });

    checkout.on("payment.failed", (r) => {
      const message = r.error?.description ?? "The test payment failed.";
      reject(new Error(message));
      onFailed(message);
    });

    checkout.open();
  });
}
