import crypto from "node:crypto";

// Stands in for Razorpay's two network calls. Signatures are real HMAC-SHA256.
export const keys = { RAZORPAY_KEY_ID: "rzp_test_unit", RAZORPAY_KEY_SECRET: "key-secret-unit", RAZORPAY_WEBHOOK_SECRET: "webhook-secret-unit" };
export const hmac = (data: string, secret: string) => crypto.createHmac("sha256", secret).update(data).digest("hex");

type Remote = { id: string; order_id: string; status: string; amount: number; currency: string };
export const orders = new Map<string, { amount: number; currency: string; receipt: string; notes: Record<string, string> }>();
export const payments = new Map<string, Remote>();
let n = 0;

export const fakeRazorpay = {
  orders: { create: async (input: { amount: number; currency: string; receipt: string; notes: Record<string, string> }) => { const id = `order_test_${++n}`; orders.set(id, input); return { id }; } },
  // Unknown IDs fail, as a live payment does when looked up with a test key.
  payments: { fetch: async (id: string) => { const p = payments.get(id); if (!p) throw Object.assign(new Error("not found"), { statusCode: 400 }); return p; } },
};

export function pay(orderId: string, over: Partial<Remote> = {}): Remote {
  const order = orders.get(orderId)!;
  const p = { id: `pay_test_${++n}`, order_id: orderId, status: "captured", amount: order.amount, currency: order.currency, ...over };
  payments.set(p.id, p);
  return p;
}

export const browserResult = (p: Remote) => ({ orderId: p.order_id, paymentId: p.id, signature: hmac(`${p.order_id}|${p.id}`, keys.RAZORPAY_KEY_SECRET) });
