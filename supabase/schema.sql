-- ============================================================================
-- PPC Internal CRM & Production Dashboard - Production Schema (PostgreSQL)
-- Run this entire script inside the Supabase SQL Editor.
-- ============================================================================

-- 1. Staff & Role Management (linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Staff Member',
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'manager', 'line_writer', 'viewer')),
  assigned_line INT, -- e.g., Lines 1-14 for line writers; NULL for admins/managers
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Master Purchase Orders (prevents double-counting shared POs)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number TEXT NOT NULL UNIQUE,
  season TEXT NOT NULL,
  brand TEXT NOT NULL,
  total_order_qty INT NOT NULL CHECK (total_order_qty >= 0),
  forwarder_cutoff DATE NOT NULL,
  buyer_crd DATE NOT NULL, -- FIFO priority anchor
  po_status TEXT NOT NULL DEFAULT 'open' CHECK (po_status IN ('open', 'in_production', 'shipped', 'hold', 'cancelled')),
  deleted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Style & Shipment Tracker (child rows linked to PO)
CREATE TABLE IF NOT EXISTS public.shipment_tracker (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  style_code TEXT NOT NULL,
  style_description TEXT NOT NULL,
  destination TEXT DEFAULT 'DEFAULT',
  style_qty INT NOT NULL CHECK (style_qty >= 0),
  ship_mode TEXT CHECK (ship_mode IN ('SEA', 'AIR', 'ROAD')),
  inspection_status TEXT DEFAULT 'pending',
  extra_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  deleted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (po_id, style_code, destination)
);

-- 4. Daily Upload History (for tracking & instant batch rollback)
CREATE TABLE IF NOT EXISTS public.upload_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name TEXT NOT NULL,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  rows_processed INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('success', 'partial', 'failed', 'rolled_back')),
  error_summary JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Daily Production Updates (Safe for daily CSV/Excel UPSERTs)
CREATE TABLE IF NOT EXISTS public.daily_production_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  style_code TEXT NOT NULL,
  log_date DATE NOT NULL,
  line_number INT NOT NULL,
  target_qty INT NOT NULL DEFAULT 0 CHECK (target_qty >= 0),
  produced_qty INT NOT NULL DEFAULT 0 CHECK (produced_qty >= 0),
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  batch_id UUID REFERENCES public.upload_batches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (po_id, style_code, log_date, line_number)
);

-- 6. Immutable Audit Log (tracks every edit, delete, upload, and export)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  action TEXT NOT NULL CHECK (action IN ('CREATE', 'UPDATE', 'SOFT_DELETE', 'UPLOAD', 'ROLLBACK', 'EXPORT')),
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Performance & FIFO Indexes
CREATE INDEX IF NOT EXISTS idx_po_fifo ON public.purchase_orders (buyer_crd ASC, forwarder_cutoff ASC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_prod_logs_date_line ON public.daily_production_logs (log_date DESC, line_number);
CREATE INDEX IF NOT EXISTS idx_prod_logs_batch ON public.daily_production_logs (batch_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs (created_at DESC);

-- Auto-create profile when an invited user is created in Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'viewer')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_tracker ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_production_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = true;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Profiles: users read their own; admins read/update all
CREATE POLICY "read_own_or_admin_profiles" ON public.profiles
FOR SELECT TO authenticated
USING (id = auth.uid() OR (SELECT public.get_user_role()) = 'admin');

CREATE POLICY "admin_manage_profiles" ON public.profiles
FOR ALL TO authenticated
USING ((SELECT public.get_user_role()) = 'admin')
WITH CHECK ((SELECT public.get_user_role()) = 'admin');

-- Purchase Orders: all active staff can read; admin/manager can write
CREATE POLICY "read_purchase_orders" ON public.purchase_orders
FOR SELECT TO authenticated
USING ((SELECT public.get_user_role()) IS NOT NULL AND deleted_at IS NULL);

CREATE POLICY "write_purchase_orders" ON public.purchase_orders
FOR ALL TO authenticated
USING ((SELECT public.get_user_role()) IN ('admin', 'manager'))
WITH CHECK ((SELECT public.get_user_role()) IN ('admin', 'manager'));

-- Shipment Tracker: all active staff can read; admin/manager can write
CREATE POLICY "read_shipment_tracker" ON public.shipment_tracker
FOR SELECT TO authenticated
USING ((SELECT public.get_user_role()) IS NOT NULL AND deleted_at IS NULL);

CREATE POLICY "write_shipment_tracker" ON public.shipment_tracker
FOR ALL TO authenticated
USING ((SELECT public.get_user_role()) IN ('admin', 'manager'))
WITH CHECK ((SELECT public.get_user_role()) IN ('admin', 'manager'));

-- Daily Production Logs: admin/manager/viewer see all; line_writer sees only their assigned line
CREATE POLICY "read_production_logs" ON public.daily_production_logs
FOR SELECT TO authenticated
USING (
  (SELECT public.get_user_role()) IN ('admin', 'manager', 'viewer')
  OR line_number = (SELECT assigned_line FROM public.profiles WHERE id = auth.uid())
);

CREATE POLICY "write_production_logs" ON public.daily_production_logs
FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.get_user_role()) IN ('admin', 'manager')
  OR (
    (SELECT public.get_user_role()) = 'line_writer'
    AND line_number = (SELECT assigned_line FROM public.profiles WHERE id = auth.uid())
  )
);

CREATE POLICY "update_production_logs" ON public.daily_production_logs
FOR UPDATE TO authenticated
USING (
  (SELECT public.get_user_role()) IN ('admin', 'manager')
  OR (
    (SELECT public.get_user_role()) = 'line_writer'
    AND line_number = (SELECT assigned_line FROM public.profiles WHERE id = auth.uid())
  )
);

CREATE POLICY "admin_delete_production_logs" ON public.daily_production_logs
FOR DELETE TO authenticated
USING ((SELECT public.get_user_role()) = 'admin');

-- Upload Batches: admin/manager can read & write
CREATE POLICY "manage_upload_batches" ON public.upload_batches
FOR ALL TO authenticated
USING ((SELECT public.get_user_role()) IN ('admin', 'manager'))
WITH CHECK ((SELECT public.get_user_role()) IN ('admin', 'manager'));

-- Audit Logs: append-only (INSERT allowed for authenticated user; SELECT only for admin)
CREATE POLICY "insert_audit_logs" ON public.audit_logs
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "admin_read_audit_logs" ON public.audit_logs
FOR SELECT TO authenticated
USING ((SELECT public.get_user_role()) = 'admin');
