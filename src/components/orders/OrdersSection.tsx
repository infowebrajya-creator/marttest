import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Truck,
  Clock,
  Search,
  RefreshCw,
  Phone,
  MapPin,
  Printer,
  Banknote,
  AlertTriangle,
  ShoppingBag,
  ExternalLink,
  Users,
} from 'lucide-react';
import { OnlineCustomersPanel } from './OnlineCustomersPanel';
import { useOnlineOrderStore } from '../../store/useOnlineOrderStore';
import { useProductStore } from '../../store/useProductStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useBillingStore } from '../../store/useBillingStore';
import { useStaffStore } from '../../store/useStaffStore';
import type { OnlineOrder, OnlineOrderStatus } from '../../types';

interface OrdersSectionProps {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
  onOrderAccepted?: (order: OnlineOrder) => void;
}

type FilterTab = 'pending' | 'in_progress' | 'delivered' | 'all';

const STATUS_META: Record<
  OnlineOrderStatus,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  pending: {
    label: 'New Order',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  accepted: {
    label: 'Accepted',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  packing: {
    label: 'Packing',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  ready_for_pickup: {
    label: 'Ready for Partner',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    icon: <Truck className="w-3.5 h-3.5" />,
  },
  delivered: {
    label: 'Delivered (COD Paid)',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  declined: {
    label: 'Declined',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: <XCircle className="w-3.5 h-3.5" />,
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: <XCircle className="w-3.5 h-3.5" />,
  },
};

const QUICK_DECLINE_REASONS = [
  'Item out of stock',
  'Outside delivery area',
  'Customer unreachable on phone',
  'Shop closed for delivery',
];

function formatMoney(n: number) {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export const OrdersSection: React.FC<OrdersSectionProps> = ({ onToast, onOrderAccepted }) => {
  const { orders, isLoading, error, loadOrders, transitionOrderStatus, assignOrderStaff } = useOnlineOrderStore();
  const products = useProductStore((s) => s.products);
  const user = useAuthStore((s) => s.user);
  const shopProfile = useSettingsStore((s) => s.shopProfile);
  const staffUsers = useStaffStore((s) => s.staff);
  const loadStaff = useStaffStore((s) => s.loadStaff);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const packers = useMemo(
    () => staffUsers.filter((s) => s.role === 'picker' && s.isActive !== false),
    [staffUsers]
  );
  const deliveryPartners = useMemo(
    () => staffUsers.filter((s) => s.role === 'delivery_partner' && s.isActive !== false),
    [staffUsers]
  );

  const [subView, setSubView] = useState<'orders' | 'customers'>('orders');
  const [activeTab, setActiveTab] = useState<FilterTab>('pending');
  const [didAutoSelectTab, setDidAutoSelectTab] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const [declineModalOrder, setDeclineModalOrder] = useState<OnlineOrder | null>(null);
  const [declineReason, setDeclineReason] = useState(QUICK_DECLINE_REASONS[0]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // Smart default: if there are no pending orders on initial load, show In Progress or All automatically
  useEffect(() => {
    if (didAutoSelectTab || isLoading || orders.length === 0) return;
    const hasPending = orders.some((o) => o.status === 'pending');
    const hasInProgress = orders.some(
      (o) => o.status === 'accepted' || o.status === 'packing' || o.status === 'out_for_delivery'
    );
    if (!hasPending) {
      setActiveTab(hasInProgress ? 'in_progress' : 'all');
    }
    setDidAutoSelectTab(true);
  }, [orders, isLoading, didAutoSelectTab]);

  const productStockMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) map.set(p.id, p.stockQty);
    return map;
  }, [products]);

  const counts = useMemo(
    () => ({
      pending: orders.filter((o) => o.status === 'pending').length,
      in_progress: orders.filter(
        (o) =>
          o.status === 'accepted' ||
          o.status === 'packing' ||
          o.status === 'ready_for_pickup' ||
          o.status === 'out_for_delivery'
      ).length,
      delivered: orders.filter((o) => o.status === 'delivered').length,
      all: orders.length,
    }),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (activeTab === 'pending' && o.status !== 'pending') return false;
      if (
        activeTab === 'in_progress' &&
        o.status !== 'accepted' &&
        o.status !== 'packing' &&
        o.status !== 'ready_for_pickup' &&
        o.status !== 'out_for_delivery'
      ) {
        return false;
      }
      if (activeTab === 'delivered' && o.status !== 'delivered') return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerMobile.toLowerCase().includes(q) ||
        (o.deliveryAddress.city || '').toLowerCase().includes(q)
      );
    });
  }, [orders, activeTab, searchQuery]);

  const selectedOrder = useMemo(() => {
    if (filteredOrders.length === 0) return null;
    return filteredOrders.find((o) => o.id === selectedOrderId) || filteredOrders[0];
  }, [filteredOrders, selectedOrderId]);

  const handleStatusChange = async (order: OnlineOrder, nextStatus: OnlineOrderStatus, reason?: string) => {
    setBusyOrderId(order.id);
    const res = await transitionOrderStatus({
      orderId: order.id,
      nextStatus,
      staffId: user?.id,
      staffName: user?.name || user?.email || 'POS Staff',
      reason,
    });
    setBusyOrderId(null);

    if (!res.success) {
      onToast('error', res.error || 'Failed to update order status');
      return;
    }

    onToast('success', `Order ${order.orderNumber} updated`, `Marked as ${STATUS_META[nextStatus].label}`);

    if (nextStatus === 'accepted') {
      onOrderAccepted?.(res.order || { ...order, status: 'accepted' });
    } else if (nextStatus === 'out_for_delivery' || nextStatus === 'cancelled') {
      useBillingStore.getState().closeOnlineOrderCart(order.id);
    }
  };

  const handlePrintSlip = (order: OnlineOrder) => {
    const win = window.open('', '_blank', 'width=420,height=680');
    if (!win) {
      onToast('error', 'Popup blocked', 'Please allow popups to print packing slip');
      return;
    }
    const addr = order.deliveryAddress;
    const rows = order.items
      .map(
        (item) => `
        <tr>
          <td style="padding:4px 0;border-bottom:1px dashed #ddd;">
            <div style="font-weight:600;">${item.productName}</div>
            <div style="font-size:11px;color:#555;">SKU: ${item.sku}</div>
          </td>
          <td style="padding:4px 6px;text-align:center;border-bottom:1px dashed #ddd;">${item.qty} ${item.unit}</td>
          <td style="padding:4px 0;text-align:right;border-bottom:1px dashed #ddd;">₹${item.lineTotal.toFixed(2)}</td>
        </tr>`
      )
      .join('');

    win.document.write(`
      <!doctype html>
      <html>
      <head>
        <title>COD Slip - ${order.orderNumber}</title>
        <style>
          body { font-family: system-ui, -apple-system, sans-serif; padding: 16px; color: #111; max-width: 360px; margin: 0 auto; }
          h2 { margin: 0 0 4px; font-size: 16px; }
          .muted { color: #555; font-size: 12px; }
          .box { border: 1px solid #ccc; border-radius: 6px; padding: 10px; margin: 10px 0; font-size: 12px; }
          .cod { background: #111; color: #fff; padding: 6px 10px; font-weight: 700; text-align: center; border-radius: 4px; margin: 10px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { text-align: left; border-bottom: 1px solid #111; padding-bottom: 4px; }
          .total { font-size: 15px; font-weight: 800; text-align: right; margin-top: 10px; }
        </style>
      </head>
      <body>
        <h2>${shopProfile?.shopName || 'WebRajya Store'}</h2>
        <div class="muted">Online COD Order • ${order.orderNumber}</div>
        <div class="muted">${new Date(order.createdAt).toLocaleString('en-IN')}</div>
        <div class="cod">COLLECT CASH: ₹${order.netPayable.toFixed(2)}</div>
        <div class="box">
          <strong>Deliver To:</strong><br/>
          ${addr.recipientName} (${addr.mobile})<br/>
          ${addr.addressLine1}${addr.addressLine2 ? ', ' + addr.addressLine2 : ''}<br/>
          ${addr.landmark ? 'Landmark: ' + addr.landmark + '<br/>' : ''}
          ${addr.city}${addr.state ? ', ' + addr.state : ''} - ${addr.pincode}
          ${order.customerNotes ? '<br/><em>Note: ' + order.customerNotes + '</em>' : ''}
        </div>
        <table>
          <thead><tr><th>Item</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Total</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="total">Net Payable (COD): ₹${order.netPayable.toFixed(2)}</div>
        <script>window.onload = () => { window.print(); }</script>
      </body>
      </html>
    `);
    win.document.close();
  };

  const tabs: { id: FilterTab; label: string; count: number }[] = [
    { id: 'pending', label: 'New Orders', count: counts.pending },
    { id: 'in_progress', label: 'In Progress', count: counts.in_progress },
    { id: 'delivered', label: 'Completed', count: counts.delivered },
    { id: 'all', label: 'All Orders', count: counts.all },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#2161E8] flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-[#10213F]">Online COD Orders</h2>
                {counts.pending > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 animate-pulse">
                    {counts.pending} New
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">1-click accept, dispatch, and collect COD cash.</p>
            </div>
          </div>

          {/* Sub-Tab Switcher: COD Orders vs Online Customers */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setSubView('orders')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                subView === 'orders' ? 'bg-white text-[#10213F] shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              COD Orders
            </button>
            <button
              type="button"
              onClick={() => setSubView('customers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                subView === 'customers' ? 'bg-white text-[#10213F] shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Online Customers
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, name, phone..."
              className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none w-56"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <a
            href="/store"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#0C831F] hover:bg-[#0a6d19] text-white"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Store
          </a>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {subView === 'customers' ? (
        <OnlineCustomersPanel
          orders={orders}
          onViewCustomerOrders={(term) => {
            setSearchQuery(term);
            setActiveTab('all');
            setSubView('orders');
          }}
        />
      ) : (
        <>
      {/* 4 Simple Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#2161E8] text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main List + Detail */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center">
          <ShoppingBag className="w-9 h-9 text-slate-300 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-slate-700">No orders here</h3>
          <p className="text-xs text-slate-500 mt-1">New Cash-on-Delivery orders will appear here automatically.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Cards with 1-Click Inline Actions */}
          <div className="lg:col-span-5 space-y-2.5 max-h-[72vh] overflow-y-auto pr-1">
            {filteredOrders.map((order) => {
              const meta = STATUS_META[order.status];
              const isSelected = selectedOrder?.id === order.id;
              const isBusy = busyOrderId === order.id;

              return (
                <div
                  key={order.id}
                  onClick={() => setSelectedOrderId(order.id)}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                    isSelected
                      ? 'bg-blue-50/70 border-[#2161E8] shadow-xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-[#10213F]">{order.orderNumber}</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          COD
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-800 mt-0.5">{order.customerName}</p>
                      <p className="text-[11px] text-slate-500">
                        {order.customerMobile} • {order.items.length} item{order.items.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-[#10213F]">{formatMoney(order.netPayable)}</div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border mt-1 ${meta.badgeClass}`}
                      >
                        {meta.icon}
                        {meta.label}
                      </span>
                    </div>
                  </div>

                  {/* Quick 1-Click Action Buttons directly on the card */}
                  {order.status === 'pending' && (
                    <div className="flex items-center gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(order, 'accepted')}
                        className="flex-1 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        ✓ Accept
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setDeclineReason(QUICK_DECLINE_REASONS[0]);
                          setDeclineModalOrder(order);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        ✕ Decline
                      </button>
                    </div>
                  )}

                  {(order.status === 'accepted' || order.status === 'packing' || order.status === 'ready_for_pickup') && (
                    <div className="pt-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(order, 'out_for_delivery')}
                        className="w-full py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        🚚 Send Out for Delivery
                      </button>
                    </div>
                  )}

                  {order.status === 'out_for_delivery' && (
                    <div className="pt-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(order, 'delivered')}
                        className="w-full py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        💵 Mark Delivered (COD Paid)
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right Detail Panel */}
          {selectedOrder && (
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black text-[#10213F]">{selectedOrder.orderNumber}</h3>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                        STATUS_META[selectedOrder.status].badgeClass
                      }`}
                    >
                      {STATUS_META[selectedOrder.status].icon}
                      {STATUS_META[selectedOrder.status].label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {new Date(selectedOrder.createdAt).toLocaleString('en-IN')}
                    {selectedOrder.pickerName ? ` • Picker: ${selectedOrder.pickerName}` : ''}
                    {selectedOrder.deliveryPartnerName ? ` • Partner: ${selectedOrder.deliveryPartnerName}` : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handlePrintSlip(selectedOrder)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Slip
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Customer</div>
                  <div className="text-sm font-bold text-slate-800">{selectedOrder.customerName}</div>
                  <a
                    href={`tel:${selectedOrder.customerMobile}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2161E8] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {selectedOrder.customerMobile}
                  </a>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 pt-1">
                    <Banknote className="w-3.5 h-3.5" />
                    Cash on Delivery ({formatMoney(selectedOrder.netPayable)})
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Address</div>
                  <div className="flex items-start gap-1.5 text-xs text-slate-700">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <div>{selectedOrder.deliveryAddress.addressLine1}</div>
                      {selectedOrder.deliveryAddress.landmark && (
                        <div className="text-slate-500">Landmark: {selectedOrder.deliveryAddress.landmark}</div>
                      )}
                      <div>
                        {selectedOrder.deliveryAddress.city} - {selectedOrder.deliveryAddress.pincode}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {selectedOrder.customerNotes && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <strong>Note:</strong> {selectedOrder.customerNotes}
                </div>
              )}

              {selectedOrder.declineReason && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                  <strong>Reason:</strong> {selectedOrder.declineReason}
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="text-left px-3 py-2">Product</th>
                      <th className="text-center px-3 py-2">Qty</th>
                      <th className="text-center px-3 py-2">Stock</th>
                      <th className="text-right px-3 py-2">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedOrder.items.map((item) => {
                      const currentStock = productStockMap.get(item.productId);
                      const lowStock = currentStock !== undefined && currentStock < item.qty;
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5 font-bold text-slate-800">{item.productName}</td>
                          <td className="px-3 py-2.5 text-center font-bold">
                            {item.qty} {item.unit}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {currentStock === undefined ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  lowStock ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {currentStock} {item.unit}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold">{formatMoney(item.lineTotal)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-500">
                  Items: {formatMoney(selectedOrder.subtotal)}
                  {selectedOrder.deliveryFee > 0 ? ` + Delivery/Handling: ${formatMoney(selectedOrder.deliveryFee)}` : ''}
                </div>
                <div className="text-base font-black text-[#10213F]">
                  Total COD: {formatMoney(selectedOrder.netPayable)}
                </div>
              </div>

              {/* Simplified Primary Action Bar */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {selectedOrder.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() => {
                        setDeclineReason(QUICK_DECLINE_REASONS[0]);
                        setDeclineModalOrder(selectedOrder);
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                    >
                      ✕ Decline
                    </button>
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() => void handleStatusChange(selectedOrder, 'accepted')}
                      className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                    >
                      ✓ Accept Order
                    </button>
                  </>
                )}

                {(selectedOrder.status === 'accepted' || selectedOrder.status === 'packing' || selectedOrder.status === 'ready_for_pickup' || selectedOrder.status === 'out_for_delivery') && (
                  <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-2 mb-1 border-b border-slate-100">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Assign Packer
                      </label>
                      <select
                        value={selectedOrder.pickerId || ''}
                        onChange={async (e) => {
                          const id = e.target.value || null;
                          const staff = packers.find((p) => p.id === id);
                          const res = await assignOrderStaff({
                            orderId: selectedOrder.id,
                            role: 'picker',
                            staffId: id,
                            staffName: staff?.name || null,
                          });
                          if (res.success) {
                            onToast('success', 'Packer Assigned', staff ? `Assigned to ${staff.name}` : 'Unassigned');
                          } else {
                            onToast('error', 'Assign Failed', res.error);
                          }
                        }}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
                      >
                        <option value="">Any Available Packer</option>
                        {packers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Assign Delivery Partner
                      </label>
                      <select
                        value={selectedOrder.deliveryPartnerId || ''}
                        onChange={async (e) => {
                          const id = e.target.value || null;
                          const staff = deliveryPartners.find((p) => p.id === id);
                          const res = await assignOrderStaff({
                            orderId: selectedOrder.id,
                            role: 'delivery_partner',
                            staffId: id,
                            staffName: staff?.name || null,
                          });
                          if (res.success) {
                            onToast('success', 'Partner Assigned', staff ? `Assigned to ${staff.name}` : 'Unassigned');
                          } else {
                            onToast('error', 'Assign Failed', res.error);
                          }
                        }}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
                      >
                        <option value="">Any Available Partner</option>
                        {deliveryPartners.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {(selectedOrder.status === 'accepted' || selectedOrder.status === 'packing' || selectedOrder.status === 'ready_for_pickup') && (
                  <>
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() => void handleStatusChange(selectedOrder, 'cancelled', 'Cancelled by store')}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      Cancel &amp; Restore Stock
                    </button>
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() => void handleStatusChange(selectedOrder, 'out_for_delivery')}
                      className="px-5 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
                    >
                      🚚 Send Out for Delivery
                    </button>
                  </>
                )}

                {selectedOrder.status === 'out_for_delivery' && (
                  <>
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() => void handleStatusChange(selectedOrder, 'cancelled', 'Delivery returned')}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      Returned / Cancelled
                    </button>
                    <button
                      type="button"
                      disabled={busyOrderId === selectedOrder.id}
                      onClick={() => void handleStatusChange(selectedOrder, 'delivered')}
                      className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                    >
                      💵 Mark Delivered (COD Collected)
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Decline Modal */}
      {declineModalOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#10213F]">
                Decline {declineModalOrder.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setDeclineModalOrder(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_DECLINE_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDeclineReason(r)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                    declineReason === r
                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <textarea
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              rows={2}
              placeholder="Reason..."
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclineModalOrder(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = declineModalOrder;
                  setDeclineModalOrder(null);
                  await handleStatusChange(target, 'declined', declineReason.trim() || 'Declined by store');
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Confirm Decline
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
