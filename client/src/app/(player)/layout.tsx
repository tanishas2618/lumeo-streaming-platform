import { RequireAuth } from "@/components/auth/RequireAuth";

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <div className="bg-black">{children}</div>
    </RequireAuth>
  );
}
