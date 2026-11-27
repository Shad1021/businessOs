
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db/prisma";
import { requireWorkspace } from "@/lib/auth/workspace";
import { Prisma } from "@prisma/client";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    email: z.string().trim().email().max(254).nullable().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    company: z.string().trim().max(160).nullable().optional(),
    notes: z.string().trim().max(5000).nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });

export async function GET(
  _request: NextRequest,
  context: RouteContext,
) {
  try {
    const { workspaceId } = await requireWorkspace();
    const { id } = await context.params;

    const customer = await db.customer.findFirst({
      where: {
        id,
        workspaceId,
      },
    });

    if (!customer) {
      return NextResponse.json(
        {
          ok: false,
          error: "Customer not found.",
        },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      data: customer,
    });
  } catch (error) {
    console.error("CRM customer details error:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to retrieve customer.",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    const { workspaceId, userId } = await requireWorkspace();
    const { id } = await context.params;

    const body = await request.json().catch(() => null);
    const parsed = updateCustomerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Please check the customer details.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const existing = await db.customer.findFirst({
      where: {
        id,
        workspaceId,
      },
      select: {
        id: true,
      },
    });

    if (!existing) {
      return NextResponse.json(
        {
          ok: false,
          error: "Customer not found.",
        },
        { status: 404 },
      );
    }

    const customer = await db.$transaction(async (tx: Prisma.TransactionClient) => {
      const updated = await tx.customer.update({
        where: {
          id: existing.id,
        },
        data: parsed.data,
      });

      await tx.auditLog.create({
        data: {
          workspaceId,
          userId,
          action: "CUSTOMER_UPDATED",
          entity: JSON.stringify({
            type: "Customer",
            id: updated.id,
          }),
        },
      });

      return updated;
    });

    return NextResponse.json({
      ok: true,
      data: customer,
    });
  } catch (error) {
    console.error("CRM customer update error:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to update customer.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext,
) {
  try {
    const { workspaceId, userId } = await requireWorkspace();
    const { id } = await context.params;

    const existing = await db.customer.findFirst({
      where: {
        id,
        workspaceId,
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (!existing) {
      return NextResponse.json(
        {
          ok: false,
          error: "Customer not found.",
        },
        { status: 404 },
      );
    }

    await db.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.customer.delete({
        where: {
          id: existing.id,
        },
      });

      await tx.auditLog.create({
        data: {
          workspaceId,
          userId,
          action: "CUSTOMER_DELETED",
          entity: JSON.stringify({
            type: "Customer",
            id: existing.id,
            name: existing.name,
          }),
        },
      });
    });

    return NextResponse.json({
      ok: true,
      message: "Customer deleted successfully.",
    });
  } catch (error) {
    console.error("CRM customer deletion error:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to delete customer.",
      },
      { status: 500 },
    );
  }
}
