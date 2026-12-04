import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { createSession } from "@/lib/auth/session";
import { errorResponse, parseJson } from "@/lib/http/api";
import { assertLoginAllowed } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { hashPassword, verifyPassword } from "@/lib/services/auth";

const schema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});

// Unknown emails still run a full bcrypt comparison so response timing does not reveal accounts.
let dummyHash: string | undefined;
const getDummyHash = async () => (dummyHash ??= await hashPassword(`dummy-${Date.now()}`));

export async function POST(request: Request) {
  try {
    const { email, password } = await parseJson(request, schema);
    const { ipAddress } = await requestMeta();
    await assertLoginAllowed(email, ipAddress);

    const user = await db.user.findUnique({ where: { email } });
    const valid = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
    await db.loginAttempt.create({ data: { email, ipAddress, success: Boolean(user && valid) } });

    if (!user || !valid) return NextResponse.json({ ok: false, error: "Email or password is incorrect." }, { status: 401 });
    if (user.status !== "ACTIVE") {
      return NextResponse.json({ ok: false, error: "This account is not active. Contact support for help." }, { status: 403 });
    }

    await createSession(user);
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const membership = await db.workspaceMember.findFirst({ where: { userId: user.id }, select: { id: true } });
    return NextResponse.json({ ok: true, next: membership ? "/dashboard" : "/onboarding" });
  } catch (error) {
    return errorResponse(error);
  }
}
