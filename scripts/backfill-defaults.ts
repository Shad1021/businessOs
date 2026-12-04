/**
 * Idempotent: creates per-workspace defaults (pipeline stages, Free subscription, support settings,
 * expense categories) for workspaces created before these features existed. Never deletes data.
 * Run: npx tsx scripts/backfill-defaults.ts
 */
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";

const db = new PrismaClient();
const STAGES = [["New", "NEW", 10], ["Contacted", "CONTACTED", 20], ["Qualified", "QUALIFIED", 40], ["Proposal", "PROPOSAL", 60], ["Won", "WON", 100], ["Lost", "LOST", 0]] as const;
const CATEGORIES = ["Rent", "Utilities", "Salaries", "Transport", "Supplies", "Marketing", "Internet & phone", "Taxes & fees", "Other"];

async function main() {
  const workspaces = await db.workspace.findMany({ select: { id: true, name: true } });
  for (const w of workspaces) {
    if (!(await db.pipelineStage.count({ where: { workspaceId: w.id } }))) {
      await db.pipelineStage.createMany({ data: STAGES.map(([name, status, probability], position) => ({ workspaceId: w.id, name, status, probability, position })) });
    }
    const stages = await db.pipelineStage.findMany({ where: { workspaceId: w.id } });
    for (const s of stages) await db.lead.updateMany({ where: { workspaceId: w.id, stageId: null, status: s.status }, data: { stageId: s.id } });
    await db.subscription.upsert({ where: { workspaceId: w.id }, create: { workspaceId: w.id }, update: {} });
    await db.supportSettings.upsert({ where: { workspaceId: w.id }, create: { workspaceId: w.id, widgetKey: randomBytes(18).toString("base64url") }, update: {} });
    if (!(await db.expenseCategory.count({ where: { workspaceId: w.id } }))) {
      await db.expenseCategory.createMany({ data: CATEGORIES.map((name) => ({ workspaceId: w.id, name })), skipDuplicates: true });
    }
    console.log(`Defaults ensured for workspace ${w.id}`);
  }
}

main().finally(() => db.$disconnect());
