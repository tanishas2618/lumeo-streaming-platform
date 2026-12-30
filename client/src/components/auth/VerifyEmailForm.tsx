"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { authApi } from "@/lib/auth-api";

export function VerifyEmailForm({ token }: { token: string }) {
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function verify() {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const result = await authApi.verifyEmail(token);
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email verification failed.");
    } finally {
      setLoading(false);
    }
  }

  async function resend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    const email = String(new FormData(e.currentTarget).get("email") || "").trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }

    setResending(true);
    try {
      const result = await authApi.resendVerification(email);
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to resend verification.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="space-y-5">
      {token && (
        <Button type="button" loading={loading} onClick={verify} className="w-full" size="lg">
          Verify email
        </Button>
      )}

      {!token && (
        <p className="text-sm text-ink-muted">
          Open your Lumeo verification link or request another one below.
        </p>
      )}

      <form onSubmit={resend} noValidate className="space-y-3">
        <Field label="Account email" name="email" type="email" autoComplete="email" />
        <Button type="submit" loading={resending} className="w-full" size="lg">
          Resend verification link
        </Button>
      </form>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {message && <p role="status" className="text-sm text-ink">{message}</p>}

      <p className="text-center text-sm">
        <Link href="/login" className="text-ink underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
