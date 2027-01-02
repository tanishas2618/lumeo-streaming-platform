"use client";

import { useState } from "react";
import { DataTable, date, rupees, type Col } from "@/components/admin/DataTable";
import { adminApi } from "@/lib/admin-api";

const cols: Col[] = [
  { key: "createdAt", label: "Date", render: (r) => date(r) },
  {
    key: "provider",
    label: "Provider",
    render: (r) => {
      const provider = String(r.provider ?? "razorpay_legacy");
      if (provider === "mock") return "Mock";
      if (provider === "stripe_test") return "Stripe Test Mode";
      if (provider === "razorpay_test") return "Razorpay Test Mode";
      return "Razorpay (Legacy)";
    },
  },
  {
    key: "stripeCheckoutSessionId",
    label: "Payment reference",
    render: (r) => {
      const session = String(r.stripeCheckoutSessionId ?? "");
      const razorpay = String(r.razorpayOrderId ?? "");
      if (String(r.provider) === "mock" || razorpay.startsWith("mock_order_")) return "Mock checkout";
      if (session) return session;
      if (razorpay) return razorpay;
      return "—";
    },
  },
  { key: "plan", label: "Plan" },
  { key: "amountPaise", label: "Amount", render: (r) => rupees(r.amountPaise) },
  {
    key: "status",
    label: "Status",
    render: (r) =>
      String(r.provider) === "mock" ||
      String(r.razorpayOrderId ?? "").startsWith("mock_order_")
        ? "Simulated (Mock)"
        : String(r.status ?? "—"),
  },
];

export default function AdminPayments() {
  const [status, setStatus] = useState("");

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="font-display text-2xl font-semibold">Payments</h1>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
          className="h-10 rounded-control border border-line bg-surface px-3 text-sm"
        >
          <option value="">All</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
          <option value="created">Not completed</option>
        </select>
        <a className="ml-auto text-sm text-accent underline" href={adminApi.exportUrl("payments")}>
          Export CSV
        </a>
      </div>
      <DataTable kind="payments" cols={cols} params={status ? { status } : {}} />
    </div>
  );
}
