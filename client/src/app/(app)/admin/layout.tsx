"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { cn } from "@/lib/cn";

const tabs = [["/admin", "Dashboard"], ["/admin/titles", "Titles"], ["/admin/users", "Users"], ["/admin/payments", "Payments"], ["/admin/activity", "Activity"]];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const path = usePathname();
  if (!user) return null;
  if (user.role !== "admin") return <main className="px-4 pt-28 text-center text-ink-muted md:px-12">You do not have access to this area.</main>;
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 pb-12 pt-28 md:px-12">
      <nav aria-label="Admin" className="flex flex-wrap gap-2 border-b border-line pb-3">
        {tabs.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={cn("rounded-control px-3 py-1.5 text-sm", path === href ? "bg-raised text-ink" : "text-ink-muted hover:text-ink")}>{label}</Link>
        ))}
      </nav>
      {children}
    </main>
  );
}
