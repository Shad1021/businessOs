import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <h1>Reset your password</h1>
      <p>Enter your account email and we will send you a reset link.</p>
      <AuthForm endpoint="/api/auth/forgot-password" submitLabel="Send reset link" fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]} />
      <p className="small muted" style={{ marginTop: 18 }}><Link href="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}
