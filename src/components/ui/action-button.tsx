"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./api";
import { useToast } from "./toast";

type Props = {
  url: string;
  method?: string;
  body?: unknown;
  confirm?: string;
  success?: string;
  className?: string;
  children: React.ReactNode;
  redirectTo?: string | ((data: unknown) => string);
  disabled?: boolean;
  title?: string;
};

/** A button that calls an API route, shows feedback and refreshes server data. */
export function ActionButton({ url, method = "POST", body, confirm, success, className = "btn", children, redirectTo, disabled, title }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy || disabled}
      title={title}
      onClick={async () => {
        if (confirm && !window.confirm(confirm)) return;
        setBusy(true);
        try {
          const data = await api(url, { method, body: body ?? (method === "GET" ? undefined : {}) });
          if (success) toast(success);
          if (redirectTo) router.push(typeof redirectTo === "function" ? redirectTo(data) : redirectTo);
          router.refresh();
        } catch (error) {
          toast(error instanceof Error ? error.message : "Something went wrong.", "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Working…" : children}
    </button>
  );
}
