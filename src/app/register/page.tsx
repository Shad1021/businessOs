import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite } = await searchParams;
  return (
    <AuthShell>
      <h1>Create your account</h1>
      <p>{invite ? "Create an account to accept your invitation." : "Start your business workspace in minutes."}</p>
      <AuthForm endpoint="/api/auth/register" submitLabel="Create account" redirectTo={invite ? `/invite/${invite}` : undefined} fields={[
        { name: "name", label: "Full name", autoComplete: "name", minLength: 2 },
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "new-password", minLength: 10, hint: "At least 10 characters, including a letter and a number." },
      ]} />
      <p className="small muted" style={{ marginTop: 18 }}>Already registered? <Link href={invite ? `/login?next=/invite/${invite}` : "/login"}>Sign in</Link></p>
    </AuthShell>
  );
}
