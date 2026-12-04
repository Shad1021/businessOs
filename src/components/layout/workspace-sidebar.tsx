"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3, Bell, Bot, Boxes, ChevronsUpDown, CheckSquare, FileText, FolderOpen, Inbox, LayoutDashboard, Menu,
  Receipt, ScrollText, Settings, Target, Users, Wallet, Workflow, Banknote, Search,
} from "lucide-react";
import SignOutButton from "@/components/sign-out-button";

export type NavPermissions = { finance: boolean; reports: boolean; automations: boolean };
type Props = {
  workspace: { id: string; name: string; currency: string };
  workspaces: { id: string; name: string }[];
  user: { name: string; email: string; roleLabel: string };
  permissions: NavPermissions;
  counts: { inbox: number; notifications: number; tasks: number };
  children: React.ReactNode;
};

type Item = { label: string; href: string; icon: React.ComponentType<{ size?: number }>; count?: number; show?: boolean };

export default function AppFrame({ workspace, workspaces, user, permissions, counts, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const sections: { label: string; items: Item[] }[] = [
    { label: "Workspace", items: [
      { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
      { label: "Tasks", href: "/dashboard/tasks", icon: CheckSquare, count: counts.tasks },
    ] },
    { label: "Sales & CRM", items: [
      { label: "Customers", href: "/dashboard/customers", icon: Users },
      { label: "Leads & pipeline", href: "/dashboard/leads", icon: Target },
      { label: "Products & services", href: "/dashboard/products", icon: Boxes },
    ] },
    { label: "Money", items: [
      { label: "Quotations", href: "/dashboard/quotations", icon: ScrollText },
      { label: "Invoices", href: "/dashboard/invoices", icon: FileText },
      { label: "Payments", href: "/dashboard/payments", icon: Banknote },
      { label: "Expenses", href: "/dashboard/expenses", icon: Receipt },
      { label: "Finance", href: "/dashboard/finance", icon: Wallet, show: permissions.finance },
    ] },
    { label: "Support & AI", items: [
      { label: "Inbox", href: "/dashboard/inbox", icon: Inbox, count: counts.inbox },
      { label: "Documents", href: "/dashboard/documents", icon: FolderOpen },
      { label: "AI assistant", href: "/dashboard/assistant", icon: Bot },
      { label: "Reports", href: "/dashboard/reports", icon: BarChart3, show: permissions.reports },
    ] },
    { label: "Manage", items: [
      { label: "Automations", href: "/dashboard/automations", icon: Workflow, show: permissions.automations },
      { label: "Settings", href: "/dashboard/settings", icon: Settings },
    ] },
  ];

  const isActive = (href: string) => (href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  async function switchTo(id: string) {
    setSwitcher(false);
    if (id === workspace.id) return;
    await fetch("/api/workspace/switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId: id }) });
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="app-shell">
      {open && <div className="sidebar-overlay" onClick={() => setOpen(false)} />}
      <aside className={`workspace-sidebar${open ? " open" : ""}`} aria-label="Main navigation">
        <Link href="/dashboard" className="sidebar-brand" aria-label="Business OS home">
          <span className="brand-mark">b</span>
          <span className="brand-word">business<span>OS</span></span>
        </Link>
        <div className="sidebar-workspace">
          <div className="workspace-switcher">
            <button type="button" onClick={() => setSwitcher((s) => !s)} aria-expanded={switcher} aria-haspopup="menu">
              <span className="workspace-initial">{workspace.name.slice(0, 1).toUpperCase()}</span>
              <span className="workspace-meta">
                <strong title={workspace.name}>{workspace.name}</strong>
                <small>{workspace.currency} · {user.roleLabel}</small>
              </span>
              <ChevronsUpDown size={14} />
            </button>
            {switcher && (
              <div className="switcher-menu" role="menu">
                {workspaces.map((w) => (
                  <button key={w.id} type="button" role="menuitem" className={w.id === workspace.id ? "current" : ""} onClick={() => switchTo(w.id)}>{w.name}</button>
                ))}
                <Link href="/onboarding?new=1" role="menuitem">+ Create workspace</Link>
              </div>
            )}
          </div>
        </div>
        <nav className="sidebar-scroll">
          {sections.map((section) => {
            const items = section.items.filter((i) => i.show !== false);
            if (!items.length) return null;
            return (
              <div key={section.label}>
                <span className="sidebar-eyebrow">{section.label}</span>
                <div className="sidebar-links">
                  {items.map((item) => (
                    <Link key={item.href} href={item.href} className={`sidebar-link${isActive(item.href) ? " active" : ""}`} aria-current={isActive(item.href) ? "page" : undefined}>
                      <item.icon size={16} />
                      <span>{item.label}</span>
                      {item.count ? <span className="count">{item.count > 99 ? "99+" : item.count}</span> : null}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-account">
            <span className="account-avatar">{user.name.slice(0, 1).toUpperCase()}</span>
            <span className="account-copy"><strong>{user.name}</strong><small>{user.email}</small></span>
            <SignOutButton />
          </div>
        </div>
      </aside>
      <div className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="icon-button mobile-nav-toggle" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu size={16} /></button>
            <form action="/dashboard/search" className="topbar-search" role="search">
              <Search size={14} />
              <input name="q" placeholder="Search customers, leads, invoices…" aria-label="Search workspace" />
            </form>
          </div>
          <div className="topbar-right">
            <Link href="/dashboard/notifications" className="icon-button" aria-label={`Notifications${counts.notifications ? ` (${counts.notifications} unread)` : ""}`}>
              <Bell size={15} />
              {counts.notifications > 0 && <span className="dot" />}
            </Link>
            <Link href="/dashboard/settings/account" className="topbar-avatar" aria-label="Account settings" style={{ textDecoration: "none" }}>{user.name.slice(0, 1).toUpperCase()}</Link>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
