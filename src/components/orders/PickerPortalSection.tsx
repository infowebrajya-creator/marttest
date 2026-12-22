import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  ScanBarcode,
  CheckCircle2,
  RefreshCw,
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
      onToast('error', 'Already Packed', `${targetItem.productName} (${cur}/${targetItem.qty})`);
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
      onToast('error', 'Not in Order', `Code "${code}" not found in ${activeOrder.orderNumber}.`);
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
      !window.confirm(`${totalDone} of ${totalReq} items scanned. Mark Ready for Pickup anyway?`)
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
    onToast('success', `${order.orderNumber} Ready`);
    setActiveOrderId(null);
  };

  const renderHeader = () =>
    standalone ? (
      <header className="sticky top-0 z-30 bg-[#0F172A] text-white px-4 py-3 border-b border-white/10">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Package className="w-5 h-5 text-teal-400 shrink-0" strokeWidth={1.75} />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">Packer</div>
              <div className="text-[11px] text-white/65 truncate">{user?.name || user?.email || 'Staff'}</div>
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
    ) : null;

  if (activeOrder) {
    const orderMap = packedByOrder[activeOrder.id] || {};
    const totalReq = activeOrder.items.reduce((s, i) => s + i.qty, 0);
    const totalDone = activeOrder.items.reduce((s, i) => s + Math.min(i.qty, orderMap[i.productId] || 0), 0);
    const allDone = totalReq > 0 && totalDone >= totalReq;

    return (
      <div className={standalone ? 'min-h-screen bg-[#F7F8FA] flex flex-col' : ''}>
        {renderHeader()}
        <div className={standalone ? 'max-w-xl w-full mx-auto p-4 space-y-3 flex-1' : 'max-w-xl mx-auto space-y-3'}>
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveOrderId(null)}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
              </button>
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">{activeOrder.orderNumber}</div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {totalDone} / {totalReq} packed
                </div>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-medium tabular-nums ${
                allDone ? 'bg-emerald-50 text-[#0C831F]' : 'bg-amber-50 text-amber-700'
              }`}
            >
              {allDone ? 'Complete' : 'Packing'}
            </span>
          </div>

          <form onSubmit={handleBarcodeSubmit} className="bg-white rounded-xl border border-slate-200 p-2.5 flex gap-2">
            <div className="relative flex-1">
              <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
              <input
                ref={scanRef}
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan barcode or SKU..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/20"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium cursor-pointer"
            >
              Verify
            </button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
            {activeOrder.items.map((item) => {
              const done = orderMap[item.productId] || 0;
              const isComplete = done >= item.qty;
              return (
                <div
                  key={item.id}
                  className={`p-3.5 flex items-center justify-between gap-3 ${
                    isComplete ? 'bg-emerald-50/40' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#0F172A] truncate">{item.productName}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      Qty: {item.qty} {item.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium tabular-nums ${
                        isComplete ? 'bg-[#0C831F] text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {done}/{item.qty}
                    </span>
                    {!isComplete && (
                      <button
                        type="button"
                        onClick={() => verifyProductId(activeOrder, item.productId)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        +1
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
            className="w-full py-3 rounded-xl bg-[#0C831F] hover:bg-[#0A6C19] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Updating...' : 'Mark Ready for Pickup'}
          </button>
        </div>
      </div>
    );
  }

  const list = tab === 'to_pick' ? toPickOrders : readyOrders;

  return (
    <div className={standalone ? 'min-h-screen bg-[#F7F8FA] flex flex-col' : 'max-w-xl mx-auto space-y-3'}>
      {renderHeader()}

      <div className={standalone ? 'max-w-xl w-full mx-auto p-4 space-y-3 flex-1' : 'space-y-3'}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('to_pick')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'to_pick' ? 'bg-[#0F172A] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              To Pack ({toPickOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('ready')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'ready' ? 'bg-[#0C831F] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Ready ({readyOrders.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            aria-label="Refresh"
            className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
          </button>
        </div>

        {list.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            {tab === 'to_pick' ? 'No orders to pack' : 'No orders waiting for pickup'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {list.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-[#0F172A]">{order.orderNumber}</div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {order.items.length} item{order.items.length === 1 ? '' : 's'}
                  </div>
                </div>
                {tab === 'to_pick' ? (
                  <button
                    type="button"
                    onClick={() => void handleStartPicking(order)}
                    className="px-3.5 py-2 rounded-lg bg-[#0C831F] hover:bg-[#0A6C19] text-white text-xs font-medium cursor-pointer"
                  >
                    Start Packing →
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0C831F]">
                    <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                    Ready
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
