import React, { useEffect, useMemo, useState } from 'react';
import {
  Search, ShoppingCart, MapPin, ChevronDown, User, Clock, X, Plus, Minus,
  ArrowRight, Package, Sparkles, ChevronLeft, Store, CheckCircle2
} from 'lucide-react';
import { useStorefrontStore } from '../../store/useStorefrontStore';
import { ShopProductCard } from './ShopProductCard';
import { ShopProductDetailView } from './ShopProductDetailView';
import { ShopCheckoutView } from './ShopCheckoutView';
import { ShopAccountView } from './ShopAccountView';
import { ShopImage } from './ShopImage';
import { matchesProductFreeText, scoreProductSearchMatch } from '../../utils/formatters';
import type { OnlineOrder, Product } from '../../types';

const SEARCH_SUGGESTIONS = ['"milk"', '"chips"', '"rice"', '"cold drink"', '"masala"', '"chocolate"'];

const CATEGORY_TINTS = [
  'bg-emerald-50 text-emerald-700',
  'bg-amber-50 text-amber-700',
  'bg-blue-50 text-blue-700',
  'bg-rose-50 text-rose-700',
  'bg-violet-50 text-violet-700',
  'bg-teal-50 text-teal-700'
];

function getCategoryTint(idx: number) {
  return CATEGORY_TINTS[idx % CATEGORY_TINTS.length];
}

