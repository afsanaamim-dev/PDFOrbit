import assert from "node:assert/strict";
import { test } from "node:test";
import { getSupabaseConfig } from "../lib/supabase/config.ts";
import {
  createSupabaseCookieAdapter,
  SupabaseCookieWriteError,
} from "../lib/supabase/cookie-adapter.ts";

test("Supabase config normalizes a PostgREST URL to the project origin", () => {
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://local-test.supabase.co/rest/v1";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  try {
    assert.equal(getSupabaseConfig()?.url, "https://local-test.supabase.co");
  } finally {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previousKey;
  }
});

test("SSR cookie adapter persists, refreshes, and clears auth cookies", () => {
  const store = new Map();
  const cookieStore = {
    getAll: () => [...store].map(([name, value]) => ({ name, value })),
    set(name, value, options) {
      if (options.maxAge === 0) store.delete(name);
      else store.set(name, value);
    },
  };
  const cookies = createSupabaseCookieAdapter(cookieStore, true);

  cookies.setAll([{ name: "sb-test-auth-token", value: "first-session", options: {} }]);
  assert.equal(cookies.getAll()[0].value, "first-session");

  cookies.setAll([{ name: "sb-test-auth-token", value: "refreshed-session", options: {} }]);
  assert.equal(cookies.getAll()[0].value, "refreshed-session");

  cookies.setAll([{ name: "sb-test-auth-token", value: "", options: { maxAge: 0 } }]);
  assert.deepEqual(cookies.getAll(), []);
});

test("strict cookie mode throws instead of reporting a session as saved", () => {
  const cookieStore = {
    getAll: () => [],
    set() {
      throw new Error("simulated cookie write failure");
    },
  };
  const cookies = createSupabaseCookieAdapter(cookieStore, true);

  assert.throws(
    () => cookies.setAll([{ name: "sb-test-auth-token", value: "session", options: {} }]),
    SupabaseCookieWriteError,
  );
});

test("best-effort cookie mode remains compatible with render-only server contexts", () => {
  const cookies = createSupabaseCookieAdapter({
    getAll: () => [],
    set() {
      throw new Error("render context cannot set cookies");
    },
  });

  assert.doesNotThrow(() => {
    cookies.setAll([{ name: "sb-test-auth-token", value: "session", options: {} }]);
  });
});
