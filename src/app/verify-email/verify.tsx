"use client";

import { useEffect, useRef, useState } from "react";

/** Verification is a POST (triggered here) so link scanners that prefetch GET URLs cannot consume the token. */
export function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<"working" | "done" | "error">("working");
  const [message, setMessage] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => { const b = await r.json().catch(() => ({})); if (r.ok) setState("done"); else { setState("error"); setMessage(b.error ?? "Verification failed."); } })
      .catch(() => { setState("error"); setMessage("Network error. Please try again."); });
  }, [token]);
  if (state === "working") return <p>Verifying…</p>;
  if (state === "done") return <div className="alert alert-success">Your email address is verified. Thank you!</div>;
  return <div className="alert-error">{message}</div>;
}
