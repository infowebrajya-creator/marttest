import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  Phone,
  MapPin,
  Banknote,
  CheckCircle2,
  RefreshCw,
  Navigation,
  PackageCheck,
  LogOut,
  Package,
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
  realtimeStatus = 'connected',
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

  const todayStats = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayDelivered = deliveredOrders.filter((o) =>
      (o.deliveredAt || o.updatedAt || o.createdAt || '').startsWith(todayKey)
    );
    const codCashInHand = todayDelivered.reduce((sum, o) => sum + (Number(o.netPayable) || 0), 0);
    return { count: todayDelivered.length, codCashInHand };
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
        : `${order.orderNumber} Delivered!`,
      nextStatus === 'out_for_delivery'
        ? 'Marked Out for Delivery.'
        : `COD ${formatMoney(order.netPayable)} collected.`
    );
  };

  const list =
    tab === 'ready' ? readyOrders : tab === 'active' ? activeDeliveries : deliveredOrders;

  return (
    <div className={standalone ? 'min-h-screen bg-[#F4F6FB] flex flex-col' : 'max-w-3xl mx-auto space-y-4'}>
      {standalone && (
        <header className="sticky top-0 z-30 bg-[#10213F] text-white px-4 py-3 shadow-md">
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-500 text-white flex items-center justify-center shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-black tracking-wide truncate">DELIVERY PARTNER</div>
                <div className="text-[11px] text-white/70 truncate">
                  {user?.name || user?.email || 'Rider'} • COD Agent
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  realtimeStatus === 'connected'
                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-950/60 text-amber-300 border-amber-400/40'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    realtimeStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {realtimeStatus === 'connected' ? 'Live' : 'Sync'}
              </span>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-red-500/20 text-xs font-bold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      <div className={standalone ? 'max-w-2xl w-full mx-auto p-4 space-y-4 flex-1' : 'space-y-4'}>
        {/* Today's COD Cash & Deliveries Summary */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
            <div className="text-[11px] font-bold uppercase text-slate-400">Delivered Today</div>
            <div className="text-2xl font-black text-[#10213F] mt-0.5">{todayStats.count}</div>
          </div>
          <div className="bg-white rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5">
            <div className="text-[11px] font-bold uppercase text-emerald-700">COD Cash in Hand</div>
            <div className="text-2xl font-black text-[#0C831F] mt-0.5">
              {formatMoney(todayStats.codCashInHand)}
            </div>
          </div>
        </div>

        {/* Refresh + Tabs */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setTab('ready')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                tab === 'ready'
                  ? 'bg-[#10213F] text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Pickup Ready ({readyOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                tab === 'active'
                  ? 'bg-purple-700 text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Active ({activeDeliveries.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('delivered')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                tab === 'delivered'
                  ? 'bg-[#0C831F] text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Delivered ({deliveredOrders.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {list.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-1.5">
            <Truck className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-xs font-bold text-slate-500">
              {tab === 'ready'
                ? 'No packed parcels waiting for pickup.'
                : tab === 'active'
                ? 'No active deliveries right now.'
                : 'No completed deliveries yet.'}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((order) => {
              const addr = order.deliveryAddress;
              const mapsUrl =
                typeof addr.lat === 'number' && typeof addr.lng === 'number'
                  ? `https://www.google.com/maps/dir/?api=1&destination=${addr.lat},${addr.lng}`
                  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${addr.addressLine1}, ${addr.city} ${addr.pincode}`
                    )}`;
              const isBusy = busyId === order.id;
              const totalUnits = order.items.reduce((sum, i) => sum + i.qty, 0);

              return (
                <div key={order.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-black text-[#10213F]">{order.orderNumber}</span>
                        {order.deliveryPartnerId === myStaffId && (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                            Assigned to You
                          </span>
                        )}
                        {order.pickerName && (
                          <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 text-[10px] font-bold">
                            Packed by {order.pickerName}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-slate-800 mt-1">{order.customerName}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-black text-[#0C831F] flex items-center gap-1 justify-end">
                        <Banknote className="w-4 h-4" />
                        {formatMoney(order.netPayable)}
                      </div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">
                        {order.status === 'delivered' ? 'COD Collected' : 'Collect COD'}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs space-y-2">
                    <div className="flex items-start gap-1.5 text-slate-700">
                      <MapPin className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5" />
                      <span>
                        {addr.addressLine1}
                        {addr.landmark ? `, ${addr.landmark}` : ''}, {addr.city} - {addr.pincode}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-500 font-semibold">
                      <Package className="w-3.5 h-3.5" />
                      <span>
                        {order.items.length} products ({totalUnits} items)
                      </span>
                    </div>
                    {order.status !== 'delivered' && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <a
                          href={`tel:${order.customerMobile}`}
                          className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-blue-50 text-[#2161E8] font-bold hover:bg-blue-100"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          Call Customer
                        </a>
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-50 text-[#0C831F] font-bold hover:bg-emerald-100"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          Google Maps
                        </a>
                      </div>
                    )}
                  </div>

                  {order.status === 'ready_for_pickup' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction(order, 'out_for_delivery')}
                      className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <PackageCheck className="w-4 h-4" />
                      {isBusy ? 'Updating...' : 'Pick Up & Start Delivery'}
                    </button>
                  )}

                  {order.status === 'out_for_delivery' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleAction(order, 'delivered')}
                      className="w-full py-3 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-5 h-5" />
                      {isBusy ? 'Updating...' : `Mark Delivered (Collected ${formatMoney(order.netPayable)})`}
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
