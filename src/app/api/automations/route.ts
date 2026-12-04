import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { ruleSchema, validateRule } from "@/lib/automation/rules";

export const GET = workspaceRoute("automations.manage", async ({ ctx }) => db.automationRule.findMany({ where: { workspaceId: ctx.workspaceId }, orderBy: { createdAt: "asc" } }));

export const POST = workspaceRoute("automations.manage", async ({ request, ctx }) => {
  const rule = await parseJson(request, ruleSchema);
  await validateRule(ctx.workspaceId, rule);
  const created = await db.automationRule.create({ data: { workspaceId: ctx.workspaceId, createdById: ctx.userId, name: rule.name, trigger: rule.trigger, enabled: rule.enabled, conditions: rule.conditions as Prisma.InputJsonValue, actions: rule.actions as Prisma.InputJsonValue } });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "AUTOMATION_CREATED", type: "AutomationRule", id: created.id, details: { trigger: rule.trigger } });
  return created;
}, { status: 201 });
