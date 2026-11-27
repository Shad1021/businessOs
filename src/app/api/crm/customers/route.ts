
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";

import { db } from "@/lib/db/prisma";
import { getApiWorkspace } from "@/lib/auth/api-workspace";

const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .optional()
    .or(z.literal("")),
  phone: z.string().trim().max(30).optional(),
  company: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(5000).optional(),
});

function optionalText(value?: string) {
  return value?.trim() || null;
}

/**
 * GET /api/crm/customers
 *
 * Lists customers belonging to the authenticated user's workspace.
 *
 * Optional query parameters:
 *   search = customer name, company, email, or phone
 *   page   = page number
 *   limit  = records per page
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await getApiWorkspace();

    if (!auth.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: auth.error,
        },
        {
          status: auth.status,
        },
      );
    }

    const { workspaceId } = auth;

    const params = request.nextUrl.searchParams;
    const search = params.get("search")?.trim() ?? "";

    const requestedPage = Number(params.get("page")) || 1;
    const requestedLimit = Number(params.get("limit")) || 20;

    const page = Math.max(1, Math.floor(requestedPage));
    const limit = Math.min(100, Math.max(1, Math.floor(requestedLimit)));

    const where: Prisma.CustomerWhereInput = {
      workspaceId,
      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                company: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                email: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                phone: {
                  contains: search,
                },
              },
            ],
          }
        : {}),
    };

    const [customers, total] = await db.$transaction([
      db.customer.findMany({
        where,
        orderBy: {
          createdAt: "desc",
        },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.customer.count({
        where,
      }),
    ]);

    return NextResponse.json({
      ok: true,
      data: customers,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("CRM customer list error:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to retrieve customers.",
      },
      {
        status: 500,
      },
    );
  }
}

/**
 * POST /api/crm/customers
 *
 * Creates a customer in the authenticated user's workspace.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await getApiWorkspace();

    if (!auth.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: auth.error,
        },
        {
          status: auth.status,
        },
      );
    }

    const { workspaceId, userId } = auth;

    const body = await request.json().catch(() => null);
    const parsed = createCustomerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Please check the customer details.",
          details: parsed.error.flatten().fieldErrors,
        },
        {
          status: 400,
        },
      );
    }

    const customer = await db.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const created = await tx.customer.create({
          data: {
            workspaceId,
            name: parsed.data.name,
            email: optionalText(parsed.data.email),
            phone: optionalText(parsed.data.phone),
            company: optionalText(parsed.data.company),
            notes: optionalText(parsed.data.notes),
          },
        });

        await tx.auditLog.create({
          data: {
            workspaceId,
            userId,
            action: "CUSTOMER_CREATED",
            entity: JSON.stringify({
              type: "Customer",
              id: created.id,
              name: created.name,
            }),
          },
        });

        return created;
      },
    );

    return NextResponse.json(
      {
        ok: true,
        data: customer,
      },
      {
        status: 201,
      },
    );
  } catch (error) {
    console.error("CRM customer creation error:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to create customer.",
      },
      {
        status: 500,
      },
    );
  }
}
