import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getSession()) redirect("/dashboard");
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : undefined;
  return (
    <AuthShell>
      <h1>Welcome back</h1>
      <p>Sign in to your business workspace.</p>
      <AuthForm endpoint="/api/auth/login" submitLabel="Sign in" redirectTo={safeNext} fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
      ]} />
      <p className="small muted" style={{ marginTop: 18 }}><Link href="/forgot-password">Forgot your password?</Link></p>
      <p className="small muted">New to Business OS? <Link href="/register">Create an account</Link></p>
    </AuthShell>
  );
}
