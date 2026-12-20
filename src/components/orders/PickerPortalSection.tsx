import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  ScanBarcode,
  CheckCircle2,
  RefreshCw,
  Truck,
  Clock,
  ArrowLeft,
} from 'lucide-react';
import { useOnlineOrderStore } from '../../store/useOnlineOrderStore';
import { useProductStore } from '../../store/useProductStore';
import { useAuthStore } from '../../store/useAuthStore';
import { playBeep, playCashChime, playError } from '../../utils/audio';
import type { OnlineOrder } from '../../types';

interface PickerPortalSectionProps {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

export const PickerPortalSection: React.FC<PickerPortalSectionProps> = ({ onToast }) => {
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

  const toPickOrders = useMemo(
    () => orders.filter((o) => o.status === 'accepted' || o.status === 'packing'),
    [orders]
  );
  const readyOrders = useMemo(
    () => orders.filter((o) => o.status === 'ready_for_pickup'),
    [orders]
  );

  const activeOrder: OnlineOrder | null = useMemo(
    () => orders.find((o) => o.id === activeOrderId) || null,
    [orders, activeOrderId]
  );

  const handleStartPicking = async (order: OnlineOrder) => {
    setActiveOrderId(order.id);
    if (order.status === 'accepted') {
      await transitionOrderStatus({
        orderId: order.id,
        nextStatus: 'packing',
        staffId: user?.id,
        staffName: user?.name || user?.email || 'Picker',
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

    // Match by SKU or product barcode in catalog
    const matchedOrderItem = activeOrder.items.find((item) => {
      if (item.sku.toLowerCase() === code) return true;
      const prod = products.find((p) => p.id === item.productId);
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
      staffName: user?.name || user?.email || 'Picker',
    });
    setBusy(false);
    if (!res.success) {
      onToast('error', 'Update Failed', res.error);
      return;
    }
    playCashChime();
    onToast('success', `${order.orderNumber} Ready!`, 'Assigned to Delivery Partner queue.');
    setActiveOrderId(null);
  };

  if (activeOrder) {
    const orderMap = packedByOrder[activeOrder.id] || {};
    const totalReq = activeOrder.items.reduce((s, i) => s + i.qty, 0);
    const totalDone = activeOrder.items.reduce((s, i) => s + Math.min(i.qty, orderMap[i.productId] || 0), 0);
    const allDone = totalReq > 0 && totalDone >= totalReq;

    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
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
            {allDone ? '✓ Ready' : 'Scanning...'}
          </span>
        </div>

        {/* Barcode / SKU Scanner Input */}
        <form onSubmit={handleBarcodeSubmit} className="bg-white rounded-2xl border border-slate-200 p-4 flex gap-2">
          <div className="relative flex-1">
            <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={scanRef}
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan product barcode or type SKU & press Enter..."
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

        {/* Item Checklist */}
        <div className="space-y-2.5">
          {activeOrder.items.map((item) => {
            const done = orderMap[item.productId] || 0;
            const isComplete = done >= item.qty;
            return (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition-colors ${
                  isComplete ? 'bg-[#EBFFEF] border-[#0C831F]' : 'bg-white border-slate-200'
                }`}
              >
                <div>
                  <div className="text-sm font-black text-[#10213F]">{item.productName}</div>
                  <div className="text-xs text-slate-500">
                    SKU: {item.sku} • Required: <strong>{item.qty} {item.unit}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-black ${
                      isComplete ? 'bg-[#0C831F] text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {isComplete ? `✓ Done (${done}/${item.qty})` : `${done} / ${item.qty}`}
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
          {busy ? 'Updating...' : '✓ Ready for Delivery Partner'}
        </button>
      </div>
    );
  }

  const list = tab === 'to_pick' ? toPickOrders : readyOrders;

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-[#10213F]">Picker Workspace</h2>
            <p className="text-xs text-slate-500">Pick &amp; scan items, then hand over to Delivery Partner.</p>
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

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('to_pick')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'to_pick' ? 'bg-[#10213F] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          To Pick ({toPickOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('ready')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'ready' ? 'bg-[#10213F] text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Ready for Partner ({readyOrders.length})
        </button>
      </div>

      {list.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-bold text-slate-500">
          No orders in this queue.
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((order) => (
            <div
              key={order.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-[#10213F]">{order.orderNumber}</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {order.items.length} item{order.items.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  {order.customerName} • {new Date(order.createdAt).toLocaleTimeString('en-IN')}
                </div>
              </div>
              {tab === 'to_pick' ? (
                <button
                  type="button"
                  onClick={() => void handleStartPicking(order)}
                  className="px-4 py-2 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-xs font-black cursor-pointer"
                >
                  Start Picking →
                </button>
              ) : (
                <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  Waiting for Partner
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
