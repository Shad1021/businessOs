"use client";

import { useRouter, usePathname } from "next/navigation";
import { useRef } from "react";

/** A GET filter form that updates the URL (and therefore server-rendered results). Selects submit on change. */
export function FilterForm({ children, className = "filters" }: { children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const ref = useRef<HTMLFormElement>(null);
  const submit = () => {
    if (!ref.current) return;
    const sp = new URLSearchParams();
    new FormData(ref.current).forEach((v, k) => {
      if (typeof v === "string" && v.trim()) sp.set(k, v.trim());
    });
    const q = sp.toString();
    router.push(q ? `${pathname}?${q}` : pathname);
  };
  return (
    <form
      ref={ref}
      className={className}
      role="search"
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      onChange={(e) => { if ((e.target as HTMLElement).tagName === "SELECT" || (e.target as unknown as HTMLInputElement).type === "date") submit(); }}
    >
      {children}
    </form>
  );
}
