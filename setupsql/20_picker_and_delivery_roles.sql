-- ==============================================================================
-- 20. BLINKIT-STYLE PICKER & DELIVERY PARTNER ROLES MIGRATION
-- Execution: Paste and run in Supabase SQL Editor
-- ==============================================================================

-- 1. Add Picker & Delivery Partner tracking columns on online_orders
ALTER TABLE public.online_orders
  ADD COLUMN IF NOT EXISTS picker_id TEXT,
  ADD COLUMN IF NOT EXISTS picker_name TEXT,
  ADD COLUMN IF NOT EXISTS picked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivery_partner_id TEXT,
  ADD COLUMN IF NOT EXISTS delivery_partner_name TEXT;

-- 2. Update status check constraint to include 'ready_for_pickup'
ALTER TABLE public.online_orders
  DROP CONSTRAINT IF EXISTS online_orders_status_check;

ALTER TABLE public.online_orders
  ADD CONSTRAINT online_orders_status_check CHECK (
    status IN (
      'pending',
      'accepted',
      'packing',
      'ready_for_pickup',
      'out_for_delivery',
      'delivered',
      'declined',
      'cancelled'
    )
  );

-- 3. Update state transition RPC to support Picker & Delivery Partner handoff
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

  IF v_order.status = p_next_status THEN
    RETURN to_jsonb(v_order);
  END IF;

  IF NOT (
    (v_order.status = 'pending' AND p_next_status IN ('accepted', 'declined', 'cancelled')) OR
    (v_order.status = 'accepted' AND p_next_status IN ('packing', 'ready_for_pickup', 'out_for_delivery', 'cancelled')) OR
    (v_order.status = 'packing' AND p_next_status IN ('ready_for_pickup', 'out_for_delivery', 'cancelled')) OR
    (v_order.status = 'ready_for_pickup' AND p_next_status IN ('out_for_delivery', 'cancelled')) OR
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
  IF v_order.status IN ('accepted', 'packing', 'ready_for_pickup', 'out_for_delivery') AND p_next_status = 'cancelled' THEN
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
    picker_id = CASE WHEN p_next_status IN ('packing', 'ready_for_pickup') THEN COALESCE(p_staff_id, picker_id) ELSE picker_id END,
    picker_name = CASE WHEN p_next_status IN ('packing', 'ready_for_pickup') THEN COALESCE(p_staff_name, picker_name) ELSE picker_name END,
    picked_at = CASE WHEN p_next_status = 'ready_for_pickup' THEN NOW() ELSE picked_at END,
    delivery_partner_id = CASE WHEN p_next_status IN ('out_for_delivery', 'delivered') THEN COALESCE(p_staff_id, delivery_partner_id) ELSE delivery_partner_id END,
    delivery_partner_name = CASE WHEN p_next_status IN ('out_for_delivery', 'delivered') THEN COALESCE(p_staff_name, delivery_partner_name) ELSE delivery_partner_name END,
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
