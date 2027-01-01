"use client";

import { useEffect, useState, type ReactNode } from "react";

// The split-screen layout shared by the login and register pages: the form on
// the left, the dark brand panel on the right (desktop only).
export function AuthShell({
  title,
  subtitle,
  children,
  panel,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
  /** Replaces the brand panel's headline area (e.g. designer benefits). */
  panel?: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-white text-zinc-900">
      <div className="grid min-h-screen lg:grid-cols-2">
        {/* Form side */}
        <div className="flex flex-col justify-center px-8 py-16 md:px-12 lg:px-16">
          <div className="mx-auto w-full max-w-sm">
            <a href="/" className="mb-12 block">
              <img src="/logos/logo-lime-light.svg" alt="ControlP.io" className="h-16 w-auto" />
            </a>
            <h1 className="mb-2 text-[32px] font-bold tracking-tight">{title}</h1>
            <p className="mb-8 text-[14px] text-zinc-500">{subtitle}</p>
            {children}
          </div>
        </div>

        {/* Visual side */}
        <div
          className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-16"
          style={{ background: "linear-gradient(135deg, #0f0f0f 0%, #1a1a1a 50%, #0a0a0a 100%)" }}
        >
          <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.02) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.02) 1px,transparent 1px)", backgroundSize: "40px 40px" }} />
          <div className="absolute inset-0" style={{ backgroundImage: "radial-gradient(circle at 20% 30%, rgba(59,130,246,0.15) 0%,transparent 50%),radial-gradient(circle at 80% 70%, rgba(212,168,75,0.12) 0%,transparent 50%)" }} />
          <div className="relative z-10">
            <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11.5px] font-medium text-white backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Trusted by 3,400+ businesses
            </div>
            {panel ?? (
              <p className="mb-8 max-w-lg text-[32px] font-bold leading-[1.2] tracking-tight text-white">
                Prints, signs, wraps &amp; designs. Done right.
              </p>
            )}
          </div>
          <div className="relative z-10 grid grid-cols-2 gap-6">
            {[["12.4k+", "Projects shipped"], ["2-day", "Avg turnaround"]].map(([val, label]) => (
              <div key={label}>
                <div className="text-[28px] font-bold tracking-tight text-white">{val}</div>
                <div className="mt-0.5 text-[11.5px] text-zinc-400">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

export function AuthDivider({ label = "OR" }: { label?: string }) {
  return (
    <div className="relative mb-5">
      <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-zinc-200" /></div>
      <div className="relative flex justify-center text-[11.5px]"><span className="bg-white px-2 text-zinc-500">{label}</span></div>
    </div>
  );
}

const OAUTH_BTN = "flex w-full items-center justify-center gap-2.5 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50";

type OAuthProvider = "google" | "apple";
type EnabledProviders = Record<OAuthProvider, boolean>;

// Which social sign-ins are switched on in Supabase (Auth → Providers). Read
// from the public /auth/v1/settings endpoint, so a button only shows once its
// provider is set up instead of leading to a "provider is not enabled" page.
function useEnabledProviders(): EnabledProviders | null {
  const [enabled, setEnabled] = useState<EnabledProviders | null>(null);
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) {
      setEnabled({ google: false, apple: false });
      return;
    }
    let live = true;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { external?: Partial<EnabledProviders> } | null) => {
        if (!live) return;
        // If the settings can't be read, show both rather than hide working sign-ins.
        setEnabled(s?.external ? { google: !!s.external.google, apple: !!s.external.apple } : { google: true, apple: true });
      })
      .catch(() => live && setEnabled({ google: true, apple: true }));
    return () => {
      live = false;
    };
  }, []);
  return enabled;
}

/** Google / Apple buttons plus the "OR" divider, shown only for providers that are switched on. */
export function OAuthButtons({ onSelect }: { onSelect: (provider: OAuthProvider) => void }) {
  const enabled = useEnabledProviders();
  if (!enabled || (!enabled.google && !enabled.apple)) return null;
  return (
    <>
    <div className="mb-5 space-y-3">
      {enabled.google && (
      <button type="button" onClick={() => onSelect("google")} className={OAUTH_BTN}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
        </svg>
        Continue with Google
      </button>
      )}
      {enabled.apple && (
      <button type="button" onClick={() => onSelect("apple")} className={OAUTH_BTN}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"/>
        </svg>
        Continue with Apple
      </button>
      )}
    </div>
    <AuthDivider />
    </>
  );
}

export const AUTH_INPUT = "h-11 border-zinc-200 bg-white text-zinc-900 placeholder:text-zinc-400 focus-visible:ring-zinc-900";
export const AUTH_LABEL = "mb-1.5 block text-[13px] font-medium text-zinc-600";
export const AUTH_PRIMARY = "flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-60";
