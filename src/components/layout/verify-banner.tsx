"use client";

import { useState } from "react";

export function VerifyBanner({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");
  return (
    <div className="verify-banner" role="status">
      <span>Please verify your email address ({email}) to secure your account.</span>
      {state === "sent" ? (
        <strong>{message}</strong>
      ) : (
        <button
          type="button"
          className="text-link"
          disabled={state === "sending"}
          onClick={async () => {
            setState("sending");
            const res = await fetch("/api/auth/resend-verification", { method: "POST" });
            const body = await res.json().catch(() => ({}));
            if (res.ok) { setState("sent"); setMessage("Verification email requested."); }
            else { setState("error"); setMessage(body.error ?? "Could not send the email."); }
          }}
        >
          {state === "sending" ? "Sending…" : "Resend verification email"}
        </button>
      )}
      {state === "error" && <span>{message}</span>}
    </div>
  );
}
