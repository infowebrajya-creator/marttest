-- ==============================================================================
-- 19. IMPORT POS EXPORTED CSV (16 COLUMNS) INTO public.products
-- Columns:
--   ID,SKU,Barcode,ProductName,Category,PackInfo,Unit,MRP,PurchaseRate,
--   SellingRate,HSNCode,GSTRate,TaxType,StockQuantity,LowStockThreshold,IsActive
--
-- How to use:
--   1. Run this SQL file once in Supabase SQL Editor.
--   2. In Supabase Dashboard -> Table Editor -> products_export_import
--      -> Insert -> Import data from CSV (upload your .csv file).
--   3. Run: SELECT public.process_products_export_import();
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.products_export_import (
  "ID" TEXT,
  "SKU" TEXT,
  "Barcode" TEXT,
  "ProductName" TEXT,
  "Category" TEXT,
  "PackInfo" TEXT,
  "Unit" TEXT,
  "MRP" TEXT,
  "PurchaseRate" TEXT,
  "SellingRate" TEXT,
  "HSNCode" TEXT,
  "GSTRate" TEXT,
  "TaxType" TEXT,
  "StockQuantity" TEXT,
  "LowStockThreshold" TEXT,
  "IsActive" TEXT
);

ALTER TABLE public.products_export_import ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "POS access for products_export_import" ON public.products_export_import;
CREATE POLICY "POS access for products_export_import" ON public.products_export_import
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products_export_import TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.process_products_export_import(clear_staging BOOLEAN DEFAULT TRUE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  v_id TEXT;
  v_sku TEXT;
  v_name TEXT;
  v_count INT := 0;
  v_skipped INT := 0;
BEGIN
  FOR r IN SELECT * FROM public.products_export_import LOOP
    v_id := TRIM(COALESCE(r."ID", ''));
    v_sku := TRIM(COALESCE(r."SKU", ''));
    v_name := TRIM(COALESCE(r."ProductName", ''));

    IF v_id = '' OR v_name = '' OR UPPER(v_sku) = 'TOTAL' THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.products (
      id, sku, barcode, name, category, pack_info, unit,
      mrp, purchase_rate, sale_rate, hsn_code, gst_rate, tax_type,
      stock_qty, min_stock_level, is_active, updated_at
    ) VALUES (
      v_id,
      CASE WHEN v_sku = '' THEN 'SKU-' || SUBSTRING(v_id, 1, 8) ELSE v_sku END,
      NULLIF(TRIM(COALESCE(r."Barcode", '')), ''),
      v_name,
      COALESCE(NULLIF(TRIM(r."Category"), ''), 'UNCATEGORIZED'),
      COALESCE(NULLIF(TRIM(r."PackInfo"), ''), '1*1'),
      COALESCE(NULLIF(TRIM(r."Unit"), ''), 'Pcs'),
      COALESCE(NULLIF(TRIM(r."MRP"), '')::NUMERIC, 0),
      COALESCE(NULLIF(TRIM(r."PurchaseRate"), '')::NUMERIC, 0),
      COALESCE(NULLIF(TRIM(r."SellingRate"), '')::NUMERIC, 0),
      COALESCE(NULLIF(TRIM(r."HSNCode"), ''), '4820'),
      COALESCE(NULLIF(TRIM(r."GSTRate"), '')::NUMERIC, 0),
      CASE WHEN LOWER(TRIM(COALESCE(r."TaxType", ''))) = 'exclusive' THEN 'exclusive' ELSE 'inclusive' END,
      COALESCE(NULLIF(TRIM(r."StockQuantity"), '')::NUMERIC, 0),
      COALESCE(NULLIF(TRIM(r."LowStockThreshold"), '')::NUMERIC, 5),
      LOWER(TRIM(COALESCE(r."IsActive", 'true'))) <> 'false',
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      sku = EXCLUDED.sku,
      barcode = EXCLUDED.barcode,
      name = EXCLUDED.name,
      category = EXCLUDED.category,
      pack_info = EXCLUDED.pack_info,
      unit = EXCLUDED.unit,
      mrp = EXCLUDED.mrp,
      purchase_rate = EXCLUDED.purchase_rate,
      sale_rate = EXCLUDED.sale_rate,
      hsn_code = EXCLUDED.hsn_code,
      gst_rate = EXCLUDED.gst_rate,
      tax_type = EXCLUDED.tax_type,
      stock_qty = EXCLUDED.stock_qty,
      min_stock_level = EXCLUDED.min_stock_level,
      is_active = EXCLUDED.is_active,
      updated_at = NOW();

    v_count := v_count + 1;
  END LOOP;

  IF clear_staging THEN
    TRUNCATE TABLE public.products_export_import;
  END IF;

  RETURN jsonb_build_object('imported_or_updated', v_count, 'skipped', v_skipped);
END;
$$;

GRANT EXECUTE ON FUNCTION public.process_products_export_import(BOOLEAN) TO anon, authenticated;
