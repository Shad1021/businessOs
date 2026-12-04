import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { db } from "@/lib/db/prisma";
import { requestMeta } from "@/lib/request";

export const COOKIE_NAME = "businessos_session";
const SESSION_DAYS = 30;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

const secretValue = process.env.AUTH_SECRET;
if (!secretValue && process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
  throw new Error("AUTH_SECRET must be configured in production.");
}
export const sessionSecret = new TextEncoder().encode(secretValue || "local-development-secret-change-me-please-32");

export type SessionPayload = {
  sessionId: string;
  userId: string;
  email: string;
  name: string;
  emailVerified: boolean;
  activeWorkspaceId: string | null;
};

/** Creates a server-side session row and sets the signed cookie. Route handlers only. */
export async function createSession(user: { id: string }) {
  const meta = await requestMeta();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const session = await db.session.create({
    data: { userId: user.id, expiresAt, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
  });
  const token = await new SignJWT({ sid: session.id, uid: user.id })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(sessionSecret);
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return session;
}

async function readToken(): Promise<{ sid: string; uid: string } | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret);
    if (typeof payload.sid !== "string" || typeof payload.uid !== "string") return null;
    return { sid: payload.sid, uid: payload.uid };
  } catch {
    return null;
  }
}

/** Validates the cookie against the database: revoked, expired or suspended sessions are rejected. */
export const getSession = cache(async (): Promise<SessionPayload | null> => {
  const token = await readToken();
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: token.sid },
    include: { user: { select: { id: true, email: true, name: true, status: true, emailVerifiedAt: true } } },
  });
  if (!session || session.userId !== token.uid || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.user.status !== "ACTIVE") return null;
  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  }
  return {
    sessionId: session.id,
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
    emailVerified: Boolean(session.user.emailVerifiedAt),
    activeWorkspaceId: session.activeWorkspaceId,
  };
});

export async function destroySession() {
  const token = await readToken();
  if (token) {
    await db.session.updateMany({ where: { id: token.sid, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  (await cookies()).delete(COOKIE_NAME);
}

export async function revokeOtherSessions(userId: string, keepSessionId?: string) {
  await db.session.updateMany({
    where: { userId, revokedAt: null, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}
