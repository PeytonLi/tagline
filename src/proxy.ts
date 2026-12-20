import { NextResponse, type NextRequest } from "next/server";
import { officeAllowed } from "@/lib/auth";

// Office dashboard and office APIs sit behind HTTP Basic auth.
export function proxy(req: NextRequest) {
  if (officeAllowed(req.headers.get("authorization"))) return NextResponse.next();
  return new NextResponse("Office login required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Tagline office"' } });
}

export const config = { matcher: ["/office/:path*", "/api/tickets/:path*", "/api/media/:path*"] };
