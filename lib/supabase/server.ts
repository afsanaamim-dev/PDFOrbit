import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseCookieAdapter } from "@/lib/supabase/cookie-adapter";

export async function createSupabaseServerClient(options: { failOnCookieWrite?: boolean } = {}) {
  const config = getSupabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();
  return createServerClient(config.url, config.anonKey, {
    cookies: createSupabaseCookieAdapter(cookieStore, options.failOnCookieWrite),
  });
}
