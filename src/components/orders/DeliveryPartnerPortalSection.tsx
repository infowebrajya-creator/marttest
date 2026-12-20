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
} from 'lucide-react';
import { useOnlineOrderStore } from '../../store/useOnlineOrderStore';
import { useAuthStore } from '../../store/useAuthStore';
import { playCashChime } from '../../utils/audio';
import type { OnlineOrder } from '../../types';

interface DeliveryPartnerPortalSectionProps {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

function formatMoney(n: number) {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export const DeliveryPartnerPortalSection: React.FC<DeliveryPartnerPortalSectionProps> = ({
  onToast,
}) => {
  const { orders, isLoading, loadOrders, transitionOrderStatus } = useOnlineOrderStore();
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<'ready' | 'active' | 'delivered'>('ready');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const readyOrders = useMemo(
    () => orders.filter((o) => o.status === 'ready_for_pickup'),
    [orders]
  );
  const activeDeliveries = useMemo(
    () => orders.filter((o) => o.status === 'out_for_delivery'),
    [orders]
  );
  const deliveredOrders = useMemo(
    () => orders.filter((o) => o.status === 'delivered').slice(0, 30),
    [orders]
  );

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
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-[#10213F]">Delivery Partner App</h2>
            <p className="text-xs text-slate-500">Pick up packed parcels, deliver, and collect COD cash.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setTab('ready')}
          className={`px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
            tab === 'ready' ? 'bg-[#10213F] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Ready for Pickup ({readyOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
            tab === 'active' ? 'bg-[#10213F] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Out for Delivery ({activeDeliveries.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('delivered')}
          className={`px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
            tab === 'delivered' ? 'bg-[#10213F] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Delivered ({deliveredOrders.length})
        </button>
      </div>

      {list.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-bold text-slate-500">
          No parcels in this tab.
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((order) => {
            const addr = order.deliveryAddress;
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${addr.addressLine1}, ${addr.city} ${addr.pincode}`
            )}`;
            const isBusy = busyId === order.id;

            return (
              <div key={order.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-[#10213F]">{order.orderNumber}</span>
                      {order.pickerName && (
                        <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 text-[10px] font-bold">
                          Packed by {order.pickerName}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-800 mt-1">{order.customerName}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-black text-[#0C831F] flex items-center gap-1 justify-end">
                      <Banknote className="w-4 h-4" />
                      {formatMoney(order.netPayable)}
                    </div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Collect COD</div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs space-y-1.5">
                  <div className="flex items-start gap-1.5 text-slate-700">
                    <MapPin className="w-4 h-4 text-[#0C831F] shrink-0 mt-0.5" />
                    <span>
                      {addr.addressLine1}
                      {addr.landmark ? `, ${addr.landmark}` : ''}, {addr.city} - {addr.pincode}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <a
                      href={`tel:${order.customerMobile}`}
                      className="inline-flex items-center gap-1 text-[#2161E8] font-bold hover:underline"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call {order.customerMobile}
                    </a>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#0C831F] font-bold hover:underline"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Open Maps
                    </a>
                  </div>
                </div>

                {order.status === 'ready_for_pickup' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleAction(order, 'out_for_delivery')}
                    className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <PackageCheck className="w-4 h-4" />
                    {isBusy ? 'Updating...' : '🚚 Picked Up / Out for Delivery'}
                  </button>
                )}

                {order.status === 'out_for_delivery' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleAction(order, 'delivered')}
                    className="w-full py-2.5 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isBusy ? 'Updating...' : `💵 Mark Delivered (Collected ${formatMoney(order.netPayable)})`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
