import { createBrowserClient } from "@supabase/ssr";

/** The browser's Supabase client. It keeps the sign-in in cookies, so the server can read it too. */
export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);
