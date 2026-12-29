"use client";

import { useState } from "react";

type Message = {
  id: string;
  name?: string;
  email?: string;
  category?: string;
  subject: string;
  message: string;
  status: "new" | "reviewed" | "resolved";
  submitted_at: string;
};

export default function AdminClient({
  users,
  contact,
  feedback,
  dataUnavailable,
}: {
  users: Array<{ id: string; email: string; createdAt: string }>;
  contact: Message[];
  feedback: Message[];
  dataUnavailable: boolean;
}) {
  const [tab, setTab] = useState<"users" | "contact" | "feedback">("users");
  const [message, setMessage] = useState("");

  async function updateStatus(id: string, kind: "contact" | "feedback", status: "reviewed" | "resolved") {
    setMessage("");
    try {
      const response = await fetch("/api/admin/messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, kind, status }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Message status could not be updated.");
      window.location.reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Message status could not be updated.");
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-10 lg:px-8">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">Administration</p>
      <h1 className="mt-2 text-3xl font-bold text-[#0B1F18]">Admin Dashboard</h1>
      {message && <p role="alert" className="mt-4 rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{message}</p>}
      {dataUnavailable ? (
        <p role="alert" className="mt-4 rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">Admin data could not be loaded. Please try again later.</p>
      ) : (
        <>
      <div className="mt-6 flex flex-wrap gap-2">
        {(["users", "contact", "feedback"] as const).map((item) => (
          <button key={item} type="button" onClick={() => setTab(item)} className={`rounded-lg px-4 py-2.5 text-sm font-bold ${tab === item ? "bg-[#0F4C3A] text-white" : "border border-[#E1E8E4] bg-white text-[#0F4C3A]"}`}>{item === "users" ? "Users" : item === "contact" ? "Contact" : "Feedback"}</button>
        ))}
      </div>

      {tab === "users" && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-[#E1E8E4] bg-white">
          <div className="grid grid-cols-[1fr_1fr] border-b border-[#E1E8E4] px-5 py-3 text-xs font-bold uppercase text-[#64746B]"><span>Email</span><span>Registered</span></div>
          {users.length === 0 ? <p className="px-5 py-8 text-sm text-[#64746B]">No registered users.</p> : users.map((user) => <div key={user.id} className="grid grid-cols-[1fr_1fr] gap-4 border-b border-[#E1E8E4] px-5 py-4 text-sm last:border-0"><span className="truncate text-[#0B1F18]">{user.email}</span><span className="text-[#64746B]">{new Date(user.createdAt).toLocaleString()}</span></div>)}
        </div>
      )}

      {tab === "contact" && (
        <div className="mt-6 space-y-4">{contact.length === 0 ? <p className="rounded-2xl border border-[#E1E8E4] bg-white p-6 text-sm text-[#64746B]">No contact messages.</p> : contact.map((item) => <article key={item.id} className="rounded-2xl border border-[#E1E8E4] bg-white p-5"><div className="flex flex-wrap justify-between gap-3"><div><p className="font-bold text-[#0B1F18]">{item.subject}</p><p className="mt-1 text-xs text-[#64746B]">{item.name} · {item.email}</p></div><p className="text-xs font-bold capitalize text-[#0F4C3A]">{item.status}</p></div><p className="mt-3 whitespace-pre-wrap text-sm text-[#64746B]">{item.message}</p><button type="button" onClick={() => updateStatus(item.id, "contact", "resolved")} className="mt-4 text-sm font-bold text-[#0F4C3A]">Mark resolved</button></article>)}</div>
      )}

      {tab === "feedback" && (
        <div className="mt-6 space-y-4">{feedback.length === 0 ? <p className="rounded-2xl border border-[#E1E8E4] bg-white p-6 text-sm text-[#64746B]">No feedback.</p> : feedback.map((item) => <article key={item.id} className="rounded-2xl border border-[#E1E8E4] bg-white p-5"><div className="flex flex-wrap justify-between gap-3"><p className="font-bold text-[#0B1F18]">{item.subject}</p><p className="text-xs font-bold capitalize text-[#0F4C3A]">{item.category} · {item.status}</p></div><p className="mt-3 whitespace-pre-wrap text-sm text-[#64746B]">{item.message}</p><button type="button" onClick={() => updateStatus(item.id, "feedback", "resolved")} className="mt-4 text-sm font-bold text-[#0F4C3A]">Mark resolved</button></article>)}</div>
      )}
        </>
      )}
    </section>
  );
}
