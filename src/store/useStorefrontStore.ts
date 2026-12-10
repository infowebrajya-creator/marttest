import { create } from 'zustand';
import { db } from '../lib/db';
import { getSupabaseClient } from '../lib/supabase';
import type {
  CustomerAddress, DeliverySettings, OnlineOrder, OnlineOrderPaymentMode,
  Product, ProductBatch, UnitType, GstRate, TaxType
} from '../types';

export interface ShopCartItem {
  product: Product;
  qty: number;
}

const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  isStoreOnline: true,
  etaMinutes: 19,
  minOrderAmount: 99,
  freeDeliveryThreshold: 299,
  deliveryFee: 25,
  handlingFee: 5,
  serviceablePincodes: [],
  openTime: '08:00',
  closeTime: '22:30',
  heroBannerTitle: 'Stock up on daily essentials',
  heroBannerSubtitle: 'Fresh groceries, snacks, beverages & household items delivered fast from our store'
};

const CART_STORAGE_KEY = 'webrajya_shop_cart_v1';
const ADDRESS_STORAGE_KEY = 'webrajya_shop_address_v1';
const CUSTOMER_STORAGE_KEY = 'webrajya_shop_customer_v1';

function loadSavedCustomer(): { phone: string; name: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CUSTOMER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadSavedCart(): Array<{ productId: string; qty: number }> {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCartIds(items: ShopCartItem[]) {
  if (typeof window === 'undefined') return;
  try {
    const minimal = items.map((i) => ({ productId: i.product.id, qty: i.qty }));
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(minimal));
  } catch {}
}

function loadSavedAddress(): { label: string; fullAddress: string; pincode: string } {
  if (typeof window === 'undefined') {
    return { label: 'Store Area', fullAddress: 'Enter delivery address or pincode', pincode: '' };
  }
  try {
    const raw = localStorage.getItem(ADDRESS_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { label: 'Select Location', fullAddress: 'Set delivery area for fast delivery', pincode: '' };
}

interface StorefrontState {
  products: Product[];
  batchesByProductId: Record<string, ProductBatch[]>;
  isLoading: boolean;
  storeName: string;
  storeAddress: string;
  storePhone: string;
  storeUpiId: string;
  deliverySettings: DeliverySettings;
  cart: ShopCartItem[];
  tipAmount: number;
  isCartOpen: boolean;
  searchQuery: string;
  selectedCategory: string | null;
  selectedAddress: { label: string; fullAddress: string; pincode: string };
  customerPhone: string;
  customerName: string;
  savedAddresses: CustomerAddress[];
  orders: OnlineOrder[];
  isPlacingOrder: boolean;

  loadStorefrontData: () => Promise<void>;
  setSearchQuery: (q: string) => void;
  setSelectedCategory: (cat: string | null) => void;
  setIsCartOpen: (open: boolean) => void;
  setTipAmount: (tip: number) => void;
  setSelectedAddress: (addr: { label: string; fullAddress: string; pincode: string }) => void;
  loginCustomer: (phone: string, name: string) => Promise<void>;
  sendCustomerOtp: (phone: string) => Promise<{ ok: boolean; mode: 'sms' | 'direct_fallback'; message?: string }>;
  verifyCustomerOtp: (phone: string, otp: string, name: string) => Promise<{ ok: boolean; error?: string }>;
  logoutCustomer: () => void;
  loadCustomerData: (phone: string) => Promise<void>;
  saveCustomerAddress: (addr: { label: string; fullAddress: string; landmark?: string; pincode?: string; recipientName?: string }) => Promise<void>;
  deleteCustomerAddress: (id: string) => Promise<void>;
  placeOnlineOrder: (opts: { paymentMode: OnlineOrderPaymentMode; paymentRef?: string; notes?: string }) => Promise<OnlineOrder>;
  reorderFromPastOrder: (order: OnlineOrder) => void;

  addItem: (product: Product) => void;
  incrementQty: (productId: string) => void;
  decrementQty: (productId: string) => void;
  clearCart: () => void;
}

export const useStorefrontStore = create<StorefrontState>((set, get) => {
  const initialCustomer = loadSavedCustomer();
  return ({
  products: [],
  batchesByProductId: {},
  isLoading: true,
  storeName: 'Saukhya Mart',
  storeAddress: '',
  storePhone: '',
  storeUpiId: '',
  deliverySettings: DEFAULT_DELIVERY_SETTINGS,
  cart: [],
  tipAmount: 0,
  isCartOpen: false,
  searchQuery: '',
  selectedCategory: null,
  selectedAddress: loadSavedAddress(),
  customerPhone: initialCustomer?.phone || '',
  customerName: initialCustomer?.name || '',
  savedAddresses: [],
  orders: [],
  isPlacingOrder: false,

  loadStorefrontData: async () => {
    set({ isLoading: true });
    const client = getSupabaseClient();

    const CORE_COLS =
      'id,sku,barcode,name,category,pack_info,unit,mrp,purchase_rate,sale_rate,hsn_code,gst_rate,tax_type,stock_qty,min_stock_level,is_active,created_at,updated_at';
    const EXT_COLS =
      `${CORE_COLS},image_url,gallery_urls,description,sub_category,is_online_visible,max_online_qty`;

    const mapRow = (item: any): Product => ({
      id: item.id || item.sku,
      sku: item.sku || '',
      barcode: item.barcode || '',
      name: item.name || item.product_name || '',
      category: item.category || 'Daily Essentials',
      subCategory: item.sub_category || undefined,
      packInfo: item.pack_info || item.pack || '1 Pcs',
      unit: (item.unit as UnitType) || 'Pcs',
      mrp: Number(item.mrp ?? item.sale_rate ?? 0),
      purchaseRate: Number(item.purchase_rate ?? 0),
      saleRate: Number(item.sale_rate ?? item.selling_rate ?? 0),
      hsnCode: item.hsn_code || '4820',
      gstRate: (Number(item.gst_rate ?? 12) as GstRate),
      taxType: (item.tax_type as TaxType) || 'inclusive',
      stockQty: Number(item.stock_qty ?? item.stock_quantity ?? 0),
      minStockLevel: Number(item.min_stock_level ?? 5),
      isActive: item.is_active !== undefined ? Boolean(item.is_active) : true,
      imageUrl: item.image_url || undefined,
      galleryUrls: Array.isArray(item.gallery_urls) ? item.gallery_urls : undefined,
      description: item.description || undefined,
      isOnlineVisible: item.is_online_visible !== undefined ? Boolean(item.is_online_visible) : true,
      maxOnlineQty: item.max_online_qty != null ? Number(item.max_online_qty) : undefined,
      createdAt: item.created_at || new Date().toISOString(),
      updatedAt: item.updated_at || new Date().toISOString(),
      synced: true
    });

    let loadedProducts: Product[] = [];

    if (client) {
      try {
        // Load public storefront config via safe RPC (never selects billing_settings / API keys)
        let settingsRow: any = null;
        const rpcCfg = await client.rpc('get_public_storefront_config');
        if (!rpcCfg.error && rpcCfg.data) {
          settingsRow = rpcCfg.data;
        } else {
          const fallbackCfg = await client
            .from('store_settings')
            .select('store_name,address,phone,upi_id,delivery_settings')
            .limit(1)
            .maybeSingle();
          settingsRow = fallbackCfg.data;
        }

        if (settingsRow) {
          set({
            storeName: settingsRow.store_name || 'Saukhya Mart',
            storeAddress: settingsRow.address || '',
            storePhone: settingsRow.phone || '',
            storeUpiId: settingsRow.upi_id || '',
            deliverySettings: {
              ...DEFAULT_DELIVERY_SETTINGS,
              ...(settingsRow.delivery_settings || {})
            }
          });
        }

        // Paginated load of active online products
        let useExtended = true;
        let from = 0;
        const pageSize = 1000;
        let hasMore = true;

        while (hasMore) {
          const res = await client
            .from('products')
            .select((useExtended ? EXT_COLS : CORE_COLS) as any)
            .eq('is_active', true)
            .order('name')
            .range(from, from + pageSize - 1);

          let data: any[] | null = res.data as any[] | null;
          let error: any = res.error;

          if (error && useExtended && (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('column'))) {
            useExtended = false;
            const fallback = await client
              .from('products')
              .select(CORE_COLS)
              .eq('is_active', true)
              .order('name')
              .range(from, from + pageSize - 1);
            data = fallback.data as any[] | null;
            error = fallback.error;
          }

          if (error || !data || data.length === 0) {
            hasMore = false;
          } else {
            loadedProducts = loadedProducts.concat(data.map(mapRow));
            if (data.length < pageSize) hasMore = false;
            else from += pageSize;
          }
        }
      } catch (err) {
        console.warn('[Storefront] Supabase load warning:', err);
      }
    }

    // Fallback to local Dexie if Supabase returned nothing (e.g. offline)
    if (loadedProducts.length === 0) {
      const local = await db.products.toArray().catch(() => [] as Product[]);
      loadedProducts = local.filter((p) => p.isActive !== false);
    }

    const visibleProducts = loadedProducts.filter((p) => p.isOnlineVisible !== false);

    // Load active product batches for multi-MRP / unit variant display
    const batchesMap: Record<string, ProductBatch[]> = {};
    if (client) {
      try {
        const { data: batchRows } = await client
          .from('product_batches')
          .select('*')
          .eq('is_active', true)
          .gt('stock_qty', 0);
        if (batchRows && batchRows.length > 0) {
          for (const b of batchRows) {
            const pid = b.product_id;
            if (!pid) continue;
            if (!batchesMap[pid]) batchesMap[pid] = [];
            batchesMap[pid].push({
              id: b.id,
              productId: pid,
              batchNo: b.batch_no || b.batch_number || '',
              mrp: Number(b.mrp || 0),
              purchasePrice: Number(b.purchase_price ?? b.purchase_rate ?? 0),
              salePrice: Number(b.sale_price ?? b.sale_rate ?? 0),
              stockQty: Number(b.stock_qty || 0),
              expiryDate: b.expiry_date || undefined,
              isActive: true,
              createdAt: b.created_at || new Date().toISOString(),
              updatedAt: b.updated_at || new Date().toISOString()
            });
          }
        }
      } catch {
        // Ignore if batches table/columns unavailable
      }
    }

    // Hydrate saved cart against loaded products
    const saved = loadSavedCart();
    const byId = new Map(visibleProducts.map((p) => [p.id, p]));
    const hydratedCart: ShopCartItem[] = [];
    for (const s of saved) {
      const prod = byId.get(s.productId);
      if (prod && prod.stockQty > 0 && s.qty > 0) {
        hydratedCart.push({ product: prod, qty: Math.min(s.qty, prod.stockQty) });
      }
    }

    set({
      products: visibleProducts,
      batchesByProductId: batchesMap,
      cart: hydratedCart,
      isLoading: false
    });
  },

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSelectedCategory: (selectedCategory) => set({ selectedCategory }),
  setIsCartOpen: (isCartOpen) => set({ isCartOpen }),
  setTipAmount: (tipAmount) => set({ tipAmount: Math.max(0, tipAmount) }),
  setSelectedAddress: (selectedAddress) => {
    try {
      localStorage.setItem(ADDRESS_STORAGE_KEY, JSON.stringify(selectedAddress));
    } catch {}
    set({ selectedAddress });
  },

  addItem: (product) => {
    if (product.stockQty <= 0) return;
    const { cart } = get();
    const existing = cart.find((i) => i.product.id === product.id);
    const maxAllowed = product.maxOnlineQty ? Math.min(product.stockQty, product.maxOnlineQty) : product.stockQty;
    let nextCart: ShopCartItem[];
    if (existing) {
      if (existing.qty >= maxAllowed) return;
      nextCart = cart.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i));
    } else {
      nextCart = [...cart, { product, qty: 1 }];
    }
    saveCartIds(nextCart);
    set({ cart: nextCart });
  },

  incrementQty: (productId) => {
    const { cart } = get();
    const nextCart = cart.map((i) => {
      if (i.product.id !== productId) return i;
      const maxAllowed = i.product.maxOnlineQty
        ? Math.min(i.product.stockQty, i.product.maxOnlineQty)
        : i.product.stockQty;
      if (i.qty >= maxAllowed) return i;
      return { ...i, qty: i.qty + 1 };
    });
    saveCartIds(nextCart);
    set({ cart: nextCart });
  },

  decrementQty: (productId) => {
    const { cart } = get();
    const nextCart = cart
      .map((i) => (i.product.id === productId ? { ...i, qty: i.qty - 1 } : i))
      .filter((i) => i.qty > 0);
    saveCartIds(nextCart);
    set({ cart: nextCart });
  },

  clearCart: () => {
    saveCartIds([]);
    set({ cart: [], tipAmount: 0 });
  },

  sendCustomerOtp: async (phone) => {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length < 10) {
      return { ok: false, mode: 'direct_fallback', message: 'Enter a valid 10-digit mobile number.' };
    }
    const client = getSupabaseClient();
    if (!client) {
      return { ok: true, mode: 'direct_fallback' };
    }
    try {
      const { error } = await client.auth.signInWithOtp({
        phone: `+91${cleanPhone}`,
      });
      if (!error) {
        return { ok: true, mode: 'sms' };
      }
      const msg = String(error.message || '').toLowerCase();
      // If SMS provider / phone auth isn't enabled yet in Supabase, allow graceful fallback
      if (
        msg.includes('phone') ||
        msg.includes('sms') ||
        msg.includes('provider') ||
        msg.includes('disabled') ||
        msg.includes('unsupported')
      ) {
        return {
          ok: true,
          mode: 'direct_fallback',
          message: 'SMS OTP is not enabled in Supabase yet; signed in directly.',
        };
      }
      return { ok: false, mode: 'sms', message: error.message };
    } catch {
      return { ok: true, mode: 'direct_fallback' };
    }
  },

  verifyCustomerOtp: async (phone, otp, name) => {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const token = otp.replace(/\D/g, '');
    if (cleanPhone.length < 10 || token.length < 4) {
      return { ok: false, error: 'Please enter the OTP sent to your mobile.' };
    }
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, error: 'Database connection unavailable.' };
    }
    try {
      const { data, error } = await client.auth.verifyOtp({
        phone: `+91${cleanPhone}`,
        token,
        type: 'sms',
      });
      if (error || !data?.session) {
        return { ok: false, error: error?.message || 'Invalid or expired OTP. Please try again.' };
      }
      await get().loginCustomer(cleanPhone, name);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'OTP verification failed.' };
    }
  },

  loginCustomer: async (phone, name) => {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const cleanName = name.trim() || 'Customer';
    try {
      localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify({ phone: cleanPhone, name: cleanName }));
    } catch {}
    set({ customerPhone: cleanPhone, customerName: cleanName });

    const client = getSupabaseClient();
    if (client && cleanPhone) {
      try {
        const { data: existing } = await client
          .from('customers')
          .select('id')
          .eq('mobile', cleanPhone)
          .limit(1)
          .maybeSingle();
        if (!existing) {
          await client.from('customers').insert({
            id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName,
            mobile: cleanPhone,
            wallet_balance: 0,
            credit_balance: 0,
            created_at: new Date().toISOString()
          });
        }
      } catch {}
    }

    await get().loadCustomerData(cleanPhone);
  },

  logoutCustomer: () => {
    try {
      localStorage.removeItem(CUSTOMER_STORAGE_KEY);
    } catch {}
    const client = getSupabaseClient();
    if (client) {
      void client.auth.signOut().catch(() => {});
    }
    set({ customerPhone: '', customerName: '', savedAddresses: [], orders: [] });
  },

  loadCustomerData: async (phone) => {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!cleanPhone) return;
    const client = getSupabaseClient();
    if (!client) return;

    try {
      const [{ data: addrRows }, ordersRes] = await Promise.all([
        client
          .from('customer_addresses')
          .select('*')
          .eq('phone', cleanPhone)
          .order('created_at', { ascending: false }),
        client.rpc('get_customer_online_orders', { p_phone: cleanPhone }),
      ]);

      let orderRows: any[] | null = Array.isArray(ordersRes.data) ? ordersRes.data : null;
      if (ordersRes.error) {
        // Fallback if migration 20261210_security_hardening_phase3.sql is not yet applied
        const fallback = await client
          .from('online_orders')
          .select('*, online_order_items(*)')
          .eq('phone', cleanPhone)
          .order('created_at', { ascending: false })
          .limit(30);
        orderRows = fallback.data;
      }

      if (addrRows) {
        const mappedAddrs: CustomerAddress[] = addrRows.map((a: any) => ({
          id: a.id,
          customerId: a.customer_id || undefined,
          phone: a.phone,
          label: a.label || 'Home',
          recipientName: a.recipient_name || undefined,
          fullAddress: a.full_address,
          landmark: a.landmark || undefined,
          pincode: a.pincode || undefined,
          isDefault: Boolean(a.is_default),
          createdAt: a.created_at,
          updatedAt: a.updated_at
        }));
        set({ savedAddresses: mappedAddrs });
        if (mappedAddrs.length > 0 && get().selectedAddress.label === 'Select Location') {
          const def = mappedAddrs.find((a) => a.isDefault) || mappedAddrs[0];
          get().setSelectedAddress({
            label: def.label,
            fullAddress: def.fullAddress,
            pincode: def.pincode || ''
          });
        }
      }

      if (orderRows) {
        const mappedOrders: OnlineOrder[] = orderRows.map((o: any) => ({
          id: o.id,
          orderNumber: o.order_number,
          customerId: o.customer_id || undefined,
          phone: o.phone,
          customerName: o.customer_name,
          addressSnapshot: o.address_snapshot || { label: 'Home', fullAddress: '' },
          itemsTotal: Number(o.items_total || 0),
          savingsTotal: Number(o.savings_total || 0),
          deliveryFee: Number(o.delivery_fee || 0),
          handlingFee: Number(o.handling_fee || 0),
          tipAmount: Number(o.tip_amount || 0),
          grandTotal: Number(o.grand_total || 0),
          paymentMode: o.payment_mode || 'cod',
          paymentStatus: o.payment_status || 'pending',
          paymentRef: o.payment_ref || undefined,
          orderStatus: o.order_status || 'placed',
          etaMinutes: Number(o.eta_minutes || 20),
          assignedRider: o.assigned_rider || undefined,
          invoiceId: o.invoice_id || undefined,
          notes: o.notes || undefined,
          items: (o.online_order_items || []).map((it: any) => ({
            id: it.id,
            orderId: it.order_id,
            productId: it.product_id,
            productName: it.product_name,
            sku: it.sku || undefined,
            unit: it.unit || 'Pcs',
            packInfo: it.pack_info || '1*1',
            imageUrl: it.image_url || undefined,
            qty: Number(it.qty || 1),
            mrp: Number(it.mrp || 0),
            unitRate: Number(it.unit_rate || 0),
            totalAmount: Number(it.total_amount || 0)
          })),
          createdAt: o.created_at,
          updatedAt: o.updated_at
        }));
        set({ orders: mappedOrders });
      }
    } catch (err) {
      console.warn('[Storefront] loadCustomerData note:', err);
    }
  },

  saveCustomerAddress: async ({ label, fullAddress, landmark, pincode, recipientName }) => {
    const { customerPhone, customerName } = get();
    const cleanPhone = customerPhone || '0000000000';
    const now = new Date().toISOString();
    const newAddr: CustomerAddress = {
      id: `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      phone: cleanPhone,
      label: label || 'Home',
      recipientName: recipientName || customerName || 'Customer',
      fullAddress: fullAddress.trim(),
      landmark: landmark?.trim() || undefined,
      pincode: pincode?.trim() || undefined,
      isDefault: true,
      createdAt: now,
      updatedAt: now
    };

    set((s) => ({ savedAddresses: [newAddr, ...s.savedAddresses] }));
    get().setSelectedAddress({
      label: newAddr.label,
      fullAddress: newAddr.fullAddress,
      pincode: newAddr.pincode || ''
    });

    const client = getSupabaseClient();
    if (client && customerPhone) {
      await client.from('customer_addresses').insert({
        id: newAddr.id,
        phone: newAddr.phone,
        label: newAddr.label,
        recipient_name: newAddr.recipientName,
        full_address: newAddr.fullAddress,
        landmark: newAddr.landmark || null,
        pincode: newAddr.pincode || null,
        is_default: true,
        created_at: now,
        updated_at: now
      });
    }
  },

  deleteCustomerAddress: async (id) => {
    set((s) => ({ savedAddresses: s.savedAddresses.filter((a) => a.id !== id) }));
    const client = getSupabaseClient();
    if (client) {
      await client.from('customer_addresses').delete().eq('id', id);
    }
  },

  placeOnlineOrder: async ({ paymentMode, paymentRef, notes }) => {
    const state = get();
    if (state.cart.length === 0) throw new Error('Cart is empty.');
    if (!state.customerPhone) throw new Error('Please sign in with your mobile number first.');
    if (!state.selectedAddress.fullAddress || state.selectedAddress.label === 'Select Location') {
      throw new Error('Please enter a delivery address.');
    }

    set({ isPlacingOrder: true });
    try {
      const now = new Date().toISOString();
      const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const orderNumber = `ORD-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

      let itemsTotal = 0;
      let mrpTotal = 0;
      for (const item of state.cart) {
        itemsTotal += item.product.saleRate * item.qty;
        mrpTotal += Math.max(item.product.mrp || 0, item.product.saleRate) * item.qty;
      }
      const savingsTotal = Math.max(0, Math.round(mrpTotal - itemsTotal));
      const isFreeDelivery = itemsTotal >= state.deliverySettings.freeDeliveryThreshold;
      const deliveryFee = isFreeDelivery ? 0 : state.deliverySettings.deliveryFee;
      const handlingFee = state.deliverySettings.handlingFee;
      const grandTotal = itemsTotal + deliveryFee + handlingFee + state.tipAmount;

      const orderItems = state.cart.map((c, idx) => ({
        id: `oi_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        orderId,
        productId: c.product.id,
        productName: c.product.name,
        sku: c.product.sku,
        unit: c.product.unit,
        packInfo: c.product.packInfo,
        imageUrl: c.product.imageUrl,
        qty: c.qty,
        mrp: c.product.mrp,
        unitRate: c.product.saleRate,
        totalAmount: c.product.saleRate * c.qty
      }));

      const newOrder: OnlineOrder = {
        id: orderId,
        orderNumber,
        phone: state.customerPhone,
        customerName: state.customerName || 'Customer',
        addressSnapshot: {
          label: state.selectedAddress.label,
          fullAddress: state.selectedAddress.fullAddress,
          pincode: state.selectedAddress.pincode || undefined
        },
        itemsTotal,
        savingsTotal,
        deliveryFee,
        handlingFee,
        tipAmount: state.tipAmount,
        grandTotal,
        paymentMode,
        paymentStatus: paymentMode === 'upi' && paymentRef ? 'paid' : 'pending',
        paymentRef: paymentRef?.trim() || undefined,
        orderStatus: 'placed',
        etaMinutes: state.deliverySettings.etaMinutes,
        notes: notes?.trim() || undefined,
        items: orderItems,
        createdAt: now,
        updatedAt: now
      };

      const client = getSupabaseClient();
      if (!client) {
        throw new Error('Store server unavailable. Please check your internet connection.');
      }

      // Try server-verified order creation RPC first (computes & validates prices/stock on server)
      const rpcRes = await client.rpc('create_verified_online_order', {
        p_phone: state.customerPhone,
        p_customer_name: state.customerName || 'Customer',
        p_address: {
          label: state.selectedAddress.label,
          fullAddress: state.selectedAddress.fullAddress,
          pincode: state.selectedAddress.pincode || undefined
        },
        p_payment_mode: paymentMode,
        p_payment_ref: paymentRef?.trim() || null,
        p_tip_amount: state.tipAmount,
        p_notes: notes?.trim() || null,
        p_items: state.cart.map((c) => ({ productId: c.product.id, qty: c.qty }))
      });

      if (!rpcRes.error && rpcRes.data) {
        const verifiedOrder = rpcRes.data as OnlineOrder;
        get().clearCart();
        set((s) => ({ orders: [verifiedOrder, ...s.orders], isCartOpen: false }));
        return verifiedOrder;
      }

      // If RPC rejected due to stock/store paused/validation, surface the server error directly
      if (rpcRes.error && !rpcRes.error.message?.includes('create_verified_online_order')) {
        throw new Error(rpcRes.error.message || 'Order validation failed.');
      }

      // Fallback only if Phase 2 security SQL migration has not been run yet
      const { error: ordErr } = await client.from('online_orders').insert({
        id: newOrder.id,
        order_number: newOrder.orderNumber,
        phone: newOrder.phone,
        customer_name: newOrder.customerName,
        address_snapshot: newOrder.addressSnapshot,
        items_total: newOrder.itemsTotal,
        savings_total: newOrder.savingsTotal,
        delivery_fee: newOrder.deliveryFee,
        handling_fee: newOrder.handlingFee,
        tip_amount: newOrder.tipAmount,
        grand_total: newOrder.grandTotal,
        payment_mode: newOrder.paymentMode,
        payment_status: newOrder.paymentStatus,
        payment_ref: newOrder.paymentRef || null,
        order_status: newOrder.orderStatus,
        eta_minutes: newOrder.etaMinutes,
        notes: newOrder.notes || null,
        created_at: now,
        updated_at: now
      });

      if (ordErr) throw ordErr;

      const { error: itemsErr } = await client.from('online_order_items').insert(
        orderItems.map((it) => ({
          id: it.id,
          order_id: it.orderId,
          product_id: it.productId,
          product_name: it.productName,
          sku: it.sku || null,
          unit: it.unit,
          pack_info: it.packInfo || '1*1',
          image_url: it.imageUrl || null,
          qty: it.qty,
          mrp: it.mrp,
          unit_rate: it.unitRate,
          total_amount: it.totalAmount
        }))
      );
      if (itemsErr) throw itemsErr;

      get().clearCart();
      set((s) => ({ orders: [newOrder, ...s.orders], isCartOpen: false }));
      return newOrder;
    } finally {
      set({ isPlacingOrder: false });
    }
  },

  reorderFromPastOrder: (order) => {
    const byId = new Map(get().products.map((p) => [p.id, p]));
    for (const item of order.items) {
      const prod = byId.get(item.productId);
      if (prod && prod.stockQty > 0) {
        for (let q = 0; q < Math.min(item.qty, prod.stockQty); q++) {
          get().addItem(prod);
        }
      }
    }
    set({ isCartOpen: true });
  }
});
});
