"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import SiteLogo from "@/components/SiteLogo";

export default function SignupPage() {
  const router = useRouter();
  const [authMethod, setAuthMethod] = useState<"email" | "phone">("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (authMethod === "phone") {
      const normalizedPhone = phone.replace(/[\s().-]/g, "");
      if (!/^\+[1-9]\d{6,14}$/.test(normalizedPhone)) {
        setError("Enter a valid phone number with its country code, such as +1 555 123 4567.");
      } else {
        setError("Phone account creation is not configured. Choose Email to create an account.");
      }
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Registration failed.");
      if (body.data?.requiresEmailVerification) {
        setMessage("Check your email to verify your PDFOrbit account.");
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Registration failed.");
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
      <section className="mx-auto max-w-md px-5 py-16">
        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-7">
          <h1 className="text-2xl font-bold text-[#0B1F18]">Sign Up</h1>
          <p className="mt-3 leading-7 text-[#64746B]">Create an optional workspace account. PDF tools do not require login.</p>
          <form onSubmit={submit} autoComplete="on" className="mt-6 space-y-4">
            <div role="group" aria-label="Create account with" className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={authMethod === "email"} onClick={() => { setAuthMethod("email"); setError(""); }} className={`rounded-lg border px-3 py-2.5 text-sm font-semibold ${authMethod === "email" ? "border-[#0F4C3A] bg-[#EAF3EE] text-[#0F4C3A]" : "border-[#D9E3DE] text-[#64746B]"}`}>Email</button>
              <button type="button" aria-pressed={authMethod === "phone"} onClick={() => { setAuthMethod("phone"); setError(""); }} className={`rounded-lg border px-3 py-2.5 text-sm font-semibold ${authMethod === "phone" ? "border-[#0F4C3A] bg-[#EAF3EE] text-[#0F4C3A]" : "border-[#D9E3DE] text-[#64746B]"}`}>Phone Number</button>
            </div>
            <label className="block text-sm font-semibold text-[#0B1F18]">Name<input required minLength={2} name="name" autoComplete="name" value={name} onChange={(event) => setName(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" /></label>
            {authMethod === "email" ? (
              <label className="block text-sm font-semibold text-[#0B1F18]">
                Email
                <input required type="email" name="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
              </label>
            ) : (
              <label className="block text-sm font-semibold text-[#0B1F18]">
                Phone Number
                <input required type="tel" name="phone" autoComplete="tel" inputMode="tel" maxLength={24} placeholder="+1 555 123 4567" value={phone} onChange={(event) => setPhone(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
                <span className="mt-1 block text-xs font-normal text-[#64746B]">Include + and your country calling code.</span>
              </label>
            )}
            {authMethod === "phone" && <p role="status" className="text-xs leading-5 text-[#64746B]">Phone account creation is not configured. Choose Email to continue.</p>}
            <label className="block text-sm font-semibold text-[#0B1F18]">
              Password
              <div className="relative mt-2">
                <input required type={showPassword ? "text" : "password"} minLength={8} name="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} className="w-full rounded-lg border border-[#D9E3DE] px-3 py-3 pr-11 font-normal" />
                <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64746B]">
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {error && <p role="alert" className="rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{error}</p>}
            {message && <p role="status" className="rounded-lg bg-[#F0F8F3] px-3 py-2 text-sm text-[#0F4C3A]">{message}</p>}
            <button type="submit" disabled={loading} className="w-full rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">{loading ? "Creating account..." : authMethod === "phone" ? "Phone sign-up unavailable" : "Sign Up"}</button>
          </form>
          <p className="mt-5 text-center text-sm text-[#64746B]">Already have an account? <Link href="/login" className="font-semibold text-[#0F4C3A]">Log in</Link></p>
          <Link href="/tools" className="mt-6 block rounded-lg border border-[#E1E8E4] px-5 py-3 text-center text-sm font-bold text-[#0F4C3A]">Use Tools as a Guest</Link>
        </div>
      </section>
    </main>
  );
}
