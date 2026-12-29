"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deriveSubscriptionEntitlement } from "@/lib/subscription-entitlements";

type HistoryItem = {
  id: string;
  tool_name: string;
  original_filename: string | null;
  status: "completed" | "failed";
  processed_at: string;
};

export default function DashboardClient({
  profile,
  email,
  history,
  subscription,
  usage,
  entitlementAvailable,
  profileAvailable,
  historyAvailable,
}: {
  profile: { full_name: string | null; account_status: string } | null;
  email: string | null;
  history: HistoryItem[];
  subscription: {
    status: string;
    current_period_end: string | null;
    plan_slug: string | null;
    monthly_limit: number | null;
  } | null;
  usage: {
    used: number;
    limit: number | null;
    unlimited: boolean;
    available: boolean;
  };
  entitlementAvailable: boolean;
  profileAvailable: boolean;
  historyAvailable: boolean;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const entitlement = deriveSubscriptionEntitlement({
    subscriptionStatus: subscription?.status,
    planSlug: subscription?.plan_slug,
    monthlyLimit: subscription?.monthly_limit,
    currentPeriodEnd: subscription?.current_period_end,
  });

  async function logout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Logout could not be completed.");
      router.push("/login");
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Logout could not be completed.");
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Profile could not be saved.");
      setMessage("Profile updated.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Profile could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteHistory(id: string) {
    setMessage("");
    try {
      const response = await fetch(`/api/history/${id}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Processing history could not be deleted.");
      window.location.reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Processing history could not be deleted.");
    }
  }

  async function deleteAccount() {
    if (!window.confirm("Delete this PDFOrbit account permanently?")) return;
    setMessage("");
    try {
      const response = await fetch("/api/profile/delete", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Account could not be deleted.");
      router.push("/signup");
      router.refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Account could not be deleted.");
    }
  }

  return (
    <section className="mx-auto max-w-5xl px-5 py-10 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">Personal workspace</p>
          <h1 className="mt-2 text-3xl font-bold text-[#0B1F18]">Welcome, {fullName || "PDFOrbit user"}</h1>
        </div>
        <button type="button" onClick={logout} className="rounded-lg border border-[#E1E8E4] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F4C3A]">Log out</button>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-5">
          <p className="text-sm text-[#64746B]">Current plan</p>
          <p className="mt-2 text-xl font-bold text-[#0B1F18] capitalize">
            {entitlementAvailable ? entitlement.slug : "Unavailable"}
          </p>
          <p className="mt-2 text-xs text-[#64746B]">
            {!entitlementAvailable
              ? "Subscription status could not be verified."
              : !usage.available
                ? "Usage could not be verified."
                : usage.unlimited
                  ? `${usage.used} used · Unlimited`
                  : `${usage.used} used · ${usage.limit ?? 50} monthly limit`}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-5"><p className="text-sm text-[#64746B]">Account status</p><p className="mt-2 text-xl font-bold text-[#0B1F18] capitalize">{profileAvailable ? profile?.account_status : "Unavailable"}</p></div>
        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-5"><p className="text-sm text-[#64746B]">Recent processing</p><p className="mt-2 text-xl font-bold text-[#0B1F18]">{historyAvailable ? history.length : "Unavailable"}</p></div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-6">
          <h2 className="text-lg font-bold text-[#0B1F18]">My Profile</h2>
          <form onSubmit={saveProfile} className="mt-5 space-y-4">
            <label className="block text-sm font-semibold text-[#0B1F18]">Name<input value={fullName} onChange={(event) => setFullName(event.currentTarget.value)} required className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            <label className="block text-sm font-semibold text-[#0B1F18]">Email<input value={email ?? ""} readOnly className="mt-2 w-full rounded-lg border border-[#E1E8E4] bg-[#F8FAF9] px-3 py-3 font-normal text-[#64746B]" /></label>
            {message && <p role="status" className="text-sm text-[#0F4C3A]">{message}</p>}
            <button type="submit" disabled={saving} className="rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">{saving ? "Saving..." : "Save profile"}</button>
          </form>
          <button type="button" onClick={deleteAccount} className="mt-6 text-sm font-semibold text-[#B52F2F]">Delete account</button>
        </div>

        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#0B1F18]">Processing History</h2>
            <Link href="/tools" className="text-sm font-bold text-[#0F4C3A]">Open tools</Link>
          </div>
          {!historyAvailable ? (
            <div className="mt-5 rounded-xl border border-dashed border-[#BFDCCB] bg-[#F8FAF9] px-5 py-8 text-center">
              <p className="font-semibold text-[#0B1F18]">Processing history could not be loaded</p>
            </div>
          ) : history.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-[#BFDCCB] bg-[#F8FAF9] px-5 py-8 text-center">
              <p className="font-semibold text-[#0B1F18]">No processing history yet</p>
              <p className="mt-2 text-sm text-[#64746B]">Completed browser-side operations can be recorded here without storing file contents.</p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[#E1E8E4]">
              {history.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#0B1F18]">{item.tool_name}</p>
                    <p className="mt-1 truncate text-xs text-[#64746B]">{item.original_filename ?? "No filename stored"} · {new Date(item.processed_at).toLocaleString()} · {item.status}</p>
                  </div>
                  <button type="button" onClick={() => deleteHistory(item.id)} className="text-xs font-bold text-[#B52F2F]">Delete</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
