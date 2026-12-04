import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

const COOKIE = "businessos_session";
const secret = new TextEncoder().encode(process.env.AUTH_SECRET || "local-development-secret-change-me-please-32");

/** Public endpoints that legitimately receive cross-origin or server-to-server POSTs. */
const ORIGIN_EXEMPT = [/^\/api\/webhooks\//, /^\/api\/widget\//, /^\/api\/jobs\/run$/];

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin) {
    // Browsers send Origin on cross-site POSTs; fall back to Referer when Origin is absent.
    const referer = request.headers.get("referer");
    if (!referer) return true;
    try { return new URL(referer).host === host; } catch { return false; }
  }
  try {
    const allowed = new Set([host, process.env.APP_URL ? new URL(process.env.APP_URL).host : null].filter(Boolean));
    return allowed.has(new URL(origin).host);
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // CSRF defence-in-depth: cookie-authenticated state changes must come from our own origin.
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(request.method) && !ORIGIN_EXEMPT.some((r) => r.test(pathname))) {
    if (!sameOrigin(request)) return NextResponse.json({ ok: false, error: "Cross-origin request blocked." }, { status: 403 });
  }

  // Fast redirect for signed-out visitors; the authoritative session check happens server-side.
  if (pathname.startsWith("/dashboard")) {
    const token = request.cookies.get(COOKIE)?.value;
    let valid = false;
    if (token) {
      try { await jwtVerify(token, secret); valid = true; } catch { valid = false; }
    }
    if (!valid) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?next=${encodeURIComponent(pathname)}`;
      return NextResponse.redirect(url);
    }
  }
  return NextResponse.next();
}

export const config = { matcher: ["/api/:path*", "/dashboard/:path*"] };
