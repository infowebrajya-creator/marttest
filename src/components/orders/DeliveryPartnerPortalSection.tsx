import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Phone,
  MapPin,
  CheckCircle2,
  RefreshCw,
  Navigation,
  LogOut,
} from 'lucide-react';
import { useOnlineOrderStore } from '../../store/useOnlineOrderStore';
import { useAuthStore } from '../../store/useAuthStore';
import { playCashChime } from '../../utils/audio';
import type { OnlineOrder } from '../../types';

interface DeliveryPartnerPortalSectionProps {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
  standalone?: boolean;
  onLogout?: () => void;
  realtimeStatus?: 'connected' | 'connecting' | 'reconnecting' | 'disconnected' | 'error';
}

function formatMoney(n: number) {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export const DeliveryPartnerPortalSection: React.FC<DeliveryPartnerPortalSectionProps> = ({
  onToast,
  standalone = false,
  onLogout,
}) => {
  const { orders, isLoading, loadOrders, transitionOrderStatus } = useOnlineOrderStore();
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<'ready' | 'active' | 'delivered'>('ready');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const myStaffId = user?.id;

  const readyOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'ready_for_pickup' &&
          (!o.deliveryPartnerId || !myStaffId || o.deliveryPartnerId === myStaffId)
      ),
    [orders, myStaffId]
  );

  const activeDeliveries = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'out_for_delivery' &&
          (!o.deliveryPartnerId || !myStaffId || o.deliveryPartnerId === myStaffId)
      ),
    [orders, myStaffId]
  );

  const deliveredOrders = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            o.status === 'delivered' &&
            (!o.deliveryPartnerId || !myStaffId || o.deliveryPartnerId === myStaffId)
        )
        .slice(0, 30),
    [orders, myStaffId]
  );

  const codToday = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    return deliveredOrders
      .filter((o) => (o.deliveredAt || o.updatedAt || o.createdAt || '').startsWith(todayKey))
      .reduce((sum, o) => sum + (Number(o.netPayable) || 0), 0);
  }, [deliveredOrders]);

  const handleAction = async (order: OnlineOrder, nextStatus: 'out_for_delivery' | 'delivered') => {
    setBusyId(order.id);
    const res = await transitionOrderStatus({
      orderId: order.id,
      nextStatus,
      staffId: user?.id,
      staffName: user?.name || user?.email || 'Delivery Partner',
    });
    setBusyId(null);
    if (!res.success) {
      onToast('error', 'Update Failed', res.error);
      return;
    }
    playCashChime();
    if (nextStatus === 'out_for_delivery') {
      setTab('active');
    }
    onToast(
      'success',
      nextStatus === 'out_for_delivery'
        ? `${order.orderNumber} Picked Up`
        : `${order.orderNumber} Delivered`
    );
  };

  const list =
    tab === 'ready' ? readyOrders : tab === 'active' ? activeDeliveries : deliveredOrders;

  return (
    <div className={standalone ? 'min-h-screen bg-[#F7F8FA] flex flex-col' : 'max-w-xl mx-auto space-y-3'}>
      {standalone && (
        <header className="sticky top-0 z-30 bg-[#0F172A] text-white px-4 py-3 border-b border-white/10">
          <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Truck className="w-5 h-5 text-indigo-400 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">Delivery Partner</div>
                <div className="text-[11px] text-white/65 truncate">{user?.name || user?.email || 'Rider'}</div>
              </div>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} />
                Logout
              </button>
            )}
          </div>
        </header>
      )}

      <div className={standalone ? 'max-w-xl w-full mx-auto p-4 space-y-3 flex-1' : 'space-y-3'}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setTab('ready')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer ${
                tab === 'ready' ? 'bg-[#0F172A] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Pickup ({readyOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer ${
                tab === 'active' ? 'bg-[#1D4ED8] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Active ({activeDeliveries.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('delivered')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer ${
                tab === 'delivered' ? 'bg-[#0C831F] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Delivered ({deliveredOrders.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            aria-label="Refresh"
            className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
          </button>
        </div>

        {tab === 'delivered' && (
          <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-500">COD Collected Today</span>
            <span className="font-semibold text-[#0C831F] tabular-nums">{formatMoney(codToday)}</span>
          </div>
        )}

        {list.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            {tab === 'ready'
              ? 'No orders ready for pickup'
              : tab === 'active'
              ? 'No active deliveries'
              : 'No delivered orders yet'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {list.map((order) => {
              const addr = order.deliveryAddress;
              const mapsUrl =
                typeof addr.lat === 'number' && typeof addr.lng === 'number'
                  ? `https://www.google.com/maps/dir/?api=1&destination=${addr.lat},${addr.lng}`
                  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${addr.addressLine1}, ${addr.city} ${addr.pincode}`
                    )}`;
              const isBusy = busyId === order.id;

              return (
                <div key={order.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-500">{order.orderNumber}</div>
                      <div className="text-sm font-semibold text-[#0F172A] mt-0.5">{order.customerName}</div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-base font-semibold text-[#0C831F]">{formatMoney(order.netPayable)}</div>
                      <div className="text-[11px] text-slate-400">
                        {order.status === 'delivered' ? 'COD Paid' : 'Collect COD'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-1.5 text-xs text-slate-600">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" strokeWidth={1.5} />
                    <span>
                      {addr.addressLine1}
                      {addr.landmark ? `, ${addr.landmark}` : ''}, {addr.city} - {addr.pincode}
                    </span>
                  </div>

                  {order.status !== 'delivered' && (
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={`tel:${order.customerMobile}`}
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0F172A]"
                      >
                        <Phone className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.5} />
                        Call
                      </a>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0F172A]"
                      >
                        <Navigation className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.5} />
                        Map
                      </a>
                    </div>
                  )}

                  {order.status === 'ready_for_pickup' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction(order, 'out_for_delivery')}
                      className="w-full py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? 'Updating...' : 'Pick Up Order'}
                    </button>
                  )}

                  {order.status === 'out_for_delivery' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction(order, 'delivered')}
                      className="w-full py-2.5 rounded-lg bg-[#0C831F] hover:bg-[#0A6C19] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                      {isBusy ? 'Updating...' : `Mark Delivered (${formatMoney(order.netPayable)})`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
