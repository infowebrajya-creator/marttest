import React, { useEffect, useState, useCallback } from 'react';
import {
  ShoppingBag, X, RefreshCw, Phone, MapPin, CheckCircle2, Package, Truck, XCircle, Clock, ExternalLink
} from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabase';
import { useProductStore } from '../../store/useProductStore';
import { useSalesStore } from '../../store/useSalesStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { OnlineOrder, OnlineOrderStatus, InvoiceItem } from '../../types';

interface OnlineOrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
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

export const OnlineOrdersModal: React.FC<OnlineOrdersModalProps> = ({
  isOpen,
  onClose,
  onToast,
  onPendingCountChange
}) => {
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [tab, setTab] = useState<'active' | 'delivered' | 'cancelled'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setErrorMsg('Supabase is not connected.');
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await client
        .from('online_orders')
        .select('*, online_order_items(*)')
        .order('created_at', { ascending: false })
        .limit(100);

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
    if (!isOpen) return;
    void loadOrders();
  }, [isOpen, loadOrders]);

  const updateOrderStatus = async (order: OnlineOrder, nextStatus: OnlineOrderStatus) => {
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

      const { error } = await client.from('online_orders').update(updates).eq('id', order.id);
      if (error) throw error;

      // Deduct stock & generate POS invoice when order is marked Delivered
      if (nextStatus === 'delivered' && order.orderStatus !== 'delivered') {
        const productsById = new Map(useProductStore.getState().products.map((p) => [p.id, p]));
        const adjustStock = useProductStore.getState().adjustStock;
        for (const item of order.items) {
          try {
            await adjustStock(item.productId, -Math.abs(item.qty), `Online Order ${order.orderNumber}`);
          } catch {
            // Continue deducting remaining items even if one product ID was removed
          }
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

            const prefix = useSettingsStore.getState().shopProfile.invoicePrefix || 'INV-';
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
            console.warn('[OnlineOrdersModal] Invoice generation note:', invErr);
          }
        }

        onToast('success', 'Order Delivered & Billed', `${order.orderNumber} completed, stock deducted & invoice recorded.`);
      } else {
        onToast('info', 'Order Updated', `${order.orderNumber} marked as ${STATUS_STYLE[nextStatus].label}.`);
      }

      await loadOrders();
    } catch (err: any) {
      onToast('error', 'Update Failed', err?.message || 'Could not update order status.');
    } finally {
      setBusyId(null);
    }
  };

  if (!isOpen) return null;

  const filtered = orders.filter((o) => {
    if (tab === 'active') return ['placed', 'accepted', 'packing', 'out_for_delivery'].includes(o.orderStatus);
    if (tab === 'delivered') return o.orderStatus === 'delivered';
    return o.orderStatus === 'cancelled';
  });

  const activeCount = orders.filter((o) =>
    ['placed', 'accepted', 'packing', 'out_for_delivery'].includes(o.orderStatus)
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/65 backdrop-blur-xs font-sans">
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-[#123B70] text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4 text-[#F8CB46]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">Online Store Orders</h2>
              <p className="text-[11px] text-blue-200 truncate">
                Live orders from your Blinkit-style /shop storefront
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href="/shop"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open /shop</span>
            </a>
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              title="Refresh orders"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2 shrink-0">
          {[
            { id: 'active', label: `Active (${activeCount})` },
            { id: 'delivered', label: 'Delivered' },
            { id: 'cancelled', label: 'Cancelled' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === t.id ? 'bg-[#2563EB] text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Orders List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 bg-[#F8FAFC]">
          {errorMsg ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
              {errorMsg}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500 space-y-2">
              <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="font-bold text-slate-700">No {tab} online orders</div>
              <p>Orders placed on your /shop website will appear here automatically.</p>
            </div>
          ) : (
            filtered.map((ord) => {
              const st = STATUS_STYLE[ord.orderStatus] || STATUS_STYLE.placed;
              const isBusy = busyId === ord.id;
              return (
                <div key={ord.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-3 shadow-2xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-slate-900 font-mono">{ord.orderNumber}</span>
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${st.cls}`}>
                          {st.label}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                          {ord.paymentMode}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-3">
                        <span className="font-bold text-slate-900">{ord.customerName}</span>
                        <a href={`tel:${ord.phone}`} className="inline-flex items-center gap-1 text-blue-600 font-mono font-bold hover:underline">
                          <Phone className="w-3 h-3" /> {ord.phone}
                        </a>
                        <span className="text-[11px] text-slate-400">
                          {new Date(ord.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-base font-black text-slate-900 tabular-nums">₹{ord.grandTotal.toFixed(0)}</div>
                      <div className="text-[11px] text-slate-500">{ord.items.reduce((a, i) => a + i.qty, 0)} items</div>
                    </div>
                  </div>

                  {/* Delivery Address */}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#0C831F] shrink-0 mt-0.5" />
                    <div>
                      <strong>{ord.addressSnapshot.label}:</strong> {ord.addressSnapshot.fullAddress}
                      {ord.addressSnapshot.pincode ? ` - ${ord.addressSnapshot.pincode}` : ''}
                      {ord.notes && <div className="text-[11px] text-amber-700 mt-0.5">Note: {ord.notes}</div>}
                    </div>
                  </div>

                  {/* Items */}
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl px-3">
                    {ord.items.map((it) => (
                      <div key={it.id} className="py-1.5 flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-slate-800 truncate">
                          <strong className="text-[#2563EB]">{it.qty}×</strong> {it.productName}
                        </span>
                        <span className="font-bold tabular-nums text-slate-900 shrink-0">₹{it.totalAmount.toFixed(0)}</span>
                      </div>
                    ))}
                  </div>

                  {/* Fulfillment Action Buttons */}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {ord.orderStatus === 'placed' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateOrderStatus(ord, 'cancelled')}
                          className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateOrderStatus(ord, 'accepted')}
                          className="px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Accept Order
                        </button>
                      </>
                    )}
                    {ord.orderStatus === 'accepted' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateOrderStatus(ord, 'packing')}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Package className="w-3.5 h-3.5" /> Start Packing
                      </button>
                    )}
                    {ord.orderStatus === 'packing' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateOrderStatus(ord, 'out_for_delivery')}
                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" /> Out for Delivery
                      </button>
                    )}
                    {ord.orderStatus === 'out_for_delivery' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateOrderStatus(ord, 'delivered')}
                        className="px-4 py-1.5 rounded-lg bg-[#0C831F] hover:bg-[#096917] text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" /> Mark Delivered & Deduct Stock
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
