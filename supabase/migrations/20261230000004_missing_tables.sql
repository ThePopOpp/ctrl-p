-- ============================================================
-- Backfill tables that earlier migrations define but that never reached the
-- live database (found 2026-12-29 by checking every migration-defined table):
--   * admin_notifications            (20260608000002_admin_notifications)
--   * production_schedule_events     (20260528000002_production_schedule_relationships)
--   * ws_orders, ws_order_items      (20260717000001_wall_studio)
--   * pipeline_opportunity_documents, the extended event types and the
--     pipeline-voice-notes bucket    (20260914000001_pipeline_quick_actions)
-- and one table the code uses that no migration ever created:
--   * booking_notification_templates (app/api/admin/booking-templates)
--
-- Only adds things. Safe to re-run.
-- ============================================================

-- ─── Admin notification feed ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_notifications (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  type            text        NOT NULL DEFAULT 'general',
  title           text        NOT NULL,
  body            text,
  order_id        uuid        REFERENCES orders(id) ON DELETE SET NULL,
  design_draft_id uuid        REFERENCES design_drafts(id) ON DELETE SET NULL,
  user_id         uuid        REFERENCES users(id) ON DELETE SET NULL,
  meta            jsonb       NOT NULL DEFAULT '{}',
  read_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_notifications_created_at_idx ON admin_notifications (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_notifications_unread_idx ON admin_notifications (created_at DESC) WHERE read_at IS NULL;

ALTER TABLE admin_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_read_admin_notifications" ON admin_notifications;
CREATE POLICY "staff_read_admin_notifications" ON admin_notifications
  FOR SELECT USING (is_staff_or_admin());

DROP POLICY IF EXISTS "staff_update_admin_notifications" ON admin_notifications;
CREATE POLICY "staff_update_admin_notifications" ON admin_notifications
  FOR UPDATE USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

-- ─── Production schedule activity log ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS production_schedule_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_item_id uuid NOT NULL REFERENCES production_schedule_items(id) ON DELETE CASCADE,
  schedule_group_id uuid,
  project_name text,
  event_type text NOT NULL,
  event_title text NOT NULL,
  event_description text,
  previous_value jsonb NOT NULL DEFAULT '{}',
  new_value jsonb NOT NULL DEFAULT '{}',
  metadata jsonb NOT NULL DEFAULT '{}',
  visibility text NOT NULL DEFAULT 'internal' CHECK (visibility IN ('internal', 'customer', 'vendor', 'public')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS production_schedule_events_item_idx ON production_schedule_events(schedule_item_id);
CREATE INDEX IF NOT EXISTS production_schedule_events_group_idx ON production_schedule_events(schedule_group_id);
CREATE INDEX IF NOT EXISTS production_schedule_events_type_idx ON production_schedule_events(event_type, created_at);

ALTER TABLE production_schedule_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_production_schedule_events" ON production_schedule_events;
CREATE POLICY "staff_manage_production_schedule_events"
  ON production_schedule_events FOR ALL
  USING (is_staff_or_admin())
  WITH CHECK (is_staff_or_admin());

DROP POLICY IF EXISTS "customers_view_visible_production_schedule_events" ON production_schedule_events;
CREATE POLICY "customers_view_visible_production_schedule_events"
  ON production_schedule_events FOR SELECT
  USING (
    visibility IN ('customer', 'public')
    AND EXISTS (
      SELECT 1 FROM production_schedule_items
      WHERE production_schedule_items.id = production_schedule_events.schedule_item_id
        AND production_schedule_items.customer_visible = true
        AND production_schedule_items.customer_id = auth.uid()
    )
  );

-- ─── Wall Studio orders ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ws_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users,
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'paid', 'cancelled', 'refunded')),
  contact jsonb NOT NULL,
  materials_total numeric(10,2) NOT NULL,
  install_included boolean NOT NULL DEFAULT true,
  install_factors jsonb,
  install_lines jsonb,
  install_total numeric(10,2) NOT NULL DEFAULT 0,
  grand_total numeric(10,2) NOT NULL,
  payment_ref text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ws_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES ws_orders ON DELETE CASCADE,
  product_id uuid REFERENCES ws_products,
  wall_w_ft numeric(6,1) NOT NULL,
  wall_h_ft numeric(6,1) NOT NULL,
  billed_sqft numeric(8,1) NOT NULL,
  unit_price numeric(8,2) NOT NULL,
  line_total numeric(10,2) NOT NULL,
  visualization_id uuid REFERENCES ws_visualizations,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ws_order_items_order_id_idx ON ws_order_items(order_id);
CREATE INDEX IF NOT EXISTS ws_orders_user_id_idx ON ws_orders(user_id);

ALTER TABLE ws_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE ws_order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ws_orders owner read" ON ws_orders;
CREATE POLICY "ws_orders owner read" ON ws_orders
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS "ws_order_items owner read" ON ws_order_items;
CREATE POLICY "ws_order_items owner read" ON ws_order_items
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM ws_orders o WHERE o.id = ws_order_items.order_id AND o.user_id = auth.uid()
  ));

