import React, { useState } from 'react';
import {
  ChevronLeft, ChevronDown, Clock, Package, Plus, Minus, ShieldCheck, Tag, Truck
} from 'lucide-react';
import type { Product, ProductBatch } from '../../types';
import { ShopProductCard } from './ShopProductCard';
import { ShopImage } from './ShopImage';

interface ShopProductDetailViewProps {
  product: Product;
  batches: ProductBatch[];
  etaMinutes: number;
  storeName: string;
  cartQty: number;
  cartQtyMap: Map<string, number>;
  similarProducts: Product[];
  onBack: () => void;
  onSelectCategory: (cat: string) => void;
  onSelectProduct: (p: Product) => void;
  onAdd: (p: Product) => void;
  onIncrement: (id: string) => void;
  onDecrement: (id: string) => void;
}

export const ShopProductDetailView: React.FC<ShopProductDetailViewProps> = ({
  product,
  batches,
  etaMinutes,
  storeName,
  cartQty,
  cartQtyMap,
  similarProducts,
  onBack,
  onSelectCategory,
  onSelectProduct,
  onAdd,
  onIncrement,
  onDecrement
}) => {
  const images = [
    ...(product.imageUrl ? [product.imageUrl] : []),
    ...(product.galleryUrls || []).filter((u) => u && u !== product.imageUrl)
  ];
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [selectedBatchIdx, setSelectedBatchIdx] = useState(0);
  const [showDetails, setShowDetails] = useState(false);

  const activeBatch = batches.length > 0 ? batches[Math.min(selectedBatchIdx, batches.length - 1)] : null;
  const displaySaleRate = activeBatch ? activeBatch.salePrice : product.saleRate;
  const displayMrp = activeBatch ? activeBatch.mrp : product.mrp;
  const discountPct =
    displayMrp > displaySaleRate && displayMrp > 0
      ? Math.round(((displayMrp - displaySaleRate) / displayMrp) * 100)
      : 0;
  const unitLabel = product.packInfo && product.packInfo !== '1*1' ? product.packInfo : `1 ${product.unit}`;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Back */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <button
          type="button"
          onClick={onBack}
          className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button type="button" onClick={onBack} className="hover:text-slate-900 cursor-pointer">
          Home
        </button>
        <span>/</span>
        <button
          type="button"
          onClick={() => onSelectCategory(product.category)}
          className="hover:text-slate-900 cursor-pointer truncate max-w-[140px]"
        >
          {product.category}
        </button>
        <span>/</span>
        <span className="text-slate-800 font-semibold truncate">{product.name}</span>
      </div>

      {/* Main 2-Column Product Showcase */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-10">
        {/* Left: Image & Thumbnails + Product Details */}
        <div className="space-y-4">
          <div className="aspect-square rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center p-6 overflow-hidden">
            <ShopImage
              src={images.length > 0 ? images[Math.min(selectedImgIdx, images.length - 1)] : undefined}
              alt={product.name}
              className="w-full h-full object-contain"
              fallback={
                <div className="flex flex-col items-center text-slate-300">
                  <Package className="w-20 h-20" />
                  <span className="text-xs font-bold uppercase mt-2 text-slate-400">{product.category}</span>
                </div>
              }
            />
          </div>

          {images.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {images.map((url, idx) => (
                <button
                  key={url + idx}
                  type="button"
                  onClick={() => setSelectedImgIdx(idx)}
                  className={`w-14 h-14 rounded-xl border-2 p-1 bg-white shrink-0 cursor-pointer overflow-hidden ${
                    selectedImgIdx === idx ? 'border-[#0C831F]' : 'border-slate-200'
                  }`}
                >
                  <ShopImage src={url} alt="" className="w-full h-full object-contain" fallback={<Package className="w-5 h-5 text-slate-300" />} />
                </button>
              ))}
            </div>
          )}

          {/* Product Details Accordion */}
          <div className="pt-3 border-t border-slate-100">
            <h3 className="text-sm font-black text-slate-900">Product Details</h3>
            <div className="mt-2 text-xs text-slate-600 space-y-1">
              <div>
                <span className="font-bold text-slate-800">Category:</span> {product.category}
              </div>
              <div>
                <span className="font-bold text-slate-800">Unit / Pack:</span> {unitLabel}
              </div>
              {showDetails && (
                <>
                  {product.description && (
                    <p className="pt-1 leading-relaxed text-slate-600">{product.description}</p>
                  )}
                  <div>
                    <span className="font-bold text-slate-800">SKU:</span>{' '}
                    <span className="font-mono">{product.sku}</span>
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowDetails((s) => !s)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#0C831F] cursor-pointer"
            >
              <span>{showDetails ? 'View less details' : 'View more details'}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDetails ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Right: Title, Unit Variants, Add to Cart & Trust Badges */}
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-extrabold text-slate-700">
              <Clock className="w-3.5 h-3.5 text-[#0C831F]" />
              <span>{etaMinutes} MINS</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 leading-snug">{product.name}</h1>
          </div>

          {/* Select Unit / Variant */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">Select Unit</div>
            <div className="flex flex-wrap gap-2.5">
              {batches.length > 0 ? (
                batches.map((b, idx) => {
                  const bDisc = b.mrp > b.salePrice && b.mrp > 0 ? Math.round(((b.mrp - b.salePrice) / b.mrp) * 100) : 0;
                  const isSel = selectedBatchIdx === idx;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBatchIdx(idx)}
                      className={`relative px-3.5 py-2.5 rounded-xl border-2 text-left cursor-pointer transition-colors min-w-[105px] ${
                        isSel ? 'border-[#0C831F] bg-emerald-50/40' : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      {bDisc > 0 && (
                        <span className="absolute -top-2 left-2.5 px-1.5 py-0.5 rounded bg-[#2563EB] text-white text-[9px] font-black">
                          {bDisc}% OFF
                        </span>
                      )}
                      <div className="text-xs font-bold text-slate-800 mt-0.5">{unitLabel}</div>
                      <div className="text-xs font-black text-slate-900 tabular-nums mt-0.5">
                        ₹{b.salePrice.toFixed(0)}
                        {b.mrp > b.salePrice && (
                          <span className="text-[10px] font-normal text-slate-400 line-through ml-1">
                            ₹{b.mrp.toFixed(0)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="relative px-4 py-2.5 rounded-xl border-2 border-[#0C831F] bg-emerald-50/40 min-w-[115px]">
                  {discountPct > 0 && (
                    <span className="absolute -top-2 left-2.5 px-1.5 py-0.5 rounded bg-[#2563EB] text-white text-[9px] font-black">
                      {discountPct}% OFF
                    </span>
                  )}
                  <div className="text-xs font-bold text-slate-800 mt-0.5">{unitLabel}</div>
                  <div className="text-xs font-black text-slate-900 tabular-nums mt-0.5">
                    ₹{displaySaleRate.toFixed(0)}
                    {displayMrp > displaySaleRate && (
                      <span className="text-[10px] font-normal text-slate-400 line-through ml-1">
                        ₹{displayMrp.toFixed(0)}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Price & Add to Cart Row */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <div>
              <div className="text-xs font-semibold text-slate-500">{unitLabel}</div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-xl font-black text-slate-900 tabular-nums">₹{displaySaleRate.toFixed(0)}</span>
                {displayMrp > displaySaleRate && (
                  <span className="text-xs text-slate-400 line-through tabular-nums">
                    MRP ₹{displayMrp.toFixed(0)}
                  </span>
                )}
                {discountPct > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#2563EB] text-white text-[10px] font-black">
                    {discountPct}% OFF
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-400">(Inclusive of all taxes)</div>
            </div>

            {product.stockQty <= 0 ? (
              <span className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-bold">
                Currently Out of Stock
              </span>
            ) : cartQty > 0 ? (
              <div className="inline-flex items-center bg-[#0C831F] text-white rounded-xl overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => onDecrement(product.id)}
                  className="px-4 py-2.5 hover:bg-[#096917] cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-black tabular-nums">{cartQty}</span>
                <button
                  type="button"
                  onClick={() => onIncrement(product.id)}
                  disabled={cartQty >= product.stockQty}
                  className="px-4 py-2.5 hover:bg-[#096917] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onAdd(product)}
                className="px-7 py-3 rounded-xl bg-[#0C831F] hover:bg-[#096917] text-white text-sm font-extrabold shadow-sm cursor-pointer active:scale-95 transition-all"
              >
                Add to cart
              </button>
            )}
          </div>

          {/* Why shop from us */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <h3 className="text-sm font-black text-slate-900">Why shop from {storeName}?</h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4 text-amber-600" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Superfast Doorstep Delivery</div>
                  <div className="text-slate-500">Delivered directly from our store counter in {etaMinutes} minutes.</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-emerald-50 flex items-center justify-center shrink-0">
                  <Tag className="w-4 h-4 text-[#0C831F]" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">Best Prices & Store Offers</div>
                  <div className="text-slate-500">Same low mart prices with instant MRP discounts.</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">100% Genuine Store Stock</div>
                  <div className="text-slate-500">Freshly packed directly from our verified store inventory.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Similar Products Carousel */}
      {similarProducts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base sm:text-xl font-black text-slate-900">Similar products</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {similarProducts.slice(0, 6).map((p) => (
              <ShopProductCard
                key={p.id}
                product={p}
                etaMinutes={etaMinutes}
                cartQty={cartQtyMap.get(p.id) || 0}
                onAdd={onAdd}
                onIncrement={onIncrement}
                onDecrement={onDecrement}
                onSelectProduct={onSelectProduct}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
