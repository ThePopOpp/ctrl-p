"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorBanner, SkeletonRows, customerFetch } from "@/components/dashboard/customer-shell";

export type CustomerAddress = {
  id: string;
  label: string | null;
  full_name: string;
  company: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  zip: string;
  country: string;
  is_default_shipping: boolean;
  is_default_billing: boolean;
};

type Form = Omit<CustomerAddress, "id" | "label" | "company" | "line2"> & { id?: string; label: string; company: string; line2: string };

const EMPTY: Form = { label: "", full_name: "", company: "", line1: "", line2: "", city: "", state: "", zip: "", country: "US", is_default_shipping: false, is_default_billing: false };

/** Shipping/billing address book (public.addresses) for the Profile page. */
export function CustomerAddressBook({ getToken, defaultName }: { getToken: () => Promise<string | null>; defaultName?: string | null }) {
  const [addresses, setAddresses] = useState<CustomerAddress[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await customerFetch<{ addresses: CustomerAddress[]; unavailable?: boolean }>(getToken, "/api/dashboard/customer/addresses");
      setAddresses(res.addresses ?? []);
      setUnavailable(!!res.unavailable);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your addresses.");
    }
  }, [getToken]);

  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!form) return;
    setSaving(true);
    setFormError("");
    try {
      const res = await customerFetch<{ address: CustomerAddress }>(getToken, "/api/dashboard/customer/addresses", {
        method: form.id ? "PATCH" : "POST",
        body: JSON.stringify(form),
      });
      setForm(null);
      // Defaults may have moved to this address; reload to reflect that.
      if (res.address.is_default_billing || res.address.is_default_shipping) await load();
      else setAddresses((prev) => {
        const list = prev ?? [];
        return list.some((a) => a.id === res.address.id) ? list.map((a) => (a.id === res.address.id ? res.address : a)) : [...list, res.address];
      });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not save this address.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    setDeleting(id);
    try {
      await customerFetch(getToken, `/api/dashboard/customer/addresses?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setAddresses((prev) => (prev ?? []).filter((a) => a.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete this address.");
    } finally {
      setDeleting(null);
    }
  }

  async function makeDefault(a: CustomerAddress, kind: "shipping" | "billing") {
    setForm(null);
    try {
      await customerFetch(getToken, "/api/dashboard/customer/addresses", {
        method: "PATCH",
        body: JSON.stringify({ ...a, [`is_default_${kind}`]: true }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the default address.");
    }
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base"><MapPin className="h-4 w-4 text-primary" />Addresses</CardTitle>
            <CardDescription>Shipping and billing addresses we can use for your orders and invoices.</CardDescription>
          </div>
          {!unavailable && !form && (
            <Button size="sm" variant="outline" onClick={() => { setFormError(""); setForm({ ...EMPTY, full_name: defaultName || "" }); }}>
              <Plus className="h-4 w-4" />Add address
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <ErrorBanner text={error} onRetry={load} />}
        {!addresses && !error && <SkeletonRows rows={2} />}
        {unavailable && <EmptyState text="Saved addresses aren't available yet. Add your address in your order notes for now." />}

        {form && (
          <form className="grid gap-3 rounded-lg border bg-background/40 p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Field label="Label (optional)" value={form.label} onChange={set("label")} placeholder="Office, Warehouse..." />
            <Field label="Full name" value={form.full_name} onChange={set("full_name")} required autoComplete="name" />
            <Field label="Company (optional)" value={form.company} onChange={set("company")} autoComplete="organization" />
            <Field label="Street address" value={form.line1} onChange={set("line1")} required autoComplete="address-line1" />
            <Field label="Apt, suite (optional)" value={form.line2} onChange={set("line2")} autoComplete="address-line2" />
            <Field label="City" value={form.city} onChange={set("city")} required autoComplete="address-level2" />
            <div className="grid grid-cols-2 gap-3">
              <Field label="State" value={form.state} onChange={set("state")} required autoComplete="address-level1" />
              <Field label="ZIP" value={form.zip} onChange={set("zip")} required autoComplete="postal-code" />
            </div>
            <Field label="Country" value={form.country} onChange={set("country")} maxLength={2} autoComplete="country" />
            <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.is_default_shipping} onChange={(e) => setForm({ ...form, is_default_shipping: e.target.checked })} />
                Default shipping address
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.is_default_billing} onChange={(e) => setForm({ ...form, is_default_billing: e.target.checked })} />
                Default billing address
              </label>
            </div>
            {formError && <p className="text-sm text-red-600 dark:text-red-300 sm:col-span-2">{formError}</p>}
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" size="sm" disabled={saving}>{saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Save address</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </form>
        )}

        {addresses && !unavailable && (
          addresses.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {addresses.map((a) => (
                <div key={a.id} className="rounded-lg border bg-background/35 p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{a.label || a.full_name}</span>
                        {a.is_default_shipping && <Badge variant="outline" className="text-[10px]">Shipping</Badge>}
                        {a.is_default_billing && <Badge variant="outline" className="text-[10px]">Billing</Badge>}
                      </div>
                      <div className="mt-1 text-muted-foreground">
                        {a.label && <div>{a.full_name}</div>}
                        {a.company && <div>{a.company}</div>}
                        <div>{a.line1}{a.line2 ? `, ${a.line2}` : ""}</div>
                        <div>{a.city}, {a.state} {a.zip}{a.country && a.country !== "US" ? ` · ${a.country}` : ""}</div>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Edit address" onClick={() => { setFormError(""); setForm({ ...a, label: a.label || "", company: a.company || "", line2: a.line2 || "" }); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400" aria-label="Delete address" disabled={deleting === a.id} onClick={() => remove(a.id)}>
                        {deleting === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </div>
                  {(!a.is_default_shipping || !a.is_default_billing) && (
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      {!a.is_default_shipping && <button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => makeDefault(a, "shipping")}><Star className="h-3 w-3" />Use for shipping</button>}
                      {!a.is_default_billing && <button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => makeDefault(a, "billing")}><Star className="h-3 w-3" />Use for billing</button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            !form && <EmptyState text="No saved addresses yet." />
          )
        )}
      </CardContent>
    </Card>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="space-y-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Input {...props} />
    </label>
  );
}
