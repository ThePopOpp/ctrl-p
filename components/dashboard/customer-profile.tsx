"use client";

import { useEffect, useState } from "react";
import { Camera, Loader2, Mail, Phone, Save, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CustomerAddressBook } from "@/components/dashboard/customer-addresses";
import {
  CustomerShell,
  PageHeader,
  customerFetch,
  useCustomerPage,
  type CustomerProfile as Profile,
} from "@/components/dashboard/customer-shell";

type Form = { full_name: string; phone: string; company: string; profile_photo_url: string };

export function CustomerProfile() {
  const { data, setData, getToken, shellProps } = useCustomerPage("Profile");
  const [form, setForm] = useState<Form>({ full_name: "", phone: "", company: "", profile_photo_url: "" });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const profile = data?.profile;
  useEffect(() => {
    if (!profile) return;
    setForm({ full_name: profile.full_name || "", phone: profile.phone || "", company: profile.company || "", profile_photo_url: profile.profile_photo_url || "" });
    setDirty(false);
  }, [profile]);

  function update(k: keyof Form, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
    setDirty(true);
    setNotice(null);
  }

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await customerFetch<{ profile: Profile }>(getToken, "/api/dashboard/customer", { method: "PATCH", body: JSON.stringify(form) });
      setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...res.profile } } : prev));
      setDirty(false);
      setNotice({ tone: "ok", text: "Profile saved." });
    } catch (e) {
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "Could not save your profile." });
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhoto(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice({ tone: "error", text: "Choose an image file." });
      return;
    }
    setUploading(true);
    setNotice(null);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("media_type", "customer-profile-photo");
      const res = await customerFetch<{ publicUrl?: string }>(getToken, "/api/dashboard/customer/digital-cards/media", { method: "POST", body });
      update("profile_photo_url", String(res.publicUrl || ""));
      setNotice({ tone: "ok", text: "Photo uploaded. Save your profile to keep it." });
    } catch (e) {
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "Could not upload the photo." });
    } finally {
      setUploading(false);
    }
  }

  const initial = (form.full_name || profile?.email || "C").slice(0, 1).toUpperCase();

  return (
    <CustomerShell {...shellProps}>
      {data && profile && (
        <>
          <PageHeader
            title="Profile"
            description="Your contact details for orders, invoices, proofs and shipping updates."
            actions={<Button onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save profile</Button>}
          />
          {notice && (
            <div role="status" className={notice.tone === "error"
              ? "mb-4 rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              : "mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"}>
              {notice.text}
            </div>
          )}

          <div className="space-y-4">
            <section className="grid gap-4 xl:grid-cols-[360px_1fr]">
              <Card className="overflow-hidden">
                <div className="h-20 bg-gradient-to-r from-primary/30 via-primary/10 to-transparent" />
                <CardContent className="-mt-10 space-y-4 p-5">
                  <div className="flex items-end justify-between gap-4">
                    {form.profile_photo_url ? (
                      <img className="h-20 w-20 rounded-2xl border-4 border-card object-cover shadow-xl" src={form.profile_photo_url} alt="" />
                    ) : (
                      <div className="grid h-20 w-20 place-items-center rounded-2xl border-4 border-card bg-primary text-2xl font-bold text-primary-foreground shadow-xl">{initial}</div>
                    )}
                    <div className="flex flex-wrap gap-2 pb-1">
                      <Button variant="outline" size="sm" asChild disabled={uploading}>
                        <label className="cursor-pointer">
                          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{uploading ? "Uploading..." : "Upload"}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadPhoto(e.target.files?.[0])} />
                        </label>
                      </Button>
                      <Button variant="outline" size="sm" asChild disabled={uploading} className="sm:hidden">
                        <label className="cursor-pointer"><Camera className="h-4 w-4" />Camera<input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => uploadPhoto(e.target.files?.[0])} /></label>
                      </Button>
                      {form.profile_photo_url && (
                        <Button variant="ghost" size="sm" onClick={() => update("profile_photo_url", "")}>Remove</Button>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xl font-semibold">{form.full_name || "Your name"}</div>
                    <div className="text-sm text-muted-foreground">{form.company || "No company"}</div>
                  </div>
                  <div className="space-y-1.5 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2"><Mail className="h-4 w-4" />{profile.email || "No email"}</div>
                    <div className="flex items-center gap-2"><Phone className="h-4 w-4" />{form.phone || "No phone"}</div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Contact information</CardTitle>
                  <CardDescription>Used on invoices, proof notices, shipping updates and support messages.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
                    <Field label="Full name" value={form.full_name} autoComplete="name" onChange={(v) => update("full_name", v)} />
                    <Field label="Company" value={form.company} autoComplete="organization" onChange={(v) => update("company", v)} />
                    <Field label="Phone" value={form.phone} type="tel" autoComplete="tel" onChange={(v) => update("phone", v)} />
                    <div className="space-y-1 text-sm">
                      <span className="text-muted-foreground">Email</span>
                      <Input value={profile.email || ""} disabled />
                      <p className="text-xs text-muted-foreground">Your sign-in email. To change it, <a className="underline" href="/dashboard/customer/messages?subject=Change%20my%20email">message us</a>.</p>
                    </div>
                    <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
                  </form>
                </CardContent>
              </Card>
            </section>

            <CustomerAddressBook getToken={getToken} defaultName={profile.full_name} />

            <p className="text-xs text-muted-foreground">
              Password, notifications and account options are in <a className="underline" href="/dashboard/customer/settings">Settings</a>.
            </p>
          </div>
        </>
      )}
    </CustomerShell>
  );
}

function Field({ label, value, onChange, type = "text", autoComplete }: { label: string; value: string; onChange: (v: string) => void; type?: string; autoComplete?: string }) {
  return (
    <label className="space-y-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Input type={type} value={value} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
