"use client";

export type ApiResult<T> = { ok: boolean; data?: T; error?: string; details?: Record<string, string[] | undefined> };

/** Calls a Business OS API route and returns `data`, throwing an Error with a user-friendly message on failure. */
export async function api<T = unknown>(url: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const response = await fetch(url, {
    method: init.method ?? (init.body !== undefined || init.form ? "POST" : "GET"),
    credentials: "same-origin",
    cache: "no-store",
    headers: init.form ? undefined : { "Content-Type": "application/json" },
    body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
  });
  let result: ApiResult<T> | null = null;
  try {
    result = (await response.json()) as ApiResult<T>;
  } catch {
    // Non-JSON response
  }
  if (!response.ok || !result?.ok) {
    const details = result?.details ? Object.entries(result.details).map(([k, v]) => (v?.length ? `${k}: ${v.join(" ")}` : "")).filter(Boolean).join(" · ") : "";
    throw new Error([result?.error ?? `Request failed (${response.status}).`, details].filter(Boolean).join(" "));
  }
  return result.data as T;
}

/** Reads a form into a plain object, converting empty strings to undefined. */
export function formValues(form: HTMLFormElement): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  new FormData(form).forEach((value, key) => {
    if (typeof value === "string") out[key] = value.trim() === "" ? undefined : value.trim();
  });
  return out;
}
