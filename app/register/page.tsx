"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Check, Eye, EyeOff, MailCheck, Palette, ShoppingBag } from "lucide-react";

import { AUTH_INPUT, AUTH_LABEL, AUTH_PRIMARY, AuthDivider, AuthShell, OAuthButtons } from "@/components/auth/auth-shell";
import { Input } from "@/components/ui/input";
import { safeRedirectPath } from "@/lib/auth/redirect";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

type AccountType = "customer" | "designer";

const DESIGNER_APPLY = "/designers/apply";

const COPY: Record<AccountType, { title: string; subtitle: string }> = {
  customer: { title: "Create your account", subtitle: "Track orders, save designs, reorder in a click, and check out faster." },
  designer: { title: "Join as a designer", subtitle: "Create your account, then tell us about your work. We review every application." },
};

const DESIGNER_PANEL = (
  <div className="max-w-lg text-white">
    <p className="mb-6 text-[32px] font-bold leading-[1.2] tracking-tight">Design for local businesses. On your schedule.</p>
    <ul className="space-y-3 text-[14px] text-zinc-300">
      {[
        "Set your own hourly rate and weekly availability",
        "Customers book paid design sessions with you on controlp.io",
        "Work on banners, signs, wraps, apparel, logos and more",
        "Your profile goes live once our team approves it",
      ].map((t) => (
        <li key={t} className="flex items-start gap-2.5">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-lime-400" />
          {t}
        </li>
      ))}
    </ul>
  </div>
);

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthShell {...COPY.customer} />}>
      <RegisterForm />
    </Suspense>
  );
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [type, setType] = useState<AccountType>(searchParams.get("type") === "designer" ? "designer" : "customer");
  const redirectParam = safeRedirectPath(searchParams.get("redirect"));
  // Designers continue to the application form; customers go back where they came from.
  const next = type === "designer" ? DESIGNER_APPLY : redirectParam;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const loginHref = `/login${next ? `?redirect=${encodeURIComponent(next)}` : ""}`;
  const callback = () => `${window.location.origin}${loginHref}`;

  function switchType(t: AccountType) {
    setType(t);
    setError("");
    const params = new URLSearchParams(searchParams.toString());
    if (t === "designer") params.set("type", "designer");
    else params.delete("type");
    const qs = params.toString();
    router.replace(`/register${qs ? `?${qs}` : ""}`, { scroll: false });
  }

  async function handleOAuth(provider: "google" | "apple") {
    const db = getSupabaseBrowserClient();
    if (!db) return;
    await db.auth.signInWithOAuth({ provider, options: { redirectTo: callback() } });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const db = getSupabaseBrowserClient();
    if (!db) { setError("Sign-up is not available right now."); return; }
    if (fullName.trim().length < 2) { setError("Enter your full name."); return; }
    if (password.length < 8) { setError("Use at least 8 characters for your password."); return; }
    if (!agreed) { setError("Please accept the Terms and Privacy Policy."); return; }

    setLoading(true);
    const { data, error: signUpError } = await db.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: callback(),
        data: { full_name: fullName.trim(), phone: phone.trim() || null, company: company.trim() || null, signup_type: type },
      },
    });
    setLoading(false);
    if (signUpError) { setError(signUpError.message); return; }

    if (data.session) {
      router.push(next || "/dashboard/customer");
      return;
    }
    // Email confirmation is on: the link brings them back through /login.
    setSentTo(email.trim());
  }

  const copy = COPY[type];

  if (sentTo) {
    return (
      <AuthShell title="Check your email" subtitle={`We sent a confirmation link to ${sentTo}.`} panel={type === "designer" ? DESIGNER_PANEL : undefined}>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-[13.5px] text-zinc-600">
          <MailCheck className="mb-3 h-6 w-6 text-zinc-900" />
          Click the link in the email to finish creating your account.
          {type === "designer" ? " You'll land on the designer application next." : ""}
          <p className="mt-3 text-[12.5px] text-zinc-500">Nothing there? Check spam, or wait a minute and try again.</p>
        </div>
        <p className="mt-8 text-center text-[13.5px] text-zinc-500">
          Already confirmed? <a className="font-semibold text-zinc-900 hover:underline" href={loginHref}>Sign in</a>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={copy.title} subtitle={copy.subtitle} panel={type === "designer" ? DESIGNER_PANEL : undefined}>
      <div role="radiogroup" aria-label="Account type" className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1">
        {([["customer", "I'm buying", ShoppingBag], ["designer", "I'm a designer", Palette]] as const).map(([t, label, Icon]) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            onClick={() => switchType(t)}
            className={cn(
              "flex items-center justify-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium transition-colors",
              type === t ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      <OAuthButtons onSelect={handleOAuth} />
      <AuthDivider />

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor="reg-name" className={AUTH_LABEL}>Full name</label>
          <Input id="reg-name" autoComplete="name" className={AUTH_INPUT} placeholder="Jane Smith" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="reg-email" className={AUTH_LABEL}>Email</label>
          <Input id="reg-email" autoComplete="email" type="email" className={AUTH_INPUT} placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="reg-phone" className={AUTH_LABEL}>Phone <span className="font-normal text-zinc-400">(optional)</span></label>
            <Input id="reg-phone" autoComplete="tel" type="tel" className={AUTH_INPUT} placeholder="(480) 555-0100" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div>
            <label htmlFor="reg-company" className={AUTH_LABEL}>{type === "designer" ? "Studio" : "Company"} <span className="font-normal text-zinc-400">(optional)</span></label>
            <Input id="reg-company" autoComplete="organization" className={AUTH_INPUT} placeholder={type === "designer" ? "Studio name" : "Business name"} value={company} onChange={(e) => setCompany(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="reg-password" className={AUTH_LABEL}>Password</label>
          <div className="relative">
            <Input
              id="reg-password"
              autoComplete="new-password"
              className={cn(AUTH_INPUT, "pr-11")}
              placeholder="At least 8 characters"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            <button
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
              type="button"
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <label className="flex cursor-pointer items-start gap-2 py-1 text-[13px] text-zinc-600">
          <input type="checkbox" className="mt-0.5 h-4 w-4 rounded accent-zinc-900" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            I agree to the <a href="/terms" className="underline hover:text-zinc-900">Terms</a> and{" "}
            <a href="/privacy" className="underline hover:text-zinc-900">Privacy Policy</a>.
          </span>
        </label>
        {error && <div role="alert" className="text-[12.5px] text-red-600">{error}</div>}
        <button type="submit" disabled={loading} className={AUTH_PRIMARY}>
          {loading ? "Creating account…" : type === "designer" ? "Create account & continue" : "Create account"}
          {!loading && <ArrowRight className="h-4 w-4" />}
        </button>
      </form>

      <p className="mt-8 text-center text-[13.5px] text-zinc-500">
        Already have an account?{" "}
        <a className="font-semibold text-zinc-900 hover:underline" href={loginHref}>Sign in</a>
      </p>
    </AuthShell>
  );
}
