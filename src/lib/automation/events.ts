import type { Prisma } from "@prisma/client";
import { enqueueJob } from "@/lib/jobs/queue";

export const TRIGGERS = {
  "customer.created": "A customer is added",
  "lead.created": "A lead is created",
  "lead.stage_changed": "A lead moves to a new stage",
  "quotation.accepted": "A quotation is accepted",
  "invoice.issued": "An invoice is issued",
  "invoice.overdue": "An invoice becomes overdue",
  "payment.recorded": "A payment is recorded",
  "product.low_stock": "A product reaches low stock",
  "conversation.message_received": "A customer sends a message",
} as const;

export type TriggerKey = keyof typeof TRIGGERS;

/**
 * Publishes a domain event. Automation rules are evaluated asynchronously in a background job so
 * HTTP requests never block on them. `depth` is carried through to prevent automation loops.
 */
export async function emitEvent(workspaceId: string, trigger: TriggerKey, data: Prisma.InputJsonObject, depth = 0) {
  try {
    await enqueueJob("automation.event", { workspaceId, trigger, data, depth }, { workspaceId });
  } catch (error) {
    console.error(`Failed to enqueue event ${trigger}`, error);
  }
}
