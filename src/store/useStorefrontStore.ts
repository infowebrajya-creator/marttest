import { create } from 'zustand';
import { getSupabaseClient } from '../lib/supabase';
import { useStorefrontConfigStore } from './useStorefrontConfigStore';
import { checkLocationServiceability } from '../utils/geofence';
import { mapRemoteOnlineOrder } from './useOnlineOrderStore';
import type {
  Customer,
  CustomerAddress,
  DeliveryAddressSnapshot,
  OnlineOrder,
} from '../types';

const CART_STORAGE_KEY = 'webrajya_store_cart_v1';

export interface StoreCartItem {
  productId: string;
  qty: number;
}

function readStoredCart(): StoreCartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((i) => i && typeof i.productId === 'string' && Number(i.qty) > 0)
      : [];
  } catch {
    return [];
  }
}

function persistCart(cart: StoreCartItem[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch {}
}

function mapAddress(row: any): CustomerAddress {
  return {
    id: String(row.id),
    customerId: String(row.customer_id),
    authUserId: row.auth_user_id || undefined,
    label: row.label || 'Home',
    recipientName: String(row.recipient_name || ''),
    mobile: String(row.mobile || ''),
    addressLine1: String(row.address_line1 || ''),
    addressLine2: row.address_line2 || undefined,
    landmark: row.landmark || undefined,
    city: String(row.city || ''),
    state: row.state || '',
    pincode: String(row.pincode || ''),
    lat: typeof row.lat === 'number' ? row.lat : row.lat ? Number(row.lat) : null,
    lng: typeof row.lng === 'number' ? row.lng : row.lng ? Number(row.lng) : null,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface StorefrontState {
  authUserId: string | null;
  authEmail: string | null;
  customerProfile: Customer | null;
  addresses: CustomerAddress[];
  myOrders: OnlineOrder[];
  cart: StoreCartItem[];
  isAuthLoading: boolean;
  isOrdersLoading: boolean;
  authInitialized: boolean;

  initAuth: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (params: {
    name: string;
    mobile: string;
    email: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string; needsEmailConfirm?: boolean }>;
  signOut: () => Promise<void>;

  loadMyOrders: () => Promise<void>;
  loadAddresses: () => Promise<void>;
  saveAddress: (addr: Omit<CustomerAddress, 'id' | 'customerId' | 'authUserId'> & { id?: string }) => Promise<{ success: boolean; error?: string; address?: CustomerAddress }>;
  deleteAddress: (id: string) => Promise<void>;

  addToCart: (productId: string, qty?: number, maxStock?: number) => void;
  reorderItems: (items: { productId: string; qty: number; maxStock?: number }[]) => number;
  updateCartQty: (productId: string, qty: number, maxStock?: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;

  placeCodOrder: (params: {
    address: DeliveryAddressSnapshot;
    customerNotes?: string;
    deliveryFee?: number;
  }) => Promise<{ success: boolean; error?: string; orderNumber?: string; orderId?: string }>;
  cancelMyOrder: (orderId: string, reason?: string) => Promise<{ success: boolean; error?: string }>;
}

let authSubscriptionAttached = false;

export const useStorefrontStore = create<StorefrontState>((set, get) => ({
  authUserId: null,
  authEmail: null,
  customerProfile: null,
  addresses: [],
  myOrders: [],
  cart: readStoredCart(),
  isAuthLoading: false,
  isOrdersLoading: false,
  authInitialized: false,

  initAuth: async () => {
    const client = getSupabaseClient();
    if (!client) {
      set({ authInitialized: true });
      return;
    }

    const syncSessionUser = async (user: { id: string; email?: string; user_metadata?: any } | null) => {
      if (!user) {
        set({
          authUserId: null,
          authEmail: null,
          customerProfile: null,
          addresses: [],
          myOrders: [],
          authInitialized: true,
        });
        return;
      }

      set({ authUserId: user.id, authEmail: user.email || null });

      // Ensure linked customer profile exists
      let { data: existingCust } = await client
        .from('customers')
        .select('*')
        .eq('auth_user_id', user.id)
        .maybeSingle();

      if (!existingCust) {
        const meta = user.user_metadata || {};
        const newId = `cust_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const { data: inserted } = await client
          .from('customers')
          .insert({
            id: newId,
            auth_user_id: user.id,
            name: meta.name || (user.email ? user.email.split('@')[0] : 'Online Customer'),
            mobile: meta.mobile || '',
            email: user.email || '',
            credit_balance: 0,
            is_active: true,
          })
          .select('*')
          .maybeSingle();
        existingCust = inserted;
      }

      if (existingCust) {
        set({
          customerProfile: {
            id: String(existingCust.id),
            name: String(existingCust.name),
            mobile: String(existingCust.mobile || ''),
            email: existingCust.email || undefined,
            address: existingCust.address || undefined,
            city: existingCust.city || undefined,
            state: existingCust.state || undefined,
            pincode: existingCust.pincode || undefined,
            creditBalance: Number(existingCust.credit_balance || 0),
            createdAt: existingCust.created_at,
          },
        });
      }

      await Promise.all([get().loadAddresses(), get().loadMyOrders()]);
      set({ authInitialized: true });
    };

    const { data: sessionData } = await client.auth.getSession();
    await syncSessionUser(sessionData.session?.user || null);

    if (!authSubscriptionAttached) {
      authSubscriptionAttached = true;
      client.auth.onAuthStateChange((_event, session) => {
        void syncSessionUser(session?.user || null);
      });
    }
  },

  signIn: async (email, password) => {
    const client = getSupabaseClient();
    if (!client) return { success: false, error: 'Supabase not configured' };
    set({ isAuthLoading: true });
    try {
      const { error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      set({ isAuthLoading: false });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      set({ isAuthLoading: false });
      return { success: false, error: err?.message || 'Login failed' };
    }
  },

  signUp: async ({ name, mobile, email, password }) => {
    const client = getSupabaseClient();
    if (!client) return { success: false, error: 'Supabase not configured' };
    set({ isAuthLoading: true });
    try {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            name: name.trim(),
            mobile: mobile.trim(),
          },
        },
      });
      set({ isAuthLoading: false });
      if (error) return { success: false, error: error.message };
      return {
        success: true,
        needsEmailConfirm: Boolean(data.user && !data.session),
      };
    } catch (err: any) {
      set({ isAuthLoading: false });
      return { success: false, error: err?.message || 'Signup failed' };
    }
  },

  signOut: async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    set({
      authUserId: null,
      authEmail: null,
      customerProfile: null,
      addresses: [],
      myOrders: [],
    });
  },

  loadAddresses: async () => {
    const client = getSupabaseClient();
    const { authUserId, customerProfile } = get();
    if (!client || !authUserId) return;
    let query = client.from('customer_addresses').select('*').order('is_default', { ascending: false });
    if (customerProfile?.id) {
      query = query.or(`auth_user_id.eq.${authUserId},customer_id.eq.${customerProfile.id}`);
    } else {
      query = query.eq('auth_user_id', authUserId);
    }
    const { data } = await query;
    set({ addresses: (data || []).map(mapAddress) });
  },

  saveAddress: async (addr) => {
    const client = getSupabaseClient();
    const { authUserId, customerProfile } = get();
    if (!client || !authUserId || !customerProfile) {
      return { success: false, error: 'Please sign in first' };
    }
    const id = addr.id || `addr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    if (addr.isDefault) {
      await client
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('customer_id', customerProfile.id);
    }
    const payload = {
      id,
      customer_id: customerProfile.id,
      auth_user_id: authUserId,
      label: addr.label || 'Home',
      recipient_name: addr.recipientName.trim(),
      mobile: addr.mobile.trim(),
      address_line1: addr.addressLine1.trim(),
      address_line2: addr.addressLine2?.trim() || null,
      landmark: addr.landmark?.trim() || null,
      city: addr.city.trim(),
      state: addr.state?.trim() || '',
      pincode: addr.pincode.trim(),
      lat: typeof addr.lat === 'number' && Number.isFinite(addr.lat) ? addr.lat : null,
      lng: typeof addr.lng === 'number' && Number.isFinite(addr.lng) ? addr.lng : null,
      is_default: Boolean(addr.isDefault),
    };
    let { data, error } = await client
      .from('customer_addresses')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single();
    if (error && (error.message.includes('lat') || error.message.includes('lng') || error.message.includes('schema cache'))) {
      const { lat: _lat, lng: _lng, ...legacyPayload } = payload;
      const retry = await client
        .from('customer_addresses')
        .upsert(legacyPayload, { onConflict: 'id' })
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) return { success: false, error: error.message };
    await get().loadAddresses();
    return { success: true, address: mapAddress(data) };
  },

  deleteAddress: async (id) => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.from('customer_addresses').delete().eq('id', id);
    await get().loadAddresses();
  },

  loadMyOrders: async () => {
    const client = getSupabaseClient();
    const { authUserId, customerProfile } = get();
    if (!client || !authUserId) return;
    set({ isOrdersLoading: true });
    let query = client
      .from('online_orders')
      .select('*, online_order_items(*)')
      .order('created_at', { ascending: false })
      .limit(50);

    if (customerProfile?.id) {
      query = query.or(`auth_user_id.eq.${authUserId},customer_id.eq.${customerProfile.id}`);
    } else {
      query = query.eq('auth_user_id', authUserId);
    }
    const { data } = await query;
    set({
      myOrders: (data || []).map(mapRemoteOnlineOrder),
      isOrdersLoading: false,
    });
  },

  addToCart: (productId, qty = 1, maxStock) => {
    const next = [...get().cart];
    const idx = next.findIndex((i) => i.productId === productId);
    if (idx >= 0) {
      const target = next[idx].qty + qty;
      next[idx] = {
        productId,
        qty: maxStock !== undefined ? Math.min(target, maxStock) : target,
      };
    } else if (maxStock === undefined || maxStock > 0) {
      next.push({
        productId,
        qty: maxStock !== undefined ? Math.min(qty, maxStock) : qty,
      });
    }
    persistCart(next);
    set({ cart: next });
  },

  reorderItems: (itemsToAdd) => {
    const next = [...get().cart];
    let addedCount = 0;
    for (const item of itemsToAdd) {
      if (item.maxStock !== undefined && item.maxStock <= 0) continue;
      const idx = next.findIndex((i) => i.productId === item.productId);
      if (idx >= 0) {
        const target = next[idx].qty + item.qty;
        next[idx] = {
          productId: item.productId,
          qty: item.maxStock !== undefined ? Math.min(target, item.maxStock) : target,
        };
        addedCount += 1;
      } else {
        next.push({
          productId: item.productId,
          qty: item.maxStock !== undefined ? Math.min(item.qty, item.maxStock) : item.qty,
        });
        addedCount += 1;
      }
    }
    persistCart(next);
    set({ cart: next });
    return addedCount;
  },

  updateCartQty: (productId, qty, maxStock) => {
    let next: StoreCartItem[];
    if (qty <= 0) {
      next = get().cart.filter((i) => i.productId !== productId);
    } else {
      const clamped = maxStock !== undefined ? Math.min(qty, maxStock) : qty;
      next = get().cart.map((i) => (i.productId === productId ? { ...i, qty: clamped } : i));
    }
    persistCart(next);
    set({ cart: next });
  },

  removeFromCart: (productId) => {
    const next = get().cart.filter((i) => i.productId !== productId);
    persistCart(next);
    set({ cart: next });
  },

  clearCart: () => {
    persistCart([]);
    set({ cart: [] });
  },

  placeCodOrder: async ({ address, customerNotes, deliveryFee = 0 }) => {
    const client = getSupabaseClient();
    const { authUserId, customerProfile, cart } = get();
    if (!client) return { success: false, error: 'Supabase is not configured' };
    if (!authUserId || !customerProfile) return { success: false, error: 'Please sign in to place an order' };
    if (cart.length === 0) return { success: false, error: 'Your cart is empty' };

    const storeConfig = useStorefrontConfigStore.getState().config;
    if (storeConfig.isStoreOpen === false) {
      return { success: false, error: storeConfig.closedMessage || 'Store is currently closed' };
    }
    if (storeConfig.codEnabled === false) {
      return { success: false, error: 'Cash on Delivery checkout is currently turned off by the store' };
    }
    if (storeConfig.geofenceEnabled !== false) {
      const geo = checkLocationServiceability({
        lat: address.lat,
        lng: address.lng,
        pincode: address.pincode,
        areaText: `${address.addressLine1 || ''} ${address.landmark || ''} ${address.city || ''}`,
        storeLat: storeConfig.storeLat,
        storeLng: storeConfig.storeLng,
        radiusKm: storeConfig.serviceRadiusKm,
        allowedPincodes: storeConfig.serviceablePincodes,
      });
      if (!geo.serviceable) {
        return { success: false, error: geo.reason };
      }
    }

    try {
      const { data, error } = await client.rpc('place_cod_order_atomic', {
        p_order: {
          customer_id: customerProfile.id,
          auth_user_id: authUserId,
          customer_name: address.recipientName || customerProfile.name,
          customer_mobile: address.mobile || customerProfile.mobile,
          delivery_address: address,
          delivery_fee: deliveryFee,
          customer_notes: customerNotes || '',
        },
        p_items: cart.map((c) => ({ product_id: c.productId, qty: c.qty })),
      });

      if (error) {
        return { success: false, error: error.message };
      }

      get().clearCart();
      await get().loadMyOrders();
      return {
        success: true,
        orderNumber: data?.order_number,
        orderId: data?.id,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to place order' };
    }
  },

  cancelMyOrder: async (orderId, reason = 'Cancelled by customer') => {
    const client = getSupabaseClient();
    if (!client) return { success: false, error: 'Supabase not configured' };
    const { error } = await client.rpc('transition_online_order_status', {
      p_order_id: orderId,
      p_next_status: 'cancelled',
      p_reason: reason,
    });
    if (error) return { success: false, error: error.message };
    await get().loadMyOrders();
    return { success: true };
  },
}));
