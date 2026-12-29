import type { Metadata } from "next";
import Link from "next/link";
import SiteLogo from "@/components/SiteLogo";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import AdminClient from "./AdminClient";

export const metadata: Metadata = {
  title: "Admin Dashboard",
  description: "PDFOrbit administration.",
  robots: { index: false, follow: false },
};

export const instant = false;

export default async function AdminPage() {
  const { supabase, user, reason } = await requireAdmin();
  if (reason || !user || !supabase) {
    return (
      <main className="bg-[#F8FAF9]"><header className="border-b border-[#E1E8E4] bg-white"><div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8"><SiteLogo /><Link href="/dashboard" className="text-sm font-semibold text-[#0F4C3A]">Dashboard</Link></div></header><section className="mx-auto max-w-3xl px-5 py-16"><h1 className="text-3xl font-bold text-[#0B1F18]">Admin access unavailable</h1><p className="mt-3 text-[#64746B]">{reason ?? "Administrator access is required."}</p></section></main>
    );
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return <main className="p-10">Admin database access is not configured.</main>;
  }

  const [users, contact, feedback] = await Promise.all([
    admin.auth.admin.listUsers({ page: 1, perPage: 100 }),
    admin.from("contact_messages").select("id,name,email,subject,message,status,submitted_at").order("submitted_at", { ascending: false }).limit(100),
    admin.from("feedback").select("id,category,subject,message,status,submitted_at").order("submitted_at", { ascending: false }).limit(100),
  ]);

  return (
    <main className="bg-[#F8FAF9]">
      <header className="border-b border-[#E1E8E4] bg-white"><div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8"><SiteLogo /><Link href="/dashboard" className="text-sm font-semibold text-[#0F4C3A]">Dashboard</Link></div></header>
      <AdminClient
        users={users.data?.users.map((item) => ({ id: item.id, email: item.email ?? "", createdAt: item.created_at })) ?? []}
        contact={contact.data ?? []}
        feedback={feedback.data ?? []}
        dataUnavailable={!!(
          users.error
          || !users.data?.users
          || contact.error
          || !contact.data
          || feedback.error
          || !feedback.data
        )}
      />
    </main>
  );
}
