"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink, Handshake, Mail, Phone } from "lucide-react";

import type { CollectionMessage } from "@/components/admin/collection/collection-view";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { ContactSubmissionDetails } from "@/components/admin/contact-submission-details";
import { CONTACT_STATUSES, ContactSubmissionsCollection, type ContactSubmission } from "@/components/admin/messages/messages-collections";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

// Admin -> Affiliates: people who joined the affiliate list from the contact
// page (/contact?type=affiliate). The program itself comes later; for now this
// is the list to follow up from.

async function token() {
  const session = await getSupabaseBrowserClient()?.auth.getSession();
  return session?.data.session?.access_token ?? "";
}

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${await token()}`, ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

const nameOf = (s: ContactSubmission) => [s.first_name, s.last_name].filter(Boolean).join(" ") || s.email;

export function AdminAffiliates() {
  const [items, setItems] = useState<ContactSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<ContactSubmission | null>(null);

  async function load() {
    setLoading(true);
    try {
      const data = await api("/api/admin/contact-submissions?type=affiliate");
      setItems(data.submissions ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load affiliates.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function setStatus(rows: ContactSubmission[], status: ContactSubmission["status"]): Promise<CollectionMessage> {
    const changing = rows.filter((r) => r.status !== status);
    setItems((list) => list.map((s) => (changing.some((c) => c.id === s.id) ? { ...s, status } : s)));
    setOpen((o) => (o && changing.some((c) => c.id === o.id) ? { ...o, status } : o));
    let failed = 0;
    for (const r of changing) {
      try {
        await api("/api/admin/contact-submissions", { method: "PATCH", body: JSON.stringify({ id: r.id, status }) });
      } catch {
        failed += 1;
      }
    }
    if (failed) await load();
    return failed ? { text: `${failed} couldn't be updated.`, error: true } : { text: `Marked ${changing.length} ${status}.` };
  }

  function openRow(s: ContactSubmission) {
    setOpen(s);
    if (s.status === "new") setStatus([s], "read");
  }

  return (
    <AdminShell crumb={["Affiliates"]}>
      {() => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Handshake className="h-6 w-6" />Affiliates</h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Agencies, resellers and referral partners who joined the affiliate list from the contact page. The program
                isn&apos;t live yet, so this is the list to follow up with when it opens.
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/contact?type=affiliate" target="_blank"><ExternalLink className="mr-1.5 h-3.5 w-3.5" />Affiliate form</Link>
            </Button>
          </div>
          {error && (
            <Card className="border-red-500/30"><CardContent className="p-4 text-sm text-destructive">{error}</CardContent></Card>
          )}
          <ContactSubmissionsCollection
            items={items}
            loading={loading}
            onRetry={load}
            onOpen={openRow}
            onReply={(s) => window.open(`mailto:${s.email}?subject=${encodeURIComponent("Ctrl+P affiliate program")}`, "_blank")}
            setStatus={setStatus}
            storageKey="admin-affiliates"
            urlPrefix="aff_"
            showType={false}
          />
          <Sheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
            <SheetContent className="overflow-y-auto sm:max-w-[44rem]">
              {open && (
                <>
                  <SheetHeader>
                    <SheetTitle className="text-xl">{nameOf(open)}</SheetTitle>
                    <SheetDescription>{[open.company, open.email].filter(Boolean).join(" · ")}</SheetDescription>
                  </SheetHeader>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <a href={`mailto:${open.email}?subject=${encodeURIComponent("Ctrl+P affiliate program")}`}><Mail className="mr-1.5 h-3.5 w-3.5" />Email</a>
                    </Button>
                    {open.phone && (
                      <Button variant="outline" size="sm" asChild>
                        <a href={`tel:${open.phone}`}><Phone className="mr-1.5 h-3.5 w-3.5" />Call</a>
                      </Button>
                    )}
                  </div>
                  <div className="mt-4">
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">About their business</div>
                    <div className="whitespace-pre-wrap break-words rounded-xl border bg-background/40 p-4 text-sm leading-6">{open.message}</div>
                  </div>
                  <ContactSubmissionDetails submission={open} />
                  <div className="mt-5">
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Status</div>
                    <div className="flex flex-wrap gap-2">
                      {CONTACT_STATUSES.map((s) => (
                        <button
                          key={s.value}
                          type="button"
                          onClick={() => setStatus([open], s.value)}
                          className={cn("rounded-md border px-3 py-1.5 text-xs font-medium", open.status === s.value ? s.tone : "text-muted-foreground hover:bg-accent")}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="mt-5 text-xs text-muted-foreground">
                    Joined {new Date(open.created_at).toLocaleString()} · <Badge variant="outline">{open.status}</Badge>
                  </p>
                </>
              )}
            </SheetContent>
          </Sheet>
        </div>
      )}
    </AdminShell>
  );
}
