import { ButtonLink } from "@/components/ui/Button";

export default function TitleNotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 pt-16 text-center">
      <h1 className="font-display text-2xl font-semibold">Title not found</h1>
      <p className="mt-2 text-ink-muted">This title does not exist or is no longer available.</p>
      <div className="mt-6">
        <ButtonLink href="/browse">Back to browse</ButtonLink>
      </div>
    </main>
  );
}
