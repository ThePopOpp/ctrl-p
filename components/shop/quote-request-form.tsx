"use client";

// Shown in place of the configurator for quote-only products (channel letters,
// laser-cut metal signs). Sends an inquiry through /api/contact; staff turn it
// into a pipeline opportunity and quote from /admin/pipeline.

import { useState } from "react";
import { CheckCircle2, FileText, Ruler, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { quoteRequestMessage } from "@/lib/products/quote-only";

type Props = { product: { name: string; sku: string; slug: string } };

const field = "space-y-1.5";
const labelCls = "text-xs font-semibold text-foreground";

export function QuoteRequestForm({ product }: Props) {
  const [f, setF] = useState({ firstName: "", lastName: "", email: "", phone: "", company: "", wording: "", size: "", quantity: "1", location: "", neededBy: "", notes: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.firstName.trim() || !f.email.trim()) return setError("Please add your name and email so we can send the quote.");
    if (!f.wording.trim() && !f.size.trim() && !f.notes.trim()) return setError("Tell us a little about the sign: the wording, a size, or a note.");
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          first_name: f.firstName, last_name: f.lastName, email: f.email, phone: f.phone, company: f.company,
          subject: `Quote request: ${product.name}`,
          message: quoteRequestMessage({
            product: product.name, sku: product.sku, url: `${window.location.origin}/shop/${product.slug}`,
            wording: f.wording, size: f.size, quantity: f.quantity, location: f.location, neededBy: f.neededBy, notes: f.notes,
          }),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Something went wrong. Please try again.");
      }
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your request. Please try again.");
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <div className="rounded-xl border bg-emerald-50 p-5 dark:bg-emerald-950/30">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
          <div>
            <div className="font-semibold">Thanks, your quote request is in.</div>
            <p className="mt-1 text-sm text-muted-foreground">
              We&apos;ll review the details and email {f.email.trim()} a quote, usually within one business day. If we need a photo of the wall or your logo file, we&apos;ll ask.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border p-5" aria-label={`Request a quote for ${product.name}`}>
      <div>
        <div className="text-lg font-semibold">Request a quote</div>
        <p className="mt-1 text-sm text-muted-foreground">
          Every {product.name.toLowerCase()} job is built to your wording, size and wall, so we price it by hand. Send the details and we&apos;ll reply with a quote and a proof.
        </p>
      </div>

      <div className="grid gap-3 text-xs text-muted-foreground sm:grid-cols-2">
        <span className="inline-flex items-center gap-1.5"><Ruler className="h-3.5 w-3.5" aria-hidden />Approximate sizes are fine</span>
        <span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" aria-hidden />Free proof before production</span>
      </div>

      <div className={field}>
        <label htmlFor="q-wording" className={labelCls}>What should it say?</label>
        <Input id="q-wording" value={f.wording} onChange={set("wording")} placeholder="e.g. OASIS DENTAL + logo" maxLength={200} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={field}>
          <label htmlFor="q-size" className={labelCls}>Approximate size</label>
          <Input id="q-size" value={f.size} onChange={set("size")} placeholder='e.g. 18" letters, 12 ft wide' maxLength={120} />
        </div>
        <div className={field}>
          <label htmlFor="q-qty" className={labelCls}>Quantity</label>
          <Input id="q-qty" value={f.quantity} onChange={set("quantity")} inputMode="numeric" maxLength={20} />
        </div>
        <div className={field}>
          <label htmlFor="q-loc" className={labelCls}>Install city and state</label>
          <Input id="q-loc" value={f.location} onChange={set("location")} placeholder="e.g. Scottsdale, AZ" maxLength={120} />
        </div>
        <div className={field}>
          <label htmlFor="q-date" className={labelCls}>Needed by</label>
          <Input id="q-date" value={f.neededBy} onChange={set("neededBy")} placeholder="e.g. March 15" maxLength={60} />
        </div>
      </div>
      <div className={field}>
        <label htmlFor="q-notes" className={labelCls}>Anything else?</label>
        <Textarea id="q-notes" value={f.notes} onChange={set("notes")} rows={3} maxLength={2000} placeholder="Wall type, colors, lighting, mounting, or a link to your logo." />
      </div>

      <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
        <div className={field}>
          <label htmlFor="q-first" className={labelCls}>First name *</label>
          <Input id="q-first" value={f.firstName} onChange={set("firstName")} autoComplete="given-name" required maxLength={80} />
        </div>
        <div className={field}>
          <label htmlFor="q-last" className={labelCls}>Last name</label>
          <Input id="q-last" value={f.lastName} onChange={set("lastName")} autoComplete="family-name" maxLength={80} />
        </div>
        <div className={field}>
          <label htmlFor="q-email" className={labelCls}>Email *</label>
          <Input id="q-email" type="email" value={f.email} onChange={set("email")} autoComplete="email" required maxLength={200} />
        </div>
        <div className={field}>
          <label htmlFor="q-phone" className={labelCls}>Phone</label>
          <Input id="q-phone" type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" maxLength={30} />
        </div>
        <div className={`${field} sm:col-span-2`}>
          <label htmlFor="q-company" className={labelCls}>Business name</label>
          <Input id="q-company" value={f.company} onChange={set("company")} autoComplete="organization" maxLength={200} />
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={state === "sending"}>
        <Send className="mr-2 h-4 w-4" aria-hidden />
        {state === "sending" ? "Sending…" : "Request my quote"}
      </Button>
    </form>
  );
}
