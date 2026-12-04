import { db } from "@/lib/db/prisma";
import { ApiError } from "@/lib/http/errors";
import { workspaceRoute } from "@/lib/http/api";

export const GET = workspaceRoute("workspace.view", async ({ ctx, params }) => {
  const payment = await db.payment.findFirst({ where: { id: params.id, workspaceId: ctx.workspaceId }, include: { customer: true, invoice: true } });
  if (!payment) throw new ApiError(404, "Payment not found.");
  return payment;
});
