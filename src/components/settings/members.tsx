"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

const ROLES = [["OWNER", "Owner"], ["ADMIN", "Administrator"], ["MANAGER", "Manager"], ["STAFF", "Staff"]] as const;

export function InviteForm({ assignable }: { assignable: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <form className="row" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const data = new FormData(form);
      setBusy(true);
      try {
        await api("/api/workspace/invitations", { body: { email: data.get("email"), role: data.get("role") } });
        toast("Invitation sent."); form.reset(); router.refresh();
      } catch (err) { toast(err instanceof Error ? err.message : "Could not send the invitation.", "error"); } finally { setBusy(false); }
    }}>
      <input className="input" name="email" type="email" required placeholder="colleague@business.com" style={{ maxWidth: 280 }} aria-label="Email address" />
      <select className="select" name="role" defaultValue="STAFF" style={{ width: "auto" }} aria-label="Role">{ROLES.filter(([r]) => assignable.includes(r)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send invitation"}</button>
    </form>
  );
}

export function RoleSelect({ memberId, role, assignable, disabled }: { memberId: string; role: string; assignable: string[]; disabled: boolean }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <select className="select" style={{ width: "auto", height: 30 }} defaultValue={role} disabled={disabled} aria-label="Role" onChange={async (e) => {
      try { await api(`/api/workspace/members/${memberId}`, { method: "PATCH", body: { role: e.target.value } }); toast("Role updated."); router.refresh(); }
      catch (err) { toast(err instanceof Error ? err.message : "Could not change role.", "error"); e.target.value = role; }
    }}>
      {ROLES.filter(([r]) => r === role || assignable.includes(r)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
