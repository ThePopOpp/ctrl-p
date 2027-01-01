"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  Check,
  CircleHelp,
  Clock,
  CloudUpload,
  Facebook,
  Handshake,
  Instagram,
  Linkedin,
  Mail,
  PenTool,
  Phone,
  Rocket,
  Twitter,
  Users,
  X,
  Youtube,
  type LucideIcon,
} from "lucide-react";

import { OfficeCard, OfficeDrawer } from "@/components/contact/office-map";
import {
  CONTACT_FORM_TYPES,
  CONTACT_FORMS,
  checkUpload,
  FILE_EXTENSIONS,
  FILE_HINT,
  isContactFormType,
  MAX_FILES,
  OFFICES,
  validateContact,
  type ContactField,
  type ContactFormType,
  type Office,
} from "@/lib/contact/forms";
import { cn } from "@/lib/utils";

export type ContactInfo = {
  phone: string;
  phoneHref: string;
  email: string;
  hours: string[];
  socials: { id: string; label: string; url: string }[];
};

const FORM_ICONS: Record<ContactFormType, LucideIcon> = {
  new_client: Rocket,
  existing_client: Users,
  affiliate: Handshake,
  designer: PenTool,
};

const SOCIAL_ICONS: Record<string, LucideIcon> = { facebook: Facebook, instagram: Instagram, linkedin: Linkedin, x: Twitter, youtube: Youtube };

type Values = Record<string, string | string[]>;

const inputCls =
  "w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-[14.5px] text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-400";

function initialValues(type: ContactFormType): Values {
  const v: Values = {};
  for (const f of CONTACT_FORMS[type].fields) {
    if (f.kind === "select" && f.options && !f.required) v[f.key] = f.options[0];
  }
  return v;
}

