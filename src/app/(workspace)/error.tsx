"use client";

import { useEffect } from "react";

/** Friendly error boundary for workspace pages. Error details are logged server-side, never shown to users. */
export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <div className="card-body stack-sm">
        <h2 style={{ fontSize: 18 }}>Something went wrong</h2>
        <p className="muted" style={{ margin: 0 }}>We could not load this page. Please try again. If the problem continues, contact support{error.digest ? ` and mention reference ${error.digest}` : ""}.</p>
        <div><button className="btn btn-primary" onClick={reset}>Try again</button></div>
      </div>
    </div>
  );
}
