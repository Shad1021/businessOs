"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";

export function StageSelect({ leadId, stageId, stages }: { leadId: string; stageId: string | null; stages: { id: string; name: string }[] }) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(stageId ?? "");
  return (
    <select
      className="select"
      style={{ width: "auto", height: 36 }}
      aria-label="Move to stage"
      value={value}
      onChange={async (e) => {
        const next = e.target.value;
        const prev = value;
        setValue(next);
        try {
          await api(`/api/crm/leads/${leadId}`, { method: "PATCH", body: { stageId: next } });
          toast("Stage updated.");
          router.refresh();
        } catch (err) {
          setValue(prev);
          toast(err instanceof Error ? err.message : "Could not move the lead.", "error");
        }
      }}
    >
      {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}
