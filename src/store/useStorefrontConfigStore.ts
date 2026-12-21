import { create } from 'zustand';
import { getSupabaseClient } from '../lib/supabase';
import { VASUDEV_NAGAR_DEFAULT } from '../utils/geofence';
import type {
  StorefrontCategoryItem,
  StorefrontConfig,
  StorefrontHeroBanner,
  StorefrontPromoCard,
} from '../types';

const CONFIG_LOCAL_KEY = 'webrajya_storefront_config_v1';

export const DEFAULT_HERO_BANNER: StorefrontHeroBanner = {
  title: 'Stock up on daily essentials',
  subtitle: 'Fresh groceries, snacks, beverages & daily needs delivered to your doorstep with Cash on Delivery.',
  ctaText: 'Shop Now',
  bgColor: '#0C831F',
  imageUrl: '',
  targetCategory: 'All',
};

export const DEFAULT_PROMO_CARDS: StorefrontPromoCard[] = [
  {
    id: 'promo_1',
    title: 'Daily Groceries & Staples',
    subtitle: 'Atta, rice, dal, oil & everyday kitchen essentials',
    ctaText: 'Order Now',
    bgColor: '#0891B2',
    targetCategory: 'All',
  },
  {
    id: 'promo_2',
    title: 'Snacks & Cold Drinks',
    subtitle: 'Chips, biscuits, juices & party munchies',
    ctaText: 'Order Now',
    bgColor: '#EAB308',
    targetCategory: 'All',
  },
  {
    id: 'promo_3',
    title: 'Personal & Home Care',
    subtitle: 'Soaps, shampoos, cleaners & hygiene essentials',
    ctaText: 'Order Now',
    bgColor: '#64748B',
    targetCategory: 'All',
  },
];

export const DEFAULT_STOREFRONT_CONFIG: StorefrontConfig = {
  id: 'default',
  storeName: 'WebRajya Mart',
  logoUrl: '',
  deliveryEtaText: 'Delivery in 15 minutes',
  isStoreOpen: true,
  closedMessage: 'Store is currently closed for online orders.',
  defaultCity: 'Vasudev Nagar, Nagpur',
  serviceablePincodes: VASUDEV_NAGAR_DEFAULT.pincodes,
  storeLat: VASUDEV_NAGAR_DEFAULT.lat,
  storeLng: VASUDEV_NAGAR_DEFAULT.lng,
  serviceRadiusKm: VASUDEV_NAGAR_DEFAULT.radiusKm,
  deliveryFee: 0,
  freeDeliveryAbove: 199,
  handlingCharge: 0,
  minOrderAmount: 0,
  codEnabled: true,
  geofenceEnabled: true,
  showHeroBanner: true,
  showPromoCards: true,
  showCategoriesGrid: true,
  enableOrderAgain: true,
  showOutOfStockOnline: true,
  enableIncomingOrderPopup: true,
  enablePackerPartnerFlow: true,
  cancellationPolicy:
    'Orders cannot be cancelled once packed for delivery. Cash on Delivery is collected at your doorstep.',
  heroBanner: DEFAULT_HERO_BANNER,
  promoCards: DEFAULT_PROMO_CARDS,
  usefulLinks: ['About', 'Privacy', 'Terms', 'FAQs', 'Contact'],
  copyrightText: '© WebRajya Mart. Cash on Delivery Store.',
  supportPhone: '',
  supportEmail: '',
};

function readLocalConfig(): StorefrontConfig {
  if (typeof window === 'undefined') return DEFAULT_STOREFRONT_CONFIG;
  try {
    const raw = localStorage.getItem(CONFIG_LOCAL_KEY);
    if (!raw) return DEFAULT_STOREFRONT_CONFIG;
    return { ...DEFAULT_STOREFRONT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_STOREFRONT_CONFIG;
  }
}

function writeLocalConfig(config: StorefrontConfig) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CONFIG_LOCAL_KEY, JSON.stringify(config));
  } catch {}
}

