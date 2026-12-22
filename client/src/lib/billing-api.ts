import { apiFetch } from "./api";

export type Plan = { id: string; name: string; pricePaise: number; maxDevices: number; maxStreams: number; quality: string };
export type Billing = { status: "none" | "active" | "expired"; plan: string | null; currentPeriodEnd?: string; cancelAtPeriodEnd?: boolean; pendingPlan?: string | null };
export type PaymentRow = { id: string; plan: string; amountPaise: number; status: "created" | "paid" | "failed"; createdAt: string };
export type Checkout = { orderId: string; amountPaise: number; currency: string; keyId?: string; plan: string; mockMode?: boolean };

const post = <T,>(path: string, body?: unknown) => apiFetch<T>(`/api/billing${path}`, { method: "POST", body: JSON.stringify(body ?? {}) });

export const billingApi = {
  plans: () => apiFetch<{ plans: Plan[] }>("/api/billing/plans").then((r) => r.plans),
  get: () => apiFetch<Billing>("/api/billing"),
  payments: () => apiFetch<{ items: PaymentRow[] }>("/api/billing/payments").then((r) => r.items),
  checkout: (plan: string) => post<Checkout>("/checkout", { plan }),
  verify: (v: { orderId: string; paymentId: string; signature: string }) => post<Billing>("/verify", v),
  mockComplete: (orderId: string, outcome: "success" | "failure") => post<Billing>("/mock-complete", { orderId, outcome }),
  downgrade: (plan: string) => post<Billing>("/downgrade", { plan }),
  cancel: () => post<Billing>("/cancel"),
};
