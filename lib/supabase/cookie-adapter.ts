import type { CookieOptions, GetAllCookies, SetAllCookies } from "@supabase/ssr";

type CookieStore = {
  getAll: GetAllCookies;
  set(name: string, value: string, options: CookieOptions): void;
};

export class SupabaseCookieWriteError extends Error {
  constructor() {
    super("Supabase session cookies could not be persisted.");
    this.name = "SupabaseCookieWriteError";
  }
}

export function createSupabaseCookieAdapter(
  cookieStore: CookieStore,
  failOnWriteError = false,
) {
  return {
    getAll: () => cookieStore.getAll(),
    setAll: (cookiesToSet: Parameters<SetAllCookies>[0]) => {
      try {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options);
        });
      } catch {
        if (failOnWriteError) throw new SupabaseCookieWriteError();
      }
    },
  };
}
