import { NextResponse } from "next/server";
import { apiFetch } from "@/lib/api";

/**
 * Signs out through the API and forwards the cookie-clearing headers to the
 * browser. A plain form post cannot talk to Better Auth directly because the
 * response is JSON, not a redirect.
 */
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;

  const response = await apiFetch("/api/auth/sign-out", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: "{}",
  });

  const redirect = NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  for (const cookie of response.headers.getSetCookie()) {
    redirect.headers.append("set-cookie", cookie);
  }

  return redirect;
}
