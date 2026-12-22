import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line px-4 py-10 md:px-12">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-2 text-sm text-ink-faint sm:flex-row sm:items-center sm:justify-between">
        <Logo href="/" />
        <p>Lumeo. A streaming platform internship project.</p>
      </div>
    </footer>
  );
}
