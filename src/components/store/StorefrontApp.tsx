import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingCart,
  Search,
  User,
  LogOut,
  Package,
  Banknote,
  Plus,
  Minus,
  MapPin,
  CheckCircle2,
  Clock,
  XCircle,
  X,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Navigation,
  ShieldCheck,
  Receipt,
  AlertCircle,
  ArrowRight,
  Copy,
  Check,
  Download,
  Trash2,
  ClipboardList,
  Home,
  LayoutGrid,
  RotateCcw,
  Wallet,
  Heart,
  MessageCircle,
  FileText,
  ShoppingBag,
} from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabase';
import { db } from '../../lib/db';
import { useStorefrontStore } from '../../store/useStorefrontStore';
import { useStorefrontConfigStore } from '../../store/useStorefrontConfigStore';
import { StoreAuthModal } from './StoreAuthModal';
import {
  checkLocationServiceability,
  VASUDEV_NAGAR_DEFAULT,
  VASUDEV_NAGAR_LOCALITIES,
} from '../../utils/geofence';
import type {
  DeliveryAddressSnapshot,
  GstRate,
  OnlineOrder,
  OnlineOrderStatus,
  Product,
  TaxType,
  UnitType,
} from '../../types';

function formatCategoryLabel(name: string): string {
  const cleaned = name.trim();
  if (!cleaned || cleaned.toUpperCase() === 'UNCATEGORIZED') return 'Everyday Essentials';
  return cleaned
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatMoney(n: number) {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function mapStoreProduct(row: any): Product {
  return {
    id: String(row.id),
    sku: String(row.sku || ''),
    barcode: String(row.barcode || ''),
    name: String(row.name || ''),
    category: String(row.category || 'General'),
    packInfo: String(row.pack_info || ''),
    unit: (row.unit || 'Pcs') as UnitType,
    mrp: Number(row.mrp || 0),
    purchaseRate: Number(row.purchase_rate || 0),
    saleRate: Number(row.sale_rate ?? row.selling_rate ?? 0),
    onlinePrice:
      row.online_price !== null && row.online_price !== undefined ? Number(row.online_price) : undefined,
    onlineBadge: row.online_badge || undefined,
    isFeaturedOnline: Boolean(row.is_featured_online),
    hsnCode: String(row.hsn_code || ''),
    gstRate: Number(row.gst_rate || 0) as GstRate,
    taxType: (row.tax_type || 'inclusive') as TaxType,
    stockQty: Number(row.stock_qty ?? row.stock_quantity ?? 0),
    minStockLevel: Number(row.min_stock_level ?? 0),
    isActive: row.is_active !== false,
    showOnline: row.show_online === true,
    imageUrl: row.image_url || undefined,
    description: row.description || undefined,
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  };
}

const ORDER_STEPS: { status: OnlineOrderStatus; label: string }[] = [
  { status: 'pending', label: 'Order Placed' },
  { status: 'accepted', label: 'Accepted' },
  { status: 'packing', label: 'Packing' },
  { status: 'out_for_delivery', label: 'Out for Delivery' },
  { status: 'delivered', label: 'Delivered' },
];

export const StorefrontApp: React.FC = () => {
  const {
    authUserId,
    customerProfile,
    addresses,
    myOrders,
    cart,
    initAuth,
    signOut,
    loadMyOrders,
    saveAddress,
    deleteAddress,
    addToCart,
    reorderItems,
    updateCartQty,
    placeCodOrder,
    cancelMyOrder,
  } = useStorefrontStore();

  const { config, loadConfig } = useStorefrontConfigStore();

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [view, setView] = useState<
    'home' | 'order_again' | 'categories_tab' | 'category' | 'search' | 'checkout' | 'orders' | 'success' | 'profile'
  >('home');
  const [accountTab, setAccountTab] = useState<'orders' | 'addresses'>('orders');
  const [selectedOrderDetailId, setSelectedOrderDetailId] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'in_stock' | 'price_asc'>('all');
  const [search, setSearch] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('webrajya_recent_searches_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const saveRecentSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      try {
        localStorage.setItem('webrajya_recent_searches_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [locationLabel, setLocationLabel] = useState<string>(() => {
    try {
      return localStorage.getItem('webrajya_store_location') || '';
    } catch {
      return '';
    }
  });
  const [locationSearch, setLocationSearch] = useState('');
  const [detectingGps, setDetectingGps] = useState(false);
  const [locationGeo, setLocationGeo] = useState<{
    lat?: number | null;
    lng?: number | null;
    pincode?: string;
    areaText?: string;
  }>(() => {
    try {
      const raw = localStorage.getItem('webrajya_store_geo_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const currentServiceability = useMemo(() => {
    if (config.geofenceEnabled === false) {
      return { serviceable: true, reason: `Delivering across ${config.defaultCity || 'all areas'}` };
    }
    return checkLocationServiceability({
      lat: locationGeo.lat,
      lng: locationGeo.lng,
      pincode: locationGeo.pincode,
      areaText: locationGeo.areaText || locationLabel,
      storeLat: config.storeLat,
      storeLng: config.storeLng,
      radiusKm: config.serviceRadiusKm,
      allowedPincodes: config.serviceablePincodes,
    });
  }, [locationGeo, locationLabel, config]);

  const updateSelectedLocation = (
    label: string,
    geo: { lat?: number | null; lng?: number | null; pincode?: string; areaText?: string }
  ) => {
    setLocationLabel(label);
    setLocationGeo(geo);
    try {
      localStorage.setItem('webrajya_store_location', label);
      localStorage.setItem('webrajya_store_geo_v1', JSON.stringify(geo));
    } catch {}
  };

  const handleDetectGpsLocation = (forNewAddress = false) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('GPS location is not supported on this browser', 'error');
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDetectingGps(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const res = checkLocationServiceability({
          lat,
          lng,
          storeLat: config.storeLat,
          storeLng: config.storeLng,
          radiusKm: config.serviceRadiusKm,
          allowedPincodes: config.serviceablePincodes,
        });
        if (forNewAddress) {
          setNewAddress((prev) => ({
            ...prev,
            city: prev.city || 'Nagpur',
            state: prev.state || 'Maharashtra',
            lat,
            lng,
          }));
          showToast(
            res.serviceable
              ? `GPS captured (${res.distanceKm?.toFixed(1)} km from Vasudev Nagar)`
              : res.reason,
            res.serviceable ? 'success' : 'error'
          );
          return;
        }
        const label = res.serviceable
          ? `Current Location (${res.distanceKm?.toFixed(1)} km)`
          : `Outside Zone (${res.distanceKm?.toFixed(1)} km away)`;
        updateSelectedLocation(label, { lat, lng, areaText: label });
        if (res.serviceable) {
          showToast(res.reason, 'success');
          setIsLocationOpen(false);
        } else {
          showToast(res.reason, 'error');
        }
      },
      (err) => {
        setDetectingGps(false);
        showToast(err.message || 'Unable to detect GPS location. Please enter area or pincode.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Checkout state
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');
  const [newAddress, setNewAddress] = useState<DeliveryAddressSnapshot>({
    label: 'Home',
    recipientName: '',
    mobile: '',
    addressLine1: '',
    addressLine2: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [customerNotes, setCustomerNotes] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [lastOrderNumber, setLastOrderNumber] = useState('');

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3500);
  };

  const fetchCatalog = async () => {
    setLoadingProducts(true);
    try {
      const client = getSupabaseClient();
      if (client) {
        let allRows: any[] = [];
        let from = 0;
        const pageSize = 1000;
        while (true) {
          const { data: prodRows, error } = await client
            .from('products')
            .select('*')
            .eq('is_active', true)
            .order('name', { ascending: true })
            .range(from, from + pageSize - 1);
          if (error || !prodRows || prodRows.length === 0) break;
          allRows = allRows.concat(prodRows);
          if (prodRows.length < pageSize) break;
          from += pageSize;
        }
        const curated = allRows.map(mapStoreProduct).filter((p) => p.showOnline === true);
        setProducts(curated);
      } else {
        // Offline / local POS preview fallback via IndexedDB
        const localProds = await db.products.toArray();
        const curated = localProds.filter((p) => p.isActive !== false && p.showOnline === true);
        setProducts(curated);
      }
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    void initAuth();
    void loadConfig();
    void fetchCatalog();
  }, [initAuth, loadConfig]);

  // Listen for live config/product changes from POS
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const channel = client
      .channel('storefront_cms_live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'storefront_config' }, () => {
        void loadConfig();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        void fetchCatalog();
      })
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [loadConfig]);

  useEffect(() => {
    if (customerProfile) {
      setNewAddress((prev) => ({
        ...prev,
        recipientName: prev.recipientName || customerProfile.name || '',
        mobile: prev.mobile || customerProfile.mobile || '',
      }));
    }
    if (addresses.length > 0 && selectedAddressId === 'new') {
      const def = addresses.find((a) => a.isDefault) || addresses[0];
      setSelectedAddressId(def.id);
      if (!locationLabel) {
        setLocationLabel(`${def.label || 'Home'} - ${def.addressLine1}, ${def.city}`);
      }
    }
  }, [customerProfile, addresses, selectedAddressId, locationLabel]);

  const categories = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      if (p.category && !map.has(p.category)) {
        map.set(p.category, p);
      }
    }
    return Array.from(map.entries())
      .map(([name, sample]) => ({ name, sampleImage: sample.imageUrl }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products]);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    );
  }, [products, search]);

  const productMap = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  const previouslyBoughtProducts = useMemo(() => {
    const seen = new Set<string>();
    const list: Product[] = [];
    for (const order of myOrders) {
      for (const item of order.items) {
        if (seen.has(item.productId)) continue;
        const prod = productMap.get(item.productId);
        if (prod) {
          seen.add(item.productId);
          list.push(prod);
        }
      }
    }
    return list;
  }, [myOrders, productMap]);

  const getEffectivePrice = (p: Product) => p.onlinePrice ?? p.saleRate;

  const visibleProducts = useMemo(() => {
    if (config.showOutOfStockOnline === false) {
      return products.filter((p) => p.stockQty > 0);
    }
    return products;
  }, [products, config.showOutOfStockOnline]);

  const categoryProducts = useMemo(() => {
    let base =
      selectedCategory === 'All'
        ? visibleProducts
        : selectedCategory === '__previously_bought__'
        ? previouslyBoughtProducts
        : visibleProducts.filter((p) => p.category === selectedCategory);

    if (categoryFilter === 'in_stock') {
      base = base.filter((p) => p.stockQty > 0);
    } else if (categoryFilter === 'price_asc') {
      base = [...base].sort((a, b) => (a.onlinePrice ?? a.saleRate) - (b.onlinePrice ?? b.saleRate));
    }
    return base;
  }, [products, selectedCategory, categoryFilter, previouslyBoughtProducts]);

  const cartDetails = useMemo(() => {
    let itemsTotal = 0;
    let totalMrp = 0;
    let totalItems = 0;
    const items = cart
      .map((c) => {
        const product = productMap.get(c.productId);
        if (!product) return null;
        const unitPrice = getEffectivePrice(product);
        const lineTotal = unitPrice * c.qty;
        const lineMrp = Math.max(product.mrp, unitPrice) * c.qty;
        itemsTotal += lineTotal;
        totalMrp += lineMrp;
        totalItems += c.qty;
        return { product, qty: c.qty, unitPrice, lineTotal };
      })
      .filter(Boolean) as { product: Product; qty: number; unitPrice: number; lineTotal: number }[];

    const savings = Math.max(0, totalMrp - itemsTotal);
    const qualifiesFreeDelivery =
      config.freeDeliveryAbove > 0 && itemsTotal >= config.freeDeliveryAbove;
    const deliveryCharge = items.length === 0 || qualifiesFreeDelivery ? 0 : config.deliveryFee;
    const handlingCharge = items.length === 0 ? 0 : config.handlingCharge;
    const grandTotal = itemsTotal + deliveryCharge + handlingCharge;

    return {
      items,
      itemsTotal,
      savings,
      deliveryCharge,
      qualifiesFreeDelivery,
      handlingCharge,
      grandTotal,
      totalItems,
    };
  }, [cart, productMap, config]);

  const cartQtyMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cart) m.set(c.productId, c.qty);
    return m;
  }, [cart]);

  const handlePlaceCodOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config.isStoreOpen) {
      showToast(config.closedMessage || 'Store is currently closed', 'error');
      return;
    }
    if (!authUserId) {
      setIsAuthOpen(true);
      return;
    }

    let finalAddress: DeliveryAddressSnapshot;
    if (selectedAddressId !== 'new') {
      const found = addresses.find((a) => a.id === selectedAddressId);
      if (!found) {
        showToast('Please select a delivery address', 'error');
        return;
      }
      finalAddress = {
        label: found.label,
        recipientName: found.recipientName,
        mobile: found.mobile,
        addressLine1: found.addressLine1,
        addressLine2: found.addressLine2,
        landmark: found.landmark,
        city: found.city,
        state: found.state,
        pincode: found.pincode,
        lat: found.lat ?? null,
        lng: found.lng ?? null,
      };
    } else {
      if (
        !newAddress.recipientName.trim() ||
        !newAddress.mobile.trim() ||
        !newAddress.addressLine1.trim() ||
        !newAddress.city.trim() ||
        !newAddress.pincode.trim()
      ) {
        showToast('Please fill in all required address fields', 'error');
        return;
      }
      finalAddress = newAddress;
      await saveAddress({ ...newAddress, isDefault: addresses.length === 0 });
    }

    if (config.geofenceEnabled !== false) {
      const addressGeoCheck = checkLocationServiceability({
        lat: finalAddress.lat,
        lng: finalAddress.lng,
        pincode: finalAddress.pincode,
        areaText: `${finalAddress.addressLine1} ${finalAddress.landmark || ''} ${finalAddress.city}`,
        storeLat: config.storeLat,
        storeLng: config.storeLng,
        radiusKm: config.serviceRadiusKm,
        allowedPincodes: config.serviceablePincodes,
      });
      if (!addressGeoCheck.serviceable) {
        showToast(addressGeoCheck.reason, 'error');
        return;
      }
    }

    setPlacingOrder(true);
    const res = await placeCodOrder({
      address: finalAddress,
      customerNotes,
      deliveryFee: cartDetails.deliveryCharge + cartDetails.handlingCharge,
    });
    setPlacingOrder(false);

    if (!res.success) {
      showToast(res.error || 'Failed to place order', 'error');
      return;
    }

    setLastOrderNumber(res.orderNumber || '');
    setCustomerNotes('');
    setView('success');
    void fetchCatalog();
  };

  const renderProductCard = (product: Product) => {
    const qtyInCart = cartQtyMap.get(product.id) || 0;
    const outOfStock = product.stockQty <= 0;
    const price = getEffectivePrice(product);
    const discountPct =
      product.mrp > price ? Math.round(((product.mrp - price) / product.mrp) * 100) : 0;

    return (
      <div
        key={product.id}
        className="relative bg-white rounded-2xl border border-[#14181F]/8 hover:border-[#14181F]/20 p-2.5 flex flex-col justify-between transition-[border-color,box-shadow] duration-150"
      >
        <div className="relative mb-3">
          <button
            type="button"
            onClick={() => setSelectedProduct(product)}
            className="h-32 w-full flex items-center justify-center p-2 cursor-pointer relative rounded-xl bg-[#F5F7FA]"
          >
            {product.imageUrl ? (
              <img src={product.imageUrl} alt={product.name} className="max-h-full max-w-full object-contain" />
            ) : (
              <div className="w-14 h-14 rounded-lg bg-white border border-[#14181F]/8 flex items-center justify-center text-[#14181F]/30">
                <Package className="w-6 h-6" strokeWidth={1.5} />
              </div>
            )}
            {outOfStock && (
              <span className="absolute inset-0 bg-white/85 rounded-xl flex items-center justify-center text-[11px] font-medium text-rose-600">
                Out of stock
              </span>
            )}
          </button>

          {/* Overlapping Blinkit ADD / Stepper button */}
          <div className="absolute right-1.5 -bottom-2.5 z-10">
            {outOfStock ? (
              <span className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-400 text-[11px] font-medium shadow-xs">
                Sold out
              </span>
            ) : qtyInCart > 0 ? (
              <div className="inline-flex items-center rounded-lg bg-[#0C831F] text-white font-semibold text-xs shadow-sm">
                <button
                  type="button"
                  onClick={() => updateCartQty(product.id, qtyInCart - 1, product.stockQty)}
                  className="px-2 py-1.5 hover:bg-black/15 rounded-l-lg cursor-pointer"
                >
                  <Minus className="w-3 h-3" strokeWidth={2} />
                </button>
                <span className="px-1.5 tabular-nums">{qtyInCart}</span>
                <button
                  type="button"
                  onClick={() => updateCartQty(product.id, qtyInCart + 1, product.stockQty)}
                  className="px-2 py-1.5 hover:bg-black/15 rounded-r-lg cursor-pointer"
                >
                  <Plus className="w-3 h-3" strokeWidth={2} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => addToCart(product.id, 1, product.stockQty)}
                className="px-3.5 py-1 rounded-lg border border-[#0C831F] bg-white hover:bg-[#0C831F] text-[#0C831F] hover:text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
              >
                ADD
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[#14181F]/60">
            {product.packInfo ? product.packInfo : `1 ${product.unit}`}
          </div>

          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-sm font-semibold text-[#14181F]">{formatMoney(price)}</span>
            {product.mrp > price && (
              <span className="text-[11px] text-[#14181F]/40 line-through">{formatMoney(product.mrp)}</span>
            )}
          </div>

          {discountPct > 0 && (
            <div className="text-[10px] font-semibold text-[#2563EB] tabular-nums">
              {discountPct}% OFF on MRP
            </div>
          )}

          <h3
            onClick={() => setSelectedProduct(product)}
            className="text-xs font-medium text-[#14181F] leading-snug line-clamp-2 min-h-[32px] cursor-pointer hover:text-[#0C831F]"
          >
            {product.name}
          </h3>

          <div className="inline-flex items-center gap-1 text-[10px] font-medium text-[#14181F]/55 pt-0.5">
            <Clock className="w-2.5 h-2.5" strokeWidth={1.75} />
            <span>15 mins</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#14181F] flex flex-col">
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-xs font-medium text-white flex items-center gap-2 bg-[#14181F]">
          {toastMsg.type === 'error' ? (
            <XCircle className="w-4 h-4 text-rose-400" strokeWidth={1.5} />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" strokeWidth={1.5} />
          )}
          {toastMsg.text}
        </div>
      )}

      {/* STICKY HEADER (hidden on mobile Profile view which has its own hero header) */}
      <header
        className={`sticky top-0 z-40 border-b border-[#14181F]/8 ${
          view === 'profile' ? 'hidden md:block ' : ''
        }${
          view === 'order_again' || view === 'categories_tab'
            ? 'bg-gradient-to-b from-[#F7D96B] via-[#FCEB9C] to-[#FFFDF5] md:bg-none md:bg-white/95'
            : 'bg-white/95 backdrop-blur-xs'
        }`}
      >
        {/* MOBILE HEADER (< 768px) */}
        <div className="md:hidden px-3.5 pt-3 pb-2.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsLocationOpen(true)}
              className="text-left min-w-0 flex-1 cursor-pointer"
            >
              <div className="text-[11px] font-medium text-[#0C831F] leading-none">
                {config.storeName}
              </div>
              <div className="text-lg font-semibold text-[#14181F] leading-tight mt-0.5 flex items-center gap-1.5">
                <span>{config.deliveryEtaText}</span>
              </div>
              <div className="text-xs text-[#14181F]/65 flex items-center gap-1 truncate">
                <span className="truncate font-medium">
                  {locationLabel || `Vasudev Nagar (${config.defaultCity})`}
                </span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
              </div>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setView('profile')}
                aria-label="Wallet"
                className="relative w-9 h-9 rounded-full bg-[#FAF9F6] border border-[#14181F]/12 flex items-center justify-center text-[#0C831F] cursor-pointer"
              >
                <Wallet className="w-4 h-4" strokeWidth={1.75} />
                <span className="absolute -bottom-1.5 px-1.5 py-0 rounded-full bg-white border border-[#14181F]/10 text-[9px] font-bold text-[#14181F] leading-tight shadow-2xs">
                  ₹0
                </span>
              </button>

              <button
                type="button"
                onClick={() => setView('profile')}
                aria-label="Account"
                className="w-9 h-9 rounded-full bg-[#FAF9F6] border border-[#14181F]/12 flex items-center justify-center text-[#14181F] shrink-0 cursor-pointer"
              >
                <User className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#14181F]/45 absolute left-3.5" strokeWidth={1.5} />
            <input
              type="text"
              value={search}
              onFocus={() => {
                if (view !== 'search') setView('search');
              }}
              onChange={(e) => {
                setSearch(e.target.value);
                setView('search');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim()) {
                  saveRecentSearch(search);
                }
              }}
              placeholder="Search groceries, snacks, or staples"
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#14181F]/10 text-sm text-[#14181F] placeholder:text-[#14181F]/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C831F]/20"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 text-[#14181F]/45 hover:text-[#14181F] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            )}
          </div>

          {(view === 'home' || view === 'categories_tab') && config.showCategoriesGrid !== false && categories.length > 0 && (
            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar pt-0.5 border-t border-[#14181F]/6">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setView('home');
                }}
                className={`py-1.5 text-xs font-medium whitespace-nowrap border-b-2 cursor-pointer ${
                  view === 'home' ? 'border-[#0C831F] text-[#0C831F]' : 'border-transparent text-[#14181F]/60'
                }`}
              >
                All
              </button>
              {categories.slice(0, 8).map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.name);
                    setView('category');
                  }}
                  className="py-1.5 text-xs font-medium whitespace-nowrap border-b-2 border-transparent text-[#14181F]/65 hover:text-[#0C831F] cursor-pointer"
                >
                  {formatCategoryLabel(cat.name)}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* DESKTOP HEADER (>= 768px) */}
        <div className="hidden md:flex max-w-[1320px] mx-auto px-4 md:px-6 h-16 items-center justify-between gap-4">
          {/* Brand + Location */}
          <div className="flex items-center gap-5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setView('home');
                setSearch('');
              }}
              className="text-left cursor-pointer flex items-baseline gap-1"
            >
              <span className="text-xl font-semibold tracking-tight text-[#0C831F]">
                {config.storeName.split(' ')[0]}
              </span>
              {config.storeName.split(' ').slice(1).length > 0 && (
                <span className="text-xl font-semibold tracking-tight text-[#14181F]">
                  {config.storeName.split(' ').slice(1).join(' ')}
                </span>
              )}
            </button>

            <div className="hidden md:block h-7 w-px bg-[#14181F]/10" />

            <button
              type="button"
              onClick={() => setIsLocationOpen(true)}
              className="hidden sm:flex flex-col text-left cursor-pointer hover:opacity-80 max-w-[230px]"
            >
              <span className="text-[13px] font-semibold text-[#14181F] leading-tight inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0C831F]" />
                <span>{config.deliveryEtaText}</span>
              </span>
              <span className="text-xs text-[#14181F]/60 flex items-center gap-1 truncate mt-0.5">
                <span className="truncate">{locationLabel || `Vasudev Nagar (${config.defaultCity})`}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
              </span>
            </button>
          </div>

          {/* Wide Blinkit Search Bar */}
          <div className="flex-1 max-w-2xl relative">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5" />
              <input
                type="text"
                value={search}
                onFocus={() => setShowSearchDropdown(true)}
                onBlur={() => setTimeout(() => setShowSearchDropdown(false), 180)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (e.target.value.trim()) {
                    setShowSearchDropdown(true);
                    setView('search');
                  } else if (view === 'search') {
                    setView('home');
                  }
                }}
                placeholder="Search groceries, snacks, or staples"
                className="w-full pl-10 pr-9 py-2 rounded-lg bg-[#FAF9F6] border border-[#14181F]/10 text-sm text-[#14181F] placeholder:text-[#14181F]/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C831F]/20"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    if (view === 'search') setView('home');
                  }}
                  className="absolute right-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {showSearchDropdown && search.trim() && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl border border-slate-200 shadow-xl max-h-80 overflow-y-auto z-50 divide-y divide-slate-100">
                {searchResults.slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={() => {
                      setShowSearchDropdown(false);
                      setView('search');
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 overflow-hidden">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt="" className="w-full h-full object-contain" />
                        ) : (
                          <Package className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                      <span className="text-xs font-bold text-slate-800 truncate">{item.name}</span>
                    </div>
                    <span className="text-xs font-black text-[#0C831F] ml-2">
                      {formatMoney(getEffectivePrice(item))}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Login / Account + Green Cart Pill */}
          <div className="flex items-center gap-3 shrink-0 relative">
            {authUserId ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsAccountMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl hover:bg-slate-100 text-sm font-bold text-[#111827] cursor-pointer"
                >
                  <span>Account</span>
                  <ChevronDown className="w-4 h-4" />
                </button>
                {isAccountMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl border border-slate-200 shadow-xl py-2 z-50 text-xs">
                    <div className="px-4 py-2 border-b border-slate-100">
                      <div className="font-black text-slate-900">My Account</div>
                      <div className="text-slate-500">{customerProfile?.mobile || customerProfile?.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        setAccountTab('orders');
                        setSelectedOrderDetailId(null);
                        setView('orders');
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 font-semibold cursor-pointer"
                    >
                      My Orders ({myOrders.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        setAccountTab('addresses');
                        setView('orders');
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 font-semibold cursor-pointer"
                    >
                      Saved Addresses ({addresses.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        void signOut();
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-rose-50 text-rose-600 font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Log Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthOpen(true)}
                className="px-3 py-2 text-sm font-bold text-[#111827] hover:text-[#0C831F] cursor-pointer"
              >
                Login
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                cartDetails.totalItems > 0
                  ? 'bg-[#0C831F] hover:bg-[#0A6C19] text-white'
                  : 'bg-[#FAF9F6] border border-[#14181F]/10 text-[#14181F]/70 hover:border-[#14181F]/20'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              {cartDetails.totalItems > 0 ? (
                <div className="text-left leading-tight">
                  <div>
                    {cartDetails.totalItems} item{cartDetails.totalItems > 1 ? 's' : ''}
                  </div>
                  <div className="text-[11px]">{formatMoney(cartDetails.grandTotal)}</div>
                </div>
              ) : (
                <span>My Cart</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Store Closed Banner */}
      {!config.isStoreOpen && (
        <div className="bg-rose-600 text-white text-center py-2 px-4 text-xs font-bold flex items-center justify-center gap-2">
          <AlertCircle className="w-4 h-4" />
          {config.closedMessage || 'Store is currently closed for online orders.'}
        </div>
      )}

      {/* MAIN CONTENT */}
      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 md:px-6 py-6">
        {/* HOME VIEW */}
        {view === 'home' && (
          <div className="space-y-8">
            {/* Hero Banner */}
            {!currentServiceability.serviceable && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-rose-800 text-xs font-medium">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.5} />
                  <span>{currentServiceability.reason}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLocationOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 cursor-pointer"
                >
                  Change location
                </button>
              </div>
            )}

            {config.showHeroBanner !== false && (
            <section className="rounded-2xl bg-[#F2F5EF] border border-[#14181F]/8 overflow-hidden grid grid-cols-1 md:grid-cols-12 items-center">
              <div className="md:col-span-7 p-6 md:p-10 space-y-4">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0C831F]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0C831F]" />
                  <span>15 min delivery in Vasudev Nagar, Nagpur • Cash on delivery</span>
                </div>
                <h1 className="text-2xl md:text-4xl font-semibold tracking-tight leading-[1.15] text-[#14181F]">
                  {config.heroBanner.title}
                </h1>
                <p className="text-sm text-[#14181F]/70 max-w-lg leading-relaxed">
                  {config.heroBanner.subtitle.replace(/\.$/, '')}
                </p>
                <div className="pt-1 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory(config.heroBanner.targetCategory || 'All');
                      setView('category');
                    }}
                    className="px-5 py-2.5 rounded-lg bg-[#0C831F] hover:bg-[#0A6C19] text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    {config.heroBanner.ctaText || 'Shop essentials'}
                  </button>
                </div>
              </div>
              <div className="md:col-span-5 h-56 md:h-72 p-4 md:p-5">
                <img
                  src={config.heroBanner.imageUrl || '/hero-essentials.jpg'}
                  alt="Fresh groceries and daily essentials"
                  className="w-full h-full object-cover rounded-xl border border-[#14181F]/8"
                />
              </div>
            </section>
            )}

            {/* Quick Aisles Row (POS Controlled) */}
            {config.showPromoCards !== false && config.promoCards.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {config.promoCards.map((card) => (
                  <div
                    key={card.id}
                    className="rounded-xl bg-white border border-[#14181F]/8 hover:border-[#14181F]/20 p-5 flex items-center justify-between gap-4 transition-colors"
                  >
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-[#14181F]">{card.title}</h3>
                      <p className="text-xs text-[#14181F]/60 leading-relaxed">{card.subtitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory(card.targetCategory || 'All');
                        setView('category');
                      }}
                      className="px-3.5 py-2 rounded-lg bg-[#FAF9F6] hover:bg-[#0C831F] text-[#14181F] hover:text-white border border-[#14181F]/10 text-xs font-medium shrink-0 transition-colors cursor-pointer"
                    >
                      {card.ctaText || 'Browse'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Category Tile Grid */}
            {config.showCategoriesGrid !== false && categories.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-[#14181F]">Shop by category</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setView('category');
                    }}
                    className="text-xs font-medium text-[#0C831F] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-3">
                  {categories.map((cat) => (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.name);
                        setView('category');
                      }}
                      className="flex flex-col items-center text-center group cursor-pointer"
                    >
                      <div className="w-full aspect-square rounded-xl bg-white border border-[#14181F]/8 group-hover:border-[#0C831F]/40 flex items-center justify-center p-2.5 overflow-hidden transition-colors">
                        {cat.sampleImage ? (
                          <img src={cat.sampleImage} alt={formatCategoryLabel(cat.name)} className="max-h-full max-w-full object-contain" />
                        ) : (
                          <Package className="w-6 h-6 text-[#14181F]/35 group-hover:text-[#0C831F]" strokeWidth={1.5} />
                        )}
                      </div>
                      <span className="text-xs font-medium text-[#14181F]/80 mt-2 line-clamp-2 leading-tight">
                        {formatCategoryLabel(cat.name)}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Product Section / Empty State */}
            {loadingProducts ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-60 rounded-xl bg-[#14181F]/5" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="bg-white border border-[#14181F]/8 rounded-2xl p-12 text-center space-y-2">
                <Package className="w-8 h-8 text-[#14181F]/30 mx-auto" strokeWidth={1.5} />
                <h3 className="text-sm font-semibold text-[#14181F]">No products published to storefront yet</h3>
                <p className="text-xs text-[#14181F]/60">
                  Go to POS → Online Store → Selected Products and toggle ON for the products you want to sell online.
                </p>
              </div>
            ) : (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-[#14181F]">Featured &amp; available products</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setView('category');
                    }}
                    className="text-xs font-medium text-[#0C831F] hover:underline tabular-nums cursor-pointer"
                  >
                    View all ({products.length})
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-3">
                  {visibleProducts.slice(0, 18).map(renderProductCard)}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ORDER AGAIN VIEW (Mobile & Desktop) */}
        {view === 'order_again' && (
          <div className="space-y-6 pb-24 md:pb-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#14181F]">Order again</h2>
              {myOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountTab('orders');
                    setSelectedOrderDetailId(null);
                    setView('orders');
                  }}
                  className="text-xs font-medium text-[#0C831F] cursor-pointer"
                >
                  All orders ({myOrders.length})
                </button>
              )}
            </div>

            {categories.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-[15px] font-bold text-[#14181F]">Frequently bought</h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {categories.slice(0, 6).map((cat) => {
                    const catProds = products.filter((p) => p.category === cat.name);
                    const extraCount = Math.max(0, catProds.length - 2);
                    return (
                      <button
                        key={cat.name}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat.name);
                          setView('category');
                        }}
                        className="rounded-2xl bg-[#EFF6FA] border border-[#14181F]/5 p-2 text-center space-y-1.5 cursor-pointer"
                      >
                        <div className="relative">
                          <div className="grid grid-cols-2 gap-1">
                            {[0, 1].map((idx) => (
                              <div
                                key={idx}
                                className="aspect-square rounded-lg bg-white flex items-center justify-center p-1 overflow-hidden"
                              >
                                {catProds[idx]?.imageUrl ? (
                                  <img
                                    src={catProds[idx].imageUrl}
                                    alt=""
                                    className="max-h-full max-w-full object-contain"
                                  />
                                ) : (
                                  <Package className="w-4 h-4 text-[#14181F]/25" strokeWidth={1.5} />
                                )}
                              </div>
                            ))}
                          </div>
                          {extraCount > 0 && (
                            <span className="inline-block -mt-2 relative z-10 px-2 py-0.5 rounded-full bg-white border border-[#14181F]/10 text-[9px] font-semibold text-[#14181F]/70 shadow-2xs">
                              +{extraCount} more
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-[#14181F] line-clamp-2 leading-tight">
                          {formatCategoryLabel(cat.name)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="space-y-3">
              <h3 className="text-[15px] font-bold text-[#14181F]">
                {previouslyBoughtProducts.length > 0 ? 'Previously Bought' : 'Popular Daily Essentials'}
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2 sm:gap-3">
                {(previouslyBoughtProducts.length > 0 ? previouslyBoughtProducts : products.slice(0, 12)).map(
                  renderProductCard
                )}
              </div>
            </section>
          </div>
        )}

        {/* MOBILE CATEGORIES TAB VIEW (Grouped 4-Column Blinkit Layout) */}
        {view === 'categories_tab' && (() => {
          const sectionDefs = [
            {
              title: 'Grocery & Kitchen',
              match: (n: string) => /staple|atta|rice|dal|oil|ghee|masala|dairy|frozen|fruit|veg|bakery|breakfast|kitchen|spice|grain/i.test(n),
            },
            {
              title: 'Snacks & Drinks',
              match: (n: string) => /snack|drink|beverage|milk|tea|coffee|chocolate|sweet|ice|biscuit|chip|namkeen|juice/i.test(n),
            },
            {
              title: 'Personal & Home Care',
              match: (n: string) => /personal|hygiene|care|home|clean|oral|baby|beauty|bath|detergent|soap/i.test(n),
            },
          ];
          const used = new Set<string>();
          const grouped = sectionDefs
            .map((sec) => {
              const items = categories.filter((c) => {
                if (used.has(c.name)) return false;
                if (sec.match(c.name)) {
                  used.add(c.name);
                  return true;
                }
                return false;
              });
              return { title: sec.title, items };
            })
            .filter((g) => g.items.length > 0);
          const remaining = categories.filter((c) => !used.has(c.name));
          if (remaining.length > 0) {
            grouped.push({
              title: grouped.length > 0 ? 'Stationery & More' : 'All Categories',
              items: remaining,
            });
          }

          return (
            <div className="space-y-6 pb-28 md:pb-6">
              {grouped.map((group) => (
                <section key={group.title} className="space-y-3">
                  <h2 className="text-[15px] font-bold text-[#14181F]">{group.title}</h2>
                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2.5 sm:gap-3">
                    {group.items.map((cat) => (
                      <button
                        key={cat.name}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat.name);
                          setView('category');
                        }}
                        className="flex flex-col items-center text-center group cursor-pointer"
                      >
                        <div className="w-full aspect-square rounded-2xl bg-[#F0F6FA] border border-[#14181F]/5 flex items-center justify-center p-2 overflow-hidden">
                          {cat.sampleImage ? (
                            <img
                              src={cat.sampleImage}
                              alt={formatCategoryLabel(cat.name)}
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <Package className="w-6 h-6 text-[#14181F]/35" strokeWidth={1.5} />
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-[#14181F]/85 mt-1.5 line-clamp-2 leading-tight">
                          {formatCategoryLabel(cat.name)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          );
        })()}

        {/* MOBILE PROFILE / ACCOUNT VIEW */}
        {view === 'profile' && (
          <div className="-mx-3 sm:-mx-4 -mt-4 pb-28 space-y-4">
            <div className="bg-gradient-to-b from-[#F7D96B] via-[#FCEB9C] to-[#FFFDF5] px-4 pt-4 pb-6 text-center relative">
              <button
                type="button"
                onClick={() => setView('home')}
                aria-label="Back"
                className="w-9 h-9 rounded-full bg-white shadow-xs border border-[#14181F]/10 flex items-center justify-center text-[#14181F] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <div className="mt-2 flex flex-col items-center">
                <div className="w-20 h-20 rounded-full bg-white shadow-sm border border-[#14181F]/8 flex items-center justify-center text-[#14181F]/70">
                  <User className="w-10 h-10" strokeWidth={1.5} />
                </div>
                <h2 className="mt-3 text-xl font-bold text-[#14181F]">
                  {customerProfile?.name || (authUserId ? 'My Account' : 'Guest Shopper')}
                </h2>
                <p className="text-xs text-[#14181F]/65 mt-0.5">
                  {customerProfile?.mobile || customerProfile?.email || 'Sign in to manage orders & addresses'}
                </p>
              </div>
            </div>

            <div className="px-3.5 space-y-3">
              {/* 3-Column Quick Action Tiles */}
              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!authUserId) {
                      setIsAuthOpen(true);
                      return;
                    }
                    setAccountTab('orders');
                    setSelectedOrderDetailId(null);
                    setView('orders');
                  }}
                  className="bg-white border border-[#14181F]/8 rounded-2xl p-3 flex flex-col items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <ShoppingBag className="w-5 h-5 text-[#14181F]/80" strokeWidth={1.5} />
                  <span className="text-[11px] font-semibold text-[#14181F]">Your orders</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    showToast('Store Wallet balance: ₹0', 'success');
                  }}
                  className="bg-white border border-[#14181F]/8 rounded-2xl p-3 flex flex-col items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Wallet className="w-5 h-5 text-[#0C831F]" strokeWidth={1.5} />
                  <span className="text-[11px] font-semibold text-[#14181F] truncate max-w-full">Store Wallet</span>
                </button>

                <a
                  href={`https://wa.me/${(config.supportPhone || '919630013483').replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-white border border-[#14181F]/8 rounded-2xl p-3 flex flex-col items-center gap-1.5 shadow-2xs"
                >
                  <MessageCircle className="w-5 h-5 text-[#14181F]/80" strokeWidth={1.5} />
                  <span className="text-[11px] font-semibold text-[#14181F]">Need help?</span>
                </a>
              </div>

              {/* Your Information Card */}
              <div className="bg-white border border-[#14181F]/8 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#14181F]/6 text-sm font-bold text-[#14181F]">
                  Your information
                </div>
                <div className="divide-y divide-[#14181F]/6">
                  <button
                    type="button"
                    onClick={() => {
                      if (!authUserId) {
                        setIsAuthOpen(true);
                        return;
                      }
                      setAccountTab('addresses');
                      setView('orders');
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-3 text-xs font-medium text-[#14181F]">
                      <MapPin className="w-4 h-4 text-[#14181F]/60" strokeWidth={1.5} />
                      Address book
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#14181F]/40" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setView('order_again')}
                    className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-3 text-xs font-medium text-[#14181F]">
                      <Heart className="w-4 h-4 text-[#14181F]/60" strokeWidth={1.5} />
                      Frequently bought &amp; wishlist
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#14181F]/40" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!authUserId) {
                        setIsAuthOpen(true);
                        return;
                      }
                      setAccountTab('orders');
                      setView('orders');
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-3 text-xs font-medium text-[#14181F]">
                      <FileText className="w-4 h-4 text-[#14181F]/60" strokeWidth={1.5} />
                      GST &amp; invoice history
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#14181F]/40" />
                  </button>

                  {authUserId ? (
                    <button
                      type="button"
                      onClick={() => {
                        void signOut();
                        setView('home');
                      }}
                      className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-red-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-3 text-xs font-semibold text-red-600">
                        <LogOut className="w-4 h-4" strokeWidth={1.5} />
                        Sign out
                      </span>
                      <ChevronRight className="w-4 h-4 text-red-400" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsAuthOpen(true)}
                      className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-emerald-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-3 text-xs font-semibold text-[#0C831F]">
                        <User className="w-4 h-4" strokeWidth={1.5} />
                        Sign in / Create account
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#0C831F]" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* BLINKIT SPLIT-PANE CATEGORY BROWSE VIEW */}
        {view === 'category' && (
          <div className="border border-[#14181F]/10 rounded-2xl overflow-hidden bg-white mb-20 md:mb-0">
            <div className="px-4 py-3 border-b border-[#14181F]/8 flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setView('home')}
                  className="p-1.5 rounded-lg hover:bg-[#14181F]/8 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
                </button>
                <h2 className="text-sm font-semibold text-[#14181F]">
                  {selectedCategory === 'All'
                    ? 'All Products'
                    : selectedCategory === '__previously_bought__'
                    ? 'Previously Bought'
                    : formatCategoryLabel(selectedCategory)}{' '}
                  <span className="text-[#14181F]/50 tabular-nums">({categoryProducts.length})</span>
                </h2>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all' as const, label: 'All' },
                  { id: 'in_stock' as const, label: 'In stock' },
                  { id: 'price_asc' as const, label: 'Price: Low to High' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCategoryFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer shrink-0 ${
                      categoryFilter === f.id
                        ? 'bg-[#0C831F] text-white border-[#0C831F]'
                        : 'bg-white text-[#14181F]/70 border-[#14181F]/12'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-12 min-h-[65vh]">
              {/* Left Sticky Category Sidebar */}
              <aside className="col-span-3 sm:col-span-3 md:col-span-2 border-r border-[#14181F]/8 bg-white divide-y divide-[#14181F]/6 max-h-[75vh] overflow-y-auto">
                {previouslyBoughtProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('__previously_bought__')}
                    className={`w-full px-2 py-3 text-left text-[11px] font-medium flex flex-col sm:flex-row items-center gap-1.5 relative cursor-pointer ${
                      selectedCategory === '__previously_bought__'
                        ? 'bg-[#EBFFEF] text-[#0C831F]'
                        : 'text-[#14181F]/75 hover:bg-[#FAF9F6]'
                    }`}
                  >
                    {selectedCategory === '__previously_bought__' && (
                      <span className="absolute left-0 top-1 bottom-1 w-1 rounded-r bg-[#0C831F]" />
                    )}
                    <div className="w-8 h-8 rounded-lg bg-[#EBFFEF] flex items-center justify-center shrink-0 text-[#0C831F]">
                      <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <span className="line-clamp-2 text-center sm:text-left">Previously Bought</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCategory('All')}
                  className={`w-full px-2.5 py-3 text-left text-xs font-medium flex items-center gap-2 relative cursor-pointer ${
                    selectedCategory === 'All' ? 'bg-[#EBFFEF] text-[#0C831F]' : 'text-[#14181F]/70 hover:bg-[#FAF9F6]'
                  }`}
                >
                  {selectedCategory === 'All' && (
                    <span className="absolute left-0 top-1 bottom-1 w-1 rounded-r bg-[#0C831F]" />
                  )}
                  <span>All Items</span>
                </button>
                {categories.map((cat) => {
                  const isActive = selectedCategory === cat.name;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => setSelectedCategory(cat.name)}
                      className={`w-full px-2 py-3 text-left text-[11px] font-medium flex flex-col sm:flex-row items-center gap-1.5 relative cursor-pointer ${
                        isActive ? 'bg-[#EBFFEF] text-[#0C831F]' : 'text-[#14181F]/75 hover:bg-[#FAF9F6]'
                      }`}
                    >
                      {isActive && <span className="absolute left-0 top-1 bottom-1 w-1 rounded-r bg-[#0C831F]" />}
                      <div className="w-8 h-8 rounded-lg bg-[#FAF9F6] flex items-center justify-center shrink-0 overflow-hidden">
                        {cat.sampleImage ? (
                          <img src={cat.sampleImage} alt="" className="w-full h-full object-contain" />
                        ) : (
                          <Package className="w-4 h-4 text-[#14181F]/35" strokeWidth={1.5} />
                        )}
                      </div>
                      <span className="line-clamp-2 text-center sm:text-left">{formatCategoryLabel(cat.name)}</span>
                    </button>
                  );
                })}
              </aside>

              {/* Right Dense Product Grid */}
              <div className="col-span-9 sm:col-span-9 md:col-span-10 p-2.5 sm:p-3 bg-[#FAF9F6]">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                  {categoryProducts.map(renderProductCard)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SEARCH RESULTS VIEW */}
        {view === 'search' && (
          <div className="space-y-5 pb-24 md:pb-6">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setView('home');
                }}
                className="p-1.5 rounded-lg bg-white border border-[#14181F]/10 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
              </button>
              <h2 className="text-sm font-semibold text-[#14181F]">
                {search.trim()
                  ? `Results for "${search}" (${searchResults.length})`
                  : 'Search groceries & essentials'}
              </h2>
            </div>

            {!search.trim() ? (
              <div className="space-y-6">
                {recentSearches.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[#14181F]/70">Recent searches</h3>
                      <button
                        type="button"
                        onClick={() => {
                          setRecentSearches([]);
                          try {
                            localStorage.removeItem('webrajya_recent_searches_v1');
                          } catch {}
                        }}
                        className="text-xs font-medium text-[#0C831F] cursor-pointer"
                      >
                        clear
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recentSearches.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => setSearch(term)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#14181F]/10 text-xs font-medium text-[#14181F]/80 hover:border-[#0C831F]/40 cursor-pointer"
                        >
                          <Search className="w-3 h-3 text-[#14181F]/40" strokeWidth={1.5} />
                          <span>{term}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#14181F]">Top picks for you</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-3">
                    {products.filter((p) => p.stockQty > 0).slice(0, 12).map(renderProductCard)}
                  </div>
                </div>
              </div>
            ) : searchResults.length === 0 ? (
              <div className="p-12 text-center bg-white border border-[#14181F]/8 rounded-2xl text-xs font-medium text-[#14181F]/60">
                No matching products found for "{search}"
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-3">
                {searchResults.map(renderProductCard)}
              </div>
            )}
          </div>
        )}

        {/* COD CHECKOUT VIEW */}
        {view === 'checkout' && (
          <div className="max-w-4xl mx-auto space-y-5">
            <button
              type="button"
              onClick={() => setView('home')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#111827] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Store
            </button>

            <form onSubmit={handlePlaceCodOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-[#0C831F]" />
                    <h2 className="text-base font-black">Select Delivery Address</h2>
                  </div>

                  {addresses.length > 0 && (
                    <div className="space-y-2">
                      {addresses.map((addr) => (
                        <label
                          key={addr.id}
                          className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${
                            selectedAddressId === addr.id
                              ? 'bg-[#EBFFEF] border-[#0C831F]'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="selectedAddress"
                            checked={selectedAddressId === addr.id}
                            onChange={() => setSelectedAddressId(addr.id)}
                            className="mt-1 accent-[#0C831F]"
                          />
                          <div className="text-xs">
                            <div className="font-bold">
                              {addr.recipientName} • {addr.label} ({addr.mobile})
                            </div>
                            <div className="text-slate-600 mt-0.5">
                              {addr.addressLine1}, {addr.city} - {addr.pincode}
                            </div>
                          </div>
                        </label>
                      ))}

                      <label className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">
                        <input
                          type="radio"
                          name="selectedAddress"
                          checked={selectedAddressId === 'new'}
                          onChange={() => setSelectedAddressId('new')}
                          className="accent-[#0C831F]"
                        />
                        + Add a New Delivery Address
                      </label>
                    </div>
                  )}

                  {selectedAddressId === 'new' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        placeholder="Recipient Full Name *"
                        value={newAddress.recipientName}
                        onChange={(e) => setNewAddress({ ...newAddress, recipientName: e.target.value })}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-200"
                      />
                      <input
                        type="tel"
                        required
                        placeholder="Mobile Number *"
                        value={newAddress.mobile}
                        onChange={(e) => setNewAddress({ ...newAddress, mobile: e.target.value })}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-200"
                      />
                      <input
                        type="text"
                        required
                        placeholder="House / Flat / Street Address *"
                        value={newAddress.addressLine1}
                        onChange={(e) => setNewAddress({ ...newAddress, addressLine1: e.target.value })}
                        className="sm:col-span-2 px-3 py-2 text-xs rounded-xl border border-slate-200"
                      />
                      <input
                        type="text"
                        placeholder="Landmark (Optional)"
                        value={newAddress.landmark || ''}
                        onChange={(e) => setNewAddress({ ...newAddress, landmark: e.target.value })}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-200"
                      />
                      <input
                        type="text"
                        required
                        placeholder="City *"
                        value={newAddress.city}
                        onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-200"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Pincode *"
                        value={newAddress.pincode}
                        onChange={(e) => setNewAddress({ ...newAddress, pincode: e.target.value })}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-200"
                      />
                      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDetectGpsLocation(true)}
                          disabled={detectingGps}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-[#0C831F] border border-emerald-200 text-[11px] font-bold hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          {detectingGps ? 'Detecting GPS...' : 'Use Current GPS Location'}
                        </button>
                        {typeof newAddress.lat === 'number' && typeof newAddress.lng === 'number' && (
                          <span className="text-[11px] font-bold text-[#0C831F]">
                            GPS pinned ({newAddress.lat.toFixed(4)}, {newAddress.lng.toFixed(4)})
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Banknote className="w-5 h-5 text-[#0C831F]" />
                    <h2 className="text-base font-black">Payment Method</h2>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#EBFFEF] border border-[#0C831F]/30 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-[#0C831F]">Cash on Delivery (COD)</div>
                      <div className="text-xs text-slate-700">
                        Pay {formatMoney(cartDetails.grandTotal)} in cash when your order arrives
                      </div>
                    </div>
                    <ShieldCheck className="w-6 h-6 text-[#0C831F]" strokeWidth={1.5} />
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-600">Delivery instructions</div>
                    <div className="flex flex-wrap gap-1.5">
                      {["Don't ring the bell", 'Leave at gate', 'Call on arrival'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setCustomerNotes((prev) => (prev === preset ? '' : preset))
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            customerNotes === preset
                              ? 'bg-[#EBFFEF] border-[#0C831F] text-[#0C831F]'
                              : 'bg-[#FAF9F6] border-slate-200 text-slate-600'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={customerNotes}
                      onChange={(e) => setCustomerNotes(e.target.value)}
                      placeholder="Custom delivery note (optional)"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                    />
                  </div>
                </div>

                {/* You might also like */}
                {products.filter((p) => p.stockQty > 0 && !cartQtyMap.has(p.id)).length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-[#14181F]">You might also like</h3>
                    <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                      {products
                        .filter((p) => p.stockQty > 0 && !cartQtyMap.has(p.id))
                        .slice(0, 6)
                        .map((item) => (
                          <div
                            key={item.id}
                            className="w-32 shrink-0 rounded-xl border border-[#14181F]/8 p-2.5 flex flex-col justify-between gap-2 bg-[#FAF9F6]"
                          >
                            <div className="h-16 flex items-center justify-center">
                              {item.imageUrl ? (
                                <img src={item.imageUrl} alt={item.name} className="max-h-full max-w-full object-contain" />
                              ) : (
                                <Package className="w-6 h-6 text-slate-300" strokeWidth={1.5} />
                              )}
                            </div>
                            <div className="text-[11px] font-medium text-[#14181F] line-clamp-2 leading-tight">
                              {item.name}
                            </div>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-semibold tabular-nums">
                                {formatMoney(getEffectivePrice(item))}
                              </span>
                              <button
                                type="button"
                                onClick={() => addToCart(item.id, 1, item.stockQty)}
                                className="px-2 py-1 rounded-md border border-[#0C831F]/40 bg-white text-[#0C831F] text-[10px] font-medium cursor-pointer"
                              >
                                Add
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 mb-28 md:mb-0">
                {config.freeDeliveryAbove > 0 && cartDetails.itemsTotal < config.freeDeliveryAbove && (
                  <div className="rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] p-3 space-y-1.5">
                    <div className="text-xs font-semibold text-[#1D4ED8]">
                      Get FREE delivery — Add products worth{' '}
                      {formatMoney(config.freeDeliveryAbove - cartDetails.itemsTotal)} more
                    </div>
                    <div className="h-1.5 rounded-full bg-white overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((cartDetails.itemsTotal / config.freeDeliveryAbove) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
                <h3 className="text-base font-semibold">Bill details</h3>
                <div className="space-y-1.5 text-xs text-slate-600 tabular-nums">
                  <div className="flex justify-between">
                    <span className="border-b border-dotted border-slate-300">Items total</span>
                    <span className="font-medium text-slate-900">{formatMoney(cartDetails.itemsTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="border-b border-dotted border-slate-300">Delivery charge</span>
                    <span className="font-medium text-[#0C831F]">
                      {cartDetails.deliveryCharge === 0 ? 'FREE' : formatMoney(cartDetails.deliveryCharge)}
                    </span>
                  </div>
                  {cartDetails.handlingCharge > 0 && (
                    <div className="flex justify-between">
                      <span className="border-b border-dotted border-slate-300">Handling charge</span>
                      <span className="font-medium text-slate-900">{formatMoney(cartDetails.handlingCharge)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-semibold text-[#111827] pt-2 border-t border-slate-100">
                    <span>Grand total</span>
                    <span>{formatMoney(cartDetails.grandTotal)}</span>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={placingOrder || cartDetails.items.length === 0}
                  className="hidden md:block w-full py-3 rounded-xl bg-[#0C831F] hover:bg-[#0a6d19] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {placingOrder ? 'Placing COD Order...' : `Place COD Order • ${formatMoney(cartDetails.grandTotal)}`}
                </button>
              </div>

              {/* MOBILE STICKY CHECKOUT BAR */}
              <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#14181F]/10 shadow-lg px-4 py-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#14181F]/70 truncate pr-2">
                    Delivering to{' '}
                    <strong className="text-[#14181F]">
                      {selectedAddressId !== 'new'
                        ? addresses.find((a) => a.id === selectedAddressId)?.label || 'Home'
                        : newAddress.addressLine1 || 'New Address'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    className="text-[#0C831F] font-medium shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <div className="text-[#14181F]/55">Payment</div>
                    <div className="font-semibold text-[#14181F]">Cash on Delivery</div>
                  </div>
                  <button
                    type="submit"
                    disabled={placingOrder || cartDetails.items.length === 0}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#0C831F] text-white text-xs font-semibold flex items-center justify-between cursor-pointer disabled:opacity-50 tabular-nums"
                  >
                    <span>{formatMoney(cartDetails.grandTotal)} TOTAL</span>
                    <span>{placingOrder ? 'Placing...' : 'Place Order →'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* ORDER SUCCESS */}
        {view === 'success' && (
          <div className="max-w-lg mx-auto bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 mt-6">
            <div className="w-16 h-16 rounded-full bg-[#EBFFEF] text-[#0C831F] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h2 className="text-2xl font-black">Order Placed!</h2>
            <p className="text-xs text-slate-600">
              Your Cash-on-Delivery order <span className="font-black text-[#111827]">{lastOrderNumber}</span> has
              been sent to the store.
            </p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setView('orders')}
                className="px-5 py-2.5 rounded-xl bg-[#0C831F] text-white text-xs font-bold cursor-pointer"
              >
                Track My Order
              </button>
              <button
                type="button"
                onClick={() => setView('home')}
                className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        )}

        {/* BLINKIT 2-COLUMN ACCOUNT, MY ORDERS & ORDER SUMMARY */}
        {view === 'orders' && (() => {
          const selectedOrderDetail = selectedOrderDetailId
            ? myOrders.find((o) => o.id === selectedOrderDetailId) || null
            : null;

          const getStatusTitle = (o: OnlineOrder) => {
            if (o.status === 'delivered') return `Delivered (${config.deliveryEtaText.replace(/^Delivery in\s*/i, 'in ')})`;
            if (o.status === 'out_for_delivery') return 'Out for delivery';
            if (o.status === 'ready_for_pickup') return 'Packed & ready for delivery';
            if (o.status === 'packing') return 'Packing your order';
            if (o.status === 'accepted') return 'Order accepted';
            if (o.status === 'declined') return 'Order declined';
            if (o.status === 'cancelled') return 'Order cancelled';
            return 'Order placed';
          };

          const handleDownloadCustomerInvoice = (order: OnlineOrder) => {
            const win = window.open('', '_blank', 'width=480,height=700');
            if (!win) {
              showToast('Please allow popups to download invoice', 'error');
              return;
            }
            const addr = order.deliveryAddress;
            const rows = order.items
              .map(
                (i) => `
                <tr>
                  <td style="padding:6px 0;border-bottom:1px solid #eee;">${i.productName}</td>
                  <td style="padding:6px 8px;text-align:center;border-bottom:1px solid #eee;">${i.qty} ${i.unit}</td>
                  <td style="padding:6px 8px;text-align:right;border-bottom:1px solid #eee;">₹${i.unitRate.toFixed(2)}</td>
                  <td style="padding:6px 0;text-align:right;border-bottom:1px solid #eee;font-weight:700;">₹${i.lineTotal.toFixed(2)}</td>
                </tr>`
              )
              .join('');
            win.document.write(`
              <!doctype html>
              <html>
              <head>
                <title>Invoice - ${order.orderNumber}</title>
                <style>
                  body { font-family: system-ui, -apple-system, sans-serif; padding: 24px; color: #111; max-width: 480px; margin: 0 auto; }
                  h2 { margin: 0 0 4px; color: #0C831F; }
                  .muted { color: #666; font-size: 12px; }
                  table { width: 100%; border-collapse: collapse; font-size: 12px; margin: 16px 0; }
                  th { text-align: left; border-bottom: 1px solid #111; padding-bottom: 6px; }
                  .sum { font-size: 13px; text-align: right; line-height: 1.7; }
                  .total { font-size: 16px; font-weight: 900; border-top: 1px solid #111; padding-top: 6px; margin-top: 6px; }
                </style>
              </head>
              <body>
                <h2>${config.storeName}</h2>
                <div class="muted">Tax/COD Order Invoice • ${order.orderNumber}</div>
                <div class="muted">${new Date(order.createdAt).toLocaleString('en-IN')}</div>
                <p style="font-size:12px;margin-top:12px;">
                  <strong>Deliver To:</strong> ${addr.recipientName} (${addr.mobile})<br/>
                  ${addr.addressLine1}, ${addr.city} - ${addr.pincode}
                </p>
                <table>
                  <thead><tr><th>Item</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Rate</th><th style="text-align:right;">Total</th></tr></thead>
                  <tbody>${rows}</tbody>
                </table>
                <div class="sum">
                  <div>Item Total: ₹${order.subtotal.toFixed(2)}</div>
                  <div>Delivery / Handling: ${order.deliveryFee > 0 ? '₹' + order.deliveryFee.toFixed(2) : 'FREE'}</div>
                  <div class="total">Bill Total (COD): ₹${order.netPayable.toFixed(2)}</div>
                </div>
                <script>window.onload = () => window.print();</script>
              </body>
              </html>
            `);
            win.document.close();
          };

          return (
            <div className="max-w-5xl mx-auto border border-slate-200 rounded-2xl bg-white overflow-hidden shadow-2xs">
              <div className="grid grid-cols-1 md:grid-cols-12 min-h-[70vh]">
                {/* Left Sidebar */}
                <aside className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-200 bg-white flex flex-col">
                  <div className="px-5 py-5 border-b border-slate-100 text-center">
                    <div className="text-xs font-semibold text-slate-600">
                      {customerProfile?.mobile || customerProfile?.email || 'My Account'}
                    </div>
                  </div>
                  <nav className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountTab('addresses');
                        setSelectedOrderDetailId(null);
                      }}
                      className={`w-full px-5 py-3.5 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                        accountTab === 'addresses' ? 'bg-slate-50 font-black text-[#111827]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <MapPin className="w-4 h-4 text-slate-500" />
                      My Addresses
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountTab('orders');
                        setSelectedOrderDetailId(null);
                      }}
                      className={`w-full px-5 py-3.5 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                        accountTab === 'orders' ? 'bg-slate-50 font-black text-[#111827]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <ClipboardList className="w-4 h-4 text-slate-500" />
                      My Orders
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await signOut();
                        setView('home');
                      }}
                      className="w-full px-5 py-3.5 flex items-center gap-3 text-left hover:bg-rose-50 text-rose-600 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      Logout
                    </button>
                  </nav>
                </aside>

                {/* Right Content */}
                <div className="md:col-span-9 bg-[#F7F9FC] p-4 sm:p-6">
                  {accountTab === 'addresses' ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-black text-[#111827]">Saved Addresses ({addresses.length})</h2>
                        <button
                          type="button"
                          onClick={() => setIsLocationOpen(true)}
                          className="px-3 py-1.5 rounded-xl bg-[#0C831F] text-white text-xs font-bold cursor-pointer"
                        >
                          + Select / Add
                        </button>
                      </div>
                      {addresses.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
                          No saved addresses yet. Add one during checkout.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {addresses.map((addr) => (
                            <div
                              key={addr.id}
                              className="bg-white rounded-2xl border border-slate-200 p-4 flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-[#111827]">{addr.label || 'Home'}</span>
                                  {addr.isDefault && (
                                    <span className="px-2 py-0.5 rounded bg-[#EBFFEF] text-[#0C831F] text-[10px] font-bold">
                                      Default
                                    </span>
                                  )}
                                </div>
                                <div className="text-slate-600">
                                  {addr.recipientName} • {addr.mobile}
                                </div>
                                <div className="text-slate-500">
                                  {addr.addressLine1}
                                  {addr.landmark ? `, ${addr.landmark}` : ''}, {addr.city} - {addr.pincode}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void deleteAddress(addr.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete address"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : selectedOrderDetail ? (
                    /* ORDER SUMMARY DETAIL VIEW (Images 3 & 4) */
                    (() => {
                      const o = selectedOrderDetail;
                      const addr = o.deliveryAddress;
                      const isClosed = o.status === 'declined' || o.status === 'cancelled';
                      const currentStepIdx = ORDER_STEPS.findIndex(
                        (s) => s.status === (o.status === 'ready_for_pickup' ? 'packing' : o.status)
                      );
                      const mrpTotal = o.items.reduce(
                        (sum, it) => sum + Math.max(it.mrp, it.unitRate) * it.qty,
                        0
                      );
                      const productDiscount = Math.max(0, mrpTotal - o.subtotal);

                      return (
                        <div className="max-w-2xl mx-auto space-y-4">
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => setSelectedOrderDetailId(null)}
                              className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 flex items-center justify-center cursor-pointer shadow-2xs"
                            >
                              <ArrowLeft className="w-4 h-4" />
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  let added = 0;
                                  for (const item of o.items) {
                                    const liveProd = productMap.get(item.productId);
                                    if (liveProd && liveProd.stockQty > 0) {
                                      addToCart(item.productId, item.qty, liveProd.stockQty);
                                      added++;
                                    }
                                  }
                                  if (added > 0) {
                                    setIsCartOpen(true);
                                    showToast(`Added ${added} item(s) to cart`);
                                  } else {
                                    showToast('Items are currently out of stock', 'error');
                                  }
                                }}
                                className="px-3.5 py-1.5 rounded-xl bg-[#0C831F] text-white text-xs font-bold cursor-pointer"
                              >
                                Reorder
                              </button>
                              {o.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await cancelMyOrder(o.id);
                                  }}
                                  className="px-3.5 py-1.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold cursor-pointer"
                                >
                                  Cancel Order
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                            {/* Summary Header */}
                            <div>
                              <h2 className="text-xl font-black text-[#111827]">Order summary</h2>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {getStatusTitle(o)} • {new Date(o.createdAt).toLocaleString('en-IN')}
                              </p>
                              <button
                                type="button"
                                onClick={() => handleDownloadCustomerInvoice(o)}
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0C831F] hover:underline mt-2 cursor-pointer"
                              >
                                Download Invoice
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Live Status Progress (if active or closed) */}
                            {isClosed ? (
                              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-bold">
                                {o.status === 'declined' ? 'Declined' : 'Cancelled'}: {o.declineReason || '—'}
                              </div>
                            ) : (
                              <div className="grid grid-cols-5 gap-1 pt-1">
                                {ORDER_STEPS.map((step, idx) => (
                                  <div key={step.status} className="text-center">
                                    <div
                                      className={`h-1.5 rounded-full mb-1 ${
                                        idx <= currentStepIdx ? 'bg-[#0C831F]' : 'bg-slate-200'
                                      }`}
                                    />
                                    <span className="text-[10px] font-bold text-slate-600">{step.label}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Items in this order */}
                            <div className="space-y-3 pt-2 border-t border-slate-100">
                              <h3 className="text-xs font-black text-[#111827]">
                                {o.items.length} item{o.items.length === 1 ? '' : 's'} in this order
                              </h3>
                              <div className="space-y-3">
                                {o.items.map((item) => {
                                  const liveProd = productMap.get(item.productId);
                                  return (
                                    <div key={item.id} className="flex items-center justify-between gap-3">
                                      <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden p-1">
                                          {liveProd?.imageUrl ? (
                                            <img
                                              src={liveProd.imageUrl}
                                              alt={item.productName}
                                              className="max-h-full max-w-full object-contain"
                                            />
                                          ) : (
                                            <Package className="w-5 h-5 text-slate-300" />
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-[#111827] truncate">
                                            {item.productName}
                                          </div>
                                          <div className="text-[11px] text-slate-500">
                                            {item.unit} × {item.qty} (@ {formatMoney(item.unitRate)})
                                          </div>
                                        </div>
                                      </div>
                                      <div className="text-xs font-black text-[#111827] shrink-0">
                                        {formatMoney(item.lineTotal)}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Bill details */}
                            <div className="space-y-2 pt-4 border-t border-slate-100 text-xs">
                              <h3 className="text-sm font-black text-[#111827]">Bill details</h3>
                              <div className="flex justify-between text-slate-600">
                                <span>MRP</span>
                                <span>{formatMoney(mrpTotal)}</span>
                              </div>
                              {productDiscount > 0 && (
                                <div className="flex justify-between text-[#2563EB] font-semibold">
                                  <span>Product discount</span>
                                  <span>-{formatMoney(productDiscount)}</span>
                                </div>
                              )}
                              <div className="flex justify-between text-slate-600">
                                <span>Item total</span>
                                <span>{formatMoney(o.subtotal)}</span>
                              </div>
                              <div className="flex justify-between text-slate-600">
                                <span>Delivery &amp; handling charges</span>
                                <span className={o.deliveryFee === 0 ? 'text-[#0C831F] font-bold' : ''}>
                                  {o.deliveryFee === 0 ? 'FREE' : `+${formatMoney(o.deliveryFee)}`}
                                </span>
                              </div>
                              <div className="flex justify-between text-sm font-black text-[#111827] pt-2 border-t border-slate-100">
                                <span>Bill total</span>
                                <span>{formatMoney(o.netPayable)}</span>
                              </div>
                            </div>

                            {/* Order details */}
                            <div className="space-y-2.5 pt-4 border-t border-slate-100 text-xs">
                              <h3 className="text-sm font-black text-[#111827]">Order details</h3>
                              <div>
                                <div className="text-[11px] text-slate-400">Order id</div>
                                <div className="font-bold text-[#111827] inline-flex items-center gap-1.5">
                                  {o.orderNumber}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard.writeText(o.orderNumber);
                                      setCopiedOrderId(o.orderNumber);
                                      setTimeout(() => setCopiedOrderId(null), 1500);
                                    }}
                                    className="text-slate-400 hover:text-[#0C831F] cursor-pointer"
                                  >
                                    {copiedOrderId === o.orderNumber ? (
                                      <Check className="w-3.5 h-3.5 text-[#0C831F]" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-400">Payment</div>
                                <div className="font-semibold text-slate-700">Cash on delivery</div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-400">Deliver to</div>
                                <div className="font-semibold text-slate-700">
                                  {addr.addressLine1}
                                  {addr.landmark ? `, ${addr.landmark}` : ''}, {addr.city} - {addr.pincode}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-400">Order placed</div>
                                <div className="font-semibold text-slate-700">
                                  placed on {new Date(o.createdAt).toLocaleString('en-IN')}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    /* MY ORDERS LIST (Image 2) */
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setView('home')}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
                          >
                            <ArrowLeft className="w-4 h-4" />
                          </button>
                          <h2 className="text-base font-black text-[#111827]">My Orders ({myOrders.length})</h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadMyOrders()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Refresh
                        </button>
                      </div>

                      {myOrders.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-500">
                          No orders placed yet.
                        </div>
                      ) : (
                        myOrders.map((order: OnlineOrder) => {
                          const isDelivered = order.status === 'delivered';
                          const isClosed = order.status === 'declined' || order.status === 'cancelled';

                          return (
                            <button
                              key={order.id}
                              type="button"
                              onClick={() => setSelectedOrderDetailId(order.id)}
                              className="w-full text-left bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 p-4 space-y-3 transition-all cursor-pointer shadow-2xs"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                  <div
                                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                      isDelivered
                                        ? 'bg-[#EBFFEF] text-[#0C831F]'
                                        : isClosed
                                        ? 'bg-rose-50 text-rose-600'
                                        : 'bg-amber-50 text-amber-600'
                                    }`}
                                  >
                                    {isDelivered ? (
                                      <CheckCircle2 className="w-5 h-5" />
                                    ) : isClosed ? (
                                      <XCircle className="w-5 h-5" />
                                    ) : (
                                      <Clock className="w-5 h-5" />
                                    )}
                                  </div>
                                  <div>
                                    <div className="text-sm font-black text-[#111827]">{getStatusTitle(order)}</div>
                                    <div className="text-xs text-slate-500">
                                      {formatMoney(order.netPayable)} •{' '}
                                      {new Date(order.createdAt).toLocaleString('en-IN', {
                                        day: '2-digit',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </div>
                                  </div>
                                </div>
                                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                              </div>

                              {/* Horizontal Product Thumbnails Strip */}
                              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
                                {order.items.slice(0, 5).map((item) => {
                                  const liveProd = productMap.get(item.productId);
                                  return (
                                    <div
                                      key={item.id}
                                      title={item.productName}
                                      className="w-14 h-14 rounded-xl border border-slate-100 bg-[#F8FAFC] flex items-center justify-center p-1.5 shrink-0 overflow-hidden"
                                    >
                                      {liveProd?.imageUrl ? (
                                        <img
                                          src={liveProd.imageUrl}
                                          alt={item.productName}
                                          className="max-h-full max-w-full object-contain"
                                        />
                                      ) : (
                                        <Package className="w-5 h-5 text-slate-300" />
                                      )}
                                    </div>
                                  );
                                })}
                                {order.items.length > 5 && (
                                  <div className="w-14 h-14 rounded-xl border border-slate-100 bg-slate-50 flex items-center justify-center text-xs font-semibold text-slate-500 shrink-0">
                                    +{order.items.length - 5}
                                  </div>
                                )}
                              </div>
                              <div className="pt-2 border-t border-slate-100 flex justify-end">
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const count = reorderItems(
                                      order.items.map((i) => ({
                                        productId: i.productId,
                                        qty: i.qty,
                                        maxStock: productMap.get(i.productId)?.stockQty,
                                      }))
                                    );
                                    if (count > 0) {
                                      showToast(`Added ${count} item(s) to cart`);
                                      setIsCartOpen(true);
                                    } else {
                                      showToast('Items from this order are currently out of stock', 'error');
                                    }
                                  }}
                                  className="px-3 py-1 rounded-lg bg-[#EBFFEF] text-[#0C831F] text-xs font-medium hover:bg-[#0C831F] hover:text-white transition-colors cursor-pointer"
                                >
                                  Reorder
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </main>

      {/* FLOATING MOBILE CART PILL + BOTTOM NAVIGATION (< 768px) */}
      {view !== 'checkout' && (
        <div className="md:hidden fixed bottom-3 left-3 right-3 z-40 space-y-2 pointer-events-none flex flex-col items-center">
          {cartDetails.totalItems > 0 && (
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="pointer-events-auto inline-flex items-center gap-2.5 pl-2 pr-2.5 py-1.5 rounded-full bg-[#0C831F] text-white shadow-xl cursor-pointer tabular-nums"
            >
              <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center overflow-hidden shrink-0">
                {cartDetails.items[0]?.product?.imageUrl ? (
                  <img
                    src={cartDetails.items[0].product.imageUrl}
                    alt=""
                    className="w-6 h-6 object-contain"
                  />
                ) : (
                  <ShoppingCart className="w-4 h-4 text-[#0C831F]" strokeWidth={1.75} />
                )}
              </div>
              <div className="text-left leading-tight pr-1">
                <div className="text-xs font-bold">View cart</div>
                <div className="text-[10px] text-white/90">
                  {cartDetails.totalItems} item{cartDetails.totalItems > 1 ? 's' : ''}
                </div>
              </div>
              <div className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center">
                <ChevronRight className="w-4 h-4" strokeWidth={2} />
              </div>
            </button>
          )}

          <nav className="pointer-events-auto w-full bg-white/95 backdrop-blur-md border border-[#14181F]/10 rounded-full shadow-xl px-2 py-1.5 flex items-center justify-around gap-1">
            <button
              type="button"
              onClick={() => setView('home')}
              className={`flex-1 py-1.5 rounded-full flex flex-col items-center gap-0.5 text-[11px] cursor-pointer ${
                view === 'home' ? 'bg-[#F3F5F8] text-[#14181F] font-semibold' : 'text-[#14181F]/60 font-medium'
              }`}
            >
              <Home className="w-4 h-4" strokeWidth={1.75} />
              <span>Home</span>
            </button>
            {config.enableOrderAgain !== false && (
              <button
                type="button"
                onClick={() => setView('order_again')}
                className={`flex-1 py-1.5 rounded-full flex flex-col items-center gap-0.5 text-[11px] cursor-pointer ${
                  view === 'order_again' ? 'bg-[#F3F5F8] text-[#14181F] font-semibold' : 'text-[#14181F]/60 font-medium'
                }`}
              >
                <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
                <span>Order Again</span>
              </button>
            )}
            {config.showCategoriesGrid !== false && (
              <button
                type="button"
                onClick={() => setView('categories_tab')}
                className={`flex-1 py-1.5 rounded-full flex flex-col items-center gap-0.5 text-[11px] cursor-pointer ${
                  view === 'categories_tab' || view === 'category'
                    ? 'bg-[#F3F5F8] text-[#14181F] font-semibold'
                    : 'text-[#14181F]/60 font-medium'
                }`}
              >
                <LayoutGrid className="w-4 h-4" strokeWidth={1.75} />
                <span>Categories</span>
              </button>
            )}
          </nav>
        </div>
      )}

      {/* BLINKIT FOOTER */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1320px] mx-auto px-4 py-10 grid grid-cols-1 md:grid-cols-12 gap-8 text-xs text-slate-600">
          <div className="md:col-span-4 space-y-3">
            <h4 className="text-sm font-black text-[#111827]">Useful Links</h4>
            <div className="grid grid-cols-2 gap-2">
              {config.usefulLinks.map((lnk) => (
                <span key={lnk} className="hover:text-[#0C831F] cursor-pointer">
                  {lnk}
                </span>
              ))}
            </div>
          </div>
          <div className="md:col-span-8 space-y-3">
            <div className="flex items-center gap-3">
              <h4 className="text-sm font-black text-[#111827]">Categories</h4>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setView('category');
                }}
                className="text-xs font-bold text-[#0C831F] cursor-pointer"
              >
                see all
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {categories.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(c.name);
                    setView('category');
                  }}
                  className="text-left hover:text-[#0C831F] cursor-pointer truncate"
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="bg-[#F8F8F8] border-t border-slate-200 py-4 px-4 text-center text-[11px] text-slate-500">
          {config.copyrightText}
        </div>
      </footer>

      {/* BLINKIT SLIDE-OVER "MY CART" DRAWER */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end">
          <div className="bg-[#F5F7FD] w-full max-w-[410px] h-full flex flex-col shadow-2xl">
            <div className="bg-white px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="text-sm font-black text-[#111827]">My Cart</h3>
              </div>
              <span className="text-[11px] font-bold text-[#0C831F] bg-[#EBFFEF] px-2 py-0.5 rounded-full">
                COD Only
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {cartDetails.items.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 text-center space-y-2">
                  <ShoppingCart className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">Your cart is empty</p>
                  <p className="text-xs text-slate-400">Add items to start your COD order.</p>
                </div>
              ) : (
                <>
                  {cartDetails.savings > 0 && (
                    <div className="bg-[#EAF2FF] text-[#2563EB] rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs font-extrabold">
                      <span>Your total savings</span>
                      <span>{formatMoney(cartDetails.savings)}</span>
                    </div>
                  )}

                  {/* Shipment Box */}
                  <div className="bg-white rounded-2xl p-3.5 space-y-3 shadow-2xs">
                    <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center">
                        <Clock className="w-5 h-5 text-[#111827]" />
                      </div>
                      <div>
                        <div className="text-xs font-black text-[#111827]">{config.deliveryEtaText}</div>
                        <div className="text-[11px] text-slate-500">
                          Shipment of {cartDetails.totalItems} item{cartDetails.totalItems > 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>

                    {cartDetails.items.map(({ product, qty, unitPrice }) => (
                      <div key={product.id} className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-12 h-12 rounded-xl border border-slate-100 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden">
                            {product.imageUrl ? (
                              <img src={product.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
                            ) : (
                              <Package className="w-5 h-5 text-slate-300" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#111827] truncate">{product.name}</div>
                            <div className="text-[11px] text-slate-500">{product.packInfo || product.unit}</div>
                            <div className="text-xs font-black text-[#111827] mt-0.5">{formatMoney(unitPrice)}</div>
                          </div>
                        </div>

                        <div className="inline-flex items-center rounded-lg bg-[#0C831F] text-white text-xs font-black shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, qty - 1, product.stockQty)}
                            className="px-2 py-1.5 hover:bg-black/15 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-1.5 tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, qty + 1, product.stockQty)}
                            className="px-2 py-1.5 hover:bg-black/15 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Bill Details Box */}
                  <div className="bg-white rounded-2xl p-3.5 space-y-2 text-xs shadow-2xs">
                    <div className="text-sm font-black text-[#111827]">Bill details</div>
                    <div className="flex justify-between text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5" /> Items total
                      </span>
                      <span className="font-bold text-[#111827]">{formatMoney(cartDetails.itemsTotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery charge</span>
                      <span className="font-bold text-[#2563EB]">
                        {cartDetails.deliveryCharge === 0 ? 'FREE' : formatMoney(cartDetails.deliveryCharge)}
                      </span>
                    </div>
                    {cartDetails.handlingCharge > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Handling charge</span>
                        <span className="font-bold text-[#111827]">{formatMoney(cartDetails.handlingCharge)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-black text-[#111827] pt-2 border-t border-slate-100">
                      <span>Grand total</span>
                      <span>{formatMoney(cartDetails.grandTotal)}</span>
                    </div>
                  </div>

                  {/* Cancellation Policy */}
                  <div className="bg-white rounded-2xl p-3.5 text-[11px] text-slate-500 shadow-2xs">
                    <div className="font-black text-slate-800 mb-0.5">Cancellation Policy</div>
                    {config.cancellationPolicy}
                  </div>
                </>
              )}
            </div>

            {cartDetails.items.length > 0 && (
              <div className="bg-white p-3.5 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-4 h-4 text-[#0C831F] shrink-0" />
                    <span className="truncate font-semibold text-slate-700">
                      {locationLabel || `Delivering to ${config.defaultCity}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsLocationOpen(true)}
                    className="text-[#0C831F] font-bold shrink-0 ml-2 cursor-pointer"
                  >
                    Change
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    if (!authUserId) setIsAuthOpen(true);
                    else setView('checkout');
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-[#0C831F] hover:bg-[#0a6d19] text-white flex items-center justify-between font-black text-sm cursor-pointer"
                >
                  <div className="text-left leading-tight">
                    <div>{formatMoney(cartDetails.grandTotal)}</div>
                    <div className="text-[10px] font-bold opacity-85">CASH ON DELIVERY</div>
                  </div>
                  <span className="inline-flex items-center gap-1">
                    {authUserId ? 'Proceed to Checkout' : 'Login to Proceed'}
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* LOCATION PICKER MODAL / BOTTOM SHEET */}
      {isLocationOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end md:items-start justify-center md:p-4 md:pt-20">
          <div className="bg-white rounded-t-3xl md:rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#111827]">Change Location</h3>
              <button
                type="button"
                onClick={() => setIsLocationOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={detectingGps}
                onClick={() => handleDetectGpsLocation(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0C831F] text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Navigation className="w-3.5 h-3.5" />
                {detectingGps ? 'Detecting...' : 'Detect my location'}
              </button>
              <span className="text-[11px] text-slate-400 font-bold">OR</span>
              <input
                type="text"
                value={locationSearch}
                onChange={(e) => setLocationSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && locationSearch.trim()) {
                    const q = locationSearch.trim();
                    const res = checkLocationServiceability({
                      areaText: q,
                      storeLat: config.storeLat,
                      storeLng: config.storeLng,
                      radiusKm: config.serviceRadiusKm,
                      allowedPincodes: config.serviceablePincodes,
                    });
                    updateSelectedLocation(q, { areaText: q });
                    if (res.serviceable) {
                      showToast(res.reason, 'success');
                      setIsLocationOpen(false);
                    } else {
                      showToast(res.reason, 'error');
                    }
                  }
                }}
                placeholder="Enter Nagpur area or pincode (e.g. 440022)..."
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200"
              />
            </div>

            <div
              className={`rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2 ${
                currentServiceability.serviceable
                  ? 'bg-emerald-50 text-[#0C831F] border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {currentServiceability.serviceable ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{currentServiceability.reason}</span>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                Deliverable Areas ({config.serviceRadiusKm ?? VASUDEV_NAGAR_DEFAULT.radiusKm} km around Vasudev Nagar)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {VASUDEV_NAGAR_LOCALITIES.map((loc) => (
                  <button
                    key={loc.name}
                    type="button"
                    onClick={() => {
                      const label = `${loc.name}, Nagpur (${loc.pincode})`;
                      updateSelectedLocation(label, {
                        lat: loc.lat,
                        lng: loc.lng,
                        pincode: loc.pincode,
                        areaText: label,
                      });
                      showToast(`Delivering to ${loc.name}`, 'success');
                      setIsLocationOpen(false);
                    }}
                    className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-[#0C831F] text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                  >
                    {loc.name} ({loc.pincode})
                  </button>
                ))}
              </div>
            </div>

            {addresses.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold text-slate-400 uppercase">Your Saved Addresses</div>
                {addresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => {
                      const loc = `${addr.label || 'Home'} - ${addr.addressLine1}, ${addr.city}`;
                      updateSelectedLocation(loc, {
                        lat: addr.lat,
                        lng: addr.lng,
                        pincode: addr.pincode,
                        areaText: `${addr.addressLine1} ${addr.city} ${addr.pincode}`,
                      });
                      setSelectedAddressId(addr.id);
                      setIsLocationOpen(false);
                    }}
                    className="w-full text-left p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs cursor-pointer flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-slate-800">{addr.label || 'Home'}</div>
                      <div className="text-slate-500">
                        {addr.addressLine1}, {addr.city} - {addr.pincode}
                      </div>
                    </div>
                    {selectedAddressId === addr.id && (
                      <span className="px-2 py-0.5 rounded-md bg-[#EBFFEF] text-[#0C831F] text-[10px] font-medium shrink-0">
                        You're here
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRODUCT DETAIL MODAL / MOBILE SHEET */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end md:items-center justify-center md:p-4">
          <div className="bg-white rounded-t-3xl md:rounded-2xl max-w-lg w-full shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden">
            <div className="overflow-y-auto p-5 sm:p-6 space-y-4 flex-1">
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="absolute top-4 right-4 z-10 p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>

              <div className="h-48 w-full rounded-xl bg-[#FAF9F6] flex items-center justify-center p-4">
                {selectedProduct.imageUrl ? (
                  <img
                    src={selectedProduct.imageUrl}
                    alt={selectedProduct.name}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <Package className="w-12 h-12 text-slate-300" strokeWidth={1.5} />
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-[#0C831F]">
                  {formatCategoryLabel(selectedProduct.category)}
                </div>
                <h3 className="text-lg font-semibold text-[#14181F] mt-0.5">{selectedProduct.name}</h3>
                {selectedProduct.description && (
                  <p className="text-xs text-slate-600 leading-relaxed mt-1.5">{selectedProduct.description}</p>
                )}
              </div>

              {products.filter((p) => p.category === selectedProduct.category && p.id !== selectedProduct.id).length >
                0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="text-xs font-semibold text-[#14181F]">Similar products</div>
                  <div className="grid grid-cols-3 gap-2">
                    {products
                      .filter((p) => p.category === selectedProduct.category && p.id !== selectedProduct.id)
                      .slice(0, 3)
                      .map((sim) => (
                        <button
                          key={sim.id}
                          type="button"
                          onClick={() => setSelectedProduct(sim)}
                          className="rounded-xl border border-slate-200 p-2 text-left space-y-1 hover:border-[#0C831F]/40 cursor-pointer"
                        >
                          <div className="h-14 flex items-center justify-center bg-[#FAF9F6] rounded-lg p-1">
                            {sim.imageUrl ? (
                              <img src={sim.imageUrl} alt={sim.name} className="max-h-full max-w-full object-contain" />
                            ) : (
                              <Package className="w-5 h-5 text-slate-300" strokeWidth={1.5} />
                            )}
                          </div>
                          <div className="text-[11px] font-medium text-[#14181F] line-clamp-2 leading-tight">
                            {sim.name}
                          </div>
                          <div className="text-xs font-semibold text-[#0C831F] tabular-nums">
                            {formatMoney(getEffectivePrice(sim))}
                          </div>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 p-4 bg-white flex items-center justify-between gap-4 shrink-0">
              <div className="tabular-nums">
                <div className="text-xs text-slate-500">
                  {selectedProduct.packInfo || `1 ${selectedProduct.unit}`}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-semibold text-[#14181F]">
                    {formatMoney(getEffectivePrice(selectedProduct))}
                  </span>
                  {selectedProduct.mrp > getEffectivePrice(selectedProduct) && (
                    <span className="text-xs text-slate-400 line-through">
                      {formatMoney(selectedProduct.mrp)}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={selectedProduct.stockQty <= 0}
                onClick={() => {
                  addToCart(selectedProduct.id, 1, selectedProduct.stockQty);
                  setSelectedProduct(null);
                  showToast(`Added ${selectedProduct.name} to cart`);
                }}
                className="px-6 py-2.5 rounded-xl bg-[#0C831F] text-white text-xs font-semibold cursor-pointer disabled:bg-slate-200 disabled:text-slate-400"
              >
                {selectedProduct.stockQty > 0 ? 'Add to cart' : 'Out of stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      <StoreAuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        storeName={config.storeName}
        onSuccess={() => showToast('Signed in successfully!')}
      />
    </div>
  );
};
