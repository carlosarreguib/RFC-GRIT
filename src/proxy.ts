import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

/**
 * Refreshes the Supabase session on every request and does the *optimistic* auth check
 * (redirect to /login when there is no valid session). The real checks (active profile, role)
 * happen next to the data, in src/lib/auth/dal.ts and in each Server Action.
 */
const PUBLIC_PATHS = ["/login", "/forgot-password", "/auth/callback"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet)
          response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  // getClaims validates the JWT (and refreshes it when needed); never trust getSession() on the server.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  const redirectTo = (to: string, search?: Record<string, string>) => {
    const target = request.nextUrl.clone();
    target.pathname = to;
    target.search = "";
    for (const [k, v] of Object.entries(search ?? {})) target.searchParams.set(k, v);
    const redirect = NextResponse.redirect(target);
    // keep refreshed auth cookies on the redirect
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  };

  if (!claims && !isPublic) {
    return redirectTo("/login", { next: path + request.nextUrl.search });
  }

  // Temporary password: the only reachable page is /account until it is changed.
  const mustChange = claims?.user_metadata?.must_change_password === true;
  if (claims && mustChange && path !== "/account" && !isPublic) {
    return redirectTo("/account", { force: "1" });
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
