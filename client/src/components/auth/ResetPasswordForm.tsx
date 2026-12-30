"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { authApi } from "@/lib/auth-api";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const data = new FormData(e.currentTarget);
    const password = String(data.get("password") || "");
    const confirmPassword = String(data.get("confirmPassword") || "");

    if (!token) return setError("This reset link is missing or invalid.");
    if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return setError("Use at least 8 characters, including a letter and a number.");
    }
    if (password !== confirmPassword) {
      return setError("Passwords do not match.");
    }

    setLoading(true);
    try {
      await authApi.resetPassword(token, password);
      router.replace("/login?reset=success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reset password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field label="New password" name="password" type="password" autoComplete="new-password" />
      <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button type="submit" loading={loading} disabled={!token} className="w-full" size="lg">
        Reset password
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="text-ink underline underline-offset-4">Back to sign in</Link>
      </p>
    </form>
  );
}
