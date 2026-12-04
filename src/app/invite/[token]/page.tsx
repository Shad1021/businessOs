import Link from "next/link";
import { getSession } from "@/lib/auth/session";
import { findInvitationByToken } from "@/lib/services/workspace";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Accept invitation" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invitation, session] = await Promise.all([findInvitationByToken(token), getSession()]);
  return (
    <AuthShell>
      {!invitation ? (
        <><h1>Invitation unavailable</h1><p>This invitation is invalid, has expired or was already used. Ask the workspace owner for a new one.</p><Link className="btn" href="/login">Sign in</Link></>
      ) : (
        <>
          <h1>Join {invitation.workspace.name}</h1>
          <p>You have been invited as <strong>{ROLE_LABELS[invitation.role]}</strong> ({invitation.email}).</p>
          {session ? (
            session.email.toLowerCase() === invitation.email.toLowerCase()
              ? <AuthForm endpoint="/api/invitations/accept" submitLabel="Accept invitation" extra={{ token }} fields={[]} redirectTo="/dashboard" />
              : <div className="alert alert-warning">You are signed in as {session.email}. Sign out and sign in as {invitation.email} to accept.</div>
          ) : (
            <div className="stack-sm">
              <Link className="btn btn-primary" href={`/login?next=/invite/${token}`}>Sign in to accept</Link>
              <Link className="btn" href={`/register?invite=${token}`}>Create an account</Link>
            </div>
          )}
        </>
      )}
    </AuthShell>
  );
}
