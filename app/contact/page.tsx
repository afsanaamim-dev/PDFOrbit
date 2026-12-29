"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import SiteLogo from "@/components/SiteLogo";

export default function ContactPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          subject: data.get("subject"),
          message: data.get("message"),
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Message could not be submitted.");
      setSent(true);
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Message could not be submitted.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className="bg-[#F8FAF9]">
      <header className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8">
          <SiteLogo />
          <Link href="/tools" className="text-sm font-semibold text-[#0F4C3A]">All Tools</Link>
        </div>
      </header>
      <section className="mx-auto max-w-2xl px-5 py-12 lg:py-16">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">Contact</p>
        <h1 className="mt-3 text-4xl font-bold text-[#0B1F18]">Send a message</h1>
        {sent ? (
          <div role="status" className="mt-8 rounded-2xl border border-[#BFDCCB] bg-[#F0F8F3] p-6">
            <h2 className="font-bold text-[#0B1F18]">Message submitted</h2>
            <p className="mt-2 text-sm leading-6 text-[#64746B]">Your message was securely recorded for PDFOrbit support.</p>
            <button type="button" onClick={() => setSent(false)} className="mt-4 text-sm font-bold text-[#0F4C3A]">Create another message</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 space-y-5 rounded-2xl border border-[#E1E8E4] bg-white p-6">
            <label className="block text-sm font-semibold text-[#0B1F18]">Name<input required name="name" className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            <label className="block text-sm font-semibold text-[#0B1F18]">Email<input required type="email" name="email" className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            <label className="block text-sm font-semibold text-[#0B1F18]">Subject<input required name="subject" className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            <label className="block text-sm font-semibold text-[#0B1F18]">Message<textarea required name="message" rows={6} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            {error && <p role="alert" className="rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{error}</p>}
            <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white disabled:opacity-60"><Mail size={17} /> {loading ? "Submitting..." : "Submit message"}</button>
          </form>
        )}
      </section>
    </main>
  );
}
