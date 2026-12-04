"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Refreshes server data periodically while something is processing in the background. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
