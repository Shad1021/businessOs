import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { audit } from "@/lib/audit";
import { ApiError } from "@/lib/http/errors";
import { parseJson, workspaceRoute } from "@/lib/http/api";
import { ruleSchema } from "@/lib/automation/rules";
import { ACTIONS_FOR_TRIGGER } from "@/lib/automation/engine";
import type { TriggerKey } from "@/lib/automation/events";

export const PATCH = workspaceRoute("automations.manage", async ({ request, ctx, params }) => {
  const rule = await db.automationRule.findFirst({ where: { id: params.id, workspaceId: ctx.workspaceId } });
  if (!rule) throw new ApiError(404, "Automation not found.");
  const input = await parseJson(request, ruleSchema.partial().extend({ enabled: z.boolean().optional() }));
  const trigger = (input.trigger ?? rule.trigger) as TriggerKey;
  if (input.actions?.some((a) => !ACTIONS_FOR_TRIGGER[trigger].includes(a.type))) throw new ApiError(400, "An action is not valid for this trigger.");
  const updated = await db.automationRule.update({ where: { id: rule.id }, data: { ...input, conditions: input.conditions as Prisma.InputJsonValue | undefined, actions: input.actions as Prisma.InputJsonValue | undefined } });
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "AUTOMATION_UPDATED", type: "AutomationRule", id: rule.id, details: { fields: Object.keys(input) } });
  return updated;
});

export const DELETE = workspaceRoute("automations.manage", async ({ ctx, params }) => {
  const r = await db.automationRule.deleteMany({ where: { id: params.id, workspaceId: ctx.workspaceId } });
  if (!r.count) throw new ApiError(404, "Automation not found.");
  await audit({ workspaceId: ctx.workspaceId, userId: ctx.userId, action: "AUTOMATION_DELETED", type: "AutomationRule", id: params.id });
  return { deleted: true };
});