export const ShopPage: React.FC = () => {
  const {
    products,
    batchesByProductId,
    isLoading,
    storeName,
    storeAddress,
    storeUpiId,
    deliverySettings,
    cart,
    tipAmount,
    isCartOpen,
    searchQuery,
    selectedCategory,
    selectedAddress,
    customerPhone,
    customerName,
    savedAddresses,
    orders,
    isPlacingOrder,
    loadStorefrontData,
    setSearchQuery,
    setSelectedCategory,
    setIsCartOpen,
    setTipAmount,
    setSelectedAddress,
    loginCustomer,
    sendCustomerOtp,
    verifyCustomerOtp,
    logoutCustomer,
    loadCustomerData,
    saveCustomerAddress,
    deleteCustomerAddress,
    placeOnlineOrder,
    reorderFromPastOrder,
    addItem,
    incrementQty,
    decrementQty
  } = useStorefrontStore();

  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<'relevance' | 'price_asc' | 'price_desc' | 'discount'>('relevance');
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [viewMode, setViewMode] = useState<'shop' | 'checkout' | 'account' | 'order_success'>('shop');
  const [accountTab, setAccountTab] = useState<'orders' | 'addresses'>('orders');
  const [placedOrder, setPlacedOrder] = useState<OnlineOrder | null>(null);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [pendingCheckoutAfterLogin, setPendingCheckoutAfterLogin] = useState(false);
  const [loginPhoneInput, setLoginPhoneInput] = useState('');
  const [loginNameInput, setLoginNameInput] = useState('');
  const [loginStep, setLoginStep] = useState<'phone' | 'otp'>('phone');
  const [loginOtpInput, setLoginOtpInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [locLabel, setLocLabel] = useState(selectedAddress.label || 'Home');
  const [locAddress, setLocAddress] = useState(selectedAddress.fullAddress || '');
  const [locPincode, setLocPincode] = useState(selectedAddress.pincode || '');

  useEffect(() => {
    void loadStorefrontData();
  }, [loadStorefrontData]);

  useEffect(() => {
    if (customerPhone) {
      void loadCustomerData(customerPhone);
    }
  }, [customerPhone, loadCustomerData]);

  useEffect(() => {
    const id = setInterval(() => {
      setPlaceholderIdx((i) => (i + 1) % SEARCH_SUGGESTIONS.length);
    }, 2400);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 140);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) map.set(item.product.id, item.qty);
    return map;
  }, [cart]);

  const cartTotals = useMemo(() => {
    let count = 0;
    let itemsTotal = 0;
    let mrpTotal = 0;
    for (const item of cart) {
      count += item.qty;
      itemsTotal += item.product.saleRate * item.qty;
      const effectiveMrp = Math.max(item.product.mrp || 0, item.product.saleRate);
      mrpTotal += effectiveMrp * item.qty;
    }
    const savings = Math.max(0, Math.round(mrpTotal - itemsTotal));
    const isFreeDelivery = itemsTotal >= deliverySettings.freeDeliveryThreshold || count === 0;
    const deliveryFee = isFreeDelivery ? 0 : deliverySettings.deliveryFee;
    const handlingFee = count > 0 ? deliverySettings.handlingFee : 0;
    const grandTotal = itemsTotal + deliveryFee + handlingFee + tipAmount;
    const amountForFreeDelivery = Math.max(0, deliverySettings.freeDeliveryThreshold - itemsTotal);
    return {
      count,
      itemsTotal,
      savings,
      isFreeDelivery,
      deliveryFee,
      handlingFee,
      grandTotal,
      amountForFreeDelivery
    };
  }, [cart, deliverySettings, tipAmount]);

  // Group categories dynamically from catalog
  const categoryStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; inStockCount: number; sampleImg?: string; items: Product[] }>();
    for (const p of products) {
      const cat = p.category || 'Daily Essentials';
      const entry = map.get(cat) || { name: cat, count: 0, inStockCount: 0, sampleImg: p.imageUrl, items: [] };
      entry.count += 1;
      if (p.stockQty > 0) entry.inStockCount += 1;
      if (!entry.sampleImg && p.imageUrl) entry.sampleImg = p.imageUrl;
      entry.items.push(p);
      map.set(cat, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.inStockCount - a.inStockCount || b.count - a.count);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = debouncedSearch.trim();
    let list = products;
    if (selectedCategory) {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (q) {
      list = list
        .filter((p) => matchesProductFreeText(p, q))
        .sort((a, b) => scoreProductSearchMatch(a, q) - scoreProductSearchMatch(b, q));
    } else if (selectedCategory) {
      list = [...list].sort((a, b) => (b.stockQty > 0 ? 1 : 0) - (a.stockQty > 0 ? 1 : 0));
    }
    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => a.saleRate - b.saleRate);
    } else if (sortBy === 'price_desc') {
      list = [...list].sort((a, b) => b.saleRate - a.saleRate);
    } else if (sortBy === 'discount') {
      const disc = (p: Product) => (p.mrp > p.saleRate && p.mrp > 0 ? (p.mrp - p.saleRate) / p.mrp : 0);
      list = [...list].sort((a, b) => disc(b) - disc(a));
    }
    return list;
  }, [products, selectedCategory, debouncedSearch, sortBy]);

  const similarProducts = useMemo(() => {
    if (!activeProduct) return [];
    return products
      .filter((p) => p.category === activeProduct.category && p.id !== activeProduct.id && p.stockQty > 0)
      .slice(0, 6);
  }, [products, activeProduct]);

  const isFiltering = Boolean(debouncedSearch.trim() || selectedCategory);

  const [locError, setLocError] = useState('');

  const handleSaveLocation = (e: React.FormEvent) => {
    e.preventDefault();
    setLocError('');
    const pin = locPincode.trim();
    const allowedPins = deliverySettings.serviceablePincodes || [];
    if (allowedPins.length > 0 && (!pin || !allowedPins.includes(pin))) {
      setLocError(`Sorry, we currently deliver only to pincodes: ${allowedPins.join(', ')}`);
      return;
    }
    setSelectedAddress({
      label: locLabel.trim() || 'Home',
      fullAddress: locAddress.trim() || storeAddress || 'Local Delivery Area',
      pincode: pin
    });
    setIsLocationModalOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 font-sans pb-24 sm:pb-12">
      {/* STICKY TOP HEADER (Blinkit Style) */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 sm:gap-4">
          {/* Brand + Delivery ETA */}
          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory(null);
                setSearchQuery('');
                setActiveProduct(null);
                setViewMode('shop');
              }}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-[#F8CB46] flex items-center justify-center shadow-xs border border-amber-300">
                <Store className="w-5 h-5 text-slate-900" />
              </div>
              <div className="text-left leading-none hidden sm:block">
                <div className="text-base font-black tracking-tight text-slate-900">
                  {storeName}
                </div>
                <div className="text-[10px] font-bold text-[#0C831F] uppercase tracking-wider mt-0.5">
                  Express Mart
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setIsLocationModalOpen(true)}
              className="text-left min-w-0 cursor-pointer group"
            >
              <div className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1">
                <span>Delivery in {deliverySettings.etaMinutes} minutes</span>
              </div>
              <div className="text-[11px] text-slate-600 flex items-center gap-1 truncate max-w-[190px] sm:max-w-[230px]">
                <MapPin className="w-3 h-3 text-[#0C831F] shrink-0" />
                <span className="truncate font-medium">
                  {selectedAddress.label} - {selectedAddress.fullAddress}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0 group-hover:text-slate-900" />
              </div>
            </button>
          </div>

          {/* Search Bar */}
          <div className="order-3 md:order-2 w-full md:flex-1 max-w-2xl relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${SEARCH_SUGGESTIONS[placeholderIdx]}`}
              className="w-full h-10 sm:h-11 pl-10 pr-9 bg-[#F8F8F8] border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0C831F]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Account + My Cart */}
          <div className="order-2 md:order-3 flex items-center gap-2 sm:gap-3 shrink-0">
            <a
              href="/"
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              title="Open POS Counter"
            >
              POS
            </a>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (!customerPhone) {
                    setPendingCheckoutAfterLogin(false);
                    setIsLoginModalOpen(true);
                  } else {
                    setIsAccountMenuOpen((o) => !o);
                  }
                }}
                className="px-2.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <User className="w-4 h-4 text-slate-600" />
                <span className="hidden sm:inline">{customerPhone ? 'Account' : 'Login'}</span>
                {customerPhone && <ChevronDown className="w-3.5 h-3.5 text-slate-500" />}
              </button>

              {isAccountMenuOpen && customerPhone && (
                <div className="absolute right-0 mt-1.5 w-52 bg-white rounded-2xl border border-slate-200 shadow-xl py-2 z-50 text-xs">
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <div className="font-black text-slate-900 truncate">{customerName || 'Customer'}</div>
                    <div className="text-[11px] font-mono text-slate-500">+91 {customerPhone}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      setAccountTab('orders');
                      setViewMode('account');
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                  >
                    My Orders
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      setAccountTab('addresses');
                      setViewMode('account');
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                  >
                    Saved Addresses
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      logoutCustomer();
                      setViewMode('shop');
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-rose-50 font-bold text-rose-600 cursor-pointer"
                  >
                    Log Out
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className={`px-3.5 py-2 sm:py-2.5 rounded-xl font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer shadow-xs ${
                cartTotals.count > 0
                  ? 'bg-[#0C831F] hover:bg-[#096917] text-white'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              {cartTotals.count > 0 ? (
                <div className="text-left leading-tight">
                  <div className="text-[11px] font-bold">{cartTotals.count} item{cartTotals.count > 1 ? 's' : ''}</div>
                  <div className="text-xs font-black tabular-nums">₹{cartTotals.itemsTotal.toFixed(0)}</div>
                </div>
              ) : (
                <span>My Cart</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 space-y-6">
        {isLoading ? (
          <div className="py-20 text-center text-sm font-bold text-slate-500">
            Loading {storeName} catalog...
          </div>
        ) : viewMode === 'order_success' && placedOrder ? (
          <div className="max-w-lg mx-auto bg-white rounded-3xl border border-emerald-200 p-6 sm:p-8 text-center space-y-4 shadow-sm">
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-[#0C831F] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">Order Placed Successfully!</h2>
              <p className="text-xs text-slate-600 mt-1">
                Order <strong className="font-mono text-slate-900">{placedOrder.orderNumber}</strong> • Arriving in{' '}
                <strong>{placedOrder.etaMinutes} minutes</strong>
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-left space-y-1">
              <div><strong>Amount:</strong> ₹{placedOrder.grandTotal.toFixed(0)} ({placedOrder.paymentMode.toUpperCase()})</div>
              <div><strong>Delivering to:</strong> {placedOrder.addressSnapshot.label} — {placedOrder.addressSnapshot.fullAddress}</div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setAccountTab('orders');
                  setViewMode('account');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0C831F] text-white text-xs font-extrabold cursor-pointer"
              >
                Track in My Orders
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  setViewMode('shop');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        ) : viewMode === 'checkout' ? (
          <ShopCheckoutView
            storeName={storeName}
            storeUpiId={storeUpiId}
            cart={cart}
            itemsTotal={cartTotals.itemsTotal}
            deliveryFee={cartTotals.deliveryFee}
            handlingFee={cartTotals.handlingFee}
            tipAmount={tipAmount}
            grandTotal={cartTotals.grandTotal}
            selectedAddress={selectedAddress}
            isPlacingOrder={isPlacingOrder}
            onBack={() => setViewMode('shop')}
            onChangeAddress={() => setIsLocationModalOpen(true)}
            onPlaceOrder={async (opts) => {
              const created = await placeOnlineOrder(opts);
              setPlacedOrder(created);
              setViewMode('order_success');
            }}
          />
        ) : viewMode === 'account' && customerPhone ? (
          <ShopAccountView
            customerPhone={customerPhone}
            customerName={customerName}
            initialTab={accountTab}
            orders={orders}
            savedAddresses={savedAddresses}
            onBack={() => setViewMode('shop')}
            onLogout={() => {
              logoutCustomer();
              setViewMode('shop');
            }}
            onAddAddress={saveCustomerAddress}
            onDeleteAddress={deleteCustomerAddress}
            onSelectAddress={(addr) => {
              setSelectedAddress({
                label: addr.label,
                fullAddress: addr.fullAddress,
                pincode: addr.pincode || ''
              });
            }}
            onReorder={(ord) => {
              reorderFromPastOrder(ord);
              setViewMode('shop');
            }}
          />
        ) : activeProduct ? (
          <ShopProductDetailView
            product={activeProduct}
            batches={batchesByProductId[activeProduct.id] || []}
            etaMinutes={deliverySettings.etaMinutes}
            storeName={storeName}
            cartQty={cartQtyMap.get(activeProduct.id) || 0}
            cartQtyMap={cartQtyMap}
            similarProducts={similarProducts}
            onBack={() => setActiveProduct(null)}
            onSelectCategory={(cat) => {
              setActiveProduct(null);
              setSelectedCategory(cat);
            }}
            onSelectProduct={(p) => {
              setActiveProduct(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAdd={addItem}
            onIncrement={incrementQty}
            onDecrement={decrementQty}
          />
        ) : isFiltering ? (
          /* BLINKIT CATEGORY LISTING & SEARCH VIEW (Left Category Sidebar + Grid) */
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory(null);
                    setSearchQuery('');
                  }}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-slate-900 truncate">
                    {selectedCategory || `Search results for "${debouncedSearch}"`}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Showing {Math.min(filteredProducts.length, 60)} of {filteredProducts.length} products
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer focus:outline-none focus:border-[#0C831F]"
                >
                  <option value="relevance">Sort: Relevance</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="discount">Highest Discount</option>
                </select>
                {selectedCategory && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="text-xs font-bold text-[#0C831F] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Home
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3">
              {/* Left Sticky Category Sidebar */}
              <aside className="hidden sm:flex flex-col w-24 md:w-28 bg-white border border-slate-200 rounded-2xl p-1.5 gap-1 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto shrink-0">
                {categoryStats.slice(0, 20).map((cat) => {
                  const isActiveCat = selectedCategory === cat.name;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => setSelectedCategory(cat.name)}
                      className={`p-2 rounded-xl flex flex-col items-center text-center transition-colors cursor-pointer border-l-4 ${
                        isActiveCat
                          ? 'bg-emerald-50 border-[#0C831F] text-[#0C831F]'
                          : 'bg-white border-transparent text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center overflow-hidden p-1">
                        <ShopImage
                          src={cat.sampleImg}
                          alt=""
                          className="w-full h-full object-contain"
                          fallback={<Package className="w-5 h-5 text-slate-400" />}
                        />
                      </div>
                      <span className="text-[10px] font-bold leading-tight mt-1 line-clamp-2">{cat.name}</span>
                    </button>
                  );
                })}
              </aside>

              {/* Main Product Grid */}
              <div className="flex-1 min-w-0">
                {filteredProducts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
                    <Package className="w-10 h-10 text-slate-300 mx-auto" />
                    <div className="text-sm font-bold text-slate-700">No matching products found</div>
                    <p className="text-xs text-slate-500">Try searching another keyword or clear your category filter.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
                    {filteredProducts.slice(0, 60).map((p) => (
                      <ShopProductCard
                        key={p.id}
                        product={p}
                        etaMinutes={deliverySettings.etaMinutes}
                        cartQty={cartQtyMap.get(p.id) || 0}
                        onAdd={addItem}
                        onIncrement={incrementQty}
                        onDecrement={decrementQty}
                        onSelectProduct={(prod) => {
                          setActiveProduct(prod);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        ) : (
          /* BLINKIT HOME VIEW */
          <>
            {/* Hero Banner */}
            <section className="rounded-3xl bg-gradient-to-r from-[#1E7E34] via-[#27993E] to-[#52B75B] text-white p-5 sm:p-8 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="max-w-xl space-y-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-extrabold uppercase tracking-wide">
                  <Sparkles className="w-3.5 h-3.5 text-[#F8CB46]" />
                  {deliverySettings.isStoreOnline ? `Delivering in ${deliverySettings.etaMinutes} mins` : 'Store Currently Closed'}
                </span>
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
                  {deliverySettings.heroBannerTitle}
                </h1>
                <p className="text-xs sm:text-sm text-emerald-50 font-medium">
                  {deliverySettings.heroBannerSubtitle}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (categoryStats[0]) setSelectedCategory(categoryStats[0].name);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-white text-[#0C831F] font-extrabold text-xs sm:text-sm shadow-sm hover:bg-emerald-50 cursor-pointer"
                  >
                    Shop Now
                  </button>
                </div>
              </div>
              <div className="hidden md:flex items-center gap-3 bg-white/10 border border-white/20 rounded-2xl p-4 backdrop-blur-xs">
                <Clock className="w-9 h-9 text-[#F8CB46]" />
                <div>
                  <div className="text-sm font-black">Free Delivery</div>
                  <div className="text-xs text-emerald-100">On orders above ₹{deliverySettings.freeDeliveryThreshold}</div>
                </div>
              </div>
            </section>

            {/* 3 Promo Feature Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  title: 'Snacks & Munchies',
                  sub: 'Chips, biscuits, namkeen & more',
                  bg: 'from-[#0EA5A4] to-[#14B8A6]',
                  text: 'text-white',
                  match: /snack|chip|biscuit|namkeen|chocolate|candy/i
                },
                {
                  title: 'Daily Groceries & Masala',
                  sub: 'Atta, rice, oil, spices & staples',
                  bg: 'from-[#FACC15] to-[#F59E0B]',
                  text: 'text-slate-900',
                  match: /masala|spice|grocery|atta|rice|dal|oil/i
                },
                {
                  title: 'Personal & Home Care',
                  sub: 'Cosmetics, soaps, cleaning & essentials',
                  bg: 'from-[#DBEAFE] to-[#BFDBFE]',
                  text: 'text-slate-900',
                  match: /personal|care|cosmetic|beauty|home|clean/i
                }
              ].map((card, idx) => {
                const matchedCat = categoryStats.find((c) => card.match.test(c.name))?.name || categoryStats[idx]?.name || null;
                return (
                  <div
                    key={card.title}
                    className={`rounded-2xl bg-gradient-to-br ${card.bg} ${card.text} p-4 sm:p-5 flex flex-col justify-between min-h-[128px] shadow-2xs`}
                  >
                    <div>
                      <h3 className="text-base sm:text-lg font-black leading-snug">{card.title}</h3>
                      <p className="text-xs opacity-85 mt-0.5">{card.sub}</p>
                    </div>
                    <div className="pt-3">
                      <button
                        type="button"
                        onClick={() => matchedCat && setSelectedCategory(matchedCat)}
                        className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-extrabold hover:bg-slate-800 cursor-pointer"
                      >
                        Order Now
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Category Icon Grid */}
            <section className="space-y-3">
              <h2 className="text-base sm:text-lg font-black text-slate-900">Shop by Category</h2>
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2 sm:gap-3">
                {categoryStats.slice(0, 20).map((cat, idx) => (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className="flex flex-col items-center text-center group cursor-pointer"
                  >
                    <div className={`w-full aspect-square rounded-2xl border border-slate-200/80 flex items-center justify-center overflow-hidden p-2 group-hover:border-[#0C831F] transition-colors ${cat.sampleImg ? 'bg-[#EEF4FF]' : getCategoryTint(idx)}`}>
                      <ShopImage
                        src={cat.sampleImg}
                        alt={cat.name}
                        className="w-full h-full object-contain"
                        fallback={
                          <span className="text-base sm:text-lg font-black tracking-tight uppercase">
                            {cat.name.slice(0, 2)}
                          </span>
                        }
                      />
                    </div>
                    <span className="text-[11px] font-bold text-slate-800 mt-1.5 line-clamp-2 leading-tight">
                      {cat.name}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Category Horizontal Carousels */}
            {categoryStats
              .filter((c) => c.inStockCount > 0)
              .slice(0, 6)
              .map((cat) => {
                const shelfItems = cat.items.filter((i) => i.stockQty > 0).slice(0, 12);
                return (
                  <section key={cat.name} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base sm:text-xl font-black text-slate-900">{cat.name}</h2>
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(cat.name)}
                        className="text-xs sm:text-sm font-extrabold text-[#0C831F] hover:underline cursor-pointer"
                      >
                        see all
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3">
                      {shelfItems.slice(0, 6).map((p) => (
                        <ShopProductCard
                          key={p.id}
                          product={p}
                          etaMinutes={deliverySettings.etaMinutes}
                          cartQty={cartQtyMap.get(p.id) || 0}
                          onAdd={addItem}
                          onIncrement={incrementQty}
                          onDecrement={decrementQty}
                          onSelectProduct={setActiveProduct}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
          </>
        )}
      </main>

      {/* FLOATING MOBILE BOTTOM CART BAR */}
      {cartTotals.count > 0 && !isCartOpen && (
        <div className="sm:hidden fixed bottom-3 left-3 right-3 z-40">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="w-full px-4 py-3 rounded-2xl bg-[#0C831F] text-white shadow-xl flex items-center justify-between font-extrabold text-sm cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <ShoppingCart className="w-4 h-4" />
              <span>
                {cartTotals.count} item{cartTotals.count > 1 ? 's' : ''} • ₹{cartTotals.itemsTotal.toFixed(0)}
              </span>
            </div>
            <span className="inline-flex items-center gap-1">
              View Cart <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* SLIDE-OVER MY CART DRAWER */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[#F5F7FA] h-full flex flex-col shadow-2xl">
            <div className="bg-white px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">My Cart</h2>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <ShoppingCart className="w-12 h-12 text-slate-300" />
                <div className="text-base font-extrabold text-slate-800">Your cart is empty</div>
                <p className="text-xs text-slate-500">Add groceries, snacks, or daily essentials to get started.</p>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-[#0C831F] text-white text-xs font-extrabold cursor-pointer"
                >
                  Start Shopping
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-3">
                  {cartTotals.savings > 0 && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-between text-xs font-bold text-blue-700">
                      <span>Your total savings</span>
                      <span>₹{cartTotals.savings}</span>
                    </div>
                  )}

                  {!cartTotals.isFreeDelivery && (
                    <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                      Add ₹{cartTotals.amountForFreeDelivery.toFixed(0)} more for FREE delivery!
                    </div>
                  )}

                  {/* Shipment Items */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-3">
                    <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center">
                        <Clock className="w-5 h-5 text-[#0C831F]" />
                      </div>
                      <div>
                        <div className="text-xs font-black text-slate-900">
                          {cartTotals.isFreeDelivery ? 'Free delivery' : 'Delivery'} in {deliverySettings.etaMinutes} minutes
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Shipment of {cartTotals.count} item{cartTotals.count > 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>

                    {cart.map(({ product, qty }) => (
                      <div key={product.id} className="flex items-center justify-between gap-2.5">
                        <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden">
                          <ShopImage
                            src={product.imageUrl}
                            alt={product.name}
                            className="w-full h-full object-contain p-1"
                            fallback={<Package className="w-5 h-5 text-slate-300" />}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{product.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {product.packInfo && product.packInfo !== '1*1' ? product.packInfo : `1 ${product.unit}`}
                          </div>
                          <div className="text-xs font-black text-slate-900 tabular-nums mt-0.5">
                            ₹{(product.saleRate * qty).toFixed(0)}
                            {product.mrp > product.saleRate && (
                              <span className="text-[10px] font-normal text-slate-400 line-through ml-1.5">
                                ₹{(product.mrp * qty).toFixed(0)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="inline-flex items-center bg-[#0C831F] text-white rounded-lg overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() => decrementQty(product.id)}
                            className="px-2 py-1.5 hover:bg-[#096917] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2 text-xs font-extrabold tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() => incrementQty(product.id)}
                            disabled={qty >= product.stockQty}
                            className="px-2 py-1.5 hover:bg-[#096917] disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Bill Details */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2 text-xs">
                    <div className="font-black text-slate-900 text-sm">Bill details</div>
                    <div className="flex justify-between text-slate-700">
                      <span>Items total</span>
                      <span className="font-bold tabular-nums">₹{cartTotals.itemsTotal.toFixed(0)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>Delivery charge</span>
                      <span className={`font-bold ${cartTotals.isFreeDelivery ? 'text-[#0C831F]' : ''}`}>
                        {cartTotals.isFreeDelivery ? 'FREE' : `₹${cartTotals.deliveryFee}`}
                      </span>
                    </div>
                    {cartTotals.handlingFee > 0 && (
                      <div className="flex justify-between text-slate-700">
                        <span>Handling charge</span>
                        <span className="font-bold tabular-nums">₹{cartTotals.handlingFee}</span>
                      </div>
                    )}
                    {tipAmount > 0 && (
                      <div className="flex justify-between text-slate-700">
                        <span>Delivery partner tip</span>
                        <span className="font-bold tabular-nums">₹{tipAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-black text-slate-900 pt-2 border-t border-slate-100">
                      <span>Grand total</span>
                      <span className="tabular-nums">₹{cartTotals.grandTotal.toFixed(0)}</span>
                    </div>
                  </div>

                  {/* Tip Delivery Partner */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2">
                    <div className="text-xs font-black text-slate-900">Tip your delivery partner</div>
                    <p className="text-[11px] text-slate-500">100% of your tip goes directly to your delivery partner.</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {[0, 20, 30, 50].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTipAmount(amt)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                            tipAmount === amt
                              ? 'bg-emerald-50 border-[#0C831F] text-[#0C831F]'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {amt === 0 ? 'No Tip' : `₹${amt}`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Sticky Checkout Footer */}
                <div className="bg-white border-t border-slate-200 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-[#0C831F] shrink-0" />
                      <span className="font-bold text-slate-800 truncate">
                        Delivering to {selectedAddress.label}: {selectedAddress.fullAddress}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsLocationModalOpen(true)}
                      className="text-[#0C831F] font-extrabold shrink-0 ml-2 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!customerPhone) {
                        setIsCartOpen(false);
                        setPendingCheckoutAfterLogin(true);
                        setIsLoginModalOpen(true);
                        return;
                      }
                      if (!selectedAddress.fullAddress || selectedAddress.label === 'Select Location') {
                        setIsLocationModalOpen(true);
                        return;
                      }
                      setIsCartOpen(false);
                      setViewMode('checkout');
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-[#0C831F] hover:bg-[#096917] text-white flex items-center justify-between font-black text-sm cursor-pointer shadow-sm"
                  >
                    <div className="text-left leading-tight">
                      <div className="tabular-nums">₹{cartTotals.grandTotal.toFixed(0)}</div>
                      <div className="text-[10px] font-semibold opacity-90">TOTAL</div>
                    </div>
                    <span className="inline-flex items-center gap-1">
                      Proceed To Pay <ArrowRight className="w-4 h-4" />
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* CUSTOMER MOBILE LOGIN MODAL */}
      {isLoginModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/50 backdrop-blur-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (isAuthBusy) return;
              const cleanPhone = loginPhoneInput.replace(/\D/g, '');
              if (cleanPhone.length < 10) return;

              setLoginError('');
              setIsAuthBusy(true);
              try {
                if (loginStep === 'phone') {
                  const res = await sendCustomerOtp(cleanPhone);
                  if (!res.ok) {
                    setLoginError(res.message || 'Could not send OTP.');
                    return;
                  }
                  if (res.mode === 'sms') {
                    setLoginStep('otp');
                    setLoginOtpInput('');
                    return;
                  }
                  // Fallback when Supabase SMS provider isn't configured yet
                  await loginCustomer(cleanPhone, loginNameInput);
                } else {
                  const verifyRes = await verifyCustomerOtp(cleanPhone, loginOtpInput, loginNameInput);
                  if (!verifyRes.ok) {
                    setLoginError(verifyRes.error || 'Invalid OTP.');
                    return;
                  }
                }

                setLoginStep('phone');
                setLoginOtpInput('');
                setIsLoginModalOpen(false);
                if (pendingCheckoutAfterLogin) {
                  setPendingCheckoutAfterLogin(false);
                  if (!selectedAddress.fullAddress || selectedAddress.label === 'Select Location') {
                    setIsLocationModalOpen(true);
                  } else {
                    setViewMode('checkout');
                  }
                }
              } finally {
                setIsAuthBusy(false);
              }
            }}
            className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8CB46] flex items-center justify-center">
                  <Store className="w-5 h-5 text-slate-900" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Sign in to {storeName}</h3>
                  <p className="text-[11px] text-slate-500">
                    {loginStep === 'otp' ? `Enter OTP sent to +91 ${loginPhoneInput}` : 'Fast checkout & order tracking'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLoginStep('phone');
                  setLoginError('');
                  setIsLoginModalOpen(false);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loginError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                {loginError}
              </div>
            )}

            {loginStep === 'phone' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Number *</label>
                  <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden focus-within:border-[#0C831F]">
                    <span className="px-3 py-2.5 bg-slate-50 text-xs font-bold text-slate-600 border-r border-slate-200">
                      +91
                    </span>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={loginPhoneInput}
                      onChange={(e) => setLoginPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit mobile number"
                      className="flex-1 px-3 py-2.5 text-sm font-mono focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Your Name</label>
                  <input
                    type="text"
                    required
                    value={loginNameInput}
                    onChange={(e) => setLoginNameInput(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-xs focus:outline-none focus:border-[#0C831F]"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">6-Digit OTP *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={loginOtpInput}
                    onChange={(e) => setLoginOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-center text-base font-mono tracking-[0.4em] focus:outline-none focus:border-[#0C831F]"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginStep('phone');
                      setLoginError('');
                    }}
                    className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Change number
                  </button>
                  <button
                    type="button"
                    disabled={isAuthBusy}
                    onClick={() => void sendCustomerOtp(loginPhoneInput)}
                    className="font-bold text-[#0C831F] hover:underline cursor-pointer"
                  >
                    Resend OTP
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={
                isAuthBusy ||
                loginPhoneInput.replace(/\D/g, '').length < 10 ||
                (loginStep === 'otp' && loginOtpInput.length < 4)
              }
              className="w-full py-3 rounded-xl bg-[#0C831F] hover:bg-[#096917] disabled:opacity-40 text-white text-sm font-extrabold cursor-pointer"
            >
              {isAuthBusy
                ? 'Please wait...'
                : loginStep === 'otp'
                  ? 'Verify & Sign In'
                  : 'Continue'}
            </button>
          </form>
        </div>
      )}

      {/* DELIVERY LOCATION MODAL */}
      {isLocationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/50 backdrop-blur-xs">
          <form onSubmit={handleSaveLocation} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Change Location</h3>
              <button type="button" onClick={() => setIsLocationModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Address Label</label>
              <div className="flex gap-2">
                {['Home', 'Work', 'Hotel', 'Other'].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setLocLabel(lbl)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      locLabel === lbl ? 'bg-emerald-50 border-[#0C831F] text-[#0C831F]' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Full Delivery Address</label>
              <input
                type="text"
                required
                value={locAddress}
                onChange={(e) => setLocAddress(e.target.value)}
                placeholder="House / Flat No, Street, Area..."
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs focus:outline-none focus:border-[#0C831F]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Pincode</label>
              <input
                type="text"
                value={locPincode}
                onChange={(e) => {
                  setLocPincode(e.target.value);
                  setLocError('');
                }}
                placeholder="e.g. 440014"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono focus:outline-none focus:border-[#0C831F]"
              />
            </div>
            {locError && (
              <p className="text-xs font-bold text-rose-600">{locError}</p>
            )}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0C831F] hover:bg-[#096917] text-white text-xs font-extrabold cursor-pointer"
            >
              Confirm Location
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
