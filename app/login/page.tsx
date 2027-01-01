"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Mail } from "lucide-react";

import { safeRedirectPath } from "@/lib/auth/redirect";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { defaultDashboardPathForRole } from "@/lib/rbac/roles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DownloadAppButton } from "@/components/pwa/download-app-button";
import { AuthShell, OAuthButtons } from "@/components/auth/auth-shell";

const SHELL = { title: "Welcome back", subtitle: "Sign in to your account to view orders, saved designs, and more." };

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthShell {...SHELL} />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = safeRedirectPath(searchParams.get("redirect"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"error" | "success">("error");
  const [loading, setLoading] = useState(false);
  const [magicSent, setMagicSent] = useState(false);

  useEffect(() => {
    async function finishSession() {
      const db = getSupabaseBrowserClient();
      if (!db) return;
      const code = searchParams.get("code");
      if (code) await db.auth.exchangeCodeForSession(code);
      const session = (await db.auth.getSession()).data.session;
      if (!session) return;
      const profile = await db.from("users").select("role, status, deleted_at").eq("id", session.user.id).maybeSingle();
      const role = profile.data?.role;
      const canRoute = profile.data?.status === "active" || profile.data?.status === "pending";
      if (role && canRoute && !profile.data?.deleted_at) {
        router.replace(redirect || defaultDashboardPathForRole(role));
      }
    }
    finishSession();
  }, [redirect, router, searchParams]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const db = getSupabaseBrowserClient();
    if (!db) { setMessage("Sign-in isn't available right now. Please try again in a few minutes."); setMessageType("error"); return; }
    setLoading(true);
    setMessage("");
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) { setMessage(error.message); setMessageType("error"); return; }
    const profile = await db.from("users").select("role, status, deleted_at").eq("id", data.user.id).maybeSingle();
    router.push(redirect || defaultDashboardPathForRole(profile.data?.role ?? "customer"));
  }

  async function handleMagicLink() {
    const db = getSupabaseBrowserClient();
    if (!db) { setMessage("Sign-in isn't available right now. Please try again in a few minutes."); setMessageType("error"); return; }
    if (!email.trim()) { setMessage("Enter your email address first."); setMessageType("error"); return; }
    setLoading(true);
    setMessage("");
    const { error } = await db.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ""}` },
    });
    setLoading(false);
    if (error) { setMessage(error.message); setMessageType("error"); return; }
    setMagicSent(true);
    setMessage("Magic link sent — check your inbox.");
    setMessageType("success");
  }

  async function handleOAuth(provider: "google" | "apple") {
    const db = getSupabaseBrowserClient();
    if (!db) return;
    await db.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ""}` },
    });
  }

  return (
    <AuthShell {...SHELL}>
      <OAuthButtons onSelect={handleOAuth} />

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className="mb-1.5 block text-[13px] font-medium text-zinc-600">Email</label>
          <Input
            autoComplete="email"
            className="h-11 border-zinc-200 bg-white text-zinc-900 placeholder:text-zinc-400 focus-visible:ring-zinc-900"
            placeholder="you@company.com"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-[13px] font-medium text-zinc-600">Password</label>
            <a className="text-[12.5px] font-medium text-zinc-500 hover:text-zinc-900 hover:underline" href="/forgot-password">
              Forgot password?
            </a>
          </div>
          <div className="relative">
            <Input
              autoComplete="current-password"
              className="h-11 border-zinc-200 bg-white pr-11 text-zinc-900 placeholder:text-zinc-400 focus-visible:ring-zinc-900"
              placeholder="Enter password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              aria-label={showPassword ? "Hide" : "Show"}
              className="absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
              type="button"
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 py-1 text-[13px] text-zinc-600">
          <input type="checkbox" className="h-4 w-4 rounded accent-zinc-900" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
          Keep me signed in for 30 days
        </label>
        {message && (
          <div className={`text-[12.5px] ${messageType === "error" ? "text-red-600" : "text-emerald-600"}`}>{message}</div>
        )}
        <button
          type="submit"
          disabled={loading}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-60"
        >
          {loading ? "Signing in…" : "Sign in"}
          {!loading && <ArrowRight className="h-4 w-4" />}
        </button>
      </form>

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-zinc-200" /></div>
        <div className="relative flex justify-center text-[11.5px]"><span className="bg-white px-2 text-zinc-500">or</span></div>
      </div>

      <button
        type="button"
        disabled={loading || magicSent}
        onClick={handleMagicLink}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-60"
      >
        <Mail className="h-4 w-4" />
        {magicSent ? "Magic link sent — check your inbox" : "Email me a magic link"}
      </button>

      <DownloadAppButton
        label="Download the Ctrl+P app"
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
      />

      <p className="mt-8 text-center text-[13.5px] text-zinc-500">
        Don&apos;t have an account?{" "}
        <a className="font-semibold text-zinc-900 hover:underline" href={`/register${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ""}`}>Create one</a>
      </p>
      <p className="mt-12 text-center text-[11.5px] text-zinc-400">
        By signing in, you agree to our{" "}
        <a href="/contact" className="underline hover:text-zinc-700">Terms</a> and{" "}
        <a href="/contact" className="underline hover:text-zinc-700">Privacy Policy</a>.
      </p>
    </AuthShell>
  );
}
