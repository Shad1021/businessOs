import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { VerifyEmail } from "./verify";

export const metadata = { title: "Verify email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell>
      <h1>Verify your email</h1>
      {token ? <VerifyEmail token={token} /> : <p>We sent a verification link to your email address. Open it to finish securing your account. You can request a new link from your dashboard.</p>}
      <p className="small muted" style={{ marginTop: 18 }}><Link href="/dashboard">Go to dashboard</Link></p>
    </AuthShell>
  );
}
