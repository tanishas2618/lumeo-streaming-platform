import { KidsMode } from "@/components/auth/KidsMode";
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Logo } from "@/components/layout/Logo";

function NavbarFallback() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-gradient-to-b from-black/80 to-transparent">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center px-4 md:px-12">
        <Logo href="/browse" />
      </div>
    </header>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <Suspense fallback={<NavbarFallback />}>
        <Navbar />
      </Suspense>
      <div className="min-h-[80vh]"><KidsMode />{children}</div>
      <Footer />
    </RequireAuth>
  );
}
