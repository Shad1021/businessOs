"use client";
import Link from "next/link";
import {FormEvent, useState} from "react";

export default function LoginPage() {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
    const result = await response.json(); setBusy(false);
    if (!response.ok) { setError(result.error || "Sign in failed."); return; }
    window.location.href = result.next;
  }
  return <main className="grid min-h-screen place-items-center p-6"><section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"><Link href="/" className="text-sm font-semibold text-emerald-800">businessOS</Link><h1 className="mt-6 text-2xl font-semibold">Welcome back</h1><p className="mt-2 text-sm text-slate-500">Sign in to your business workspace.</p><form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-sm font-medium">Email<input required type="email" name="email" autoComplete="email" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><label className="block text-sm font-medium">Password<input required type="password" name="password" autoComplete="current-password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<button disabled={busy} className="w-full rounded-lg bg-emerald-800 px-4 py-3 font-medium text-white disabled:opacity-60">{busy ? "Signing in…" : "Sign in"}</button></form><p className="mt-5 text-sm text-slate-600">New to Business OS? <Link className="font-medium text-emerald-800" href="/register">Create an account</Link></p></section></main>;
}