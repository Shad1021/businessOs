"use client";
export default function SignOutButton() {
  return <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium">Sign out</button>;
}
