import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  ScanBarcode,
  CheckCircle2,
  RefreshCw,
  Truck,
  Clock,
  ArrowLeft,
  LogOut,
} from 'lucide-react';
import { useOnlineOrderStore } from '../../store/useOnlineOrderStore';
import { useProductStore } from '../../store/useProductStore';
import { useAuthStore } from '../../store/useAuthStore';
import { playBeep, playCashChime, playError } from '../../utils/audio';
import type { OnlineOrder } from '../../types';

interface PickerPortalSectionProps {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
  standalone?: boolean;
  onLogout?: () => void;
  realtimeStatus?: 'connected' | 'connecting' | 'reconnecting' | 'disconnected' | 'error';
}

export const PickerPortalSection: React.FC<PickerPortalSectionProps> = ({
  onToast,
  standalone = false,
  onLogout,
  realtimeStatus = 'connected',
}) => {
  const { orders, isLoading, loadOrders, transitionOrderStatus } = useOnlineOrderStore();
  const products = useProductStore((s) => s.products);
  const user = useAuthStore((s) => s.user);

  const [tab, setTab] = useState<'to_pick' | 'ready'>('to_pick');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [scanInput, setScanInput] = useState('');
  const [packedByOrder, setPackedByOrder] = useState<Record<string, Record<string, number>>>({});
  const [busy, setBusy] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const myStaffId = user?.id;

  const toPickOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.status === 'accepted' || o.status === 'packing') &&
          (!o.pickerId || !myStaffId || o.pickerId === myStaffId)
      ),
    [orders, myStaffId]
  );

  const readyOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'ready_for_pickup' &&
          (!o.pickerId || !myStaffId || o.pickerId === myStaffId)
      ),
    [orders, myStaffId]
  );

  const activeOrder: OnlineOrder | null = useMemo(
    () => orders.find((o) => o.id === activeOrderId) || null,
    [orders, activeOrderId]
  );

  const productMap = useMemo(() => {
    const map = new Map<string, (typeof products)[number]>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const handleStartPicking = async (order: OnlineOrder) => {
    setActiveOrderId(order.id);
    if (order.status === 'accepted') {
      await transitionOrderStatus({
        orderId: order.id,
        nextStatus: 'packing',
        staffId: user?.id,
        staffName: user?.name || user?.email || 'Packer',
      });
    }
    setTimeout(() => scanRef.current?.focus(), 100);
  };

  const verifyProductId = (order: OnlineOrder, productId: string) => {
    const targetItem = order.items.find((i) => i.productId === productId);
    if (!targetItem) {
      playError();
      onToast('error', 'Wrong Item', 'This product is not in the order.');
      return;
    }
    const orderMap = packedByOrder[order.id] || {};
    const cur = orderMap[productId] || 0;
    if (cur >= targetItem.qty) {
      playError();
      onToast('error', 'Already Packed', `${targetItem.productName} (${cur}/${targetItem.qty}) is already verified.`);
      return;
    }
    const next = cur + 1;
    setPackedByOrder((prev) => ({
      ...prev,
      [order.id]: {
        ...(prev[order.id] || {}),
        [productId]: next,
      },
    }));
    playBeep();
    onToast('success', `Verified: ${targetItem.productName}`, `${next} / ${targetItem.qty}`);
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    const code = scanInput.trim().toLowerCase();
    if (!code) return;
    setScanInput('');

    const matchedOrderItem = activeOrder.items.find((item) => {
      if (item.sku.toLowerCase() === code) return true;
      const prod = productMap.get(item.productId);
      if (!prod) return false;
      return (
        (prod.barcode || '').toLowerCase() === code ||
        (prod.alternateBarcodes || []).some((b) => b.toLowerCase() === code)
      );
    });

    if (!matchedOrderItem) {
      playError();
      onToast('error', 'Not in Order', `Scanned code "${code}" does not match any item in ${activeOrder.orderNumber}.`);
      return;
    }

    verifyProductId(activeOrder, matchedOrderItem.productId);
  };

  const handleReadyForPartner = async (order: OnlineOrder) => {
    const orderMap = packedByOrder[order.id] || {};
    const totalReq = order.items.reduce((s, i) => s + i.qty, 0);
    const totalDone = order.items.reduce((s, i) => s + Math.min(i.qty, orderMap[i.productId] || 0), 0);
    if (
      totalDone < totalReq &&
      !window.confirm(`Only ${totalDone} of ${totalReq} items are scanned. Hand over to Delivery Partner anyway?`)
    ) {
      return;
    }
    setBusy(true);
    const res = await transitionOrderStatus({
      orderId: order.id,
      nextStatus: 'ready_for_pickup',
      staffId: user?.id,
      staffName: user?.name || user?.email || 'Packer',
    });
    setBusy(false);
    if (!res.success) {
      onToast('error', 'Update Failed', res.error);
      return;
    }
    playCashChime();
    onToast('success', `${order.orderNumber} Ready!`, 'Sent to Delivery Partner pickup queue.');
    setActiveOrderId(null);
  };

  const renderStandaloneHeader = () =>
    standalone ? (
      <header className="sticky top-0 z-30 bg-[#10213F] text-white px-4 py-3 shadow-md">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500 text-white flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black tracking-wide truncate">PACKER STATION</div>
              <div className="text-[11px] text-white/70 truncate">
                {user?.name || user?.email || 'Packer'} • Warehouse &amp; Scan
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
    ) : null;

  if (activeOrder) {
    const orderMap = packedByOrder[activeOrder.id] || {};
    const totalReq = activeOrder.items.reduce((s, i) => s + i.qty, 0);
    const totalDone = activeOrder.items.reduce((s, i) => s + Math.min(i.qty, orderMap[i.productId] || 0), 0);
    const pct = totalReq > 0 ? Math.round((totalDone / totalReq) * 100) : 0;
    const allDone = totalReq > 0 && totalDone >= totalReq;

    return (
      <div className={standalone ? 'min-h-screen bg-[#F4F6FB] flex flex-col' : ''}>
        {renderStandaloneHeader()}
        <div className={standalone ? 'max-w-2xl w-full mx-auto p-4 space-y-4 flex-1' : 'max-w-2xl mx-auto space-y-4'}>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveOrderId(null)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <h2 className="text-base font-black text-[#10213F]">{activeOrder.orderNumber}</h2>
                  <p className="text-xs text-slate-500">
                    {activeOrder.customerName} • {totalDone} / {totalReq} items verified
                  </p>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-black ${
                  allDone ? 'bg-[#EBFFEF] text-[#0C831F]' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {allDone ? '✓ Ready' : `${pct}%`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full transition-all ${allDone ? 'bg-[#0C831F]' : 'bg-teal-500'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <form onSubmit={handleBarcodeSubmit} className="bg-white rounded-2xl border border-slate-200 p-3.5 flex gap-2">
            <div className="relative flex-1">
              <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={scanRef}
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan barcode or type SKU & press Enter..."
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/25"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#10213F] text-white text-xs font-bold cursor-pointer"
            >
              Verify
            </button>
          </form>

          <div className="space-y-2.5">
            {activeOrder.items.map((item) => {
              const done = orderMap[item.productId] || 0;
              const isComplete = done >= item.qty;
              const prod = productMap.get(item.productId);
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-colors ${
                    isComplete ? 'bg-[#EBFFEF] border-[#0C831F]' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 overflow-hidden">
                      {prod?.imageUrl ? (
                        <img src={prod.imageUrl} alt="" className="w-full h-full object-contain" />
                      ) : (
                        <Package className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black text-[#10213F] truncate">{item.productName}</div>
                      <div className="text-xs text-slate-500">
                        SKU: {item.sku} • Required: <strong>{item.qty} {item.unit}</strong>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-black ${
                        isComplete ? 'bg-[#0C831F] text-white' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isComplete ? `✓ ${done}/${item.qty}` : `${done} / ${item.qty}`}
                    </span>
                    {!isComplete && (
                      <button
                        type="button"
                        onClick={() => verifyProductId(activeOrder, item.productId)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        +1 Verify
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleReadyForPartner(activeOrder)}
            className={`w-full py-3.5 rounded-2xl text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
              allDone ? 'bg-[#0C831F] hover:bg-[#096b19]' : 'bg-purple-600 hover:bg-purple-700'
            }`}
          >
            <Truck className="w-5 h-5" />
            {busy ? 'Updating...' : 'Mark Packed & Ready for Delivery Partner'}
          </button>
        </div>
      </div>
    );
  }

  const list = tab === 'to_pick' ? toPickOrders : readyOrders;

  return (
    <div className={standalone ? 'min-h-screen bg-[#F4F6FB] flex flex-col' : 'max-w-3xl mx-auto space-y-4'}>
      {renderStandaloneHeader()}

      <div className={standalone ? 'max-w-2xl w-full mx-auto p-4 space-y-4 flex-1' : 'space-y-4'}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('to_pick')}
              className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                tab === 'to_pick' ? 'bg-[#10213F] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              To Pack ({toPickOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('ready')}
              className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                tab === 'ready' ? 'bg-[#0C831F] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Ready for Pickup ({readyOrders.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {list.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-1.5">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-xs font-bold text-slate-500">
              {tab === 'to_pick' ? 'No accepted orders waiting to be packed.' : 'No parcels waiting for pickup.'}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3 shadow-2xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-black text-[#10213F]">{order.orderNumber}</span>
                    {order.pickerId === myStaffId && (
                      <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 text-[10px] font-bold">
                        Assigned to You
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {order.items.length} item{order.items.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1 truncate">
                    {order.customerName} • {order.deliveryAddress.addressLine1}
                  </div>
                </div>
                {tab === 'to_pick' ? (
                  <button
                    type="button"
                    onClick={() => void handleStartPicking(order)}
                    className="px-4 py-2 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-xs font-black shrink-0 cursor-pointer"
                  >
                    Start Packing →
                  </button>
                ) : (
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold inline-flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                    Waiting for Partner
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
