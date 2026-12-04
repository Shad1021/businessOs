import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { createSession } from "@/lib/auth/session";
import { errorResponse, parseJson } from "@/lib/http/api";
import { rateLimit } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { emailSchema, hashPassword, passwordSchema, sendVerificationEmail } from "@/lib/services/auth";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: passwordSchema,
});

export async function POST(request: Request) {
  try {
    const { ipAddress } = await requestMeta();
    await rateLimit(`register:${ipAddress ?? "unknown"}`, 10, 3600);
    const { name, email, password } = await parseJson(request, schema);
    const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) return NextResponse.json({ ok: false, error: "An account with this email already exists." }, { status: 409 });
    const user = await db.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
    await sendVerificationEmail(user);
    await createSession(user);
    return NextResponse.json({ ok: true, next: "/onboarding" }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
