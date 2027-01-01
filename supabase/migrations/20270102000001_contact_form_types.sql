-- Contact page forms: New clients, Existing clients, Affiliates, Designers.
--
-- contact_submissions gains:
--   form_type    which form sent it ('general' for rows from the old single form)
--   details      the form's other answers (project types, order number, partner
--                type, portfolio link...), keyed as in lib/contact/forms.ts
--   attachments  uploaded files: [{ path, name, size, type }] in the private
--                contact-uploads bucket. Staff open them through signed links
--                from /api/admin/contact-submissions/files.
--
-- The public API (app/api/contact) writes with the service role after
-- validating; nothing changes for browsers. Affiliate rows appear in
-- Admin -> Affiliates.
-- Only adds things. Safe to re-run.

alter table public.contact_submissions add column if not exists form_type text not null default 'general';
alter table public.contact_submissions add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.contact_submissions add column if not exists attachments jsonb not null default '[]'::jsonb;

alter table public.contact_submissions drop constraint if exists contact_submissions_form_type_check;
alter table public.contact_submissions add constraint contact_submissions_form_type_check
  check (form_type in ('general', 'new_client', 'existing_client', 'affiliate', 'designer'));

alter table public.contact_submissions drop constraint if exists contact_submissions_details_check;
alter table public.contact_submissions add constraint contact_submissions_details_check
  check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 16384);

alter table public.contact_submissions drop constraint if exists contact_submissions_attachments_check;
alter table public.contact_submissions add constraint contact_submissions_attachments_check
  check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 3);

create index if not exists contact_submissions_form_type_created_idx
  on public.contact_submissions (form_type, created_at desc);

-- Private bucket for files sent with the contact forms. No storage policies:
-- only the service role (the API) reads and writes it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('contact-uploads', 'contact-uploads', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
