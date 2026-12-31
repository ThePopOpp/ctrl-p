"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Camera, Check, CheckCircle2, Clock, Loader2, Plus, User, X, XCircle } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DAY_KEYS,
  DEFAULT_SCHEDULE,
  LIMITS,
  SPECIALTY_OPTIONS,
  type ApplicationStatus,
  type DayKey,
  type WeeklySchedule,
} from "@/lib/designers/application";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

type Application = {
  id: string;
  name: string;
  title: string;
  bio: string | null;
  avatar_url: string | null;
  hourly_rate: number;
  specialties: string[];
  weekly_schedule: WeeklySchedule;
  portfolio_url: string | null;
  application_note: string | null;
  application_status: ApplicationStatus;
  is_active: boolean;
  applied_at: string | null;
};

const DAY_LABEL: Record<DayKey, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const APPLY_PATH = "/designers/apply";
const FIELD_LABEL = "mb-1.5 block text-[13px] font-medium text-zinc-700 dark:text-zinc-300";
const HINT = "mt-1 text-[12px] text-zinc-500";

async function accessToken() {
  const db = getSupabaseBrowserClient();
  return (await db?.auth.getSession())?.data.session?.access_token ?? null;
}

export function DesignerApplication() {
  const [state, setState] = useState<"checking" | "signed-out" | "ready" | "error">("checking");
  const [loadError, setLoadError] = useState("");
  const [application, setApplication] = useState<Application | null>(null);
  const [accountName, setAccountName] = useState("");

  async function load() {
    const token = await accessToken();
    if (!token) { setState("signed-out"); return; }
    const res = await fetch("/api/designers/apply", { headers: { authorization: `Bearer ${token}` } });
    const payload = await res.json().catch(() => ({}));
    if (res.status === 401) { setState("signed-out"); return; }
    if (!res.ok) { setLoadError(payload.error ?? "Couldn't load your application."); setState("error"); return; }
    setApplication(payload.application ?? null);
    setAccountName(payload.account?.full_name ?? "");
    setState("ready");
  }

  useEffect(() => { void load(); }, []);

  return (
    <div className="bg-white dark:bg-zinc-950">
      <section className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/40">
        <div className="mx-auto max-w-5xl px-6 py-14 md:py-16">
          <span className="inline-flex items-center gap-2 rounded-full bg-lime-300 px-3 py-1 text-[12px] font-semibold text-zinc-900">Designer roster</span>
          <h1 className="mt-4 max-w-2xl text-[34px] font-bold leading-tight tracking-tight text-zinc-900 md:text-[44px] dark:text-zinc-50">
            Design for local businesses. On your schedule.
          </h1>
          <p className="mt-4 max-w-2xl text-[15.5px] text-zinc-600 dark:text-zinc-400">
            Customers book paid design sessions with designers on our roster for banners, signs, wraps, apparel, logos and more.
            Tell us about your work, set your rate and hours, and our team will review your application.
          </p>
          <ol className="mt-8 grid gap-3 text-[13.5px] sm:grid-cols-3">
            {["Create your account", "Build your designer profile", "We review it and put you on the roster"].map((t, i) => (
              <li key={t} className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-zinc-900 text-[12px] font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">{i + 1}</span>
                <span className="font-medium text-zinc-800 dark:text-zinc-200">{t}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-12">
        {state === "checking" && (
          <div className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>
        )}

        {state === "signed-out" && (
          <div className="rounded-2xl border border-zinc-200 p-8 text-center dark:border-zinc-800">
            <h2 className="text-[22px] font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Start with an account</h2>
            <p className="mx-auto mt-2 max-w-md text-[14px] text-zinc-600 dark:text-zinc-400">
              Your designer profile is tied to your controlp.io account, so you can sign in later to update it and see your sessions.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <a href="/register?type=designer" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
                Create a designer account <ArrowRight className="h-4 w-4" />
              </a>
              <a href={`/login?redirect=${encodeURIComponent(APPLY_PATH)}`} className="inline-flex h-11 items-center justify-center rounded-lg border border-zinc-200 px-5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900">
                I already have an account
              </a>
            </div>
          </div>
        )}

        {state === "error" && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {loadError}
            <button onClick={() => { setState("checking"); void load(); }} className="ml-2 font-semibold underline">Try again</button>
          </div>
        )}

        {state === "ready" && (
          <>
            {application && <StatusBanner application={application} />}
            <ApplicationForm key={application?.id ?? "new"} initial={application} defaultName={accountName} onSaved={setApplication} />
          </>
        )}
      </section>
    </div>
  );
}

function StatusBanner({ application }: { application: Application }) {
  const s = application.application_status;
  if (s === "approved") {
    return (
      <div className="mb-8 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-[13.5px] text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <div className="font-semibold">{application.is_active ? "You're on the roster. Your profile is live." : "Approved. Your profile is currently hidden by our team."}</div>
          Edit your profile below any time. <a href="/dashboard/designer" className="font-semibold underline">Open your designer dashboard</a>
        </div>
      </div>
    );
  }
  if (s === "rejected") {
    return (
      <div className="mb-8 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13.5px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
        <div><div className="font-semibold">Your application wasn't approved this time.</div>You can update your profile and send it again.</div>
      </div>
    );
  }
  return (
    <div className="mb-8 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-[13.5px] text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
      <Clock className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <div className="font-semibold">Application received. We're reviewing it.</div>
        You can keep editing it below until it's approved{application.applied_at ? ` (sent ${new Date(application.applied_at).toLocaleDateString()})` : ""}.
      </div>
    </div>
  );
}

function ApplicationForm({ initial, defaultName, onSaved }: { initial: Application | null; defaultName: string; onSaved: (a: Application) => void }) {
  const approved = initial?.application_status === "approved";
  const [name, setName] = useState(initial?.name ?? defaultName);
  const [title, setTitle] = useState(initial?.title ?? "Graphic Designer");
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [specialties, setSpecialties] = useState<string[]>(initial?.specialties ?? []);
  const [custom, setCustom] = useState("");
  const [portfolio, setPortfolio] = useState(initial?.portfolio_url ?? "");
  const [rate, setRate] = useState(String(initial?.hourly_rate ?? 75));
  const [note, setNote] = useState(initial?.application_note ?? "");
  const [schedule, setSchedule] = useState<WeeklySchedule>({ ...DEFAULT_SCHEDULE, ...(initial?.weekly_schedule ?? {}) });
  const [avatar, setAvatar] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const avatarPreview = useMemo(() => (avatar ? URL.createObjectURL(avatar) : initial?.avatar_url ?? null), [avatar, initial?.avatar_url]);
  useEffect(() => () => { if (avatar && avatarPreview) URL.revokeObjectURL(avatarPreview); }, [avatar, avatarPreview]);

  const options = [...new Set([...SPECIALTY_OPTIONS, ...specialties])];
  const toggle = (s: string) => setSpecialties((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]));
  function addCustom() {
    const s = custom.replace(/\s+/g, " ").trim();
    if (!s || s.length > LIMITS.specialty) return;
    if (!specialties.includes(s)) setSpecialties((list) => [...list, s]);
    setCustom("");
  }
  const setDay = (key: DayKey, patch: Partial<WeeklySchedule[DayKey]>) => setSchedule((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  function pickAvatar(file: File | undefined) {
    setError("");
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Upload a JPG, PNG or WebP photo."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("Keep your photo under 5 MB."); return; }
    setAvatar(file);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaved("");
    const token = await accessToken();
    if (!token) { window.location.href = `/login?redirect=${encodeURIComponent(APPLY_PATH)}`; return; }
    const body = new FormData();
    body.set("profile", JSON.stringify({
      name, title, bio, specialties, portfolio_url: portfolio, hourly_rate: Number(rate), application_note: note, weekly_schedule: schedule,
    }));
    if (avatar) body.set("avatar", avatar);
    setSaving(true);
    try {
      const res = await fetch("/api/designers/apply", { method: "POST", headers: { authorization: `Bearer ${token}` }, body });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) { setError(payload.error ?? "Couldn't save. Try again."); return; }
      setAvatar(null);
      onSaved(payload.application);
      setSaved(approved ? "Profile saved." : initial?.application_status === "pending" ? "Application updated." : "Application sent. We'll be in touch.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-8" noValidate>
      <div>
        <h2 className="text-[22px] font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Your designer profile</h2>
        <p className="mt-1 text-[13.5px] text-zinc-500">Customers see this when they book a design session.</p>
      </div>

      {/* Photo + name */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="group relative grid h-28 w-28 place-items-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900"
            aria-label={avatarPreview ? "Change photo" : "Upload photo"}
          >
            {avatarPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarPreview} alt="" className="h-full w-full object-cover" />
            ) : (
              <User className="h-10 w-10 text-zinc-400" />
            )}
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-zinc-900/70 py-1 text-[11px] font-medium text-white opacity-90 group-hover:opacity-100">
              <Camera className="h-3 w-3" />{avatarPreview ? "Change" : "Add photo"}
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pickAvatar(e.target.files?.[0])} />
          <p className="mt-1.5 w-28 text-[11px] leading-tight text-zinc-500">A clear headshot. JPG, PNG or WebP, up to 5 MB.</p>
        </div>
        <div className="grid flex-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="da-name" className={FIELD_LABEL}>Display name</label>
            <Input id="da-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Smith" maxLength={LIMITS.name[1]} />
          </div>
          <div>
            <label htmlFor="da-title" className={FIELD_LABEL}>Title</label>
            <Input id="da-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Senior Graphic Designer" maxLength={LIMITS.title[1]} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="da-portfolio" className={FIELD_LABEL}>Portfolio link <span className="font-normal text-zinc-400">(recommended)</span></label>
            <Input id="da-portfolio" value={portfolio} onChange={(e) => setPortfolio(e.target.value)} placeholder="https://behance.net/yourname" inputMode="url" />
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="da-bio" className={FIELD_LABEL}>About your work</label>
        <Textarea id="da-bio" rows={5} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={LIMITS.bio[1]}
          placeholder="What you design, who you've worked with, and what customers can expect in a session." />
        <p className={HINT}>{bio.trim().length}/{LIMITS.bio[1]} · at least {LIMITS.bio[0]} characters</p>
      </div>

      <fieldset>
        <legend className={FIELD_LABEL}>Specialties</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((s) => {
            const on = specialties.includes(s);
            return (
              <button key={s} type="button" aria-pressed={on} onClick={() => toggle(s)}
                className={cn("inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                  on ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                     : "border-zinc-200 text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-300")}>
                {on && <Check className="h-3 w-3" />}{s}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex max-w-sm gap-2">
          <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Add another specialty" maxLength={LIMITS.specialty}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} aria-label="Add another specialty" />
          <button type="button" onClick={addCustom} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-md border border-zinc-200 px-3 text-[13px] font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
            <Plus className="h-4 w-4" />Add
          </button>
        </div>
      </fieldset>

      <div className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
        <label htmlFor="da-rate" className={FIELD_LABEL}>Hourly rate</label>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold text-zinc-500">$</span>
          <Input id="da-rate" type="number" min={LIMITS.rate[0]} max={LIMITS.rate[1]} step={5} value={rate} onChange={(e) => setRate(e.target.value)}
            disabled={approved} className="w-28 text-lg font-bold" />
          <span className="text-sm text-zinc-500">/ hour</span>
        </div>
        <p className={HINT}>
          {approved
            ? "Your rate is set with our team. Contact us to change it."
            : "What customers pay per hour of session time. Our team confirms it when approving your application."}
        </p>
      </div>

      <fieldset>
        <legend className={FIELD_LABEL}>Weekly availability <span className="font-normal text-zinc-400">(Arizona time)</span></legend>
        <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {DAY_KEYS.map((key) => {
            const day = schedule[key];
            return (
              <div key={key} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <label className="flex w-32 cursor-pointer items-center gap-2 text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                  <input type="checkbox" className="h-4 w-4 accent-zinc-900" checked={day.enabled} onChange={(e) => setDay(key, { enabled: e.target.checked })} />
                  {DAY_LABEL[key]}
                </label>
                {day.enabled ? (
                  <div className="flex items-center gap-1.5 text-[12px] text-zinc-500">
                    <input type="time" aria-label={`${DAY_LABEL[key]} start`} value={day.start} onChange={(e) => setDay(key, { start: e.target.value })}
                      className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-[13px] text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100" />
                    to
                    <input type="time" aria-label={`${DAY_LABEL[key]} end`} value={day.end} onChange={(e) => setDay(key, { end: e.target.value })}
                      className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-[13px] text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100" />
                  </div>
                ) : (
                  <span className="text-[12.5px] text-zinc-400">Unavailable</span>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      {!approved && (
        <div>
          <label htmlFor="da-note" className={FIELD_LABEL}>Anything else for our team? <span className="font-normal text-zinc-400">(optional, not shown to customers)</span></label>
          <Textarea id="da-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={LIMITS.note[1]}
            placeholder="Experience with print production, software you use, languages, anything that helps." />
        </div>
      )}

      {error && <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:bg-red-950/40 dark:text-red-300"><X className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {saved && <div role="status" className="flex items-start gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"><Check className="mt-0.5 h-4 w-4 shrink-0" />{saved}</div>}

      <button type="submit" disabled={saving}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-6 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-60 sm:w-auto dark:bg-zinc-100 dark:text-zinc-900">
        {saving ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</> : approved ? "Save profile" : initial ? "Update application" : "Submit application"}
        {!saving && <ArrowRight className="h-4 w-4" />}
      </button>
    </form>
  );
}
