"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export function PlanButton({ plan, current, upgrade, paymentsEnabled, canManage }: { plan: string; current: string; upgrade: boolean; paymentsEnabled: boolean; canManage: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (plan === current) return <span className="badge badge-accent">Current plan</span>;
  if (!canManage) return null;
  if (upgrade && !paymentsEnabled) return <span className="small muted">Online payment not configured</span>;
  return (
    <button className={upgrade ? "btn btn-primary btn-sm" : "btn btn-sm"} disabled={busy} onClick={async () => {
      if (!upgrade && !window.confirm(`Downgrade to ${plan.toLowerCase()}? It takes effect at the end of your current billing period.`)) return;
      setBusy(true);
      try {
        if (upgrade) {
          const { checkoutUrl } = await api<{ checkoutUrl: string }>("/api/billing/checkout", { body: { plan } });
          window.location.href = checkoutUrl;
          return;
        }
        await api("/api/billing/change", { body: { plan } });
        toast("Downgrade scheduled."); router.refresh();
      } catch (err) { toast(err instanceof Error ? err.message : "Could not change plan.", "error"); } finally { setBusy(false); }
    }}>{busy ? "Please wait…" : upgrade ? "Upgrade" : "Downgrade"}</button>
  );
}
