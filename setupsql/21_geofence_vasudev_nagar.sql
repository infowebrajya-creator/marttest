-- ============================================================================
-- 21. GEOFENCE: VASUDEV NAGAR, NAGPUR (5 KM RADIUS)
-- ============================================================================
-- Adds store coordinates & max delivery radius to storefront_config, plus
-- optional GPS coordinates on customer_addresses.
-- ============================================================================

ALTER TABLE public.storefront_config
  ADD COLUMN IF NOT EXISTS store_lat DOUBLE PRECISION NOT NULL DEFAULT 21.1161,
  ADD COLUMN IF NOT EXISTS store_lng DOUBLE PRECISION NOT NULL DEFAULT 79.0265,
  ADD COLUMN IF NOT EXISTS service_radius_km DOUBLE PRECISION NOT NULL DEFAULT 5;

ALTER TABLE public.customer_addresses
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;

-- Set default store center to Vasudev Nagar, Nagpur with 5 km radius & nearby pincodes
UPDATE public.storefront_config
SET
  default_city = 'Vasudev Nagar, Nagpur',
  store_lat = 21.1161,
  store_lng = 79.0265,
  service_radius_km = 5,
  serviceable_pincodes = ARRAY['440022', '440036', '440016', '440010', '440020', '440025']::text[]
WHERE id = 'default';
