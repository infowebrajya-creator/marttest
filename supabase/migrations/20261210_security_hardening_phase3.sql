-- ============================================================================
-- WebRajya / Saukhya Mart: Security Hardening Migration (Phase 3 & 4)
-- Run this in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Server-side Staff Login RPC (never sends password_hash to browser)
CREATE OR REPLACE FUNCTION public.verify_staff_login(
  p_identifier text,
  p_password_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row record;
  v_ident text := trim(COALESCE(p_identifier, ''));
  v_hash text := lower(trim(COALESCE(p_password_hash, '')));
BEGIN
  IF v_ident = '' OR v_hash = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_credentials');
  END IF;

  SELECT id, name, email, password_hash, role, role_label, permissions, is_active
  INTO v_row
  FROM public.staff_users
  WHERE lower(name) = lower(v_ident) OR lower(email) = lower(v_ident)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF v_row.is_active IS FALSE THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'deactivated');
  END IF;

  IF lower(COALESCE(v_row.password_hash, '')) <> v_hash THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_credentials');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'user', jsonb_build_object(
      'id', v_row.id,
      'name', v_row.name,
      'email', COALESCE(v_row.email, v_row.name),
      'role', v_row.role,
      'role_label', v_row.role_label,
      'permissions', COALESCE(v_row.permissions, '{}'::jsonb)
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_staff_login(text, text) TO anon, authenticated;

-- 2. Scoped customer orders lookup RPC (limits customer view strictly to their own phone)
CREATE OR REPLACE FUNCTION public.get_customer_online_orders(p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_phone text := right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 10);
  v_result jsonb;
BEGIN
  IF length(v_clean_phone) < 10 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', o.id,
      'orderNumber', o.order_number,
      'phone', o.phone,
      'customerName', o.customer_name,
      'addressSnapshot', o.address_snapshot,
      'itemsTotal', o.items_total,
      'savingsTotal', o.savings_total,
      'deliveryFee', o.delivery_fee,
      'handlingFee', o.handling_fee,
      'tipAmount', o.tip_amount,
      'grandTotal', o.grand_total,
      'paymentMode', o.payment_mode,
      'paymentStatus', o.payment_status,
      'orderStatus', o.order_status,
      'etaMinutes', o.eta_minutes,
      'assignedRider', o.assigned_rider,
      'notes', o.notes,
      'createdAt', o.created_at,
      'updatedAt', o.updated_at,
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', it.id,
          'orderId', it.order_id,
          'productId', it.product_id,
          'productName', it.product_name,
          'sku', it.sku,
          'unit', it.unit,
          'packInfo', it.pack_info,
          'imageUrl', it.image_url,
          'qty', it.qty,
          'mrp', it.mrp,
          'unitRate', it.unit_rate,
          'totalAmount', it.total_amount
        ))
        FROM public.online_order_items it
        WHERE it.order_id = o.id
      ), '[]'::jsonb)
    )
    ORDER BY o.created_at DESC
  ), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT * FROM public.online_orders
    WHERE phone = v_clean_phone
    ORDER BY created_at DESC
    LIMIT 30
  ) o;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_customer_online_orders(text) TO anon, authenticated;
