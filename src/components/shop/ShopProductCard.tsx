import React from 'react';
import { Clock, Package, Plus, Minus } from 'lucide-react';
import type { Product } from '../../types';

interface ShopProductCardProps {
  product: Product;
  etaMinutes: number;
  cartQty: number;
  onAdd: (product: Product) => void;
  onIncrement: (productId: string) => void;
  onDecrement: (productId: string) => void;
  onSelectProduct?: (product: Product) => void;
}

export const ShopProductCard: React.FC<ShopProductCardProps> = ({
  product,
  etaMinutes,
  cartQty,
  onAdd,
  onIncrement,
  onDecrement,
  onSelectProduct
}) => {
  const isOut = product.stockQty <= 0;
  const discountPct =
    product.mrp > product.saleRate && product.mrp > 0
      ? Math.round(((product.mrp - product.saleRate) / product.mrp) * 100)
      : 0;

  return (
    <div className="relative bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between hover:shadow-md transition-shadow min-w-0">
      {/* Discount Ribbon */}
      {discountPct > 0 && (
        <div className="absolute top-0 left-3 z-10 bg-[#2563EB] text-white text-[9px] font-black leading-tight px-1.5 py-1 rounded-b-md shadow-xs text-center">
          {discountPct}%
          <span className="block text-[8px] font-bold">OFF</span>
        </div>
      )}

      {/* Product Image */}
      <button
        type="button"
        onClick={() => onSelectProduct?.(product)}
        className="w-full aspect-square rounded-xl bg-slate-50 flex items-center justify-center overflow-hidden mb-2 cursor-pointer group"
      >
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            loading="lazy"
            className={`w-full h-full object-contain p-2 transition-transform duration-200 group-hover:scale-105 ${
              isOut ? 'opacity-45 grayscale' : ''
            }`}
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-slate-300 p-3">
            <Package className="w-10 h-10" />
            <span className="text-[9px] font-bold uppercase mt-1 text-slate-400 truncate max-w-[90px]">
              {product.category}
            </span>
          </div>
        )}
      </button>

      {/* Body */}
      <div className="flex-1 flex flex-col justify-between gap-2 min-w-0">
        <div>
          <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-extrabold text-slate-700 uppercase tracking-tight">
            <Clock className="w-2.5 h-2.5 text-emerald-700" />
            <span>{etaMinutes} MINS</span>
          </div>

          <button
            type="button"
            onClick={() => onSelectProduct?.(product)}
            className="block text-left w-full mt-1.5 cursor-pointer"
          >
            <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 leading-snug line-clamp-2 min-h-[34px]">
              {product.name}
            </h3>
          </button>

          <div className="flex items-center justify-between gap-1 mt-1">
            <span className="text-[11px] font-medium text-slate-500 truncate">
              {product.packInfo && product.packInfo !== '1*1' ? product.packInfo : `1 ${product.unit}`}
            </span>
            {product.stockQty > 0 && product.stockQty <= 3 && (
              <span className="text-[9px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded whitespace-nowrap">
                Only {product.stockQty} left
              </span>
            )}
          </div>
        </div>

        {/* Price + ADD / Stepper */}
        <div className="flex items-center justify-between gap-1.5 pt-1">
          <div className="min-w-0">
            <div className="text-xs sm:text-[13px] font-black text-slate-900 tabular-nums leading-none">
              ₹{product.saleRate.toFixed(0)}
            </div>
            {product.mrp > product.saleRate && (
              <div className="text-[10px] text-slate-400 line-through tabular-nums mt-0.5">
                ₹{product.mrp.toFixed(0)}
              </div>
            )}
          </div>

          {isOut ? (
            <span className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-400 text-[10px] font-bold whitespace-nowrap">
              Out of Stock
            </span>
          ) : cartQty > 0 ? (
            <div className="inline-flex items-center bg-[#0C831F] text-white rounded-lg shadow-xs overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => onDecrement(product.id)}
                className="px-2 py-1.5 hover:bg-[#096917] cursor-pointer active:scale-95"
                aria-label="Decrease quantity"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="px-2 text-xs font-extrabold tabular-nums min-w-[20px] text-center">
                {cartQty}
              </span>
              <button
                type="button"
                onClick={() => onIncrement(product.id)}
                disabled={cartQty >= product.stockQty}
                className="px-2 py-1.5 hover:bg-[#096917] disabled:opacity-40 cursor-pointer active:scale-95"
                aria-label="Increase quantity"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAdd(product)}
              className="px-3.5 py-1.5 rounded-lg border border-[#0C831F] bg-[#F7FFF9] hover:bg-[#0C831F] text-[#0C831F] hover:text-white text-xs font-extrabold transition-colors cursor-pointer active:scale-95 shrink-0"
            >
              ADD
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
