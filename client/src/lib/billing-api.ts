import { apiFetch } from "./api";

export type Plan = {
  id: string;
  name: string;
  pricePaise: number;
  maxDevices: number;
  maxStreams: number;
  quality: string;
};

export type Billing = {
  status: "none" | "active" | "expired";
  plan: string | null;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  pendingPlan?: string | null;
};

export type CheckoutStatus =
  | { state: "pending" | "failed"; plan: string }
  | { state: "active"; plan: string; currentPeriodEnd?: string };

export type PaymentRow = {
  id: string;
  plan: string;
  amountPaise: number;
  status: "created" | "paid" | "failed";
  createdAt: string;
  provider?: string;
};

export type Checkout = {
  orderId: string;
  keyId?: string;
  amountPaise: number;
  currency: string;
  plan: string;
  mockMode?: boolean;
};

const post = <T,>(path: string, body?: unknown) =>
  apiFetch<T>(`/api/billing${path}`, {
    method: "POST",
    body: JSON.stringify(body ?? {}),
  });

export const billingApi = {
  plans: () => apiFetch<{ plans: Plan[] }>("/api/billing/plans").then((r) => r.plans),
  get: () => apiFetch<Billing>("/api/billing"),
  payments: () => apiFetch<{ items: PaymentRow[] }>("/api/billing/payments").then((r) => r.items),
  checkout: (plan: string) => post<Checkout>("/checkout", { plan }),
  verify: (input: { orderId: string; paymentId: string; signature: string }) => post<CheckoutStatus>("/verify", input),
  checkoutStatus: (orderId: string) => apiFetch<CheckoutStatus>(`/api/billing/checkout-status?orderId=${encodeURIComponent(orderId)}`),
  mockComplete: (orderId: string, outcome: "success" | "failure") =>
    post<Billing>("/mock-complete", { orderId, outcome }),
  downgrade: (plan: string) => post<Billing>("/downgrade", { plan }),
  cancel: () => post<Billing>("/cancel"),
};
