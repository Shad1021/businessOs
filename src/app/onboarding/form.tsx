"use client";

import { useState } from "react";

const INDUSTRIES = ["Retail", "Professional services", "Technology", "Construction", "Education", "Healthcare", "Hospitality", "Agriculture", "Manufacturing", "Transport & logistics", "Beauty & wellness", "Other"];

export function OnboardingForm({ additional }: { additional: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setError(""); setBusy(true);
      const f = new FormData(e.currentTarget);
      const res = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.get("name"), industry: f.get("industry"), currency: f.get("currency"), phone: f.get("phone"), additional }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setBusy(false); setError(body.error ?? "Could not create the workspace."); return; }
      window.location.href = body.next ?? "/dashboard";
    }}>
      <label className="field"><span>Business name</span><input name="name" required minLength={2} maxLength={100} /></label>
      <div className="form-row">
        <label className="field"><span>Industry</span><select name="industry" defaultValue="Other">{INDUSTRIES.map((i) => <option key={i}>{i}</option>)}</select></label>
        <label className="field"><span>Default currency</span><select name="currency" defaultValue="UGX"><option value="UGX">UGX — Uganda Shilling</option><option value="KES">KES — Kenyan Shilling</option><option value="TZS">TZS — Tanzanian Shilling</option><option value="RWF">RWF — Rwandan Franc</option><option value="USD">USD — US Dollar</option><option value="EUR">EUR — Euro</option><option value="GBP">GBP — Pound Sterling</option></select></label>
      </div>
      <label className="field"><span>Business phone (optional)</span><input name="phone" type="tel" maxLength={30} /></label>
      {error && <div className="alert-error" role="alert">{error}</div>}
      <button className="btn btn-primary" style={{ height: 40 }} disabled={busy}>{busy ? "Creating workspace…" : "Create workspace"}</button>
    </form>
  );
}
