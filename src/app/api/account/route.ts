import { z } from "zod";
import { db } from "@/lib/db/prisma";
import { getSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/http/errors";
import { publicRoute, parseJson } from "@/lib/http/api";

export const PATCH = publicRoute(async ({ request }) => {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Please sign in.");
  const { name } = await parseJson(request, z.object({ name: z.string().trim().min(2).max(80) }));
  await db.user.update({ where: { id: session.userId }, data: { name } });
  return { name };
});
