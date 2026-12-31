"use client";

import { useEffect, useState } from "react";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

type State =
  | { status: "loading" }
  | { status: "error"; title: string; message: string; switchAccount?: boolean };

/**
 * Loads an invoice, receipt or quote with the signed-in user's token and shows
 * it as the whole page (so the document's own print button and ?autoprint=1
 * keep working). Not signed in: off to /login, which comes back here.
 */
export function DocumentViewer({ apiPath, label }: { apiPath: string; label: "invoice" | "quote" }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    const here = window.location.pathname + window.location.search;
    const toLogin = () => window.location.replace(`/login?redirect=${encodeURIComponent(here)}`);

    (async () => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setState({ status: "error", title: "Can't open this document", message: "Sign-in isn't available right now. Please try again later." });
        return;
      }
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return toLogin();

      const res = await fetch(apiPath + window.location.search, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }).catch(() => null);
      if (cancelled) return;
      if (!res) {
        setState({ status: "error", title: "Can't open this document", message: "Check your connection and try again." });
        return;
      }
      if (res.status === 401) return toLogin();
      if (res.status === 403) {
        setState({
          status: "error",
          title: `This ${label} is on a different account`,
          message: `You're signed in with an account that doesn't have this ${label}. Sign in with the email address the ${label} was sent to.`,
          switchAccount: true,
        });
        return;
      }
      if (!res.ok) {
        setState({ status: "error", title: `${label === "quote" ? "Quote" : "Document"} not found`, message: "The link may be out of date. Your documents are also in your dashboard under Payments and Orders." });
        return;
      }

      const html = await res.text();
      if (cancelled) return;
      // Replace this page with the document itself (it's a complete HTML page).
      document.open();
      document.write(html);
      document.close();
    })();

    return () => {
      cancelled = true;
    };
  }, [apiPath, label]);

  const switchAccount = async () => {
    const supabase = getSupabaseBrowserClient();
    await supabase?.auth.signOut();
    window.location.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  };

  if (state.status === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 text-sm text-zinc-500">
        Opening your {label}…
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-zinc-900">{state.title}</h1>
        <p className="mt-3 text-sm text-zinc-600">{state.message}</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          {state.switchAccount ? (
            <button type="button" onClick={switchAccount} className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800">
              Sign in with another account
            </button>
          ) : null}
          <a href="/dashboard/customer/payments" className="rounded-lg border border-zinc-200 px-5 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-50">
            Go to my dashboard
          </a>
        </div>
      </div>
    </main>
  );
}
