import React, { useMemo, useState } from 'react';
import { BrowserQRCodeSvgWriter } from '@zxing/library';
import { ChevronDown, ChevronLeft, Banknote, QrCode, MapPin, Package, CheckCircle2 } from 'lucide-react';
import type { ShopCartItem } from '../../store/useStorefrontStore';
import type { OnlineOrderPaymentMode } from '../../types';
import { ShopImage } from './ShopImage';

interface ShopCheckoutViewProps {
  storeName: string;
  storeUpiId: string;
  cart: ShopCartItem[];
  itemsTotal: number;
  deliveryFee: number;
  handlingFee: number;
  tipAmount: number;
  grandTotal: number;
  selectedAddress: { label: string; fullAddress: string; pincode: string };
  isPlacingOrder: boolean;
  onBack: () => void;
  onChangeAddress: () => void;
  onPlaceOrder: (opts: { paymentMode: OnlineOrderPaymentMode; paymentRef?: string; notes?: string }) => Promise<void>;
}

export const ShopCheckoutView: React.FC<ShopCheckoutViewProps> = ({
  storeName,
  storeUpiId,
  cart,
  itemsTotal,
  deliveryFee,
  handlingFee,
  tipAmount,
  grandTotal,
  selectedAddress,
  isPlacingOrder,
  onBack,
  onChangeAddress,
  onPlaceOrder
}) => {
  const hasUpi = Boolean(storeUpiId && storeUpiId.trim());
  const [paymentMode, setPaymentMode] = useState<OnlineOrderPaymentMode>(hasUpi ? 'upi' : 'cod');
  const [upiRef, setUpiRef] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const upiQrSvg = useMemo(() => {
    if (!hasUpi || grandTotal <= 0) return '';
    const uri = `upi://pay?pa=${encodeURIComponent(storeUpiId.trim())}&pn=${encodeURIComponent(storeName)}&am=${grandTotal.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Online Order')}`;
    try {
      const writer = new BrowserQRCodeSvgWriter();
      return writer.write(uri, 180, 180).outerHTML;
    } catch {
      return '';
    }
  }, [hasUpi, storeUpiId, storeName, grandTotal]);

  const handleConfirmOrder = async () => {
    setErrorMsg('');
    try {
      await onPlaceOrder({
        paymentMode,
        paymentRef: paymentMode === 'upi' ? upiRef : undefined,
        notes: orderNotes
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not place order. Please try again.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <h1 className="text-lg sm:text-2xl font-black text-slate-900">Select Payment Method</h1>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left: Payment Methods Accordion */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-200 overflow-hidden">
          {/* UPI Option */}
          <div>
            <button
              type="button"
              onClick={() => setPaymentMode('upi')}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50"
            >
              <div className="flex items-center gap-3">
                <QrCode className="w-5 h-5 text-[#0C831F]" />
                <div>
                  <div className="text-sm font-extrabold text-slate-900">UPI (Scan QR to pay)</div>
                  <div className="text-[11px] text-slate-500">Use GPay, PhonePe, Paytm or any UPI app</div>
                </div>
              </div>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${paymentMode === 'upi' ? 'rotate-180' : ''}`} />
            </button>

            {paymentMode === 'upi' && (
              <div className="px-5 pb-5 pt-1 space-y-3 bg-slate-50/50">
                {hasUpi && upiQrSvg ? (
                  <div className="flex flex-col sm:flex-row items-center gap-4 p-4 bg-white rounded-xl border border-slate-200">
                    <div
                      className="w-44 h-44 bg-white p-2 rounded-xl border border-slate-200 shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: upiQrSvg }}
                    />
                    <div className="space-y-2 text-xs">
                      <div className="font-extrabold text-slate-900 text-sm">Scan QR & Pay ₹{grandTotal.toFixed(0)}</div>
                      <p className="text-slate-600">
                        UPI ID: <span className="font-mono font-bold text-slate-900">{storeUpiId}</span>
                      </p>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          UPI Transaction / UTR Ref (Optional)
                        </label>
                        <input
                          type="text"
                          value={upiRef}
                          onChange={(e) => setUpiRef(e.target.value)}
                          placeholder="e.g. 432198765432"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:border-[#0C831F]"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    Store UPI QR is not configured yet. Please select Cash on Delivery below.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Cash on Delivery Option */}
          <div>
            <button
              type="button"
              onClick={() => setPaymentMode('cod')}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50"
            >
              <div className="flex items-center gap-3">
                <Banknote className="w-5 h-5 text-[#0C831F]" />
                <div>
                  <div className="text-sm font-extrabold text-slate-900">Cash on Delivery</div>
                  <div className="text-[11px] text-slate-500">Pay via Cash or UPI when your order arrives</div>
                </div>
              </div>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${paymentMode === 'cod' ? 'rotate-180' : ''}`} />
            </button>

            {paymentMode === 'cod' && (
              <div className="px-5 pb-4 text-xs text-slate-600 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0C831F] shrink-0" />
                <span>Please keep exact change handy to help us serve you better.</span>
              </div>
            )}
          </div>

          {/* Delivery Instructions */}
          <div className="p-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">Delivery Instructions (Optional)</label>
            <input
              type="text"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="e.g. Ring bell twice, leave at gate..."
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-[#0C831F]"
            />
          </div>
        </div>

        {/* Right: Delivery Address & Cart Summary */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="pb-3 border-b border-slate-100 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-900 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#0C831F]" />
                Delivery Address
              </span>
              <button
                type="button"
                onClick={onChangeAddress}
                className="text-xs font-bold text-[#0C831F] cursor-pointer"
              >
                Change
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong className="text-slate-800">{selectedAddress.label}:</strong> {selectedAddress.fullAddress}
              {selectedAddress.pincode ? ` - ${selectedAddress.pincode}` : ''}
            </p>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            <div className="text-xs font-black text-slate-900">
              My Cart ({cart.reduce((a, c) => a + c.qty, 0)} items)
            </div>
            {cart.map(({ product, qty }) => (
              <div key={product.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-slate-500">{qty}×</span>
                  <div className="w-7 h-7 rounded bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0 overflow-hidden">
                    <ShopImage
                      src={product.imageUrl}
                      alt=""
                      className="w-full h-full object-contain"
                      fallback={<Package className="w-3.5 h-3.5 text-slate-300" />}
                    />
                  </div>
                  <span className="truncate font-medium text-slate-800">{product.name}</span>
                </div>
                <span className="font-bold text-slate-900 tabular-nums shrink-0">
                  ₹{(product.saleRate * qty).toFixed(0)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Items total</span>
              <span className="tabular-nums">₹{itemsTotal.toFixed(0)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Delivery & Handling</span>
              <span className="tabular-nums">₹{(deliveryFee + handlingFee).toFixed(0)}</span>
            </div>
            {tipAmount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Tip</span>
                <span className="tabular-nums">₹{tipAmount}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-black text-slate-900 pt-1">
              <span>To Pay</span>
              <span className="tabular-nums">₹{grandTotal.toFixed(0)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={isPlacingOrder || (paymentMode === 'upi' && !hasUpi)}
            onClick={handleConfirmOrder}
            className="w-full py-3 rounded-xl bg-[#0C831F] hover:bg-[#096917] disabled:opacity-50 text-white text-sm font-black shadow-sm cursor-pointer transition-colors"
          >
            {isPlacingOrder
              ? 'Placing Order...'
              : paymentMode === 'cod'
              ? `Place COD Order (₹${grandTotal.toFixed(0)})`
              : `Confirm UPI Order (₹${grandTotal.toFixed(0)})`}
          </button>
        </div>
      </div>
    </div>
  );
};
