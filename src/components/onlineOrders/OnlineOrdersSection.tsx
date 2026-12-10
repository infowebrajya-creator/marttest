import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ShoppingBag, RefreshCw, Phone, MapPin, CheckCircle2, Package, Truck, XCircle,
  Clock, ExternalLink, Search, Printer, MessageCircle, UserCheck, Store
} from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabase';
import { useProductStore } from '../../store/useProductStore';
import { useSalesStore } from '../../store/useSalesStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { OnlineOrder, OnlineOrderStatus, InvoiceItem } from '../../types';
import { escapeHtml } from '../../utils/sanitize';

interface OnlineOrdersSectionProps {
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  onPendingCountChange?: (count: number) => void;
}

const STATUS_STYLE: Record<OnlineOrderStatus, { label: string; cls: string }> = {
  placed: { label: 'New Order', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  accepted: { label: 'Accepted', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  packing: { label: 'Packing', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  out_for_delivery: { label: 'Out for Delivery', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  delivered: { label: 'Delivered', cls: 'bg-emerald-600 text-white border-emerald-700' },
  cancelled: { label: 'Cancelled', cls: 'bg-rose-100 text-rose-700 border-rose-200' }
};

function formatTimeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export const OnlineOrdersSection: React.FC<OnlineOrdersSectionProps> = ({
  onToast,
  onPendingCountChange
}) => {
  const shopProfile = useSettingsStore((s) => s.shopProfile);
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'active' | 'placed' | 'packing' | 'out_for_delivery' | 'delivered' | 'cancelled'>('active');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'upi' | 'cod'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [packedChecks, setPackedChecks] = useState<Record<string, boolean>>({});
  const [riderDraft, setRiderDraft] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isStoreOnline, setIsStoreOnline] = useState(true);

  const loadOrders = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setErrorMsg('Supabase is not connected.');
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [{ data, error }, { data: settingsRow }] = await Promise.all([
        client
          .from('online_orders')
          .select('*, online_order_items(*)')
          .order('created_at', { ascending: false })
          .limit(200),
        client
          .from('store_settings')
          .select('delivery_settings')
          .limit(1)
          .maybeSingle()
      ]);

      if (settingsRow?.delivery_settings) {
        setIsStoreOnline(settingsRow.delivery_settings.isStoreOnline !== false);
      }

      if (error) throw error;

      const mapped: OnlineOrder[] = (data || []).map((o: any) => ({
        id: o.id,
        orderNumber: o.order_number,
        customerId: o.customer_id || undefined,
        phone: o.phone,
        customerName: o.customer_name,
        addressSnapshot: o.address_snapshot || { label: 'Home', fullAddress: '' },
        itemsTotal: Number(o.items_total || 0),
        savingsTotal: Number(o.savings_total || 0),
        deliveryFee: Number(o.delivery_fee || 0),
        handlingFee: Number(o.handling_fee || 0),
        tipAmount: Number(o.tip_amount || 0),
        grandTotal: Number(o.grand_total || 0),
        paymentMode: o.payment_mode || 'cod',
        paymentStatus: o.payment_status || 'pending',
        paymentRef: o.payment_ref || undefined,
        orderStatus: o.order_status || 'placed',
        etaMinutes: Number(o.eta_minutes || 20),
        assignedRider: o.assigned_rider || undefined,
        invoiceId: o.invoice_id || undefined,
        notes: o.notes || undefined,
        items: (o.online_order_items || []).map((it: any) => ({
          id: it.id,
          orderId: it.order_id,
          productId: it.product_id,
          productName: it.product_name,
          sku: it.sku || undefined,
          unit: it.unit || 'Pcs',
          packInfo: it.pack_info || '1*1',
          imageUrl: it.image_url || undefined,
          qty: Number(it.qty || 1),
          mrp: Number(it.mrp || 0),
          unitRate: Number(it.unit_rate || 0),
          totalAmount: Number(it.total_amount || 0)
        })),
        createdAt: o.created_at,
        updatedAt: o.updated_at
      }));

      setOrders(mapped);
      const pending = mapped.filter((o) =>
        ['placed', 'accepted', 'packing', 'out_for_delivery'].includes(o.orderStatus)
      ).length;
      onPendingCountChange?.(pending);
    } catch (err: any) {
      setErrorMsg(
        err?.message?.includes('online_orders')
          ? 'Run the Phase 1 SQL migration in Supabase to enable Online Orders.'
          : err?.message || 'Failed to load online orders.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadOrders();
    const client = getSupabaseClient();
    if (!client) return;
    const ch = client
      .channel('online-orders-section-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'online_orders' }, () => {
        void loadOrders();
      })
      .subscribe();
    return () => {
      void client.removeChannel(ch);
    };
  }, [loadOrders]);

  const kpis = useMemo(() => {
    const todayStr = new Date().toLocaleDateString('en-CA');
    let newCount = 0;
    let packingCount = 0;
    let outCount = 0;
    let deliveredTodayCount = 0;
    let deliveredTodayTotal = 0;

    for (const o of orders) {
      if (o.orderStatus === 'placed') newCount++;
      else if (o.orderStatus === 'accepted' || o.orderStatus === 'packing') packingCount++;
      else if (o.orderStatus === 'out_for_delivery') outCount++;
      else if (o.orderStatus === 'delivered') {
        const d = new Date(o.createdAt).toLocaleDateString('en-CA');
        if (d === todayStr) {
          deliveredTodayCount++;
          deliveredTodayTotal += o.grandTotal;
        }
      }
    }
    return { newCount, packingCount, outCount, deliveredTodayCount, deliveredTodayTotal };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter === 'active') {
        if (!['placed', 'accepted', 'packing', 'out_for_delivery'].includes(o.orderStatus)) return false;
      } else if (statusFilter === 'packing') {
        if (o.orderStatus !== 'accepted' && o.orderStatus !== 'packing') return false;
      } else if (o.orderStatus !== statusFilter) {
        return false;
      }

      if (paymentFilter !== 'all' && o.paymentMode !== paymentFilter) return false;

      if (q) {
        const hay = `${o.orderNumber} ${o.customerName} ${o.phone} ${o.addressSnapshot.fullAddress} ${o.addressSnapshot.pincode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, statusFilter, paymentFilter, searchQuery]);

  const selectedOrder = useMemo(() => {
    if (selectedOrderId) {
      const found = filteredOrders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return filteredOrders[0] || null;
  }, [filteredOrders, selectedOrderId]);

  useEffect(() => {
    setRiderDraft(selectedOrder?.assignedRider || '');
    setShowCancelBox(false);
    setCancelReason('');
  }, [selectedOrder?.id, selectedOrder?.assignedRider]);

  const handleToggleStoreOnline = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const nextVal = !isStoreOnline;
    setIsStoreOnline(nextVal);
    try {
      const { data: existing } = await client
        .from('store_settings')
        .select('id, delivery_settings')
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        await client
          .from('store_settings')
          .update({
            delivery_settings: { ...(existing.delivery_settings || {}), isStoreOnline: nextVal },
            updated_at: new Date().toISOString()
          })
          .eq('id', existing.id);
      }
      onToast('info', nextVal ? 'Online Store Opened' : 'Online Store Paused', nextVal ? '/shop is now accepting orders.' : 'New online orders paused.');
    } catch (err: any) {
      setIsStoreOnline(!nextVal);
      onToast('error', 'Update Failed', err?.message || 'Could not update store status.');
    }
  };

  const handleAssignRider = async (order: OnlineOrder) => {
    const client = getSupabaseClient();
    if (!client) return;
    const trimmed = riderDraft.trim();
    try {
      await client
        .from('online_orders')
        .update({ assigned_rider: trimmed || null, updated_at: new Date().toISOString() })
        .eq('id', order.id);
      onToast('success', 'Rider Assigned', trimmed ? `Assigned to ${trimmed}` : 'Rider cleared.');
      await loadOrders();
    } catch (err: any) {
      onToast('error', 'Failed', err?.message || 'Could not assign rider.');
    }
  };

  const updateOrderStatus = async (order: OnlineOrder, nextStatus: OnlineOrderStatus, reason?: string) => {
    const client = getSupabaseClient();
    if (!client) return;
    setBusyId(order.id);
    try {
      const now = new Date().toISOString();
      const updates: Record<string, any> = {
        order_status: nextStatus,
        updated_at: now
      };
      if (nextStatus === 'delivered') {
        updates.payment_status = 'paid';
      }
      if (nextStatus === 'cancelled' && reason?.trim()) {
        updates.notes = order.notes ? `${order.notes} | Cancelled: ${reason.trim()}` : `Cancelled: ${reason.trim()}`;
      }

      const { error } = await client.from('online_orders').update(updates).eq('id', order.id);
      if (error) throw error;

      if (nextStatus === 'delivered' && order.orderStatus !== 'delivered') {
        const productsById = new Map(useProductStore.getState().products.map((p) => [p.id, p]));
        const adjustStock = useProductStore.getState().adjustStock;
        for (const item of order.items) {
          try {
            await adjustStock(item.productId, -Math.abs(item.qty), `Online Order ${order.orderNumber}`);
          } catch {}
        }

        if (!order.invoiceId) {
          try {
            const invoiceItems: InvoiceItem[] = order.items.map((it) => {
              const prod = productsById.get(it.productId);
              return {
                id: it.id || `invitem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                productId: it.productId,
                productName: it.productName,
                sku: it.sku || prod?.sku || '',
                barcode: prod?.barcode || '',
                hsnCode: prod?.hsnCode || '4820',
                pack: it.packInfo || prod?.packInfo || '1*1',
                unit: (it.unit as any) || prod?.unit || 'Pcs',
                qty: it.qty,
                freeQty: 0,
                mrp: it.mrp,
                unitRate: it.unitRate,
                schemeDiscountPct: 0,
                schemeDiscountAmount: 0,
                addlDiscountPct: 0,
                addlDiscountAmount: 0,
                discountPct: 0,
                discountAmount: 0,
                gstRate: prod?.gstRate ?? 0,
                taxType: prod?.taxType || 'inclusive',
                taxableAmount: it.totalAmount,
                cgstAmount: 0,
                sgstAmount: 0,
                igstAmount: 0,
                totalAmount: it.totalAmount,
                availableStock: prod?.stockQty ?? 0
              };
            });

            const prefix = shopProfile.invoicePrefix || 'INV-';
            const createdInv = await useSalesStore.getState().createCompletedInvoice(
              {
                invoiceType: 'simple',
                customerName: order.customerName,
                customerMobile: order.phone,
                customerAddress: order.addressSnapshot.fullAddress,
                items: invoiceItems,
                subtotal: order.itemsTotal,
                totalDiscount: 0,
                totalGst: 0,
                cgstTotal: 0,
                sgstTotal: 0,
                igstTotal: 0,
                freightAmount: order.deliveryFee + order.handlingFee + order.tipAmount,
                roundOff: 0,
                netPayable: order.grandTotal,
                paymentMode: order.paymentMode === 'upi' ? 'upi' : 'cash',
                paidAmount: order.grandTotal,
                balanceAmount: 0,
                isInterstate: false,
                notes: `Online Order ${order.orderNumber}`
              },
              prefix
            );
            await client.from('online_orders').update({ invoice_id: createdInv.id }).eq('id', order.id);
          } catch (invErr) {
            console.warn('[OnlineOrdersSection] Invoice creation note:', invErr);
          }
        }
        onToast('success', 'Order Delivered & Billed', `${order.orderNumber} completed, stock deducted & invoice recorded.`);
      } else {
        onToast('info', 'Order Updated', `${order.orderNumber} marked as ${STATUS_STYLE[nextStatus].label}.`);
      }

      setShowCancelBox(false);
      await loadOrders();
    } catch (err: any) {
      onToast('error', 'Update Failed', err?.message || 'Could not update order status.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePrintSlip = (order: OnlineOrder) => {
    const win = window.open('', '_blank', 'width=380,height=640');
    if (!win) {
      onToast('error', 'Popup Blocked', 'Allow popups to print packing slip.');
      return;
    }
    const itemsHtml = order.items
      .map(
        (it) =>
          `<tr><td style="padding:4px 0;">${it.qty}× ${escapeHtml(it.productName)}</td><td style="text-align:right;font-family:monospace;">₹${it.totalAmount.toFixed(0)}</td></tr>`
      )
      .join('');
    win.document.write(`
      <html><head><title>Packing Slip ${escapeHtml(order.orderNumber)}</title></head>
      <body style="font-family:system-ui,sans-serif;width:300px;margin:0 auto;padding:12px;font-size:12px;">
        <h3 style="margin:0 0 4px 0;text-align:center;">${escapeHtml(shopProfile.shopName || 'Saukhya Mart')}</h3>
        <div style="text-align:center;font-size:11px;color:#555;margin-bottom:8px;">ONLINE ORDER PACKING SLIP</div>
        <hr/>
        <div><strong>Order:</strong> ${escapeHtml(order.orderNumber)}</div>
        <div><strong>Customer:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.phone)})</div>
        <div><strong>Address:</strong> ${escapeHtml(order.addressSnapshot.label)} - ${escapeHtml(order.addressSnapshot.fullAddress)} ${escapeHtml(order.addressSnapshot.pincode || '')}</div>
        <div><strong>Payment:</strong> ${escapeHtml(order.paymentMode.toUpperCase())} (${escapeHtml(order.paymentStatus.toUpperCase())})</div>
        ${order.assignedRider ? `<div><strong>Rider:</strong> ${escapeHtml(order.assignedRider)}</div>` : ''}
        <hr/>
        <table style="width:100%;border-collapse:collapse;">${itemsHtml}</table>
        <hr/>
        <div style="display:flex;justify-content:space-between;font-weight:bold;font-size:14px;">
          <span>GRAND TOTAL</span><span>₹${order.grandTotal.toFixed(0)}</span>
        </div>
        <script>window.onload=function(){window.print();}</script>
      </body></html>
    `);
    win.document.close();
  };

  const getWhatsAppUrl = (order: OnlineOrder) => {
    const cleanPhone = order.phone.replace(/\D/g, '').slice(-10);
    const statusText = STATUS_STYLE[order.orderStatus]?.label || order.orderStatus;
    const msg = `Hi ${order.customerName}, your ${shopProfile.shopName || 'Saukhya Mart'} order ${order.orderNumber} (₹${order.grandTotal.toFixed(0)}) is now *${statusText}*!`;
    return `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="flex flex-col gap-3 font-sans text-[#172B4D] pb-24 md:pb-4">
      {/* Top Header & Store Controls */}
      <div className="bg-white border border-[#D8E1EC] rounded-xl p-3 sm:p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0C831F] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#172B4D]">Online Store Orders</h2>
            <p className="text-[11px] sm:text-xs text-[#64748B]">
              Accept, pack, assign riders & auto-bill orders from your <span className="font-mono font-bold">/shop</span> storefront
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleStoreOnline()}
            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              isStoreOnline
                ? 'bg-emerald-50 text-[#0C831F] border-emerald-200 hover:bg-emerald-100'
                : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>{isStoreOnline ? 'Store Online' : 'Store Paused'}</span>
          </button>

          <a
            href="/shop"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-[#0C831F] hover:bg-[#096917] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open /shop</span>
          </a>

          <button
            type="button"
            onClick={() => void loadOrders()}
            className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Refresh orders"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-white border border-blue-200 rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-extrabold text-blue-600 uppercase">New Orders</div>
            <div className="text-xl font-black text-blue-900 tabular-nums mt-0.5">{kpis.newCount}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <ShoppingBag className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-extrabold text-amber-700 uppercase">Packing</div>
            <div className="text-xl font-black text-amber-900 tabular-nums mt-0.5">{kpis.packingCount}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
            <Package className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white border border-indigo-200 rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-extrabold text-indigo-700 uppercase">Out for Delivery</div>
            <div className="text-xl font-black text-indigo-900 tabular-nums mt-0.5">{kpis.outCount}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Truck className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-extrabold text-emerald-700 uppercase">Delivered Today</div>
            <div className="text-xl font-black text-emerald-900 tabular-nums mt-0.5">
              {kpis.deliveredTodayCount}{' '}
              <span className="text-xs font-bold text-emerald-700">(₹{kpis.deliveredTodayTotal.toFixed(0)})</span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-[#0C831F] flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-[#D8E1EC] rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'active', label: 'Active Queue' },
            { id: 'placed', label: 'New' },
            { id: 'packing', label: 'Packing' },
            { id: 'out_for_delivery', label: 'Out for Delivery' },
            { id: 'delivered', label: 'Delivered' },
            { id: 'cancelled', label: 'Cancelled' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusFilter(t.id as any)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                statusFilter === t.id ? 'bg-[#2563EB] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, name, phone, pincode..."
              className="w-full pl-8 pr-3 py-1.5 bg-[#F8FAFC] border border-[#D8E1EC] rounded-lg text-xs focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as any)}
            className="px-2.5 py-1.5 bg-[#F8FAFC] border border-[#D8E1EC] rounded-lg text-xs font-bold text-slate-700 cursor-pointer"
          >
            <option value="all">All Pay</option>
            <option value="upi">UPI</option>
            <option value="cod">COD</option>
          </select>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
          {errorMsg}
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Left: Order Queue List */}
        <div className="lg:col-span-5 bg-white border border-[#D8E1EC] rounded-xl overflow-hidden">
          {filteredOrders.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500 space-y-2 px-4">
              <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="font-bold text-slate-700">No orders in this view</div>
              <p>Orders placed on your /shop storefront will appear here in real time.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {filteredOrders.map((ord) => {
                const st = STATUS_STYLE[ord.orderStatus] || STATUS_STYLE.placed;
                const isSel = selectedOrder?.id === ord.id;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => setSelectedOrderId(ord.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      isSel ? 'bg-blue-50/70 border-l-4 border-[#2563EB]' : 'hover:bg-slate-50 border-l-4 border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black font-mono text-slate-900">{ord.orderNumber}</span>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${st.cls}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <span className="text-xs font-bold text-slate-800 truncate">{ord.customerName}</span>
                      <span className="text-sm font-black text-slate-900 tabular-nums">₹{ord.grandTotal.toFixed(0)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-slate-500">
                      <span>
                        {ord.items.reduce((a, i) => a + i.qty, 0)} items • {ord.paymentMode.toUpperCase()}
                      </span>
                      <span>{formatTimeAgo(ord.createdAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Order Inspector & Fulfillment Controls */}
        <div className="lg:col-span-7 bg-white border border-[#D8E1EC] rounded-xl p-4">
          {!selectedOrder ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Select an order from the queue to inspect items, assign a rider, or update status.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Order Header */}
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-black font-mono text-slate-900">{selectedOrder.orderNumber}</h3>
                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${STATUS_STYLE[selectedOrder.orderStatus].cls}`}>
                      {STATUS_STYLE[selectedOrder.orderStatus].label}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                      {selectedOrder.paymentMode} • {selectedOrder.paymentStatus}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Placed {new Date(selectedOrder.createdAt).toLocaleString('en-IN')} • ETA {selectedOrder.etaMinutes} mins
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePrintSlip(selectedOrder)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Slip
                  </button>
                  <a
                    href={getWhatsAppUrl(selectedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[#0C831F] hover:bg-emerald-100 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                </div>
              </div>

              {/* Customer & Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase text-slate-400">Customer</div>
                  <div className="font-black text-slate-900">{selectedOrder.customerName}</div>
                  <a href={`tel:${selectedOrder.phone}`} className="inline-flex items-center gap-1 font-mono font-bold text-blue-600 hover:underline">
                    <Phone className="w-3 h-3" /> {selectedOrder.phone}
                  </a>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#0C831F]" /> Delivery Address
                  </div>
                  <div className="font-bold text-slate-900">{selectedOrder.addressSnapshot.label}</div>
                  <div className="text-slate-600">
                    {selectedOrder.addressSnapshot.fullAddress}
                    {selectedOrder.addressSnapshot.pincode ? ` - ${selectedOrder.addressSnapshot.pincode}` : ''}
                  </div>
                  {selectedOrder.notes && (
                    <div className="text-[11px] font-semibold text-amber-700 pt-0.5">Note: {selectedOrder.notes}</div>
                  )}
                </div>
              </div>

              {/* Interactive Packing Checklist */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs font-extrabold text-slate-700">
                  <span>Packing Checklist ({selectedOrder.items.length} items)</span>
                  <span className="tabular-nums">Items Total: ₹{selectedOrder.itemsTotal.toFixed(0)}</span>
                </div>
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {selectedOrder.items.map((it) => {
                    const checked = Boolean(packedChecks[`${selectedOrder.id}_${it.id}`]);
                    return (
                      <label
                        key={it.id}
                        className={`px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer ${
                          checked ? 'bg-emerald-50/50 text-slate-500 line-through' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setPackedChecks((prev) => ({
                                ...prev,
                                [`${selectedOrder.id}_${it.id}`]: e.target.checked
                              }))
                            }
                            className="w-4 h-4 accent-[#0C831F]"
                          />
                          <span className="font-black text-[#2563EB] shrink-0">{it.qty}×</span>
                          <span className="font-semibold text-slate-800 truncate">{it.productName}</span>
                        </div>
                        <span className="font-bold tabular-nums text-slate-900 shrink-0">₹{it.totalAmount.toFixed(0)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Assign Rider & Bill Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-600" /> Assign Delivery Rider
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={riderDraft}
                      onChange={(e) => setRiderDraft(e.target.value)}
                      placeholder="Rider name / phone..."
                      className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-[#2563EB]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAssignRider(selectedOrder)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-0.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Delivery + Handling + Tip</span>
                    <span className="tabular-nums">
                      ₹{(selectedOrder.deliveryFee + selectedOrder.handlingFee + selectedOrder.tipAmount).toFixed(0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-black text-slate-900">
                    <span>Grand Total</span>
                    <span className="tabular-nums">₹{selectedOrder.grandTotal.toFixed(0)}</span>
                  </div>
                </div>
              </div>

              {/* Cancel Reason Box */}
              {showCancelBox && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2 text-xs">
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Reason for cancellation (e.g. Out of stock / Customer requested)..."
                    className="w-full px-3 py-1.5 bg-white border border-rose-300 rounded-lg focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCancelBox(false)}
                      className="px-3 py-1 rounded-lg bg-white border border-slate-300 font-bold cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selectedOrder.id}
                      onClick={() => void updateOrderStatus(selectedOrder, 'cancelled', cancelReason)}
                      className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      Confirm Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Fulfillment Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div>
                  {['placed', 'accepted', 'packing'].includes(selectedOrder.orderStatus) && !showCancelBox && (
                    <button
                      type="button"
                      onClick={() => setShowCancelBox(true)}
                      className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel Order
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {selectedOrder.orderStatus === 'placed' && (
                    <button
                      type="button"
                      disabled={busyId === selectedOrder.id}
                      onClick={() => void updateOrderStatus(selectedOrder, 'accepted')}
                      className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Accept Order
                    </button>
                  )}
                  {selectedOrder.orderStatus === 'accepted' && (
                    <button
                      type="button"
                      disabled={busyId === selectedOrder.id}
                      onClick={() => void updateOrderStatus(selectedOrder, 'packing')}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Package className="w-4 h-4" /> Start Packing
                    </button>
                  )}
                  {selectedOrder.orderStatus === 'packing' && (
                    <button
                      type="button"
                      disabled={busyId === selectedOrder.id}
                      onClick={() => void updateOrderStatus(selectedOrder, 'out_for_delivery')}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Truck className="w-4 h-4" /> Out for Delivery
                    </button>
                  )}
                  {selectedOrder.orderStatus === 'out_for_delivery' && (
                    <button
                      type="button"
                      disabled={busyId === selectedOrder.id}
                      onClick={() => void updateOrderStatus(selectedOrder, 'delivered')}
                      className="px-5 py-2 rounded-xl bg-[#0C831F] hover:bg-[#096917] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Clock className="w-4 h-4" /> Mark Delivered & Generate Invoice
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
