import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { resolveWorkspace, type WorkspaceContext } from "@/lib/auth/context";
import { can, type Permission } from "@/lib/auth/permissions";
import { ApiError } from "./errors";

export { ApiError } from "./errors";

type Params = Record<string, string>;
type RouteContext = { params: Promise<Params> };

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ ok: false, error: error.message, details: error.details }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { ok: false, error: "Please check the details and try again.", details: error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return NextResponse.json({ ok: false, error: "A record with these details already exists." }, { status: 409 });
    if (error.code === "P2025") return NextResponse.json({ ok: false, error: "Record not found." }, { status: 404 });
  }
  console.error("Unhandled API error:", error);
  return NextResponse.json({ ok: false, error: "Something went wrong. Please try again." }, { status: 500 });
}

export async function parseJson<S extends ZodTypeAny>(request: Request, schema: S): Promise<z.infer<S>> {
  const body = await request.json().catch(() => {
    throw new ApiError(400, "The request body must be valid JSON.");
  });
  return schema.parse(body);
}

export function parseQuery<S extends ZodTypeAny>(request: NextRequest, schema: S): z.infer<S> {
  return schema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
}

type Handler = (args: { request: NextRequest; ctx: WorkspaceContext; params: Params }) => Promise<unknown>;

/**
 * Wraps a workspace-scoped route: authenticates, resolves the workspace from membership,
 * enforces the permission, and converts results/errors into the `{ ok, data | error }` envelope.
 * Handlers may return a Response to bypass the envelope (e.g. file downloads).
 */
export function workspaceRoute(permission: Permission | null, handler: Handler, options: { status?: number } = {}) {
  return async (request: NextRequest, context: RouteContext) => {
    try {
      const resolved = await resolveWorkspace();
      if (!resolved.ok) return NextResponse.json({ ok: false, error: resolved.error }, { status: resolved.status });
      if (permission && !can(resolved.ctx.role, permission)) {
        return NextResponse.json({ ok: false, error: "You do not have permission to do that." }, { status: 403 });
      }
      const params = context?.params ? await context.params : {};
      const result = await handler({ request, ctx: resolved.ctx, params });
      if (result instanceof Response) return result;
      return NextResponse.json({ ok: true, data: result ?? null }, { status: options.status ?? 200 });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Public route wrapper (no auth): only error normalisation. */
export function publicRoute(handler: (args: { request: NextRequest; params: Params }) => Promise<unknown>) {
  return async (request: NextRequest, context: RouteContext) => {
    try {
      const params = context?.params ? await context.params : {};
      const result = await handler({ request, params });
      if (result instanceof Response) return result;
      return NextResponse.json({ ok: true, data: result ?? null });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export const pagination = (input: { page?: unknown; limit?: unknown }, defaultLimit = 20) => {
  const page = Math.max(1, Math.floor(Number(input.page) || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(Number(input.limit) || defaultLimit)));
  return { page, limit, skip: (page - 1) * limit };
};
