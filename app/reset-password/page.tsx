"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import Link from "next/link";
import SiteLogo from "@/components/SiteLogo";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    try {
      if (password !== confirmPassword) throw new Error("Passwords do not match.");
      const supabase = createSupabaseBrowserClient();
      if (!supabase) throw new Error("Authentication is not configured.");
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw new Error("Password could not be updated. Check the reset link and try again.");
      setMessage("Password updated successfully.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Password update failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="bg-[#F8FAF9]">
      <header className="border-b border-[#E1E8E4] bg-white"><div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8"><SiteLogo /><Link href="/login" className="text-sm font-semibold text-[#0F4C3A]">Log In</Link></div></header>
      <section className="mx-auto max-w-md px-5 py-16">
        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-7">
          <h1 className="text-2xl font-bold text-[#0B1F18]">Choose a new password</h1>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block text-sm font-semibold text-[#0B1F18]">New password<input type="password" required minLength={8} maxLength={72} value={password} onChange={(event) => setPassword(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            <label className="block text-sm font-semibold text-[#0B1F18]">Confirm new password<input type="password" required minLength={8} maxLength={72} value={confirmPassword} onChange={(event) => setConfirmPassword(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            {error && <p role="alert" className="rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{error}</p>}
            {message && <p role="status" className="rounded-lg bg-[#F0F8F3] px-3 py-2 text-sm text-[#0F4C3A]">{message}</p>}
            <button type="submit" disabled={loading} className="w-full rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">{loading ? "Updating..." : "Update password"}</button>
          </form>
        </div>
      </section>
    </main>
  );
}
