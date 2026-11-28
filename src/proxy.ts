import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, DEMO_ENABLED, demoRoleFrom } from "@/lib/demo";
import { ROLES, gateRedirect } from "@/lib/people";
import type { Role } from "@/lib/types";

/** Who is asking: a real account (role from the database), a demo account, or nobody. */
async function whoIsAsking(request: NextRequest, response: NextResponse): Promise<Role | null> {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        // Keeps the sign-in fresh when Supabase renews it.
        setAll: (cookies) =>
          cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    },
  );

  // getUser asks Supabase to confirm the sign-in, so a made-up cookie does not pass.
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle();
    return ROLES.find((r) => r === profile?.role) ?? "resident";
  }

  return DEMO_ENABLED ? demoRoleFrom(request.cookies.get(DEMO_COOKIE)?.value) : null;
}

/** Checks who may open the signed-in pages before they are sent. */
export async function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const role = await whoIsAsking(request, response);

  const target = gateRedirect(role, request.nextUrl.pathname);
  if (!target) return response;

  const redirect = NextResponse.redirect(new URL(target, request.url));
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

export const config = {
  matcher: ["/report", "/complaints/:path*", "/dashboard/:path*", "/hotspots/:path*"],
};
