import React, { useState } from 'react';
import {
  MapPin, Package, LogOut, Plus, Trash2, CheckCircle2, Clock, Truck, ChevronLeft, RefreshCw
} from 'lucide-react';
import type { CustomerAddress, OnlineOrder } from '../../types';
import { ShopImage } from './ShopImage';

interface ShopAccountViewProps {
  customerPhone: string;
  customerName: string;
  initialTab: 'orders' | 'addresses';
  orders: OnlineOrder[];
  savedAddresses: CustomerAddress[];
  onBack: () => void;
  onLogout: () => void;
  onAddAddress: (addr: { label: string; fullAddress: string; landmark?: string; pincode?: string }) => Promise<void>;
  onDeleteAddress: (id: string) => Promise<void>;
  onSelectAddress: (addr: CustomerAddress) => void;
  onReorder: (order: OnlineOrder) => void;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  placed: { label: 'Order Placed', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  accepted: { label: 'Accepted', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  packing: { label: 'Packing at Store', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  out_for_delivery: { label: 'Out for Delivery', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  delivered: { label: 'Delivered', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  cancelled: { label: 'Cancelled', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};

export const ShopAccountView: React.FC<ShopAccountViewProps> = ({
  customerPhone,
  customerName,
  initialTab,
  orders,
  savedAddresses,
  onBack,
  onLogout,
  onAddAddress,
  onDeleteAddress,
  onSelectAddress,
  onReorder
}) => {
  const [tab, setTab] = useState<'orders' | 'addresses'>(initialTab);
  const [showAddForm, setShowAddForm] = useState(false);
  const [label, setLabel] = useState('Home');
  const [fullAddress, setFullAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullAddress.trim()) return;
    await onAddAddress({ label, fullAddress, landmark, pincode });
    setFullAddress('');
    setLandmark('');
    setPincode('');
    setShowAddForm(false);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Back to Store</span>
      </button>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 md:grid-cols-4 min-h-[420px]">
        {/* Left Account Sidebar */}
        <aside className="border-b md:border-b-0 md:border-r border-slate-200 p-4 space-y-1 bg-slate-50/50">
          <div className="px-3 py-2.5 border-b border-slate-200 mb-2">
            <div className="text-xs font-black text-slate-900 truncate">{customerName || 'Customer'}</div>
            <div className="text-[11px] font-mono text-slate-500">+91 {customerPhone}</div>
          </div>

          <button
            type="button"
            onClick={() => setTab('addresses')}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
              tab === 'addresses' ? 'bg-white text-[#0C831F] shadow-2xs border border-slate-200' : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>My Addresses</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
              tab === 'orders' ? 'bg-white text-[#0C831F] shadow-2xs border border-slate-200' : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>My Orders ({orders.length})</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 text-rose-600 hover:bg-rose-50 cursor-pointer mt-4"
          >
            <LogOut className="w-4 h-4" />
            <span>Log Out</span>
          </button>
        </aside>

        {/* Right Panel */}
        <div className="md:col-span-3 p-4 sm:p-6 space-y-4">
          {tab === 'orders' ? (
            <>
              <h2 className="text-base font-black text-slate-900">My Orders</h2>
              {orders.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                  <Package className="w-10 h-10 text-slate-300 mx-auto" />
                  <div className="font-bold text-slate-700">No orders placed yet</div>
                  <p>Your online orders and live delivery tracking will appear here.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((ord) => {
                    const badge = STATUS_BADGE[ord.orderStatus] || STATUS_BADGE.placed;
                    return (
                      <div key={ord.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center">
                              {ord.orderStatus === 'delivered' ? (
                                <CheckCircle2 className="w-4 h-4 text-[#0C831F]" />
                              ) : ord.orderStatus === 'out_for_delivery' ? (
                                <Truck className="w-4 h-4 text-[#0C831F]" />
                              ) : (
                                <Clock className="w-4 h-4 text-amber-600" />
                              )}
                            </div>
                            <div>
                              <div className="text-xs font-black text-slate-900">
                                {ord.orderNumber} • ₹{ord.grandTotal.toFixed(0)}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {new Date(ord.createdAt).toLocaleString('en-IN', {
                                  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
                                })} • {ord.paymentMode.toUpperCase()}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => onReorder(ord)}
                              className="px-2.5 py-1 rounded-lg bg-[#F7FFF9] border border-[#0C831F] text-[#0C831F] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#0C831F] hover:text-white transition-colors"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Reorder</span>
                            </button>
                          </div>
                        </div>

                        {/* Horizontal Product Thumbnails */}
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          {ord.items.map((it) => (
                            <div
                              key={it.id}
                              className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 p-1 flex flex-col items-center justify-center shrink-0"
                              title={`${it.productName} × ${it.qty}`}
                            >
                              <ShopImage
                                src={it.imageUrl}
                                alt=""
                                className="w-9 h-9 object-contain"
                                fallback={<Package className="w-5 h-5 text-slate-300" />}
                              />
                              <span className="text-[9px] font-bold text-slate-600 truncate w-full text-center">
                                ×{it.qty}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-slate-900">My Addresses</h2>
                <button
                  type="button"
                  onClick={() => setShowAddForm((s) => !s)}
                  className="text-xs font-extrabold text-[#0C831F] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add new address</span>
                </button>
              </div>

              {showAddForm && (
                <form onSubmit={handleSave} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                  <div className="flex gap-2">
                    {['Home', 'Work', 'Hotel', 'Other'].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setLabel(lbl)}
                        className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                          label === lbl ? 'bg-emerald-50 border-[#0C831F] text-[#0C831F]' : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    placeholder="House / Flat No, Building, Street, Area..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0C831F]"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Landmark (Optional)"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0C831F]"
                    />
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="Pincode"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#0C831F]"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-[#0C831F] text-white font-bold cursor-pointer"
                    >
                      Save Address
                    </button>
                  </div>
                </form>
              )}

              {savedAddresses.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No saved addresses yet. Click <strong>Add new address</strong> above.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {savedAddresses.map((addr) => (
                    <div key={addr.id} className="p-3.5 rounded-xl border border-slate-200 flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectAddress(addr);
                          onBack();
                        }}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="text-xs font-black text-slate-900">{addr.label}</div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {addr.fullAddress}
                          {addr.landmark ? `, Near ${addr.landmark}` : ''}
                          {addr.pincode ? ` - ${addr.pincode}` : ''}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAddress(addr.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete address"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
