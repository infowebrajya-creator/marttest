-- ============================================================================
-- WebRajya / Saukhya Mart: Blinkit-Style Online Storefront Phase 1 Migration
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Extend products table with storefront fields
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS gallery_urls jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS sub_category text,
  ADD COLUMN IF NOT EXISTS is_online_visible boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS max_online_qty integer;

CREATE INDEX IF NOT EXISTS idx_products_online_visible
  ON public.products (is_online_visible, is_active, category);

-- 2. Extend store_settings with online storefront & delivery configuration
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS delivery_settings jsonb DEFAULT '{
    "isStoreOnline": true,
    "etaMinutes": 20,
    "minOrderAmount": 99,
    "freeDeliveryThreshold": 299,
    "deliveryFee": 25,
    "handlingFee": 5,
    "serviceablePincodes": [],
    "openTime": "08:00",
    "closeTime": "22:30",
    "heroBannerTitle": "Stock up on daily essentials",
    "heroBannerSubtitle": "Fresh groceries, snacks & household items delivered fast from our store"
  }'::jsonb;

-- 3. Customer Saved Addresses table
CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id text PRIMARY KEY,
  customer_id text,
  phone text NOT NULL,
  label text NOT NULL DEFAULT 'Home',
  recipient_name text,
  full_address text NOT NULL,
  landmark text,
  pincode text,
  lat double precision,
  lng double precision,
  is_default boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_addresses_phone
  ON public.customer_addresses (phone);

-- 4. Online Orders table
CREATE TABLE IF NOT EXISTS public.online_orders (
  id text PRIMARY KEY,
  order_number text UNIQUE NOT NULL,
  customer_id text,
  phone text NOT NULL,
  customer_name text NOT NULL,
  address_snapshot jsonb NOT NULL,
  items_total numeric(12,2) NOT NULL DEFAULT 0,
  savings_total numeric(12,2) NOT NULL DEFAULT 0,
  delivery_fee numeric(12,2) NOT NULL DEFAULT 0,
  handling_fee numeric(12,2) NOT NULL DEFAULT 0,
  tip_amount numeric(12,2) NOT NULL DEFAULT 0,
  grand_total numeric(12,2) NOT NULL DEFAULT 0,
  payment_mode text NOT NULL DEFAULT 'cod',
  payment_status text NOT NULL DEFAULT 'pending',
  payment_ref text,
  order_status text NOT NULL DEFAULT 'placed',
  eta_minutes integer NOT NULL DEFAULT 20,
  assigned_rider text,
  invoice_id text,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_orders_status_created
  ON public.online_orders (order_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_online_orders_phone_created
  ON public.online_orders (phone, created_at DESC);

-- 5. Online Order Items table
CREATE TABLE IF NOT EXISTS public.online_order_items (
  id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES public.online_orders(id) ON DELETE CASCADE,
  product_id text NOT NULL,
  product_name text NOT NULL,
  sku text,
  unit text DEFAULT 'Pcs',
  pack_info text DEFAULT '1*1',
  image_url text,
  qty integer NOT NULL DEFAULT 1,
  mrp numeric(12,2) NOT NULL DEFAULT 0,
  unit_rate numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_online_order_items_order_id
  ON public.online_order_items (order_id);

-- 6. Public Storage Bucket for Product & Banner Images
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read product-images'
  ) THEN
    CREATE POLICY "Public read product-images"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'product-images');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow upload product-images'
  ) THEN
    CREATE POLICY "Allow upload product-images"
      ON storage.objects FOR INSERT
      WITH CHECK (bucket_id = 'product-images');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow update product-images'
  ) THEN
    CREATE POLICY "Allow update product-images"
      ON storage.objects FOR UPDATE
      USING (bucket_id = 'product-images');
  END IF;
END $$;

-- 7. Row-Level Security (RLS) for storefront tables
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_order_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'customer_addresses' AND policyname = 'Allow storefront addresses access') THEN
    CREATE POLICY "Allow storefront addresses access" ON public.customer_addresses FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'online_orders' AND policyname = 'Allow storefront orders access') THEN
    CREATE POLICY "Allow storefront orders access" ON public.online_orders FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'online_order_items' AND policyname = 'Allow storefront order items access') THEN
    CREATE POLICY "Allow storefront order items access" ON public.online_order_items FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 8. Enable Supabase Realtime for live POS order alerts
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'online_orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.online_orders;
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Ignore if publication does not exist in local/custom setups
  NULL;
END $$;

