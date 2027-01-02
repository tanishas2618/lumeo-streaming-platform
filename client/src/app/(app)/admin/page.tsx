"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { adminApi, type Stats } from "@/lib/admin-api";

const axis = { stroke: "#6b6b78", fontSize: 12 };
const tip = { contentStyle: { background: "#1a1a21", border: "1px solid #2a2a33", borderRadius: 6 } };

function Chart({ title, empty, children }: { title: string; empty: boolean; children: React.ReactElement }) {
  return (
    <section className="rounded-card border border-line bg-surface p-4">
      <h2 className="mb-3 font-display text-lg font-semibold">{title}</h2>
      <div className="h-56">{empty ? <p className="pt-20 text-center text-sm text-ink-muted">No data yet.</p> : <ResponsiveContainer>{children}</ResponsiveContainer>}</div>
    </section>
  );
}

export default function AdminDashboard() {
  const [s, setS] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => void adminApi.stats().then(setS, () => setFailed(true)), []);
  if (failed) return <p className="text-danger">Could not load statistics.</p>;
  if (!s) return <p className="text-ink-muted">Loadingâ€¦</p>;
  const t = s.totals;
  const cards: [string, string][] = [
    ["Users", String(t.users)], ["Titles", String(t.titles)], ["Movies", String(t.movies ?? 0)], ["Series", String(t.series ?? 0)],
    ["Published titles", String(t.publishedTitles ?? 0)], ["Unpublished titles", String(t.unpublishedTitles ?? 0)], ["Active plans", String(t.activeSubscriptions)],
    ["Revenue (all time)", `â‚¹${t.revenuePaise / 100}`], ["Revenue (30 days)", `â‚¹${t.revenueLast30Paise / 100}`], ["Failed payments", String(t.failedPayments)],
  ];
  const logins = Object.values(s.logins.reduce<Record<string, { day: string; ok: number; failed: number }>>((a, l) => {
    const r = (a[l.day] ??= { day: l.day, ok: 0, failed: 0 });
    if (l.success) {
      r.ok += l.count;
    } else {
      r.failed += l.count;
    }
    return a;
  }, {}));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-card border border-line bg-surface p-4">
            <p className="text-xs text-ink-muted">{label}</p>
            <p className="mt-1 font-display text-2xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Chart title="Viewing activity, last 30 days" empty={s.viewsByDay.length === 0}>
          <LineChart data={s.viewsByDay}><CartesianGrid stroke="#2a2a33" /><XAxis dataKey="day" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} /><Line dataKey="count" name="Plays" stroke="#f2a93b" dot={false} /></LineChart>
        </Chart>
        <Chart title="Revenue (â‚¹), last 30 days" empty={s.revenueByDay.length === 0}>
          <BarChart data={s.revenueByDay.map((r) => ({ day: r.day, rupees: r.paise / 100 }))}><CartesianGrid stroke="#2a2a33" /><XAxis dataKey="day" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Bar dataKey="rupees" name="Revenue" fill="#4cc38a" /></BarChart>
        </Chart>
        <Chart title="Most watched titles" empty={s.popular.length === 0}>
          <BarChart data={s.popular} layout="vertical"><CartesianGrid stroke="#2a2a33" /><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="title" width={110} {...axis} /><Tooltip {...tip} /><Bar dataKey="viewers" name="Profiles" fill="#f2a93b" /></BarChart>
        </Chart>
        <Chart title="Sign-ins, last 30 days" empty={logins.length === 0}>
          <BarChart data={logins}><CartesianGrid stroke="#2a2a33" /><XAxis dataKey="day" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} /><Bar dataKey="ok" name="Successful" stackId="a" fill="#4cc38a" /><Bar dataKey="failed" name="Failed" stackId="a" fill="#ef5350" /></BarChart>
        </Chart>
      </div>
      <p className="text-sm text-ink-muted">Plans in use: {s.plans.length ? s.plans.map((p) => `${p.plan} ${p.count}`).join(" Â· ") : "none yet"}</p>
    </div>
  );
}