export function ContactPage({ contact }: { contact: ContactInfo }) {
  const [type, setType] = useState<ContactFormType>("new_client");
  const [office, setOffice] = useState<Office | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [preset, setPreset] = useState<Values | null>(null);

  // ?type=affiliate (or new_client, existing_client, designer) picks a form.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("type");
    if (isContactFormType(t)) setType(t);
  }, []);

  function choose(next: ContactFormType, scroll = false, values: Values | null = null) {
    setType(next);
    setPreset(values);
    const url = new URL(window.location.href);
    url.searchParams.set("type", next);
    window.history.replaceState(null, "", url);
    if (scroll) requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Hero */}
      <section className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto max-w-[1280px] px-6 pb-16 pt-14 lg:pb-20 lg:pt-20">
          <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.2em] text-zinc-500">Get in touch</p>
          <h1 className="text-[44px] font-bold leading-[1.02] tracking-tight sm:text-[60px] lg:text-[72px]">Let&apos;s start a conversation.</h1>
          <p className="mt-6 max-w-[62ch] text-[17px] leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-[19px]">
            Whether it&apos;s a banner for Saturday, a fleet of vehicle wraps, a reorder or a partnership, tell us what you
            need. Stop by our Chandler or Scottsdale shop or talk it through by phone. A real person replies within one
            business day.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              Send us a message <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => choose("new_client", true, { meeting: "Phone call" })}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 px-5 py-3 text-[15px] font-medium transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              <CalendarDays className="h-4 w-4" /> Book a call
            </button>
          </div>
          <p className="mt-6 text-[14.5px] text-zinc-500">
            Below, choose{" "}
            {CONTACT_FORM_TYPES.map((t, i) => (
              <span key={t}>
                <button type="button" onClick={() => choose(t, true)} className="font-semibold text-zinc-900 hover:underline dark:text-zinc-100">
                  {CONTACT_FORMS[t].label}
                </button>
                {i < CONTACT_FORM_TYPES.length - 2 ? ", " : i === CONTACT_FORM_TYPES.length - 2 ? " or " : ""}
              </span>
            ))}
            . The form changes to match.
          </p>
        </div>
      </section>

      {/* Chooser + form, with contact details alongside */}
      <section className="mx-auto grid max-w-[1280px] gap-10 px-6 py-16 lg:grid-cols-[minmax(0,1fr)_360px] lg:py-20">
        <div className="min-w-0">
          <div className="mb-6 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-[30px] font-bold tracking-tight sm:text-[34px]">How can we help?</h2>
            <span className="text-[14.5px] text-zinc-500">Choose one of 4 options. The form below changes to match.</span>
          </div>

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" role="radiogroup" aria-label="What are you contacting us about?">
            {CONTACT_FORM_TYPES.map((t, i) => {
              const spec = CONTACT_FORMS[t];
              const Icon = FORM_ICONS[t];
              const on = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => choose(t, false)}
                  className={cn(
                    "flex min-h-[176px] flex-col rounded-2xl border bg-white p-4 text-left sm:min-h-[190px] sm:p-5 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:bg-zinc-900",
                    on
                      ? "border-2 border-zinc-900 bg-zinc-50 shadow-sm dark:border-zinc-100 dark:bg-zinc-900"
                      : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "grid h-7 w-7 place-items-center rounded-full text-[12px] font-bold",
                        on ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800",
                      )}
                    >
                      {i + 1}
                    </span>
                    <Icon className="h-[18px] w-[18px] text-zinc-700 dark:text-zinc-300" aria-hidden />
                    <span
                      className={cn(
                        "ml-auto grid h-6 w-6 place-items-center rounded-full border",
                        on ? "border-zinc-900 bg-zinc-900 text-lime-300 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-300 dark:border-zinc-600",
                      )}
                      aria-hidden
                    >
                      {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </span>
                  </span>
                  <span className="mt-3 text-[15.5px] font-semibold sm:mt-4 sm:text-[17px]">{spec.label}</span>
                  <span className="mt-1.5 text-[12.5px] leading-snug text-zinc-500 sm:text-[13.5px]">{spec.blurb}</span>
                  <span className="mt-auto inline-flex items-center gap-1 pt-4 text-[13.5px] font-medium">
                    {on ? (
                      <>Selected <ArrowDown className="h-3.5 w-3.5" /></>
                    ) : (
                      <>Choose this <ArrowRight className="h-3.5 w-3.5" /></>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div ref={formRef} id="contact-form" className="scroll-mt-24">
            <ContactForm key={`${type}-${preset ? JSON.stringify(preset) : ""}`} type={type} preset={preset} />
          </div>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:mt-[92px] lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:pb-1 lg:[scrollbar-width:thin]">
          <div className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
            <h3 className="text-[17px] font-semibold">Reach us</h3>
            <ul className="mt-4 space-y-4 text-[14.5px]">
              {contact.phone && (
                <li className="flex gap-3">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
                  <span>
                    <span className="block font-medium">Phone</span>
                    <a href={contact.phoneHref} className="text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">{contact.phone}</a>
                  </span>
                </li>
              )}
              {contact.email && (
                <li className="flex gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-medium">Email</span>
                    <a href={`mailto:${contact.email}`} className="break-all text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">{contact.email}</a>
                  </span>
                </li>
              )}
              {contact.hours.length > 0 && (
                <li className="flex gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
                  <span>
                    <span className="block font-medium">Hours</span>
                    {contact.hours.map((h) => <span key={h} className="block text-zinc-600 dark:text-zinc-400">{h}</span>)}
                  </span>
                </li>
              )}
            </ul>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {OFFICES.map((o) => <OfficeCard key={o.id} office={o} onOpen={() => setOffice(o)} />)}
            </div>
            {contact.socials.length > 0 && (
              <div className="mt-5 flex items-center justify-between border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <span className="text-[14px] font-medium">Follow us</span>
                <span className="flex gap-2">
                  {contact.socials.map((s) => {
                    const Icon = SOCIAL_ICONS[s.id];
                    return (
                      <a
                        key={s.id}
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={s.label}
                        className="grid h-9 w-9 place-items-center rounded-lg border border-zinc-200 text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                      >
                        {Icon ? <Icon className="h-4 w-4" /> : <span className="text-[11px] font-bold">{s.label[0]}</span>}
                      </a>
                    );
                  })}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-zinc-100 dark:bg-zinc-800"><PenTool className="h-5 w-5" aria-hidden /></span>
            <h3 className="mt-4 text-[18px] font-semibold">Are you a designer?</h3>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              Set your own rate and hours, and get booked by local businesses for paid design work.
            </p>
            <div className="mt-4 flex flex-col items-start gap-2 text-[14.5px] font-medium">
              <Link href="/designers/apply" className="inline-flex items-center gap-1.5 hover:underline">Apply to the roster <ArrowRight className="h-4 w-4" /></Link>
              <button type="button" onClick={() => choose("designer", true)} className="inline-flex items-center gap-1.5 text-zinc-600 hover:underline dark:text-zinc-400">
                Or send a quick inquiry <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6 dark:border-zinc-800 dark:bg-zinc-900/60">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-white dark:bg-zinc-800"><CircleHelp className="h-5 w-5" aria-hidden /></span>
            <h3 className="mt-4 text-[18px] font-semibold">Quick answer?</h3>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              File setup, turnaround, shipping, installation and order status.
            </p>
            <div className="mt-4 flex flex-col items-start gap-2 text-[14.5px] font-medium">
              <Link href="/faq" className="inline-flex items-center gap-1.5 hover:underline">Browse the FAQ <ArrowRight className="h-4 w-4" /></Link>
              <Link href="/dashboard/customer/orders" className="inline-flex items-center gap-1.5 text-zinc-600 hover:underline dark:text-zinc-400">Check an order <ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>
        </aside>
      </section>

      <OfficeDrawer office={office} phone={contact.phone} phoneHref={contact.phoneHref} hours={contact.hours} onClose={() => setOffice(null)} />
    </div>
  );
}

// ─── The form for the chosen option ─────────────────────────────────────────

function ContactForm({ type, preset }: { type: ContactFormType; preset: Values | null }) {
  const spec = CONTACT_FORMS[type];
  const Icon = FORM_ICONS[type];
  const [values, setValues] = useState<Values>(() => ({ ...initialValues(type), ...(preset ?? {}) }));
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [notice, setNotice] = useState("");
  const [thanks, setThanks] = useState(spec.thanks);
  const honeypot = useRef<HTMLInputElement>(null);

  const set = (key: string, value: string | string[]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => {
      if (!e[key]) return e;
      const next = { ...e };
      delete next[key];
      return next;
    });
  };

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    const problems: string[] = [];
    for (const f of Array.from(list)) {
      const problem = checkUpload(f.name, f.size);
      if (problem) problems.push(problem);
      else if (next.length >= MAX_FILES) problems.push(`Attach up to ${MAX_FILES} files.`);
      else if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next);
    setErrors((e) => ({ ...e, files: problems.join(" ") }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setNotice("");
    const checked = validateContact(type, values);
    if (!checked.ok) {
      setErrors(checked.errors);
      setNotice("Some details need another look.");
      document.getElementById(`cf-${Object.keys(checked.errors)[0]}`)?.focus();
      return;
    }
    setState("sending");
    const body = new FormData();
    body.set("form_type", type);
    body.set("payload", JSON.stringify(values));
    body.set("company_website", honeypot.current?.value ?? "");
    files.forEach((f) => body.append("files", f));
    try {
      const res = await fetch("/api/contact", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(data.errors ?? {});
        setNotice(data.error || "Something went wrong. Please try again.");
        setState("idle");
        return;
      }
      setThanks(data.thanks || spec.thanks);
      setState("sent");
    } catch {
      setNotice("Couldn't send. Check your connection and try again.");
      setState("idle");
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950 sm:p-8">
      <div className="flex gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-zinc-100 dark:bg-zinc-800"><Icon className="h-5 w-5" aria-hidden /></span>
        <div>
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{spec.eyebrow}</p>
          <h3 className="mt-1 text-[24px] font-bold tracking-tight">{spec.title}</h3>
          <p className="mt-1 text-[14.5px] text-zinc-600 dark:text-zinc-400">{spec.intro}</p>
        </div>
      </div>

      {state === "sent" ? (
        <div className="py-10 text-center" role="status">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-lime-100 text-lime-700 dark:bg-lime-900/30 dark:text-lime-300"><Check className="h-6 w-6" strokeWidth={3} /></span>
          <p className="mx-auto mt-4 max-w-md text-[16px] font-medium">{thanks}</p>
          <button
            type="button"
            onClick={() => {
              setValues(initialValues(type));
              setFiles([]);
              setState("idle");
            }}
            className="mt-5 text-[14px] font-medium underline underline-offset-4"
          >
            Send another message
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-6">
          {/* Hidden from people; bots fill it in. */}
          <input ref={honeypot} type="text" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
            {spec.fields.map((f) => (
              <FieldRow key={f.key} field={f} value={values[f.key]} error={errors[f.key]} onChange={(v) => set(f.key, v)} files={files} onFiles={addFiles} onRemoveFile={(i) => setFiles((l) => l.filter((_, j) => j !== i))} />
            ))}
          </div>
          {type === "designer" && (
            <p className="mt-5 rounded-lg bg-zinc-50 px-4 py-3 text-[13.5px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
              Ready to set your rate and hours? <Link href="/designers/apply" className="font-semibold text-zinc-900 underline underline-offset-2 dark:text-zinc-100">Apply with a full designer profile</Link>.
            </p>
          )}
          <p className="mt-6 text-[12.5px] text-zinc-500">
            By submitting, you agree we may contact you about your inquiry. See our{" "}
            <Link href="/privacy" className="underline underline-offset-2">Privacy Policy</Link> and{" "}
            <Link href="/terms" className="underline underline-offset-2">Terms</Link>.
          </p>
          {notice && <p className="mt-3 text-[13.5px] font-medium text-red-600" role="alert">{notice}</p>}
          <button
            type="submit"
            disabled={state === "sending"}
            className="mt-4 w-full rounded-lg bg-zinc-900 px-5 py-3.5 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            {state === "sending" ? "Sending…" : spec.submit}
          </button>
        </form>
      )}
    </div>
  );
}

function FieldRow({
  field: f,
  value,
  error,
  onChange,
  files,
  onFiles,
  onRemoveFile,
}: {
  field: ContactField;
  value: string | string[] | undefined;
  error?: string;
  onChange: (v: string | string[]) => void;
  files: File[];
  onFiles: (list: FileList | null) => void;
  onRemoveFile: (i: number) => void;
}) {
  const id = `cf-${f.key}`;
  const str = typeof value === "string" ? value : "";
  const label = (
    <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium">
      {f.label}
      {f.required && <span className="ml-0.5 text-red-500" aria-hidden>*</span>}
    </label>
  );
  const describedBy = [f.hint ? `${id}-hint` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
  const common = { id, "aria-invalid": Boolean(error) || undefined, "aria-describedby": describedBy, "aria-required": f.required || undefined };
  let control: React.ReactNode;

  if (f.kind === "textarea") {
    control = <textarea {...common} rows={5} value={str} maxLength={f.max} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "resize-y")} />;
  } else if (f.kind === "select") {
    control = (
      <select {...common} value={str} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2371717a%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_14px_center] bg-no-repeat pr-10")}>
        {f.required && !str && <option value="">Choose one</option>}
        {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else if (f.kind === "chips") {
    const picked = Array.isArray(value) ? value : [];
    control = (
      <div id={id} role="group" aria-label={f.label} className="flex flex-wrap gap-2" tabIndex={-1}>
        {f.options?.map((o) => {
          const on = picked.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? picked.filter((p) => p !== o) : [...picked, o])}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-[13.5px] font-medium transition-colors",
                on
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-zinc-200 text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-300",
              )}
            >
              {on && <Check className="-ml-0.5 mr-1 inline h-3.5 w-3.5" strokeWidth={3} />}
              {o}
            </button>
          );
        })}
      </div>
    );
  } else if (f.kind === "files") {
    control = (
      <div>
        <label
          htmlFor={id}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onFiles(e.dataTransfer.files);
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 px-4 py-7 text-center transition-colors hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50"
        >
          <CloudUpload className="h-6 w-6 text-zinc-500" aria-hidden />
          <span className="mt-2 text-[14.5px] font-medium">Click or drop files to upload</span>
          <span className="mt-0.5 text-[12.5px] text-zinc-500">{FILE_HINT}</span>
        </label>
        <input
          {...common}
          type="file"
          multiple
          accept={FILE_EXTENSIONS.map((x) => `.${x}`).join(",")}
          className="sr-only"
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {files.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {files.map((file, i) => (
              <li key={`${file.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-[13px] dark:border-zinc-800">
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="text-zinc-500">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
                <button type="button" onClick={() => onRemoveFile(i)} aria-label={`Remove ${file.name}`} className="rounded p-0.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  } else {
    const typeAttr = f.kind === "text" ? "text" : f.kind;
    const auto: Record<string, string> = { first_name: "given-name", last_name: "family-name", email: "email", phone: "tel", company: "organization", website: "url" };
    control = (
      <input
        {...common}
        type={typeAttr}
        value={str}
        maxLength={f.max}
        placeholder={f.placeholder}
        autoComplete={auto[f.key]}
        inputMode={f.kind === "tel" ? "tel" : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={inputCls}
      />
    );
  }

  return (
    <div className={cn(f.wide && "sm:col-span-2")}>
      {f.kind === "chips" ? <p className="mb-2 block text-[14px] font-medium">{f.label}{f.required && <span className="ml-0.5 text-red-500">*</span>}</p> : label}
      {control}
      {f.hint && <p id={`${id}-hint`} className="mt-1.5 text-[12px] leading-snug text-zinc-500">{f.hint}</p>}
      {error && <p id={`${id}-err`} className="mt-1.5 text-[12.5px] text-red-600">{error}</p>}
    </div>
  );
}
