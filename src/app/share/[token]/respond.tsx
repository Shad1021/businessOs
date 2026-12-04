"use client";

import { useState } from "react";

export function QuoteResponse({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "busy" | "ACCEPTED" | "REJECTED">("idle");
  const [error, setError] = useState("");
  if (state === "ACCEPTED" || state === "REJECTED") return <div className="alert alert-success" style={{ marginBottom: 16 }}>Thank you. The business has been notified that you {state.toLowerCase()} this quotation.</div>;
  const respond = async (decision: "ACCEPTED" | "REJECTED") => {
    if (!window.confirm(decision === "ACCEPTED" ? "Accept this quotation?" : "Decline this quotation?")) return;
    setState("busy"); setError("");
    const res = await fetch(`/api/share/${token}/respond`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
    const body = await res.json().catch(() => ({}));
    if (res.ok) setState(decision); else { setState("idle"); setError(body.error ?? "Could not record your response."); }
  };
  return (
    <div className="card" style={{ marginBottom: 16 }}><div className="card-body row-between">
      <span>Would you like to proceed with this quotation?</span>
      <span className="row"><button className="btn" disabled={state === "busy"} onClick={() => respond("REJECTED")}>Decline</button><button className="btn btn-primary" disabled={state === "busy"} onClick={() => respond("ACCEPTED")}>Accept quotation</button></span>
      {error && <div className="alert-error" style={{ width: "100%" }}>{error}</div>}
    </div></div>
  );
}
