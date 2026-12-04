"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, formValues } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <form className="form" style={{ maxWidth: 420 }} onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      try { await api("/api/account", { method: "PATCH", body: { name: formValues(e.currentTarget).name } }); toast("Profile updated."); router.refresh(); }
      catch (err) { toast(err instanceof Error ? err.message : "Could not save.", "error"); } finally { setBusy(false); }
    }}>
      <label className="field"><span>Full name</span><input name="name" required minLength={2} maxLength={80} defaultValue={name} /></label>
      <label className="field"><span>Email</span><input value={email} disabled readOnly /></label>
      <div><button className="btn btn-primary" disabled={busy}>Save</button></div>
    </form>
  );
}

export function PasswordForm() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form className="form" style={{ maxWidth: 420 }} onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const v = formValues(form);
      if (v.newPassword !== v.confirm) return setError("The new passwords do not match.");
      setBusy(true); setError("");
      try { await api("/api/account/password", { body: { currentPassword: v.currentPassword, newPassword: v.newPassword } }); toast("Password changed. Other devices were signed out."); form.reset(); }
      catch (err) { setError(err instanceof Error ? err.message : "Could not change the password."); } finally { setBusy(false); }
    }}>
      {error && <div className="alert-error">{error}</div>}
      <label className="field"><span>Current password</span><input name="currentPassword" type="password" required autoComplete="current-password" /></label>
      <label className="field"><span>New password</span><input name="newPassword" type="password" required minLength={10} autoComplete="new-password" /><small>At least 10 characters with a letter and a number.</small></label>
      <label className="field"><span>Confirm new password</span><input name="confirm" type="password" required minLength={10} autoComplete="new-password" /></label>
      <div><button className="btn btn-primary" disabled={busy}>{busy ? "Updating…" : "Change password"}</button></div>
    </form>
  );
}
