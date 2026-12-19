import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { isPublicPath, supabaseConfig } from "@/lib/supabase/config";

/**
 * Refreshes the Supabase session cookie on every page request and sends
 * signed-out visitors to /login. This is an optimistic check for routing;
 * the API verifies the JWT itself on every call.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseConfig();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // getClaims() verifies the JWT (via JWKS) and refreshes it when expired.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  if (!signedIn && !isPublicPath(pathname)) {
    return redirectKeepingCookies(request, response, "/login", { next: pathname + search });
  }
  if (signedIn && (pathname === "/login" || pathname === "/signup" || pathname === "/")) {
    return redirectKeepingCookies(request, response, "/today");
  }
  return response;
}

function redirectKeepingCookies(
  request: NextRequest,
  from: NextResponse,
  pathname: string,
  params: Record<string, string> = {},
) {
  const target = request.nextUrl.clone();
  target.pathname = pathname;
  target.search = new URLSearchParams(params).toString();
  const redirect = NextResponse.redirect(target);
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  // Skip the API (it has its own auth), Next internals, static files and the PWA files.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|manifest.webmanifest|icon|apple-icon|pwa-icon/|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt|xml|js|json)$).*)"],
};
