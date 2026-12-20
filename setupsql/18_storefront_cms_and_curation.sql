-- ==============================================================================
-- 18. BLINKIT-STYLE STOREFRONT CMS & PRODUCT CURATION MIGRATION
-- Target Project: WebRajya POS + Online Store
-- Execution: Paste and run in Supabase SQL Editor
-- ==============================================================================

-- 1. Product curation & online-only overrides
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS online_price NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS online_badge TEXT,
  ADD COLUMN IF NOT EXISTS is_featured_online BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS online_sort_order INTEGER NOT NULL DEFAULT 0;

-- Ensure new products default to hidden until curated in POS -> Online Store
ALTER TABLE public.products
  ALTER COLUMN show_online SET DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_products_online_featured
  ON public.products (is_featured_online, online_sort_order)
  WHERE is_active = TRUE AND show_online = TRUE;

-- 2. Category storefront thumbnails & ordering
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS show_online BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS online_sort_order INTEGER NOT NULL DEFAULT 0;

-- 3. Storefront CMS Configuration (controlled entirely from POS -> Online Store)
CREATE TABLE IF NOT EXISTS public.storefront_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  store_name TEXT NOT NULL DEFAULT 'WebRajya Mart',
  logo_url TEXT,
  delivery_eta_text TEXT NOT NULL DEFAULT 'Delivery in 15 minutes',
  is_store_open BOOLEAN NOT NULL DEFAULT TRUE,
  closed_message TEXT NOT NULL DEFAULT 'Store is currently closed for online orders.',
  default_city TEXT NOT NULL DEFAULT 'Nagpur',
  serviceable_pincodes TEXT[] NOT NULL DEFAULT '{}',
  delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  free_delivery_above NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  handling_charge NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  min_order_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  cod_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  cancellation_policy TEXT NOT NULL DEFAULT 'Orders cannot be cancelled once packed for delivery. Cash on Delivery is collected at your doorstep.',
  hero_banner JSONB NOT NULL DEFAULT '{
    "title": "Stock up on daily essentials",
    "subtitle": "Fresh groceries, snacks, beverages & daily needs delivered to your doorstep with Cash on Delivery.",
    "ctaText": "Shop Now",
    "bgColor": "#0C831F",
    "imageUrl": "",
    "targetCategory": "All"
  }'::JSONB,
  promo_cards JSONB NOT NULL DEFAULT '[
    {
      "id": "promo_1",
      "title": "Daily Groceries & Staples",
      "subtitle": "Atta, rice, dal, oil & everyday kitchen essentials",
      "ctaText": "Order Now",
      "bgColor": "#0891B2",
      "targetCategory": "All"
    },
    {
      "id": "promo_2",
      "title": "Snacks & Cold Drinks",
      "subtitle": "Chips, biscuits, juices & party munchies",
      "ctaText": "Order Now",
      "bgColor": "#EAB308",
      "targetCategory": "All"
    },
    {
      "id": "promo_3",
      "title": "Personal & Home Care",
      "subtitle": "Soaps, shampoos, cleaners & hygiene essentials",
      "ctaText": "Order Now",
      "bgColor": "#94A3B8",
      "targetCategory": "All"
    }
  ]'::JSONB,
  useful_links JSONB NOT NULL DEFAULT '["About", "Privacy", "Terms", "FAQs", "Contact"]'::JSONB,
  copyright_text TEXT NOT NULL DEFAULT '© WebRajya Mart. Cash on Delivery Store.',
  support_phone TEXT,
  support_email TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_storefront_config_updated_at ON public.storefront_config;
CREATE TRIGGER trg_storefront_config_updated_at
BEFORE UPDATE ON public.storefront_config
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- Seed default row
INSERT INTO public.storefront_config (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- 4. RLS & Grants
ALTER TABLE public.storefront_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "POS access for storefront_config" ON public.storefront_config;
CREATE POLICY "POS access for storefront_config" ON public.storefront_config
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.storefront_config TO anon, authenticated;

-- 5. Enable Realtime for storefront_config & products
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.storefront_config;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
