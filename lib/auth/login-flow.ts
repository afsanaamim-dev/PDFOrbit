import type { SupabaseClient } from "@supabase/supabase-js";

export type LoginFlowResult =
  | { kind: "success"; userId: string }
  | { kind: "invalid-credentials" }
  | { kind: "profile-unavailable" }
  | { kind: "inactive-account" };

export async function signInAndVerifyProfile(
  supabase: SupabaseClient,
  credentials: { email: string; password: string },
): Promise<LoginFlowResult> {
  const { data, error } = await supabase.auth.signInWithPassword(credentials);
  if (error) return { kind: "invalid-credentials" };

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("account_status")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError || !profile) {
    await supabase.auth.signOut({ scope: "local" });
    return { kind: "profile-unavailable" };
  }
  if (profile.account_status !== "active") {
    await supabase.auth.signOut({ scope: "local" });
    return { kind: "inactive-account" };
  }

  return { kind: "success", userId: data.user.id };
}
