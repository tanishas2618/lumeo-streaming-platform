import { LandingRedirect } from "@/components/auth/LandingRedirect";
import { Logo } from "@/components/layout/Logo";
import { Footer } from "@/components/layout/Footer";
import { ButtonLink } from "@/components/ui/Button";

const features = [
  { title: "Separate profiles", text: "Everyone in the household gets their own recommendations, watchlist and progress." },
  { title: "Pick up where you left off", text: "Playback position follows you from one device to the next." },
  { title: "Made for every screen", text: "The same library on a phone, a tablet or a television." },
];

export default function LandingPage() {
  return (
    <>
      <LandingRedirect />
      <header className="absolute inset-x-0 top-0 z-10">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between px-4 md:px-12">
          <Logo />
          <ButtonLink href="/login" variant="secondary" size="sm">Sign in</ButtonLink>
        </div>
      </header>

      <main>
        <section className="relative flex min-h-[85vh] items-center overflow-hidden bg-gradient-to-br from-[#2a1d0c] via-canvas to-canvas">
          <div className="absolute inset-0 bg-gradient-to-t from-canvas to-transparent" aria-hidden="true" />
          <div className="relative mx-auto w-full max-w-[1600px] px-4 md:px-12">
            <h1 className="max-w-2xl font-display text-4xl font-semibold leading-tight md:text-6xl">
              Stories worth staying in for.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ink-muted">
              Films and series in one place, on any screen, with a profile for everyone at home.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/register" size="lg">Get started</ButtonLink>
              <ButtonLink href="/login" variant="secondary" size="lg">Sign in</ButtonLink>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1600px] px-4 py-16 md:px-12">
          <div className="grid gap-6 md:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="rounded-card border border-line bg-surface p-6">
                <h2 className="font-display text-lg font-semibold">{f.title}</h2>
                <p className="mt-2 text-ink-muted">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
