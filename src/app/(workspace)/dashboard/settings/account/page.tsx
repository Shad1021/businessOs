import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { formatDateTime } from "@/lib/format";
import { ActionButton } from "@/components/ui/action-button";
import { PasswordForm, ProfileForm } from "@/components/settings/account";

export const metadata = { title: "My account" };

function device(ua: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return `${browser}${os ? ` on ${os}` : ""}`;
}

export default async function AccountPage() {
  const ctx = await requirePageWorkspace();
  const sessions = await db.session.findMany({ where: { userId: ctx.userId, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } });
  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <section className="card"><div className="card-header"><h2>Profile</h2></div><div className="card-body"><ProfileForm name={ctx.session.name} email={ctx.session.email} /></div></section>
      <section className="card"><div className="card-header"><h2>Password</h2></div><div className="card-body"><PasswordForm /></div></section>
      <section className="card">
        <div className="card-header"><div><h2>Active sessions</h2><p>Devices currently signed in to your account.</p></div>
          {sessions.length > 1 && <ActionButton url="/api/account/sessions" method="DELETE" className="btn btn-sm" confirm="Sign out all other devices?" success="Other sessions signed out.">Sign out other devices</ActionButton>}
        </div>
        <ul className="list">{sessions.map((s) => (
          <li key={s.id}>
            <span>{device(s.userAgent)} {s.id === ctx.session.sessionId && <span className="badge badge-accent">This device</span>}<div className="small subtle">{s.ipAddress ?? "Unknown IP"} · last active {formatDateTime(s.lastSeenAt)}</div></span>
            {s.id !== ctx.session.sessionId && <ActionButton url={`/api/account/sessions/${s.id}`} method="DELETE" className="btn btn-sm btn-ghost" success="Session signed out.">Sign out</ActionButton>}
          </li>
        ))}</ul>
      </section>
    </div>
  );
}
