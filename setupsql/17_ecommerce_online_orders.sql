-- ==============================================================================
-- 17. E-COMMERCE COD STOREFRONT & POS ONLINE ORDERS MIGRATION
-- Target Project: WebRajya POS + Online Store
-- Execution: Paste and run in Supabase SQL Editor
-- ==============================================================================

-- 1. Extend products for online storefront display
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS show_online BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_products_show_online
  ON public.products (show_online)
  WHERE is_active = TRUE AND show_online = TRUE;

-- 2. Link customers to Supabase Auth users for storefront login
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS auth_user_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_auth_user_id
  ON public.customers (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

-- 3. Customer saved delivery addresses
CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id TEXT PRIMARY KEY DEFAULT ('addr_' || gen_random_uuid()),
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  auth_user_id UUID,
  label TEXT NOT NULL DEFAULT 'Home',
  recipient_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  landmark TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT '',
  pincode TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer_id
  ON public.customer_addresses (customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_addresses_auth_user_id
  ON public.customer_addresses (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_customer_addresses_updated_at ON public.customer_addresses;
CREATE TRIGGER trg_customer_addresses_updated_at
BEFORE UPDATE ON public.customer_addresses
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- 4. Online COD Orders header
CREATE TABLE IF NOT EXISTS public.online_orders (
  id TEXT PRIMARY KEY DEFAULT ('ord_' || gen_random_uuid()),
  order_number TEXT UNIQUE NOT NULL,
  customer_id TEXT REFERENCES public.customers(id) ON DELETE SET NULL,
  auth_user_id UUID,
  customer_name TEXT NOT NULL,
  customer_mobile TEXT NOT NULL,
  delivery_address JSONB NOT NULL,
  payment_mode TEXT NOT NULL DEFAULT 'cod' CHECK (payment_mode = 'cod'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'packing', 'out_for_delivery', 'delivered', 'declined', 'cancelled')
  ),
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  discount_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  tax_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  net_payable NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  customer_notes TEXT,
  decline_reason TEXT,
  handled_by TEXT,
  handled_by_name TEXT,
  invoice_id TEXT,
  accepted_at TIMESTAMPTZ,
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_online_orders_status_created
  ON public.online_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_online_orders_customer_id
  ON public.online_orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_online_orders_auth_user_id
  ON public.online_orders (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_online_orders_updated_at ON public.online_orders;
CREATE TRIGGER trg_online_orders_updated_at
BEFORE UPDATE ON public.online_orders
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_column();

-- 5. Online COD Order line items
CREATE TABLE IF NOT EXISTS public.online_order_items (
  id TEXT PRIMARY KEY DEFAULT ('oi_' || gen_random_uuid()),
  order_id TEXT NOT NULL REFERENCES public.online_orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'Pcs',
  mrp NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  unit_rate NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  tax_type TEXT NOT NULL DEFAULT 'inclusive',
  qty NUMERIC(12,3) NOT NULL CHECK (qty > 0),
  line_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_online_order_items_order_id
  ON public.online_order_items (order_id);

-- 6. Atomic COD order placement RPC (server-side price & stock validation)
CREATE OR REPLACE FUNCTION public.place_cod_order_atomic(
  p_order JSONB,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id TEXT := COALESCE(NULLIF(p_order->>'id', ''), 'ord_' || gen_random_uuid());
  v_order_number TEXT;
  v_item JSONB;
  v_prod RECORD;
  v_qty NUMERIC(12,3);
  v_line_total NUMERIC(12,2);
  v_subtotal NUMERIC(12,2) := 0;
  v_discount_total NUMERIC(12,2) := 0;
  v_delivery_fee NUMERIC(12,2) := COALESCE((p_order->>'delivery_fee')::NUMERIC, 0);
  v_net_payable NUMERIC(12,2) := 0;
  v_seq BIGINT;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one item';
  END IF;

  -- Generate sequential daily order number: ORD-YYYYMMDD-XXXX
  SELECT COUNT(*) + 1 INTO v_seq
  FROM public.online_orders
  WHERE created_at::DATE = CURRENT_DATE;

  v_order_number := COALESCE(
    NULLIF(p_order->>'order_number', ''),
    'ORD-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(v_seq::TEXT, 4, '0')
  );

  -- Validate products & compute authoritative totals (lock products in deterministic order)
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_items) AS t(value)
    ORDER BY value->>'product_id'
  LOOP
    v_qty := COALESCE((v_item->>'qty')::NUMERIC, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity for product %', v_item->>'product_id';
    END IF;

    SELECT id, name, sku, unit, mrp, sale_rate, gst_rate, tax_type, stock_qty, is_active, show_online
    INTO v_prod
    FROM public.products
    WHERE id = (v_item->>'product_id')
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found', v_item->>'product_id';
    END IF;

    IF v_prod.is_active IS FALSE OR v_prod.show_online IS FALSE THEN
      RAISE EXCEPTION 'Product "%" is not available for online ordering', v_prod.name;
    END IF;

    IF v_prod.stock_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for "%": only % % left', v_prod.name, v_prod.stock_qty, v_prod.unit;
    END IF;

    v_line_total := ROUND(v_prod.sale_rate * v_qty, 2);
    v_subtotal := v_subtotal + v_line_total;
    IF v_prod.mrp > v_prod.sale_rate THEN
      v_discount_total := v_discount_total + ROUND((v_prod.mrp - v_prod.sale_rate) * v_qty, 2);
    END IF;
  END LOOP;

  v_net_payable := ROUND(v_subtotal + v_delivery_fee, 2);

  INSERT INTO public.online_orders (
    id, order_number, customer_id, auth_user_id, customer_name, customer_mobile,
    delivery_address, payment_mode, status, subtotal, discount_total, delivery_fee,
    tax_total, net_payable, customer_notes
  ) VALUES (
    v_order_id,
    v_order_number,
    NULLIF(p_order->>'customer_id', ''),
    NULLIF(p_order->>'auth_user_id', '')::UUID,
    COALESCE(NULLIF(p_order->>'customer_name', ''), 'Online Customer'),
    COALESCE(NULLIF(p_order->>'customer_mobile', ''), ''),
    COALESCE(p_order->'delivery_address', '{}'::JSONB),
    'cod',
    'pending',
    v_subtotal,
    v_discount_total,
    v_delivery_fee,
    0,
    v_net_payable,
    NULLIF(p_order->>'customer_notes', '')
  );

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) AS t(value)
  LOOP
    v_qty := (v_item->>'qty')::NUMERIC;
    SELECT id, name, sku, unit, mrp, sale_rate, gst_rate, tax_type
    INTO v_prod
    FROM public.products
    WHERE id = (v_item->>'product_id');

    INSERT INTO public.online_order_items (
      id, order_id, product_id, product_name, sku, unit, mrp, unit_rate, gst_rate, tax_type, qty, line_total
    ) VALUES (
      'oi_' || gen_random_uuid(),
      v_order_id,
      v_prod.id,
      v_prod.name,
      v_prod.sku,
      v_prod.unit,
      v_prod.mrp,
      v_prod.sale_rate,
      v_prod.gst_rate,
      v_prod.tax_type,
      v_qty,
      ROUND(v_prod.sale_rate * v_qty, 2)
    );
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'status', 'pending',
    'subtotal', v_subtotal,
    'discount_total', v_discount_total,
    'delivery_fee', v_delivery_fee,
    'net_payable', v_net_payable
  );
END;
$$;

-- 7. Atomic POS Order State Transition RPC (Accept / Decline / Pack / Dispatch / Deliver / Cancel)
CREATE OR REPLACE FUNCTION public.transition_online_order_status(
  p_order_id TEXT,
  p_next_status TEXT,
  p_staff_id TEXT DEFAULT NULL,
  p_staff_name TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_invoice_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_prod RECORD;
  v_new_stock NUMERIC(12,3);
BEGIN
  SELECT * INTO v_order
  FROM public.online_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Online order % not found', p_order_id;
  END IF;

  -- Validate allowed state transitions
  IF v_order.status = p_next_status THEN
    RETURN to_jsonb(v_order);
  END IF;

  IF NOT (
    (v_order.status = 'pending' AND p_next_status IN ('accepted', 'declined', 'cancelled')) OR
    (v_order.status = 'accepted' AND p_next_status IN ('packing', 'out_for_delivery', 'cancelled')) OR
    (v_order.status = 'packing' AND p_next_status IN ('out_for_delivery', 'cancelled')) OR
    (v_order.status = 'out_for_delivery' AND p_next_status IN ('delivered', 'cancelled'))
  ) THEN
    RAISE EXCEPTION 'Invalid order transition from "%" to "%"', v_order.status, p_next_status;
  END IF;

  -- Deduct stock when accepting a pending order
  IF v_order.status = 'pending' AND p_next_status = 'accepted' THEN
    FOR v_item IN
      SELECT * FROM public.online_order_items WHERE order_id = p_order_id ORDER BY product_id
    LOOP
      SELECT id, name, stock_qty INTO v_prod
      FROM public.products
      WHERE id = v_item.product_id
      FOR UPDATE;

      IF v_prod.stock_qty < v_item.qty THEN
        RAISE EXCEPTION 'Insufficient stock for "%": available %, requested %',
          v_prod.name, v_prod.stock_qty, v_item.qty;
      END IF;

      v_new_stock := v_prod.stock_qty - v_item.qty;
      UPDATE public.products
      SET stock_qty = v_new_stock, stock_quantity = v_new_stock, updated_at = NOW()
      WHERE id = v_prod.id;

      INSERT INTO public.stock_movements (
        id, product_id, product_name, type, quantity_change, previous_stock, new_stock, reason, reference_id
      ) VALUES (
        'mov_' || gen_random_uuid(),
        v_prod.id,
        v_prod.name,
        'sale',
        -v_item.qty,
        v_prod.stock_qty,
        v_new_stock,
        'Online COD Order ' || v_order.order_number || ' accepted',
        p_order_id
      );
    END LOOP;
  END IF;

  -- Restore stock if cancelling an already-accepted/packed/dispatched order
  IF v_order.status IN ('accepted', 'packing', 'out_for_delivery') AND p_next_status = 'cancelled' THEN
    FOR v_item IN
      SELECT * FROM public.online_order_items WHERE order_id = p_order_id ORDER BY product_id
    LOOP
      SELECT id, name, stock_qty INTO v_prod
      FROM public.products
      WHERE id = v_item.product_id
      FOR UPDATE;

      v_new_stock := v_prod.stock_qty + v_item.qty;
      UPDATE public.products
      SET stock_qty = v_new_stock, stock_quantity = v_new_stock, updated_at = NOW()
      WHERE id = v_prod.id;

      INSERT INTO public.stock_movements (
        id, product_id, product_name, type, quantity_change, previous_stock, new_stock, reason, reference_id
      ) VALUES (
        'mov_' || gen_random_uuid(),
        v_prod.id,
        v_prod.name,
        'return',
        v_item.qty,
        v_prod.stock_qty,
        v_new_stock,
        'Online COD Order ' || v_order.order_number || ' cancelled',
        p_order_id
      );
    END LOOP;
  END IF;

  UPDATE public.online_orders
  SET
    status = p_next_status,
    decline_reason = CASE WHEN p_next_status IN ('declined', 'cancelled') THEN COALESCE(NULLIF(p_reason, ''), decline_reason) ELSE decline_reason END,
    handled_by = COALESCE(p_staff_id, handled_by),
    handled_by_name = COALESCE(p_staff_name, handled_by_name),
    invoice_id = COALESCE(p_invoice_id, invoice_id),
    accepted_at = CASE WHEN p_next_status = 'accepted' THEN NOW() ELSE accepted_at END,
    dispatched_at = CASE WHEN p_next_status = 'out_for_delivery' THEN NOW() ELSE dispatched_at END,
    delivered_at = CASE WHEN p_next_status = 'delivered' THEN NOW() ELSE delivered_at END,
    declined_at = CASE WHEN p_next_status = 'declined' THEN NOW() ELSE declined_at END,
    cancelled_at = CASE WHEN p_next_status = 'cancelled' THEN NOW() ELSE cancelled_at END,
    updated_at = NOW()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN to_jsonb(v_order);
END;
$$;

-- 8. Row-Level Security & Grants
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "POS access for customer_addresses" ON public.customer_addresses;
CREATE POLICY "POS access for customer_addresses" ON public.customer_addresses
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "POS access for online_orders" ON public.online_orders;
CREATE POLICY "POS access for online_orders" ON public.online_orders
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "POS access for online_order_items" ON public.online_order_items;
CREATE POLICY "POS access for online_order_items" ON public.online_order_items
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_addresses TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.online_orders TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.online_order_items TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_cod_order_atomic(JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_online_order_status(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- 9. Enable Supabase Realtime for live order notifications
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.online_orders;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.online_order_items;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
