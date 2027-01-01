"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import SiteLogo from "@/components/SiteLogo";

export default function LoginPage() {
  const router = useRouter();
  const [authMethod, setAuthMethod] = useState<"email" | "phone">("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorCode = params.get("error_code");
    const callbackError = params.get("error");
    let message = "";
    if (errorCode === "otp_expired") {
      message = "This password reset link has expired. Request a new reset link.";
    } else if (callbackError === "missing-code") {
      message = "The authentication link is missing its confirmation code. Request a new link.";
    } else if (callbackError === "callback") {
      message = "The authentication callback failed. Request a new link and try again.";
    } else if (callbackError === "configuration") {
      message = "Authentication is not configured. Please try again later.";
    } else if (callbackError === "account-status") {
      message = "Account status could not be verified. Please try again.";
    } else if (callbackError === "account-inactive") {
      message = "This account is not active.";
    }
    if (!message) return;
    const timer = window.setTimeout(() => setError(message), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (authMethod === "phone") {
      const normalizedPhone = phone.replace(/[\s().-]/g, "");
      if (!/^\+[1-9]\d{6,14}$/.test(normalizedPhone)) {
        setError("Enter a valid phone number with its country code, such as +1 555 123 4567.");
      } else {
        setError("Phone sign-in is not configured. Choose Email to log in.");
      }
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Login failed.");
      const requestedNext = new URLSearchParams(window.location.search).get("next");
      const destination =
        requestedNext
        && !requestedNext.startsWith("//")
        && (requestedNext === "/dashboard"
          || requestedNext.startsWith("/dashboard/")
          || requestedNext === "/admin"
          || requestedNext.startsWith("/admin/"))
          ? requestedNext
          : "/dashboard";
      router.push(destination);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Login failed.");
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
          <h1 className="text-2xl font-bold text-[#0B1F18]">Log In</h1>
          <p className="mt-3 leading-7 text-[#64746B]">Use your PDFOrbit account. PDF tools remain available as a guest.</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div role="group" aria-label="Log in with" className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={authMethod === "email"} onClick={() => { setAuthMethod("email"); setError(""); }} className={`rounded-lg border px-3 py-2.5 text-sm font-semibold ${authMethod === "email" ? "border-[#0F4C3A] bg-[#EAF3EE] text-[#0F4C3A]" : "border-[#D9E3DE] text-[#64746B]"}`}>Email</button>
              <button type="button" aria-pressed={authMethod === "phone"} onClick={() => { setAuthMethod("phone"); setError(""); }} className={`rounded-lg border px-3 py-2.5 text-sm font-semibold ${authMethod === "phone" ? "border-[#0F4C3A] bg-[#EAF3EE] text-[#0F4C3A]" : "border-[#D9E3DE] text-[#64746B]"}`}>Phone Number</button>
            </div>
            {authMethod === "email" ? (
              <label className="block text-sm font-semibold text-[#0B1F18]">
                Email
                <input type="email" name="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
              </label>
            ) : (
              <label className="block text-sm font-semibold text-[#0B1F18]">
                Phone Number
                <input type="tel" name="phone" required autoComplete="tel" inputMode="tel" maxLength={24} placeholder="+1 555 123 4567" value={phone} onChange={(event) => setPhone(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
                <span className="mt-1 block text-xs font-normal text-[#64746B]">Include + and your country calling code.</span>
              </label>
            )}
            {authMethod === "phone" && <p role="status" className="text-xs leading-5 text-[#64746B]">Phone sign-in is not configured. Choose Email to continue.</p>}
            <label className="block text-sm font-semibold text-[#0B1F18]">
              Password
              <div className="relative mt-2">
                <input type={showPassword ? "text" : "password"} name="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} className="w-full rounded-lg border border-[#D9E3DE] px-3 py-3 pr-11 font-normal" />
                <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64746B]">
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {error && <p role="alert" className="rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{error}</p>}
            <button type="submit" disabled={loading} className="w-full rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">{loading ? "Signing in..." : authMethod === "phone" ? "Phone sign-in unavailable" : "Log In"}</button>
          </form>
          <div className="mt-5 flex justify-between text-sm">
            <Link href="/forgot-password" className="font-semibold text-[#0F4C3A]">Forgot password?</Link>
            <Link href="/signup" className="font-semibold text-[#0F4C3A]">Create account</Link>
          </div>
          <Link href="/tools" className="mt-6 block rounded-lg border border-[#E1E8E4] px-5 py-3 text-center text-sm font-bold text-[#0F4C3A]">Continue as Guest</Link>
        </div>
      </section>
    </main>
  );
}
