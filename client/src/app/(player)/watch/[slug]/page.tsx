import { Suspense } from "react";
import { WatchClient } from "@/components/player/WatchClient";

export const metadata = { title: "Watch · Lumeo" };

export default function WatchPage() {
  return (
    <Suspense fallback={<div className="h-screen bg-black" />}>
      <WatchClient />
    </Suspense>
  );
}
