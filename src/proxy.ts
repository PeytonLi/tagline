import { NextResponse, type NextRequest } from "next/server";

// Office dashboard and office APIs sit behind HTTP Basic auth.
// ponytail: one shared office login per deployment; per-user accounts (Supabase Auth) when there is more than one office.
export function proxy(req: NextRequest) {
  const pass = process.env.OFFICE_PASSWORD;
  if (!pass) return NextResponse.next(); // local dev without a password
  const [scheme, value] = (req.headers.get("authorization") ?? "").split(" ");
  if (scheme === "Basic" && value) {
    const [user, pw] = atob(value).split(":");
    if (user === (process.env.OFFICE_USER || "office") && pw === pass) return NextResponse.next();
  }
  return new NextResponse("Office login required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Tagline office"' } });
}

export const config = { matcher: ["/office/:path*", "/api/tickets/:path*", "/api/media/:path*"] };
