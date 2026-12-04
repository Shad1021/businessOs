import { db } from "@/lib/db/prisma";
import { requirePageWorkspace } from "@/lib/auth/context";
import { getStages } from "@/lib/services/leads";
import { PipelineEditor } from "@/components/settings/pipeline-editor";

export const metadata = { title: "Pipeline settings" };

export default async function PipelineSettingsPage() {
  const ctx = await requirePageWorkspace("pipeline.manage");
  const [stages, counts] = await Promise.all([getStages(ctx.workspaceId), db.lead.groupBy({ by: ["stageId"], where: { workspaceId: ctx.workspaceId }, _count: true })]);
  const map = new Map(counts.map((c) => [c.stageId, c._count]));
  return <PipelineEditor stages={stages.map((s) => ({ id: s.id, name: s.name, status: s.status, probability: s.probability, leads: map.get(s.id) ?? 0 }))} />;
}
