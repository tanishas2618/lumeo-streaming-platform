"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api";
import { authApi } from "@/lib/auth-api";
import { changePasswordSchema, fieldErrors } from "@/lib/validation";

export function PasswordSection() {
  const formRef = useRef<HTMLFormElement>(null);
  const { push } = useToast();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = changePasswordSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setLoading(true);
    try {
      await authApi.changePassword({ currentPassword: parsed.data.currentPassword, newPassword: parsed.data.newPassword });
      formRef.current?.reset();
      push("Password updated. Your other devices were signed out.");
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(err.details);
      else push(err instanceof Error ? err.message : "Could not change the password.", "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="password-h" className="rounded-card border border-line bg-surface p-6">
      <h2 id="password-h" className="font-display text-xl font-semibold">Password</h2>
      <p className="mt-1 text-sm text-ink-muted">Changing your password signs out your other devices.</p>
      <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-4 max-w-sm space-y-4">
        <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" error={errors.currentPassword} />
        <Field label="New password" name="newPassword" type="password" autoComplete="new-password" error={errors.newPassword} />
        <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" error={errors.confirmPassword} />
        <Button type="submit" loading={loading}>Update password</Button>
      </form>
    </section>
  );
}
