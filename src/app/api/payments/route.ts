import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db/prisma";
import { parseJson, parseQuery, workspaceRoute } from "@/lib/http/api";
import { PAYMENT_METHODS, paymentInputSchema, recordPayment } from "@/lib/services/payments";

const listSchema = z.object({
  search: z.string().trim().max(120).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  status: z.enum(["RECORDED", "VOIDED"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().optional(),
  limit: z.coerce.number().optional(),
});

export const GET = workspaceRoute("workspace.view", async ({ request, ctx }) => {
  const q = parseQuery(request, listSchema);
  const page = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(q.limit || 25)));
  const where: Prisma.PaymentWhereInput = {
    workspaceId: ctx.workspaceId,
    ...(q.method ? { method: q.method } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.from || q.to ? { paidAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    ...(q.search ? { OR: [{ receiptNumber: { contains: q.search, mode: "insensitive" } }, { reference: { contains: q.search, mode: "insensitive" } }, { customer: { name: { contains: q.search, mode: "insensitive" } } }] } : {}),
  };
  const [payments, total] = await Promise.all([
    db.payment.findMany({ where, orderBy: { paidAt: "desc" }, skip: (page - 1) * limit, take: limit, include: { customer: { select: { id: true, name: true } }, invoice: { select: { id: true, number: true } } } }),
    db.payment.count({ where }),
  ]);
  return NextResponse.json({ ok: true, data: payments, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const POST = workspaceRoute("payments.record", async ({ request, ctx }) => recordPayment(ctx, await parseJson(request, paymentInputSchema)), { status: 201 });
