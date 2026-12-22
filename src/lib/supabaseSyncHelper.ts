import type { SupabaseClient } from '@supabase/supabase-js';
import type { Product, Customer, Supplier, ProductBatch, StockMovement, Invoice } from '../types';

export async function upsertInChunks(
  client: SupabaseClient,
  table: string,
  rows: Record<string, any>[],
  onConflict = 'id',
  chunkSize = 200
): Promise<{ count: number; error?: string }> {
  if (!rows.length) return { count: 0 };

  // Deduplicate by conflict key (keep latest) so Postgres ON CONFLICT never hits duplicate-row error in same batch
  const dedupedMap = new Map<string, Record<string, any>>();
  for (const r of rows) {
    const k = String(r[onConflict] ?? Math.random());
    dedupedMap.set(k, r);
  }
  const deduped = Array.from(dedupedMap.values());

  let uploaded = 0;
  const errors: string[] = [];

  for (let i = 0; i < deduped.length; i += chunkSize) {
    const chunk = deduped.slice(i, i + chunkSize);
    const { error } = await client.from(table).upsert(chunk, { onConflict });
    if (!error) {
      uploaded += chunk.length;
      continue;
    }

    // If a chunk fails (e.g., 1 bad row or duplicate SKU), fall back to row-by-row for just that chunk
    for (const row of chunk) {
      const singleRes = await client.from(table).upsert([row], { onConflict });
      if (!singleRes.error) {
        uploaded += 1;
      } else if (errors.length < 3) {
        errors.push(`${table} (${row.name || row.id || 'row'}): ${singleRes.error.message}`);
      }
    }
  }

  return {
    count: uploaded,
    error: errors.length > 0 ? errors.join(' | ') : undefined,
  };
}

export async function fetchAllCloudRows(
  client: SupabaseClient,
  table: string,
  pageSize = 1000
): Promise<any[]> {
  const all: any[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .range(from, from + pageSize - 1);
    if (error || !data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

function safeNum(val: any, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function mapProductToCloud(p: any, now = new Date().toISOString()) {
  const id = String(p.id || '').trim() || `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const name =
    String(p.name ?? p.productName ?? p.sku ?? 'Unnamed Product').trim() || 'Unnamed Product';
  const taxRaw = String(p.taxType ?? p.tax_type ?? 'inclusive').toLowerCase();

  return {
    id,
    sku: String(p.sku || `SKU-${id.slice(0, 6)}`).trim() || `SKU-${id.slice(0, 6)}`,
    barcode: String(p.barcode || '').trim() || null,
    name,
    category: String(p.category || 'UNCATEGORIZED').trim() || 'UNCATEGORIZED',
    pack_info: String(p.packInfo ?? p.pack_info ?? '1*1').trim() || '1*1',
    unit: String(p.unit || 'Pcs').trim() || 'Pcs',
    hsn_code: String(p.hsnCode ?? p.hsn_code ?? '4820').trim() || '4820',
    gst_rate: safeNum(p.gstRate ?? p.gst_rate, 12),
    tax_type: taxRaw === 'exclusive' ? 'exclusive' : 'inclusive',
    mrp: safeNum(p.mrp, 0),
    purchase_rate: safeNum(p.purchaseRate ?? p.purchase_rate, 0),
    sale_rate: safeNum(p.saleRate ?? p.sale_rate ?? p.sellingRate ?? p.selling_rate, 0),
    stock_qty: safeNum(p.stockQty ?? p.stock_qty ?? p.stockQuantity ?? p.stock_quantity, 0),
    min_stock_level: safeNum(p.minStockLevel ?? p.min_stock_level ?? p.lowStockThreshold ?? p.low_stock_threshold, 5),
    is_active: (p.isActive ?? p.is_active) !== false,
    show_online: Boolean(p.showOnline ?? p.show_online),
    image_url: String(p.imageUrl ?? p.image_url ?? '').trim() || null,
    updated_at: p.updatedAt || p.updated_at || now,
  };
}

export function mapCustomerToCloud(c: Customer, now = new Date().toISOString()) {
  return {
    id: c.id,
    name: c.name,
    mobile: c.mobile || '',
    email: c.email || null,
    gstin: c.gstin || null,
    address: c.address || null,
    city: c.city || null,
    credit_balance: Number(c.creditBalance || 0),
    wallet_balance: Number(c.walletBalance || 0),
    is_active: c.isActive !== false,
    updated_at: c.updatedAt || now,
  };
}

export function mapSupplierToCloud(s: Supplier, now = new Date().toISOString()) {
  return {
    id: s.id,
    name: s.name,
    mobile: s.mobile || null,
    gstin: s.gstin || null,
    address: s.address || null,
    updated_at: (s as any).updatedAt || now,
  };
}

export function mapBatchToCloud(b: ProductBatch, now = new Date().toISOString()) {
  return {
    id: b.id,
    product_id: b.productId,
    batch_no: b.batchNo,
    mrp: Number(b.mrp || 0),
    purchase_price: Number(b.purchasePrice || 0),
    sale_price: Number(b.salePrice || 0),
    wholesale_price: b.wholesalePrice ?? null,
    stock_qty: Number(b.stockQty || 0),
    expiry_date: b.expiryDate || null,
    is_active: b.isActive !== false,
    updated_at: b.updatedAt || now,
  };
}

export function mapMovementToCloud(m: StockMovement, now = new Date().toISOString()) {
  return {
    id: m.id,
    product_id: m.productId,
    product_name: m.productName,
    type: m.type,
    quantity_change: Number(m.quantityChange || 0),
    previous_stock: Number(m.previousStock || 0),
    new_stock: Number(m.newStock || 0),
    reason: m.reason || '',
    reference_id: m.referenceId || null,
    created_at: m.createdAt || now,
  };
}

export function mapInvoiceToCloud(inv: Invoice, now = new Date().toISOString()) {
  return {
    id: inv.id,
    invoice_number: inv.invoiceNumber,
    invoice_type: inv.invoiceType,
    date: inv.date,
    time: inv.time,
    customer_id: (inv as any).customerId || null,
    customer_name: inv.customerName,
    customer_mobile: inv.customerMobile || '',
    customer_gstin: inv.customerGstin || null,
    subtotal: Number(inv.subtotal || 0),
    total_discount: Number(inv.totalDiscount || 0),
    total_gst: Number(inv.totalGst || 0),
    round_off: Number(inv.roundOff || 0),
    net_payable: Number(inv.netPayable || 0),
    payment_mode: inv.paymentMode || 'cash',
    paid_amount: Number(inv.paidAmount || 0),
    balance_amount: Number(inv.balanceAmount || 0),
    status: inv.status || 'completed',
    created_at: inv.createdAt || now,
  };
}
