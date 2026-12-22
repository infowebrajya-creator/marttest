import type { Product, Invoice, StockMovement, ProductBatch, ProductSerial, Customer, Supplier, PurchaseInvoice } from '../types';
import { db } from './db';
import { getSupabaseClient } from './supabase';
import { logComplianceEvent } from './auditLogger';
import {
  upsertInChunks,
  mapProductToCloud,
  mapCustomerToCloud,
  mapSupplierToCloud,
  mapBatchToCloud,
} from './supabaseSyncHelper';
import * as XLSX from 'xlsx';

function triggerDownload(csvContent: string, filename: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCSV(val: any): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// 1. Export Products Catalogue CSV
export function exportProductsCSV(products: Product[]) {
  const headers = ['ID', 'SKU', 'Barcode', 'ProductName', 'Category', 'PackInfo', 'Unit', 'MRP', 'PurchaseRate', 'SaleRate', 'HSNCode', 'GSTRate', 'TaxType', 'StockQuantity', 'MinStockLevel', 'IsActive', 'UpdatedAt'];
  const rows = products.map(p => [
    escapeCSV(p.id),
    escapeCSV(p.sku),
    escapeCSV(p.barcode),
    escapeCSV(p.name),
    escapeCSV(p.category),
    escapeCSV(p.packInfo),
    escapeCSV(p.unit),
    p.mrp.toFixed(2),
    p.purchaseRate.toFixed(2),
    p.saleRate.toFixed(2),
    escapeCSV(p.hsnCode),
    p.gstRate,
    escapeCSV(p.taxType),
    p.stockQty,
    p.minStockLevel,
    p.isActive ? 'Active' : 'Inactive',
    escapeCSV(p.updatedAt)
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `products_catalogue_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 2. Export Invoice Headers CSV
export function exportInvoiceHeadersCSV(invoices: Invoice[]) {
  const headers = ['InvoiceNumber', 'InvoiceType', 'Date', 'Time', 'BilledBy', 'CustomerName', 'CustomerMobile', 'CustomerGSTIN', 'Products', 'Remark', 'PaymentMode', 'SubtotalTaxable', 'TotalDiscount', 'TotalGST', 'CGSTTotal', 'SGSTTotal', 'IGSTTotal', 'FreightAmount', 'RoundOff', 'GrandTotalNetPayable', 'PaidAmount', 'BalanceAmount', 'Status', 'IsInterstate', 'TransactionRef', 'IdempotencyKey'];
  const rows = invoices.map(i => [
    escapeCSV(i.invoiceNumber),
    escapeCSV(i.invoiceType || 'gst'),
    escapeCSV(i.date),
    escapeCSV(i.time),
    escapeCSV(i.createdBy || ''),
    escapeCSV(i.customerName),
    escapeCSV(i.customerMobile),
    escapeCSV(i.customerGstin || ''),
    escapeCSV((i.items || []).map(it => `${it.productName} (x${it.qty})`).join('; ')),
    escapeCSV(i.notes || ''),
    escapeCSV(i.paymentMode),
    i.subtotal.toFixed(2),
    i.totalDiscount.toFixed(2),
    i.totalGst.toFixed(2),
    i.cgstTotal.toFixed(2),
    i.sgstTotal.toFixed(2),
    i.igstTotal.toFixed(2),
    i.freightAmount.toFixed(2),
    i.roundOff.toFixed(2),
    i.netPayable.toFixed(2),
    i.paidAmount.toFixed(2),
    i.balanceAmount.toFixed(2),
    escapeCSV(i.status),
    i.isInterstate ? 'Yes' : 'No',
    escapeCSV(i.transactionRef || ''),
    escapeCSV(i.idempotencyKey || '')
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `invoices_summary_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 3. Export Invoice Line Items CSV
export function exportInvoiceItemsCSV(invoices: Invoice[]) {
  const headers = ['InvoiceNumber', 'InvoiceDate', 'SKU', 'Barcode', 'ProductName', 'HSNCode', 'Pack', 'Unit', 'QtyBilled', 'FreeQty', 'UnitRate', 'MRP', 'SchemeDiscountPct', 'AddlDiscountPct', 'TotalDiscountPct', 'TotalDiscountAmount', 'GSTRate', 'TaxType', 'TaxableAmount', 'CGSTAmount', 'SGSTAmount', 'IGSTAmount', 'LineTotalAmount'];
  
  const rows: string[][] = [];
  for (const inv of invoices) {
    for (const item of inv.items) {
      rows.push([
        escapeCSV(inv.invoiceNumber),
        escapeCSV(inv.date),
        escapeCSV(item.sku),
        escapeCSV(item.barcode),
        escapeCSV(item.productName),
        escapeCSV(item.hsnCode),
        escapeCSV(item.pack),
        escapeCSV(item.unit),
        item.qty.toString(),
        item.freeQty.toString(),
        item.unitRate.toFixed(2),
        item.mrp.toFixed(2),
        item.schemeDiscountPct.toString(),
        item.addlDiscountPct.toString(),
        item.discountPct.toString(),
        item.discountAmount.toFixed(2),
        item.gstRate.toString(),
        escapeCSV(item.taxType),
        item.taxableAmount.toFixed(2),
        item.cgstAmount.toFixed(2),
        item.sgstAmount.toFixed(2),
        item.igstAmount.toFixed(2),
        item.totalAmount.toFixed(2)
      ]);
    }
  }

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `invoice_items_export_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 4. Export Payments CSV
export function exportPaymentsCSV(invoices: Invoice[]) {
  const headers = ['InvoiceNumber', 'Date', 'Time', 'CustomerName', 'PaymentMethod', 'AmountPaid', 'TransactionRef', 'PaymentStatus'];
  const rows = invoices.map(i => [
    escapeCSV(i.invoiceNumber),
    escapeCSV(i.date),
    escapeCSV(i.time),
    escapeCSV(i.customerName),
    escapeCSV(i.paymentMode),
    i.paidAmount.toFixed(2),
    escapeCSV(i.transactionRef || ''),
    i.balanceAmount <= 0 ? 'Full Payment' : 'Partial / Balance'
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `payments_export_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 5. Export Stock Movements CSV
export function exportStockMovementsCSV(movements: StockMovement[]) {
  const headers = ['ID', 'ProductID', 'ProductName', 'MovementType', 'QuantityChange', 'PreviousStock', 'NewStock', 'Reason', 'CreatedAt', 'ReferenceID'];
  const rows = movements.map(m => [
    escapeCSV(m.id),
    escapeCSV(m.productId),
    escapeCSV(m.productName),
    escapeCSV(m.type),
    m.quantityChange.toString(),
    m.previousStock.toString(),
    m.newStock.toString(),
    escapeCSV(m.reason),
    escapeCSV(m.createdAt),
    escapeCSV(m.referenceId || '')
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownload(csvContent, `stock_movements_${new Date().toISOString().slice(0, 10)}.csv`);
}

// 6. Full Local JSON Snapshot Backup (for Shift-Close / Disaster Recovery)
export async function exportFullLocalBackupJson(): Promise<void> {
  const [
    products,
    productBatches,
    invoices,
    customers,
    suppliers,
    purchaseInvoices,
    shopExpenses,
    staffAttendance,
    stockMovements,
  ] = await Promise.all([
    db.products.toArray().catch(() => []),
    db.productBatches.toArray().catch(() => []),
    db.invoices.toArray().catch(() => []),
    db.customers.toArray().catch(() => []),
    db.suppliers.toArray().catch(() => []),
    db.purchaseInvoices.toArray().catch(() => []),
    db.shopExpenses.toArray().catch(() => []),
    db.staffAttendance.toArray().catch(() => []),
    db.stockMovements.toArray().catch(() => []),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'WebRajya Invoice POS',
    data: {
      products,
      productBatches,
      invoices,
      customers,
      suppliers,
      purchaseInvoices,
      shopExpenses,
      staffAttendance,
      stockMovements,
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `WebRajya_ShiftBackup_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// 7. Hidden / Admin-Only 13-Sheet Master Excel Export
export async function exportMasterFullDataExcel(actor?: {
  id?: string;
  name?: string;
  role?: string;
}): Promise<{ fileName: string; totalRows: number }> {
  const client = getSupabaseClient();

  const [
    localProducts,
    localBatches,
    localSerials,
    localCustomers,
    localSuppliers,
    localInvoices,
    localPurchases,
    localMovements,
    localExpenses,
    localAttendance,
    localAuditLogs,
  ] = await Promise.all([
    db.products.toArray().catch(() => []),
    db.productBatches.toArray().catch(() => []),
    db.productSerials.toArray().catch(() => []),
    db.customers.toArray().catch(() => []),
    db.suppliers.toArray().catch(() => []),
    db.invoices.toArray().catch(() => []),
    db.purchaseInvoices.toArray().catch(() => []),
    db.stockMovements.toArray().catch(() => []),
    db.shopExpenses.toArray().catch(() => []),
    db.staffAttendance.toArray().catch(() => []),
    db.auditLogs.toArray().catch(() => []),
  ]);

  let cashSessions: any[] = [];
  if (client) {
    const { data } = await client
      .from('cash_sessions')
      .select('*')
      .order('opened_at', { ascending: false })
      .limit(500);
    if (data) cashSessions = data;
  }

  const productsRows = localProducts.map((p: Product) => ({
    ID: p.id,
    SKU: p.sku,
    Barcode: p.barcode || '',
    Name: p.name,
    Category: p.category,
    PackInfo: p.packInfo || '',
    Unit: p.unit,
    HSN: p.hsnCode,
    'GST %': p.gstRate,
    'Tax Type': p.taxType,
    MRP: p.mrp,
    'Purchase Rate': p.purchaseRate,
    'Selling Rate': p.saleRate,
    'Stock Qty': p.stockQty,
    'Min Stock': p.minStockLevel,
    'Active Status': p.isActive !== false ? 'Active' : 'Inactive',
    'Show Online': p.showOnline ? 'Yes' : 'No',
  }));

  const batchRows = localBatches.map((b: ProductBatch) => ({
    ID: b.id,
    'Product ID': b.productId,
    'Batch No': b.batchNo,
    MRP: b.mrp,
    'Purchase Price': b.purchasePrice,
    'Sale Price': b.salePrice,
    'Wholesale Price': b.wholesalePrice ?? '',
    'Stock Qty': b.stockQty,
    'Expiry Date': b.expiryDate || '',
    Active: b.isActive !== false ? 'Yes' : 'No',
  }));

  const serialRows = localSerials.map((s: ProductSerial) => ({
    ID: s.id,
    'Product ID': s.productId,
    'Serial Number': s.serialNumber,
    Status: s.status,
    'Invoice ID': s.invoiceId || '',
    'Cost Price': s.costPrice ?? '',
    'Sold At': s.soldAt || '',
    Notes: s.notes || '',
  }));

  const customerRows = localCustomers.map((c: Customer) => ({
    ID: c.id,
    Name: c.name,
    Mobile: c.mobile || '',
    Email: c.email || '',
    GSTIN: c.gstin || '',
    Address: c.address || '',
    City: c.city || '',
    'Credit / Khata Balance': c.creditBalance || 0,
    'Advance Wallet Balance': c.walletBalance || 0,
  }));

  const supplierRows = localSuppliers.map((s: Supplier) => ({
    ID: s.id,
    Name: s.name,
    Mobile: s.mobile || '',
    GSTIN: s.gstin || '',
    Address: s.address || '',
  }));

  const salesInvoiceRows = localInvoices.map((inv: Invoice) => ({
    'Invoice No': inv.invoiceNumber,
    Type: inv.invoiceType,
    Date: inv.date,
    Time: inv.time,
    Customer: inv.customerName,
    Mobile: inv.customerMobile,
    'Products Summary': (inv.items || []).map((i) => `${i.productName} x${i.qty}`).join('; '),
    Subtotal: inv.subtotal,
    Discount: inv.totalDiscount,
    GST: inv.totalGst,
    'Net Payable': inv.netPayable,
    'Payment Mode': inv.paymentMode,
    Paid: inv.paidAmount,
    'Balance Due': inv.balanceAmount,
    'Billed By': inv.createdBy || '',
    Status: inv.status,
  }));

  const salesLineRows: any[] = [];
  for (const inv of localInvoices) {
    for (const item of inv.items || []) {
      salesLineRows.push({
        'Invoice No': inv.invoiceNumber,
        Date: inv.date,
        Status: inv.status,
        'Product ID': item.productId,
        'Product Name': item.productName,
        SKU: item.sku,
        HSN: item.hsnCode,
        Qty: item.qty,
        Unit: item.unit,
        MRP: item.mrp,
        'Unit Rate': item.unitRate,
        Discount: item.discountAmount,
        'GST %': item.gstRate,
        CGST: item.cgstAmount,
        SGST: item.sgstAmount,
        IGST: item.igstAmount,
        'Line Total': item.totalAmount,
      });
    }
  }

  const purchaseRows = localPurchases.map((p: PurchaseInvoice) => ({
    'Purchase Invoice No': p.invoiceNumber,
    Supplier: p.supplierName,
    'Supplier GSTIN': p.supplierGstin || '',
    Date: p.invoiceDate,
    'Total Items': p.totalItems,
    Subtotal: p.subtotal,
    'Total GST': p.totalGst,
    'Grand Total': p.grandTotal,
    Status: p.status,
    Items: (p.items || []).map((i: any) => `${i.productName || i.name || i.sku || 'Item'} x${i.qty}`).join('; '),
  }));

  const movementRows = localMovements.map((m: StockMovement) => ({
    ID: m.id,
    Date: m.createdAt,
    'Product ID': m.productId,
    'Product Name': m.productName,
    Type: m.type,
    'Qty Change': m.quantityChange,
    'Previous Stock': m.previousStock,
    'New Stock': m.newStock,
    Reason: m.reason,
    'Reference ID': m.referenceId || '',
  }));

  const expenseRows = localExpenses.map((e: any) => ({
    ID: e.id,
    Date: e.date || (e.createdAt ? e.createdAt.slice(0, 10) : ''),
    Time: e.time || '',
    Category: e.category,
    Amount: e.amount,
    'Payment Mode': e.paymentMode || 'cash',
    Description: e.description || '',
    Staff: e.staffName || '',
  }));

  const cashSessionRows = cashSessions.map((c: any) => ({
    ID: c.id,
    Status: c.status,
    'Opened By': c.opened_by_name || c.opened_by || '',
    'Opened At': c.opened_at || '',
    'Opening Cash': c.opening_cash ?? 0,
    'Closed By': c.closed_by_name || c.closed_by || '',
    'Closed At': c.closed_at || '',
    'Closing Cash': c.closing_cash ?? 0,
    'Total Sales': c.total_sales ?? 0,
  }));

  const attendanceRows = localAttendance.map((a: any) => ({
    Date: a.date,
    'Staff Name': a.staffName,
    Status: a.status,
    'Shift Start': a.shiftStart || '',
    'Shift End': a.shiftEnd || '',
    Notes: a.notes || '',
    'Marked By': a.markedBy || '',
  }));

  const auditRows = localAuditLogs.map((a: any) => ({
    ID: a.id,
    Timestamp: a.istTimestamp || a.createdAt || '',
    Action: a.action,
    'Record ID': a.recordId || a.record_id || '',
    Actor: a.userName || '',
    Role: a.userRole || '',
    'Reason / Note': a.reasonNote || a.reasonCode || '',
  }));

  const wb = XLSX.utils.book_new();
  const appendSheet = (name: string, rows: any[], emptyHeaders: string[]) => {
    const safeRows =
      rows.length > 0
        ? rows
        : [Object.fromEntries(emptyHeaders.map((h) => [h, '']))];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  };

  appendSheet('Products Catalog', productsRows, ['ID', 'SKU', 'Name', 'Selling Rate', 'Stock Qty']);
  appendSheet('Product Batches & Expiry', batchRows, ['ID', 'Product ID', 'Batch No', 'Stock Qty']);
  appendSheet('Product Serials', serialRows, ['ID', 'Product ID', 'Serial Number', 'Status']);
  appendSheet('Customer Khata & Wallet', customerRows, ['ID', 'Name', 'Mobile', 'Credit / Khata Balance']);
  appendSheet('Suppliers Ledger', supplierRows, ['ID', 'Name', 'Mobile', 'GSTIN']);
  appendSheet('Sales Invoices', salesInvoiceRows, ['Invoice No', 'Date', 'Customer', 'Net Payable']);
  appendSheet('Sales Line Items', salesLineRows, ['Invoice No', 'Product Name', 'Qty', 'Line Total']);
  appendSheet('Purchase Invoices', purchaseRows, ['Purchase Invoice No', 'Supplier', 'Grand Total']);
  appendSheet('Stock Movements', movementRows, ['Date', 'Product Name', 'Type', 'Qty Change']);
  appendSheet('Shop Expenses', expenseRows, ['Date', 'Category', 'Amount', 'Description']);
  appendSheet('Cash Sessions', cashSessionRows, ['ID', 'Status', 'Opening Cash', 'Closing Cash']);
  appendSheet('Staff Attendance', attendanceRows, ['Date', 'Staff Name', 'Status']);
  appendSheet('Audit Logs', auditRows, ['Timestamp', 'Action', 'Actor']);

  const fileName = `WebRajya_Master_Export_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);

  await logComplianceEvent({
    action: 'MASTER_DATA_EXPORT',
    recordId: fileName,
    userId: actor?.id,
    userName: actor?.name || 'Admin',
    userRole: actor?.role || 'admin',
    reasonNote: `Exported 13-sheet master workbook (${productsRows.length} products, ${salesInvoiceRows.length} invoices)`,
  });

  const totalRows =
    productsRows.length +
    batchRows.length +
    serialRows.length +
    customerRows.length +
    supplierRows.length +
    salesInvoiceRows.length +
    salesLineRows.length +
    purchaseRows.length +
    movementRows.length +
    expenseRows.length +
    cashSessionRows.length +
    attendanceRows.length +
    auditRows.length;

  return { fileName, totalRows };
}

// 8. Master Excel Import (upserts Products, Customers, Batches, Suppliers & Expenses)
export async function importMasterFullDataExcel(
  file: File,
  actor?: { id?: string; name?: string; role?: string }
): Promise<{
  success: boolean;
  counts: { products: number; customers: number; batches: number; suppliers: number; expenses: number };
  message: string;
}> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const now = new Date().toISOString();
  const client = getSupabaseClient();

  let productsCount = 0;
  let customersCount = 0;
  let batchesCount = 0;
  let suppliersCount = 0;
  let expensesCount = 0;
  const cloudErrors: string[] = [];

  const prodSheet = wb.Sheets['Products Catalog'];
  if (prodSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(prodSheet);
    const valid = rows
      .filter((r) => String(r['Name'] || '').trim() !== '')
      .map((r) => {
        const id = String(r['ID'] || '').trim() || `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        return {
          id,
          sku: String(r['SKU'] || `SKU-${id.slice(0, 6)}`),
          barcode: String(r['Barcode'] || ''),
          name: String(r['Name']).trim(),
          category: String(r['Category'] || 'UNCATEGORIZED'),
          packInfo: String(r['PackInfo'] || '1*1'),
          unit: (r['Unit'] || 'Pcs') as any,
          hsnCode: String(r['HSN'] || '4820'),
          gstRate: (Number(r['GST %'] ?? 12) as any),
          taxType: (String(r['Tax Type'] || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive') as any,
          mrp: Number(r['MRP'] || 0),
          purchaseRate: Number(r['Purchase Rate'] || 0),
          saleRate: Number(r['Selling Rate'] || 0),
          stockQty: Number(r['Stock Qty'] || 0),
          minStockLevel: Number(r['Min Stock'] ?? 5),
          isActive: String(r['Active Status'] || 'Active').toLowerCase() !== 'inactive',
          showOnline: String(r['Show Online'] || 'No').toLowerCase() === 'yes',
          createdAt: now,
          updatedAt: now,
          synced: true,
        };
      });
    if (valid.length > 0) {
      await db.products.bulkPut(valid);
      if (client) {
        const res = await upsertInChunks(client, 'products', valid.map((p) => mapProductToCloud(p, now)));
        if (res.error) cloudErrors.push(res.error);
      }
      productsCount = valid.length;
    }
  }

  const custSheet = wb.Sheets['Customer Khata & Wallet'];
  if (custSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(custSheet);
    const valid = rows
      .filter((r) => String(r['Name'] || '').trim() !== '')
      .map((r) => ({
        id: String(r['ID'] || '').trim() || `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: String(r['Name']).trim(),
        mobile: String(r['Mobile'] || ''),
        email: String(r['Email'] || ''),
        gstin: String(r['GSTIN'] || ''),
        address: String(r['Address'] || ''),
        city: String(r['City'] || ''),
        creditBalance: Number(r['Credit / Khata Balance'] || 0),
        walletBalance: Number(r['Advance Wallet Balance'] || 0),
        createdAt: now,
        updatedAt: now,
        synced: true,
      }));
    if (valid.length > 0) {
      await db.customers.bulkPut(valid);
      if (client) {
        const res = await upsertInChunks(client, 'customers', valid.map((c) => mapCustomerToCloud(c, now)));
        if (res.error) cloudErrors.push(res.error);
      }
      customersCount = valid.length;
    }
  }

  const batchSheet = wb.Sheets['Product Batches & Expiry'];
  if (batchSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(batchSheet);
    const valid = rows
      .filter((r) => String(r['Product ID'] || '').trim() !== '' && String(r['Batch No'] || '').trim() !== '')
      .map((r) => ({
        id: String(r['ID'] || '').trim() || `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        productId: String(r['Product ID']).trim(),
        batchNo: String(r['Batch No']).trim(),
        mrp: Number(r['MRP'] || 0),
        purchasePrice: Number(r['Purchase Price'] || 0),
        salePrice: Number(r['Sale Price'] || 0),
        wholesalePrice: r['Wholesale Price'] !== '' ? Number(r['Wholesale Price']) : undefined,
        stockQty: Number(r['Stock Qty'] || 0),
        expiryDate: r['Expiry Date'] ? String(r['Expiry Date']) : undefined,
        isActive: String(r['Active'] || 'Yes').toLowerCase() !== 'no',
        createdAt: now,
        updatedAt: now,
      }));
    if (valid.length > 0) {
      await db.productBatches.bulkPut(valid);
      if (client) {
        const res = await upsertInChunks(client, 'product_batches', valid.map((b) => mapBatchToCloud(b, now)));
        if (res.error) cloudErrors.push(res.error);
      }
      batchesCount = valid.length;
    }
  }

  const supplierSheet = wb.Sheets['Suppliers Ledger'];
  if (supplierSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(supplierSheet);
    const valid = rows
      .filter((r) => String(r['Name'] || '').trim() !== '')
      .map((r) => ({
        id: String(r['ID'] || '').trim() || `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: String(r['Name']).trim(),
        mobile: String(r['Mobile'] || ''),
        gstin: String(r['GSTIN'] || ''),
        address: String(r['Address'] || ''),
        balancePayable: Number(r['Balance Payable'] || 0),
        createdAt: now,
        updatedAt: now,
        synced: true,
      }));
    if (valid.length > 0) {
      await db.suppliers.bulkPut(valid);
      if (client) {
        const res = await upsertInChunks(client, 'suppliers', valid.map((s) => mapSupplierToCloud(s, now)));
        if (res.error) cloudErrors.push(res.error);
      }
      suppliersCount = valid.length;
    }
  }

  const expenseSheet = wb.Sheets['Shop Expenses'];
  if (expenseSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(expenseSheet);
    const valid = rows
      .filter((r) => String(r['Category'] || '').trim() !== '' || Number(r['Amount'] || 0) > 0)
      .map((r) => ({
        id: String(r['ID'] || '').trim() || `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: String(r['Date'] || now.slice(0, 10)),
        time: String(r['Time'] || ''),
        category: String(r['Category'] || 'Miscellaneous') as any,
        amount: Number(r['Amount'] || 0),
        paymentMode: (String(r['Payment Mode'] || 'cash').toLowerCase() === 'upi' ? 'upi' : 'cash') as 'cash' | 'upi',
        description: String(r['Description'] || ''),
        staffName: String(r['Staff'] || ''),
        createdAt: now,
        synced: true,
      }));
    if (valid.length > 0) {
      await db.shopExpenses.bulkPut(valid);
      expensesCount = valid.length;
    }
  }

  try {
    const [{ useProductStore }, { useCustomerStore }, { useBatchStore }] = await Promise.all([
      import('../store/useProductStore'),
      import('../store/useCustomerStore'),
      import('../store/useBatchStore'),
    ]);
    await Promise.all([
      useProductStore.getState().loadProducts(true),
      useCustomerStore.getState().loadCustomers(),
      useBatchStore.getState().loadBatches(),
    ]);
  } catch {
    // Store refresh fallback
  }

  await logComplianceEvent({
    action: 'MASTER_DATA_IMPORT',
    recordId: file.name,
    userId: actor?.id,
    userName: actor?.name || 'Admin',
    userRole: actor?.role || 'admin',
    reasonNote: `Imported ${productsCount} products, ${customersCount} customers, ${batchesCount} batches, ${suppliersCount} suppliers, ${expensesCount} expenses`,
  });

  if (cloudErrors.length > 0) {
    return {
      success: false,
      counts: {
        products: productsCount,
        customers: customersCount,
        batches: batchesCount,
        suppliers: suppliersCount,
        expenses: expensesCount,
      },
      message: `Saved locally, but Supabase sync had errors: ${cloudErrors.join(' | ')}`,
    };
  }

  return {
    success: true,
    counts: {
      products: productsCount,
      customers: customersCount,
      batches: batchesCount,
      suppliers: suppliersCount,
      expenses: expensesCount,
    },
    message: `Imported & synced ${productsCount} products, ${customersCount} customers, ${batchesCount} batches, ${suppliersCount} suppliers, ${expensesCount} expenses to Supabase.`,
  };
}
