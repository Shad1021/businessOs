import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell>
      <h1>Choose a new password</h1>
      {token ? (
        <>
          <p>All other sessions will be signed out.</p>
          <AuthForm endpoint="/api/auth/reset-password" submitLabel="Update password" extra={{ token }} successMessage="Your password has been updated. You can now sign in."
            fields={[{ name: "password", label: "New password", type: "password", autoComplete: "new-password", minLength: 10, hint: "At least 10 characters, including a letter and a number." }, { name: "confirm", label: "Confirm password", type: "password", autoComplete: "new-password", minLength: 10 }]} />
        </>
      ) : <div className="alert-error">This reset link is incomplete. Request a new one.</div>}
      <p className="small muted" style={{ marginTop: 18 }}><Link href="/login">Sign in</Link> · <Link href="/forgot-password">Request a new link</Link></p>
    </AuthShell>
  );
}
