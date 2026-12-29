import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      supabase: null,
      user: null,
      reason: "Database is not configured.",
      status: 503,
    };
  }

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return { supabase, user: null, reason: "Authentication required.", status: 401 };
  }

  const { data: isAdmin, error: roleError } = await supabase.rpc(
    "has_role",
    { role_name: "admin" },
  );
  if (roleError) {
    return {
      supabase,
      user,
      reason: "Administrator access could not be verified.",
      status: 503,
    };
  }
  if (isAdmin !== true) {
    return { supabase, user, reason: "Administrator access required.", status: 403 };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("account_status")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    return {
      supabase,
      user,
      reason: "Account status could not be verified.",
      status: 503,
    };
  }
  if (profile.account_status !== "active") {
    return {
      supabase,
      user,
      reason: "This account is not active.",
      status: 403,
    };
  }

  return { supabase, user, reason: null, status: 200 };
}
