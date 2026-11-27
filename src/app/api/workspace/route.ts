import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth/session";

const workspaceSchema = z.object({
  name: z.string().trim().min(2).max(100),

  industry: z
    .string()
    .trim()
    .max(80)
    .optional()
    .default("Other"),

  currency: z
    .enum(["UGX", "USD", "KES", "TZS", "RWF", "EUR", "GBP"])
    .default("UGX"),

  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .default(""),
});

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "workspace"
  );
}

export async function POST(request: Request) {
  try {
    const session = await getSession();

    if (!session) {
      return NextResponse.json(
        { ok: false, error: "Please sign in again." },
        { status: 401 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = workspaceSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Check the business details and try again.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const existingMembership =
      await db.workspaceMember.findFirst({
        where: {
          userId: session.userId,
        },
        select: {
          workspaceId: true,
        },
      });

    if (existingMembership) {
      return NextResponse.json({
        ok: true,
        next: "/dashboard",
      });
    }

    const base = slugify(parsed.data.name);
    const slug = `${base}-${randomUUID().slice(0, 6)}`;

    const workspace = await db.$transaction(async (tx: Prisma.TransactionClient) => {
      const createdWorkspace = await tx.workspace.create({
        data: {
          name: parsed.data.name,
          slug,
          industry: parsed.data.industry,
          currency: parsed.data.currency,
          phone: parsed.data.phone || null,
        },
      });

      await tx.workspaceMember.create({
        data: {
          workspaceId: createdWorkspace.id,
          userId: session.userId,
          role: "OWNER",
        },
      });

      await tx.auditLog.create({
        data: {
          workspaceId: createdWorkspace.id,
          userId: session.userId,
          action: "WORKSPACE_CREATED",
          entity: JSON.stringify({
            type: "Workspace",
            id: createdWorkspace.id,
            details: {
              industry: parsed.data.industry,
              phone: parsed.data.phone,
              currency: parsed.data.currency,
            },
          }),
        },
      });

      return createdWorkspace;
    });

    return NextResponse.json(
      {
        ok: true,
        workspaceId: workspace.id,
        next: "/dashboard",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Workspace creation error:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Unable to create your workspace. Please try again.",
      },
      { status: 500 },
    );
  }
}