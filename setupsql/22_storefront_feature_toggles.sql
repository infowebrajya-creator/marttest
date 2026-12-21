-- ============================================================================
-- 22. ONLINE STORE FEATURE TOGGLES (SETTINGS -> ONLINE STORE)
-- ============================================================================
-- Adds ON/OFF switches for storefront sections, geofence, COD, popups,
-- and Packer/Partner fulfillment workflow.
-- ============================================================================

ALTER TABLE public.storefront_config
  ADD COLUMN IF NOT EXISTS geofence_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_hero_banner BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_promo_cards BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_categories_grid BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enable_order_again BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_out_of_stock_online BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enable_incoming_order_popup BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enable_packer_partner_flow BOOLEAN NOT NULL DEFAULT true;
