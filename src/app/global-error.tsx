"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#F7F8FA", color: "#171F2B" }}>
        <div style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: 22 }}>Business OS is temporarily unavailable</h1>
          <p>Please try again in a moment.</p>
          <button onClick={reset} style={{ padding: "8px 16px", border: 0, borderRadius: 6, background: "#4568E8", color: "#fff" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
