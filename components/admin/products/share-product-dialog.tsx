"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, Copy, Loader2, Mail, MessageSquare, Send, Share2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, errorMessage } from "@/lib/pipeline/client";
import { cn } from "@/lib/utils";

// Share products by text and/or email (after Echo's ShareSheet). Opens with a
// message that names the product(s) and links to their shop pages; staff can
// edit it, see how it will look, and send. Nothing goes out until Send.
// Used by the products workspace and the product editor.

export type ShareableProduct = { id: string; name: string; slug: string; image_url?: string | null };
type Channel = "sms" | "email" | "both";
type ChannelResult = { channel: "sms" | "email"; to: string; ok: boolean; error?: string };

const SHOP_URL = "https://controlp.io/shop";
const SMS_MAX = 1600;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const productUrl = (slug: string) => `${SHOP_URL}/${encodeURIComponent(slug)}`;

export function defaultShareMessage(products: ShareableProduct[]) {
  if (products.length === 1) {
    const [product] = products;
    return `Hi! Here's the ${product.name} from ControlP.io:\n${productUrl(product.slug)}\n\nReply with any questions and we'll help you get it ordered.`;
  }
  return `Hi! Here are a few products from ControlP.io:\n\n${products.map((p) => `• ${p.name}\n  ${productUrl(p.slug)}`).join("\n")}\n\nReply with any questions and we'll help you get them ordered.`;
}

const defaultSubject = (products: ShareableProduct[]) =>
  products.length === 1 ? `${products[0].name} from ControlP.io` : `${products.length} products from ControlP.io`;

const CHANNELS: { id: Channel; label: string; icon: typeof Mail }[] = [
  { id: "sms", label: "Text", icon: MessageSquare },
  { id: "email", label: "Email", icon: Mail },
  { id: "both", label: "Both", icon: Send },
];