-- ─── Sales pipeline: extra event types, documents, voice notes ──────────────
ALTER TABLE pipeline_opportunity_events
  DROP CONSTRAINT IF EXISTS pipeline_opportunity_events_event_type_check;

ALTER TABLE pipeline_opportunity_events
  ADD CONSTRAINT pipeline_opportunity_events_event_type_check CHECK (event_type IN (
    'created', 'stage_changed', 'owner_changed', 'fields_updated', 'quote_linked', 'quote_revised',
    'quote_updated', 'converted', 'task_created', 'task_completed', 'file_linked', 'manual_log',
    'communication', 'record_linked', 'document_updated'
  ));

CREATE INDEX IF NOT EXISTS idx_pipeline_events_kind
  ON pipeline_opportunity_events(opportunity_id, event_type, log_kind);

CREATE TABLE IF NOT EXISTS pipeline_opportunity_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES pipeline_opportunities(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('plan', 'contract', 'sow')),
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'signed', 'declined', 'archived')),
  amount numeric(12,2) CHECK (amount IS NULL OR amount >= 0),
  effective_date date,
  due_date date,
  body text,
  file_url text CHECK (file_url IS NULL OR file_url ~* '^https?://'),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pipeline_documents_opp ON pipeline_opportunity_documents(opportunity_id, kind);

DROP TRIGGER IF EXISTS pipeline_opportunity_documents_updated_at ON pipeline_opportunity_documents;
CREATE TRIGGER pipeline_opportunity_documents_updated_at
  BEFORE UPDATE ON pipeline_opportunity_documents FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE pipeline_opportunity_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pipeline_documents_select" ON pipeline_opportunity_documents;
CREATE POLICY "pipeline_documents_select" ON pipeline_opportunity_documents FOR SELECT
  USING (can_view_pipeline_opportunity(opportunity_id));
DROP POLICY IF EXISTS "pipeline_documents_write" ON pipeline_opportunity_documents;
CREATE POLICY "pipeline_documents_write" ON pipeline_opportunity_documents FOR ALL
  USING (can_edit_pipeline_opportunity(opportunity_id))
  WITH CHECK (can_edit_pipeline_opportunity(opportunity_id));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pipeline-voice-notes',
  'pipeline-voice-notes',
  false,
  10485760,
  ARRAY['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/x-m4a']
)
ON CONFLICT (id) DO NOTHING;

-- ─── Booking notification templates ─────────────────────────────────────────
-- Email/SMS wording for appointment confirmations and reminders, edited in
-- Admin > Bookings. Read and written only through the admin API.
CREATE TABLE IF NOT EXISTS booking_notification_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  notification_type text NOT NULL,
  subject text,
  body text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (channel <> 'email' OR subject IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS booking_notification_templates_type_idx
  ON booking_notification_templates(notification_type, channel) WHERE is_active;

DROP TRIGGER IF EXISTS booking_notification_templates_updated_at ON booking_notification_templates;
CREATE TRIGGER booking_notification_templates_updated_at
  BEFORE UPDATE ON booking_notification_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE booking_notification_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_booking_notification_templates" ON booking_notification_templates;
CREATE POLICY "staff_manage_booking_notification_templates" ON booking_notification_templates
  FOR ALL USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());
