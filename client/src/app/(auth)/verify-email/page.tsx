import { AuthShell } from "@/components/auth/AuthShell";
import { VerifyEmailForm } from "@/components/auth/VerifyEmailForm";

export const metadata = { title: "Verify email · Lumeo" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;

  return (
    <AuthShell
      title="Verify your email"
      subtitle="Confirm your email address to complete account verification."
      footer="Lumeo account security"
    >
      <VerifyEmailForm token={token} />
    </AuthShell>
  );
}
