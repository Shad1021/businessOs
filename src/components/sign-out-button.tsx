"use client";

import { LogOut } from "lucide-react";

export default function SignOutButton({ compact = true }: { compact?: boolean }) {
  return (
    <button
      type="button"
      className={compact ? "icon-button" : "btn"}
      aria-label="Sign out"
      title="Sign out"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        window.location.href = "/login";
      }}
    >
      <LogOut size={15} />
      {!compact && "Sign out"}
    </button>
  );
}