function mapRemoteConfig(row: any): StorefrontConfig {
  return {
    id: String(row.id || 'default'),
    storeName: String(row.store_name || DEFAULT_STOREFRONT_CONFIG.storeName),
    logoUrl: row.logo_url || '',
    deliveryEtaText: String(row.delivery_eta_text || DEFAULT_STOREFRONT_CONFIG.deliveryEtaText),
    isStoreOpen: row.is_store_open !== false,
    closedMessage: String(row.closed_message || DEFAULT_STOREFRONT_CONFIG.closedMessage),
    defaultCity: String(row.default_city || DEFAULT_STOREFRONT_CONFIG.defaultCity),
    serviceablePincodes:
      Array.isArray(row.serviceable_pincodes) && row.serviceable_pincodes.length > 0
        ? row.serviceable_pincodes
        : VASUDEV_NAGAR_DEFAULT.pincodes,
    storeLat: Number.isFinite(Number(row.store_lat)) && Number(row.store_lat) !== 0
      ? Number(row.store_lat)
      : VASUDEV_NAGAR_DEFAULT.lat,
    storeLng: Number.isFinite(Number(row.store_lng)) && Number(row.store_lng) !== 0
      ? Number(row.store_lng)
      : VASUDEV_NAGAR_DEFAULT.lng,
    serviceRadiusKm: Number.isFinite(Number(row.service_radius_km)) && Number(row.service_radius_km) > 0
      ? Number(row.service_radius_km)
      : VASUDEV_NAGAR_DEFAULT.radiusKm,
    deliveryFee: Number(row.delivery_fee || 0),
    freeDeliveryAbove: Number(row.free_delivery_above || 0),
    handlingCharge: Number(row.handling_charge || 0),
    minOrderAmount: Number(row.min_order_amount || 0),
    codEnabled: row.cod_enabled !== false,
    geofenceEnabled: row.geofence_enabled !== false,
    showHeroBanner: row.show_hero_banner !== false,
    showPromoCards: row.show_promo_cards !== false,
    showCategoriesGrid: row.show_categories_grid !== false,
    enableOrderAgain: row.enable_order_again !== false,
    showOutOfStockOnline: row.show_out_of_stock_online !== false,
    enableIncomingOrderPopup: row.enable_incoming_order_popup !== false,
    enablePackerPartnerFlow: row.enable_packer_partner_flow !== false,
    cancellationPolicy: String(row.cancellation_policy || DEFAULT_STOREFRONT_CONFIG.cancellationPolicy),
    heroBanner: row.hero_banner
      ? { ...DEFAULT_HERO_BANNER, ...row.hero_banner }
      : DEFAULT_HERO_BANNER,
    promoCards: Array.isArray(row.promo_cards) ? row.promo_cards : DEFAULT_PROMO_CARDS,
    usefulLinks: Array.isArray(row.useful_links) ? row.useful_links : DEFAULT_STOREFRONT_CONFIG.usefulLinks,
    copyrightText: String(row.copyright_text || DEFAULT_STOREFRONT_CONFIG.copyrightText),
    supportPhone: row.support_phone || '',
    supportEmail: row.support_email || '',
    updatedAt: row.updated_at || undefined,
  };
}

interface StorefrontConfigState {
  config: StorefrontConfig;
  categories: StorefrontCategoryItem[];
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;

  loadConfig: () => Promise<void>;
  saveConfig: (updates: Partial<StorefrontConfig>) => Promise<{ success: boolean; error?: string }>;
  loadCategories: () => Promise<void>;
  updateCategoryOnline: (
    id: string,
    updates: Partial<Pick<StorefrontCategoryItem, 'imageUrl' | 'showOnline' | 'onlineSortOrder'>>
  ) => Promise<{ success: boolean; error?: string }>;
}

