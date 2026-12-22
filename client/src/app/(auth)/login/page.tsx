import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = { title: "Sign in · Lumeo" };

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in"
      subtitle="Welcome back. Pick up where you left off."
      footer={<>New to Lumeo? <Link href="/register" className="text-ink underline underline-offset-4">Create an account</Link></>}
    >
      <LoginForm />
    </AuthShell>
  );
}
