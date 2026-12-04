import type { Job, Prisma } from "@prisma/client";
import { deliverEmail } from "@/lib/email/send";
import { processDocument } from "@/lib/services/document-intelligence";
import { generateAiReply } from "@/lib/services/support";
import { handleEvent, retryRun } from "@/lib/automation/engine";
import type { TriggerKey } from "@/lib/automation/events";
import { runMaintenance } from "./maintenance";

export type JobHandler = (payload: Prisma.JsonObject, job: Job) => Promise<void>;

const str = (v: unknown) => (typeof v === "string" ? v : "");

export const jobHandlers: Record<string, JobHandler> = {
  "email.send": async (p) => deliverEmail(str(p.emailId)),
  "document.extract": async (p) => processDocument(str(p.fileId)),
  "support.ai_reply": async (p) => generateAiReply(str(p.conversationId), str(p.messageId)),
  "automation.event": async (p) => handleEvent({ workspaceId: str(p.workspaceId), trigger: str(p.trigger) as TriggerKey, data: (p.data ?? {}) as Record<string, unknown>, depth: Number(p.depth) || 0 }),
  "automation.retry": async (p) => retryRun(str(p.runId)),
  "maintenance.hourly": async () => runMaintenance("hourly"),
  "maintenance.daily": async () => runMaintenance("daily"),
};
