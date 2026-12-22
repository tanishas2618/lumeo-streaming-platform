import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata = { title: "Create account · Lumeo" };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="Start streaming in a minute."
      footer={<>Already have an account? <Link href="/login" className="text-ink underline underline-offset-4">Sign in</Link></>}
    >
      <RegisterForm />
    </AuthShell>
  );
}