export const useStorefrontConfigStore = create<StorefrontConfigState>((set, get) => ({
  config: readLocalConfig(),
  categories: [],
  isLoading: false,
  isSaving: false,
  error: null,

  loadConfig: async () => {
    const client = getSupabaseClient();
    if (!client) {
      set({ config: readLocalConfig(), isLoading: false });
      return;
    }
    set({ isLoading: true, error: null });
    try {
      const { data, error } = await client
        .from('storefront_config')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();

      if (error) {
        set({ config: readLocalConfig(), isLoading: false, error: error.message });
        return;
      }

      if (data) {
        const mapped = mapRemoteConfig(data);
        writeLocalConfig(mapped);
        set({ config: mapped, isLoading: false });
      } else {
        set({ isLoading: false });
      }
    } catch (err: any) {
      set({ isLoading: false, error: err?.message || 'Failed to load storefront config' });
    }
  },

  saveConfig: async (updates) => {
    const next: StorefrontConfig = {
      ...get().config,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    writeLocalConfig(next);
    set({ config: next, isSaving: true, error: null });

    const client = getSupabaseClient();
    if (!client) {
      set({ isSaving: false });
      return { success: true };
    }

    try {
      const payload = {
        id: 'default',
        store_name: next.storeName,
        logo_url: next.logoUrl || null,
        delivery_eta_text: next.deliveryEtaText,
        is_store_open: next.isStoreOpen,
        closed_message: next.closedMessage,
        default_city: next.defaultCity,
        serviceable_pincodes: next.serviceablePincodes,
        store_lat: next.storeLat ?? VASUDEV_NAGAR_DEFAULT.lat,
        store_lng: next.storeLng ?? VASUDEV_NAGAR_DEFAULT.lng,
        service_radius_km: next.serviceRadiusKm ?? VASUDEV_NAGAR_DEFAULT.radiusKm,
        delivery_fee: next.deliveryFee,
        free_delivery_above: next.freeDeliveryAbove,
        handling_charge: next.handlingCharge,
        min_order_amount: next.minOrderAmount,
        cod_enabled: next.codEnabled,
        geofence_enabled: next.geofenceEnabled !== false,
        show_hero_banner: next.showHeroBanner !== false,
        show_promo_cards: next.showPromoCards !== false,
        show_categories_grid: next.showCategoriesGrid !== false,
        enable_order_again: next.enableOrderAgain !== false,
        show_out_of_stock_online: next.showOutOfStockOnline !== false,
        enable_incoming_order_popup: next.enableIncomingOrderPopup !== false,
        enable_packer_partner_flow: next.enablePackerPartnerFlow !== false,
        cancellation_policy: next.cancellationPolicy,
        hero_banner: next.heroBanner,
        promo_cards: next.promoCards,
        useful_links: next.usefulLinks,
        copyright_text: next.copyrightText,
        support_phone: next.supportPhone || null,
        support_email: next.supportEmail || null,
        updated_at: next.updatedAt,
      };
      let { error } = await client
        .from('storefront_config')
        .upsert(payload, { onConflict: 'id' });

      if (
        error &&
        (error.message.includes('store_lat') ||
          error.message.includes('service_radius_km') ||
          error.message.includes('geofence_enabled') ||
          error.message.includes('show_hero_banner') ||
          error.message.includes('schema cache'))
      ) {
        const {
          store_lat: _slat,
          store_lng: _slng,
          service_radius_km: _srk,
          geofence_enabled: _ge,
          show_hero_banner: _shb,
          show_promo_cards: _spc,
          show_categories_grid: _scg,
          enable_order_again: _eoa,
          show_out_of_stock_online: _soos,
          enable_incoming_order_popup: _eiop,
          enable_packer_partner_flow: _eppf,
          ...legacyPayload
        } = payload;
        const retry = await client
          .from('storefront_config')
          .upsert(legacyPayload, { onConflict: 'id' });
        error = retry.error;
      }

      set({ isSaving: false });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      set({ isSaving: false });
      return { success: false, error: err?.message || 'Failed to save storefront config' };
    }
  },

  loadCategories: async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data, error } = await client
      .from('categories')
      .select('*')
      .order('online_sort_order', { ascending: true });
    if (error || !data) return;
    set({
      categories: data.map((row: any) => ({
        id: String(row.id),
        name: String(row.name || ''),
        imageUrl: row.image_url || '',
        showOnline: row.show_online !== false,
        onlineSortOrder: Number(row.online_sort_order || 0),
      })),
    });
  },

  updateCategoryOnline: async (id, updates) => {
    const client = getSupabaseClient();
    set((state) => ({
      categories: state.categories.map((c) => (c.id === id ? { ...c, ...updates } : c)),
    }));
    if (!client) return { success: true };
    const payload: Record<string, any> = {};
    if (updates.imageUrl !== undefined) payload.image_url = updates.imageUrl || null;
    if (updates.showOnline !== undefined) payload.show_online = updates.showOnline;
    if (updates.onlineSortOrder !== undefined) payload.online_sort_order = updates.onlineSortOrder;

    const { error } = await client.from('categories').update(payload).eq('id', id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  },
}));
