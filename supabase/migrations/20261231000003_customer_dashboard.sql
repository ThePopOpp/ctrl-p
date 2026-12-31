-- ============================================================
-- Customer dashboard: notification preferences + account deletion requests
--
-- Used by app/api/dashboard/customer/preferences and
-- app/api/dashboard/customer/account/delete-request. Both routes degrade
-- gracefully until this is applied (preferences stay on the device; deletion
-- requests are still recorded as a message + admin notification).
--
-- The address book uses the existing public.addresses table (initial schema,
-- RLS "addresses_all_own"), so nothing is needed for it here.
-- ============================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;

COMMENT ON COLUMN public.users.notification_preferences IS
  'Customer notification choices from the dashboard settings page: { email_orders, email_proofs, email_invoices, email_shipping, email_marketing, sms_orders, sms_proofs, sms_urgent, updated_at }. Empty = defaults.';
COMMENT ON COLUMN public.users.deletion_requested_at IS
  'When the customer asked (from the dashboard) for their account to be deleted. Staff complete the deletion; nothing is deleted automatically.';

CREATE INDEX IF NOT EXISTS users_deletion_requested_idx
  ON public.users (deletion_requested_at)
  WHERE deletion_requested_at IS NOT NULL;
