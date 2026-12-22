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

export function mapProductToCloud(p: Product, now = new Date().toISOString()) {
  return {
    id: p.id,
    sku: p.sku || `SKU-${String(p.id).slice(0, 6)}`,
    barcode: p.barcode || null,
    name: p.name,
    category: p.category || 'UNCATEGORIZED',
    pack_info: p.packInfo || '1*1',
    unit: p.unit || 'Pcs',
    hsn_code: p.hsnCode || '4820',
    gst_rate: Number(p.gstRate ?? 12),
    tax_type: p.taxType === 'exclusive' ? 'exclusive' : 'inclusive',
    mrp: Number(p.mrp || 0),
    purchase_rate: Number(p.purchaseRate || 0),
    sale_rate: Number(p.saleRate || 0),
    stock_qty: Number(p.stockQty || 0),
    min_stock_level: Number(p.minStockLevel ?? 5),
    is_active: p.isActive !== false,
    show_online: Boolean(p.showOnline),
    image_url: p.imageUrl || null,
    updated_at: p.updatedAt || now,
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
