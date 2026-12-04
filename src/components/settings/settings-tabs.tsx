"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SettingsTabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="tabs" aria-label="Settings sections">
      {tabs.map((t) => <Link key={t.href} href={t.href} className={pathname === t.href ? "active" : ""}>{t.label}</Link>)}
    </nav>
  );
}
