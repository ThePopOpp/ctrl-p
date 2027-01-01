-- Automatic replies to the contact page's forms (/contact).
--
-- contact_reply_templates: the wording staff edit in Admin -> Settings ->
-- Contact replies. One row per key: the four forms' confirmation emails
-- (new_client, existing_client, affiliate, designer) and the one text
-- message (sms). A key with no row uses the defaults in
-- lib/contact/autoreply.ts, so the table starts empty.
--   read:  any admin console role (can_access_admin_console())
--   write: owners and admins, through app/api/admin/contact-replies (service
--          role). Every change is written to activity_logs by the app.
--
-- contact_submissions.replies: what went out for each submission (the email's
-- subject and HTML, the text's body, sent / failed / skipped and why), so
-- staff can open the exact email a person received.
--
-- Only adds things. Safe to re-run.

create table if not exists public.contact_reply_templates (
  key text primary key check (key in ('new_client', 'existing_client', 'affiliate', 'designer', 'sms')),
  enabled boolean not null default true,
  subject text not null default '' check (char_length(subject) <= 150),
  heading text not null default '' check (char_length(heading) <= 150),
  body text not null check (char_length(body) between 1 and 3000),
  cta_label text not null default '' check (char_length(cta_label) <= 40),
  cta_url text not null default '' check (char_length(cta_url) <= 300),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Texts stay short: at most two or three segments.
  constraint contact_reply_templates_sms_length check (key <> 'sms' or char_length(body) <= 320)
);
create index if not exists contact_reply_templates_updated_by_idx on public.contact_reply_templates (updated_by);

comment on table public.contact_reply_templates is
  'Admin -> Settings -> Contact replies: confirmation email per contact form plus the confirmation text. Missing keys use lib/contact/autoreply.ts defaults. Written only by the app with the service role.';

drop trigger if exists contact_reply_templates_updated_at on public.contact_reply_templates;
create trigger contact_reply_templates_updated_at
  before update on public.contact_reply_templates
  for each row execute function update_updated_at();

alter table public.contact_reply_templates enable row level security;
revoke all on public.contact_reply_templates from anon, authenticated;
grant select on public.contact_reply_templates to authenticated;

drop policy if exists "contact_reply_templates_staff_read" on public.contact_reply_templates;
create policy "contact_reply_templates_staff_read" on public.contact_reply_templates
  for select to authenticated using ((select public.can_access_admin_console()));
-- No insert / update / delete policies: writes go through the API (service role).

alter table public.contact_submissions
  add column if not exists replies jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contact_submissions_replies_check') then
    alter table public.contact_submissions
      add constraint contact_submissions_replies_check
      check (jsonb_typeof(replies) = 'object' and pg_column_size(replies) <= 65536);
  end if;
end $$;

comment on column public.contact_submissions.replies is
  'Automatic replies sent for this submission: {email: {status, at, subject, html, ...}, sms: {status, at, to, body, ...}}.';