export function ShareProductDialog({ open, onOpenChange, products }: { open: boolean; onOpenChange: (open: boolean) => void; products: ShareableProduct[] }) {
  const [channel, setChannel] = useState<Channel>("sms");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<ChannelResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const productKey = products.map((p) => p.id).join(",");

  // Start fresh each time it opens (or the products change).
  useEffect(() => {
    if (!open) return;
    setMessage(defaultShareMessage(products));
    setSubject(defaultSubject(products));
    setResults(null);
    setError(null);
    setCopied(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens or the products change
  }, [open, productKey]);

  const wantSms = channel === "sms" || channel === "both";
  const wantEmail = channel === "email" || channel === "both";
  const digits = phone.replace(/\D/g, "");
  const problems = useMemo(() => {
    const list: string[] = [];
    if (wantSms && phone.trim() && (digits.length < 10 || digits.length > 15)) list.push("That mobile number doesn't look right. Include the area code.");
    if (wantEmail && email.trim() && !EMAIL.test(email.trim())) list.push("That email address doesn't look right.");
    if (wantSms && message.length > SMS_MAX) list.push(`Texts can be at most ${SMS_MAX} characters.`);
    return list;
  }, [wantSms, wantEmail, phone, digits.length, email, message.length]);
  const ready = Boolean(message.trim()) && (!wantSms || digits.length >= 10) && (!wantEmail || EMAIL.test(email.trim())) && problems.length === 0 && products.length > 0;
  const sentAll = Boolean(results?.length && results.every((r) => r.ok));
  const segments = Math.max(1, Math.ceil(message.length / 153));

  const send = async () => {
    if (!ready || sending) return;
    setSending(true);
    setError(null);
    setResults(null);
    try {
      const response = await apiRequest<{ ok: boolean; results: ChannelResult[] }>("/api/admin/products/share", {
        method: "POST",
        body: {
          product_ids: products.map((p) => p.id),
          channel,
          to_phone: wantSms ? phone.trim() : undefined,
          to_email: wantEmail ? email.trim() : undefined,
          subject: wantEmail ? subject.trim() : undefined,
          message: message.trim(),
        },
      });
      setResults(response.results);
    } catch (e) {
      setError(errorMessage(e, "Couldn't send."));
    } finally {
      setSending(false);
    }
  };

  const copyLinks = async () => {
    try {
      await navigator.clipboard.writeText(products.map((p) => productUrl(p.slug)).join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Select the link in the message and copy it instead.");
    }
  };

  const names = products.length === 1 ? products[0].name : `${products.length} products`;

  return (
    <Dialog open={open} onOpenChange={(o) => !sending && onOpenChange(o)}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Share2 className="h-4 w-4" /> Share {names}
          </DialogTitle>
          <DialogDescription>Send a link to the shop page by text, email, or both.</DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[calc(92dvh-8.5rem)] overflow-y-auto md:grid-cols-[1fr_17rem]">
          <form
            className="space-y-4 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <div role="radiogroup" aria-label="Send by" className="flex gap-1 rounded-xl border bg-muted/40 p-1">
              {CHANNELS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={channel === c.id}
                  onClick={() => {
                    setChannel(c.id);
                    setResults(null);
                    setError(null);
                  }}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                    channel === c.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <c.icon className="h-4 w-4" /> {c.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {wantSms && (
                <label className={cn("block", !wantEmail && "sm:col-span-2")}>
                  <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Mobile number</span>
                  <Input type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(480) 555-0142" />
                </label>
              )}
              {wantEmail && (
                <label className={cn("block", !wantSms && "sm:col-span-2")}>
                  <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Email address</span>
                  <Input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
                </label>
              )}
            </div>

            {wantEmail && (
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Email subject</span>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
              </label>
            )}

            <label className="block">
              <span className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
                Message
                <button type="button" onClick={() => setMessage(defaultShareMessage(products))} className="font-normal hover:text-foreground hover:underline">
                  Reset
                </button>
              </span>
              <Textarea rows={7} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={wantSms ? SMS_MAX : 10_000} className="resize-y font-[inherit] text-sm" />
              {wantSms && (
                <span className={cn("mt-1 block text-right text-[11px] tabular-nums text-muted-foreground", message.length > SMS_MAX && "text-destructive")}>
                  {message.length}/{SMS_MAX} · about {segments} text{segments === 1 ? "" : "s"}
                </span>
              )}
            </label>

            {problems.map((p) => (
              <p key={p} className="text-xs text-destructive">{p}</p>
            ))}
            {wantSms && <p className="text-[11px] text-muted-foreground">Only text people who asked to hear from you.</p>}

            {results && (
              <ul className="space-y-1.5 rounded-xl border p-3 text-sm" role="status">
                {results.map((r) => (
                  <li key={r.channel} className={cn("flex items-start gap-2", !r.ok && "text-destructive")}>
                    {r.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}
                    <span className="min-w-0">
                      {r.channel === "sms" ? "Text" : "Email"} {r.ok ? "sent to" : "to"} <span className="font-medium">{r.to}</span>
                      {r.ok ? "." : ` failed: ${r.error}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button type="button" variant="ghost" size="sm" onClick={copyLinks}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : products.length === 1 ? "Copy link" : "Copy links"}
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>
                  {sentAll ? "Done" : "Cancel"}
                </Button>
                {!sentAll && (
                  <Button type="submit" disabled={!ready || sending}>
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {sending ? "Sending…" : results ? "Send again" : "Send"}
                  </Button>
                )}
              </div>
            </div>
          </form>

          {/* Preview */}
          <aside className="space-y-3 border-t bg-muted/30 p-5 md:border-l md:border-t-0" aria-label="Preview">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Preview</p>
            {wantSms && (
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">Text message</p>
                <div className="ml-auto max-w-[95%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-primary px-3 py-2 text-[13px] leading-snug text-primary-foreground shadow-sm">
                  {message.trim() || <span className="opacity-60">Your message…</span>}
                </div>
              </div>
            )}
            {wantEmail && (
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">Email</p>
                <div className="overflow-hidden rounded-xl border bg-card text-[13px] shadow-sm">
                  <div className="border-b px-3 py-2">
                    <p className="truncate font-medium">{subject || defaultSubject(products)}</p>
                    <p className="truncate text-[11px] text-muted-foreground">To {email.trim() || "…"}</p>
                  </div>
                  <div className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words px-3 py-2 leading-snug">{message.trim() || <span className="text-muted-foreground">Your message…</span>}</div>
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <p className="text-[11px] text-muted-foreground">{products.length === 1 ? "Product" : `${products.length} products`}</p>
              <ul className="space-y-1.5">
                {products.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-xs">
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image_url} alt="" className="h-8 w-8 shrink-0 rounded-md border object-cover" />
                    ) : (
                      <span className="h-8 w-8 shrink-0 rounded-md border bg-muted" />
                    )}
                    <span className="min-w-0 truncate">{p.name}</span>
                  </li>
                ))}
                {products.length > 6 && <li className="text-[11px] text-muted-foreground">and {products.length - 6} more</li>}
              </ul>
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
