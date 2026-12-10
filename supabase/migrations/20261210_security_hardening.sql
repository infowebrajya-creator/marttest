-- ============================================================================
-- WebRajya / Saukhya Mart: Security Hardening Migration (Phase 1 & 2)
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Safe public storefront config RPC (NEVER exposes billing_settings / API keys)
CREATE OR REPLACE FUNCTION public.get_public_storefront_config()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec record;
BEGIN
  SELECT store_name, address, phone, upi_id, delivery_settings
  INTO rec
  FROM public.store_settings
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'store_name', 'Saukhya Mart',
      'address', '',
      'phone', '',
      'upi_id', '',
      'delivery_settings', '{}'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'store_name', COALESCE(rec.store_name, 'Saukhya Mart'),
    'address', COALESCE(rec.address, ''),
    'phone', COALESCE(rec.phone, ''),
    'upi_id', COALESCE(rec.upi_id, ''),
    'delivery_settings', COALESCE(rec.delivery_settings, '{}'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_storefront_config() TO anon, authenticated;

-- 2. Server-verified online order creation RPC (prevents client-side price/total tampering)
CREATE OR REPLACE FUNCTION public.create_verified_online_order(
  p_phone text,
  p_customer_name text,
  p_address jsonb,
  p_payment_mode text,
  p_payment_ref text DEFAULT NULL,
  p_tip_amount numeric DEFAULT 0,
  p_notes text DEFAULT NULL,
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_phone text;
  v_order_id text;
  v_order_number text;
  v_now timestamptz := now();
  v_ds jsonb;
  v_is_online boolean := true;
  v_eta integer := 20;
  v_free_thresh numeric := 299;
  v_deliv_fee_cfg numeric := 25;
  v_handl_fee_cfg numeric := 5;
  v_items_total numeric := 0;
  v_mrp_total numeric := 0;
  v_savings numeric := 0;
  v_deliv_fee numeric := 0;
  v_handl_fee numeric := 0;
  v_tip numeric := GREATEST(0, COALESCE(p_tip_amount, 0));
  v_grand_total numeric := 0;
  v_item jsonb;
  v_prod record;
  v_qty integer;
  v_line_total numeric;
  v_order_items jsonb := '[]'::jsonb;
  v_item_id text;
  v_idx integer := 0;
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(v_clean_phone) < 10 THEN
    RAISE EXCEPTION 'Valid 10-digit mobile number is required.';
  END IF;
  v_clean_phone := right(v_clean_phone, 10);

  IF p_payment_mode NOT IN ('cod', 'upi') THEN
    RAISE EXCEPTION 'Unsupported payment mode.';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty.';
  END IF;

  SELECT delivery_settings INTO v_ds FROM public.store_settings LIMIT 1;
  IF v_ds IS NOT NULL THEN
    v_is_online := COALESCE((v_ds->>'isStoreOnline')::boolean, true);
    v_eta := COALESCE((v_ds->>'etaMinutes')::integer, 20);
    v_free_thresh := COALESCE((v_ds->>'freeDeliveryThreshold')::numeric, 299);
    v_deliv_fee_cfg := COALESCE((v_ds->>'deliveryFee')::numeric, 25);
    v_handl_fee_cfg := COALESCE((v_ds->>'handlingFee')::numeric, 5);
  END IF;

  IF NOT v_is_online THEN
    RAISE EXCEPTION 'Store is currently paused and not accepting online orders.';
  END IF;

  v_order_id := 'ord_' || floor(extract(epoch from v_now) * 1000)::bigint::text || '_' || substr(md5(random()::text), 1, 5);
  v_order_number := 'ORD-' || to_char(v_now AT TIME ZONE 'Asia/Kolkata', 'YYMMDD') || '-' || (1000 + floor(random() * 9000))::integer::text;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_idx := v_idx + 1;
    v_qty := COALESCE((v_item->>'qty')::integer, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Invalid item quantity.';
    END IF;

    SELECT id, name, sku, unit, pack_info, image_url, mrp, sale_rate, stock_qty, max_online_qty, is_active, is_online_visible
    INTO v_prod
    FROM public.products
    WHERE id = (v_item->>'productId');

    IF NOT FOUND OR v_prod.is_active IS FALSE OR COALESCE(v_prod.is_online_visible, true) IS FALSE THEN
      RAISE EXCEPTION 'One or more products are unavailable.';
    END IF;

    IF v_qty > COALESCE(v_prod.stock_qty, 0) THEN
      RAISE EXCEPTION 'Insufficient stock for %.', v_prod.name;
    END IF;

    IF v_prod.max_online_qty IS NOT NULL AND v_qty > v_prod.max_online_qty THEN
      RAISE EXCEPTION 'Maximum online quantity exceeded for %.', v_prod.name;
    END IF;

    v_line_total := COALESCE(v_prod.sale_rate, 0) * v_qty;
    v_items_total := v_items_total + v_line_total;
    v_mrp_total := v_mrp_total + GREATEST(COALESCE(v_prod.mrp, 0), COALESCE(v_prod.sale_rate, 0)) * v_qty;

    v_item_id := 'oi_' || floor(extract(epoch from v_now) * 1000)::bigint::text || '_' || v_idx::text;
    v_order_items := v_order_items || jsonb_build_object(
      'id', v_item_id,
      'orderId', v_order_id,
      'productId', v_prod.id,
      'productName', v_prod.name,
      'sku', v_prod.sku,
      'unit', COALESCE(v_prod.unit, 'Pcs'),
      'packInfo', COALESCE(v_prod.pack_info, '1*1'),
      'imageUrl', v_prod.image_url,
      'qty', v_qty,
      'mrp', COALESCE(v_prod.mrp, 0),
      'unitRate', COALESCE(v_prod.sale_rate, 0),
      'totalAmount', v_line_total
    );
  END LOOP;

  v_savings := GREATEST(0, round(v_mrp_total - v_items_total));
  v_deliv_fee := CASE WHEN v_items_total >= v_free_thresh THEN 0 ELSE v_deliv_fee_cfg END;
  v_handl_fee := v_handl_fee_cfg;
  v_grand_total := v_items_total + v_deliv_fee + v_handl_fee + v_tip;

  INSERT INTO public.online_orders (
    id, order_number, phone, customer_name, address_snapshot,
    items_total, savings_total, delivery_fee, handling_fee, tip_amount, grand_total,
    payment_mode, payment_status, payment_ref, order_status, eta_minutes, notes, created_at, updated_at
  ) VALUES (
    v_order_id, v_order_number, v_clean_phone, COALESCE(NULLIF(trim(p_customer_name), ''), 'Customer'), p_address,
    v_items_total, v_savings, v_deliv_fee, v_handl_fee, v_tip, v_grand_total,
    p_payment_mode, CASE WHEN p_payment_mode = 'upi' AND NULLIF(trim(COALESCE(p_payment_ref, '')), '') IS NOT NULL THEN 'paid' ELSE 'pending' END,
    NULLIF(trim(COALESCE(p_payment_ref, '')), ''), 'placed', v_eta, NULLIF(trim(COALESCE(p_notes, '')), ''), v_now, v_now
  );

  INSERT INTO public.online_order_items (
    id, order_id, product_id, product_name, sku, unit, pack_info, image_url, qty, mrp, unit_rate, total_amount
  )
  SELECT
    (x->>'id'), (x->>'orderId'), (x->>'productId'), (x->>'productName'), (x->>'sku'),
    (x->>'unit'), (x->>'packInfo'), NULLIF((x->>'imageUrl'), ''),
    (x->>'qty')::integer, (x->>'mrp')::numeric, (x->>'unitRate')::numeric, (x->>'totalAmount')::numeric
  FROM jsonb_array_elements(v_order_items) AS x;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'orderNumber', v_order_number,
    'phone', v_clean_phone,
    'customerName', COALESCE(NULLIF(trim(p_customer_name), ''), 'Customer'),
    'addressSnapshot', p_address,
    'itemsTotal', v_items_total,
    'savingsTotal', v_savings,
    'deliveryFee', v_deliv_fee,
    'handlingFee', v_handl_fee,
    'tipAmount', v_tip,
    'grandTotal', v_grand_total,
    'paymentMode', p_payment_mode,
    'paymentStatus', CASE WHEN p_payment_mode = 'upi' AND NULLIF(trim(COALESCE(p_payment_ref, '')), '') IS NOT NULL THEN 'paid' ELSE 'pending' END,
    'paymentRef', NULLIF(trim(COALESCE(p_payment_ref, '')), ''),
    'orderStatus', 'placed',
    'etaMinutes', v_eta,
    'notes', NULLIF(trim(COALESCE(p_notes, '')), ''),
    'items', v_order_items,
    'createdAt', v_now,
    'updatedAt', v_now
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_verified_online_order(text, text, jsonb, text, text, numeric, text, jsonb) TO anon, authenticated;

-- 3. Make audit_logs append-only (prevent tampering/deletion of stock & billing audit trails)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be modified or deleted.';
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
    CREATE TRIGGER trg_audit_logs_immutable
      BEFORE UPDATE OR DELETE ON public.audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.prevent_audit_log_mutation();
  END IF;
END $$;
