import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { assertFeature } from "@/lib/billing/entitlements";
import { TRIGGERS, type TriggerKey } from "./events";
import { ACTIONS_FOR_TRIGGER, actionSchema, conditionSchema } from "./engine";

export const ruleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  trigger: z.string().refine((t): t is TriggerKey => t in TRIGGERS, "Unknown trigger."),
  conditions: z.array(conditionSchema).max(5).default([]),
  actions: z.array(actionSchema).min(1, "Add at least one action.").max(5),
  enabled: z.boolean().default(true),
});

export async function validateRule(workspaceId: string, rule: z.infer<typeof ruleSchema>) {
  await assertFeature(workspaceId, "automations");
  const allowed = ACTIONS_FOR_TRIGGER[rule.trigger as TriggerKey];
  for (const a of rule.actions) {
    if (!allowed.includes(a.type)) throw new ApiError(400, `“${a.type}” cannot be used with this trigger.`);
    const userIds = [a.type === "create_task" ? a.assignTo : undefined, a.type === "assign_lead" ? a.userId : undefined].filter((v): v is string => Boolean(v) && v !== "lead_owner");
    for (const id of userIds) {
      if (!(await db.workspaceMember.findFirst({ where: { workspaceId, userId: id } }))) throw new ApiError(400, "An action refers to someone who is not a workspace member.");
    }
  }
  if ((await db.automationRule.count({ where: { workspaceId } })) >= 50) throw new ApiError(400, "A workspace can have up to 50 automation rules.");
}
