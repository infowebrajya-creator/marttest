import React, { useState, useEffect, useRef, useMemo, Component, Suspense, lazy } from 'react';
import { 
  ShoppingBag, ShoppingCart, Package, Boxes, Users, Receipt, Settings, Store, 
  Headphones, LogOut, FileSpreadsheet, Download, Smartphone, Monitor,
  ShieldCheck, X, Calculator, LayoutGrid, ChevronDown, Maximize2, Minimize2,
  Sparkles, Lock, Wrench, Tag, BarChart3, Bell, Truck
} from 'lucide-react';
import { BillingSection } from './components/billing/BillingSection';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import { PinUnlockModal } from './components/common/PinUnlockModal';
import { usePwaInstall } from './utils/usePwaInstall';
import {
  useAuthStore,
  getDeviceActiveUser,
  setDeviceActiveUser,
  touchDeviceActiveUserHeartbeat,
} from './store/useAuthStore';
import { ROLE_PERMISSION_PRESETS } from './store/useStaffStore';
import { useKeyboardShortcuts } from './utils/keyboard';
import { useProductStore, isDemoStationeryProduct } from './store/useProductStore';
import { useBatchStore } from './store/useBatchStore';
import { useCustomerStore } from './store/useCustomerStore';
import { useSalesStore } from './store/useSalesStore';
import { useBillingStore } from './store/useBillingStore';
import { useSettingsStore } from './store/useSettingsStore';
import { useChatbotStore } from './store/useChatbotStore';
import { useOnlineOrderStore } from './store/useOnlineOrderStore';
import { useStorefrontConfigStore } from './store/useStorefrontConfigStore';
import { playCashChime } from './utils/audio';
import { initializeRealtimeLiveSync, updateRealtimePresence, useRealtimeStore } from './lib/realtimeSync';
import { getSupabaseClient } from './lib/supabase';
import { db } from './lib/db';

import { LoginPage } from './components/auth/LoginPage';

// Code-split heavy views with automatic stale-chunk reload recovery after deployments
function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    const reloadKey = 'webrajya_chunk_reload_ts';
    try {
      const mod = await importer();
      try {
        sessionStorage.removeItem(reloadKey);
      } catch {}
      return mod;
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      const isChunkError =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('Loading chunk');
      if (isChunkError && typeof window !== 'undefined') {
        const lastReload = Number(sessionStorage.getItem(reloadKey) || '0');
        if (Date.now() - lastReload > 10000) {
          sessionStorage.setItem(reloadKey, String(Date.now()));
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      }
      throw err;
    }
  });
}

const ProductsSection = lazyWithRetry(() => import('./components/products/ProductsSection').then(m => ({ default: m.ProductsSection })));
const InventorySection = lazyWithRetry(() => import('./components/inventory/InventorySection').then(m => ({ default: m.InventorySection })));
const CustomersSection = lazyWithRetry(() => import('./components/customers/CustomersSection').then(m => ({ default: m.CustomersSection })));
const SalesSection = lazyWithRetry(() => import('./components/sales/SalesSection').then(m => ({ default: m.SalesSection })));
const OrdersSection = lazyWithRetry(() => import('./components/orders/OrdersSection').then(m => ({ default: m.OrdersSection })));
const OnlineStoreSection = lazyWithRetry(() => import('./components/onlineStore/OnlineStoreSection').then(m => ({ default: m.OnlineStoreSection })));
const PickerPortalSection = lazyWithRetry(() => import('./components/orders/PickerPortalSection').then(m => ({ default: m.PickerPortalSection })));
const DeliveryPartnerPortalSection = lazyWithRetry(() => import('./components/orders/DeliveryPartnerPortalSection').then(m => ({ default: m.DeliveryPartnerPortalSection })));
const PromotionsSection = lazyWithRetry(() => import('./components/promotions/PromotionsSection').then(m => ({ default: m.PromotionsSection })));
const SettingsSection = lazyWithRetry(() => import('./components/settings/SettingsSection').then(m => ({ default: m.SettingsSection })));

class WorkspaceErrorBoundary extends Component<
  { children: React.ReactNode; onReset: () => void },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error?.message || 'Unexpected rendering error' };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[WorkspaceErrorBoundary]', error, info);
  }
  render() {
    if (this.state.hasError) {
      const isChunkError =
        this.state.errorMsg.includes('Failed to fetch dynamically imported module') ||
        this.state.errorMsg.includes('Loading chunk');
      return (
        <div className="max-w-md mx-auto mt-12 p-6 bg-white border border-rose-200 rounded-2xl text-center shadow-sm space-y-3">
          <h3 className="text-base font-semibold text-rose-900">
            {isChunkError ? 'App updated — reload required' : 'Something went wrong in this tab'}
          </h3>
          <p className="text-xs text-slate-600">
            {isChunkError
              ? 'A newer version of WebRajya was deployed. Reload to load the latest files.'
              : this.state.errorMsg}
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] cursor-pointer"
            >
              Reload App
            </button>
            {!isChunkError && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMsg: '' });
                  this.props.onReset();
                }}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                Back to Billing
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
const SupportModal = lazy(() => import('./components/common/SupportModal').then(m => ({ default: m.SupportModal })));
const ShareReportsModal = lazy(() => import('./components/caReports/ShareReportsModal').then(m => ({ default: m.ShareReportsModal })));
const PwaInstallModal = lazy(() => import('./components/common/PwaInstallModal').then(m => ({ default: m.PwaInstallModal })));
const DailyCashRegisterModal = lazy(() => import('./components/cashRegister/DailyCashRegisterModal').then(m => ({ default: m.DailyCashRegisterModal })));
const CashSessionFlowModal = lazy(() => import('./components/cashRegister/CashSessionFlowModal').then(m => ({ default: m.CashSessionFlowModal })));
import { useCashSessionStore } from './store/useCashSessionStore';
const AICopilotModal = lazy(() => import('./components/common/AICopilotModal').then(m => ({ default: m.AICopilotModal })));
const MultiDeviceSyncModal = lazy(() => import('./components/common/MultiDeviceSyncModal').then(m => ({ default: m.MultiDeviceSyncModal })));
const EssentialReportsModal = lazy(() => import('./components/common/EssentialReportsModal').then(m => ({ default: m.EssentialReportsModal })));
const InventoryChangeLogModal = lazy(() => import('./components/inventory/InventoryChangeLogModal').then(m => ({ default: m.InventoryChangeLogModal })));
const NotificationBoxModal = lazy(() => import('./components/common/NotificationBoxModal').then(m => ({ default: m.NotificationBoxModal })));
import { APP_NOTIFICATIONS, LATEST_NOTIFICATION_ID } from './data/notifications';

export type MainSection = 'billing' | 'products' | 'inventory' | 'customers' | 'sales' | 'orders' | 'onlineStore' | 'pickerPortal' | 'deliveryPortal' | 'promotions' | 'settings';

const VALID_SECTIONS: MainSection[] = ['billing', 'products', 'inventory', 'customers', 'sales', 'orders', 'onlineStore', 'pickerPortal', 'deliveryPortal', 'promotions', 'settings'];

function getInitialSection(): MainSection {
  // Always open on the Invoicing counter as the primary main home page
  if (typeof window !== 'undefined') {
    if (window.location.hash && window.location.hash !== '#billing') {
      try {
        window.history.replaceState(null, '', window.location.pathname + '#billing');
      } catch (_) {}
    }
  }
  return 'billing';
}

export function App() {
  const { isAuthenticated, user } = useAuthStore();
  const { openClosingModal, resetLoginGate } = useCashSessionStore();
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const [isInventoryChangeLogOpen, setIsInventoryChangeLogOpen] = useState(false);
  const [isNotificationBoxOpen, setIsNotificationBoxOpen] = useState(false);
  const [lastSeenNotifId, setLastSeenNotifId] = useState<string>(() => {
    try {
      return localStorage.getItem('webrajya_last_seen_notif_id') || '';
    } catch {
      return '';
    }
  });

  const unreadNotifCount = useMemo(() => {
    if (!lastSeenNotifId) return APP_NOTIFICATIONS.length;
    const idx = APP_NOTIFICATIONS.findIndex((n) => n.id === lastSeenNotifId);
    return idx === -1 ? APP_NOTIFICATIONS.length : idx;
  }, [lastSeenNotifId]);

  const markAllNotificationsRead = () => {
    setLastSeenNotifId(LATEST_NOTIFICATION_ID);
    try {
      localStorage.setItem('webrajya_last_seen_notif_id', LATEST_NOTIFICATION_ID);
    } catch {}
  };

  useEffect(() => {
    if (!isAuthenticated || !user) {
      resetLoginGate();
      return;
    }
    if (!getDeviceActiveUser()) {
      const remember = localStorage.getItem('webrajya_remember_device') !== 'false';
      setDeviceActiveUser(user, remember);
    }
    touchDeviceActiveUserHeartbeat();
    const hb = setInterval(() => {
      touchDeviceActiveUserHeartbeat();
    }, 30000);
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'webrajya_device_active_user' && !e.newValue) {
        useAuthStore.getState().logout();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      clearInterval(hb);
      window.removeEventListener('storage', onStorage);
    };
  }, [isAuthenticated, user, resetLoginGate]);
  const loadProducts = useProductStore((state) => state.loadProducts);
  const loadCustomers = useCustomerStore((state) => state.loadCustomers);
  const loadInvoices = useSalesStore((state) => state.loadInvoices);
  const cartItemsCount = useBillingStore((state) => state.items.length);
  const products = useProductStore((state) => state.products);
  const onlineOrders = useOnlineOrderStore((state) => state.orders);
  const loadOnlineOrders = useOnlineOrderStore((state) => state.loadOrders);
  const storefrontConfig = useStorefrontConfigStore((state) => state.config);
  const saveStorefrontConfig = useStorefrontConfigStore((state) => state.saveConfig);
  const pendingOrdersCount = useMemo(
    () => onlineOrders.filter((o) => o.status === 'pending').length,
    [onlineOrders]
  );
  const lowStockCount = useMemo(
    () => products.filter(p => p.isActive !== false && p.stockQty <= p.minStockLevel && p.stockQty >= 0).length,
    [products]
  );

  const [incomingOrderPopupId, setIncomingOrderPopupId] = useState<string | null>(null);
  const [isAcceptingPopupOrder, setIsAcceptingPopupOrder] = useState(false);
  const [openNavGroup, setOpenNavGroup] = useState<'catalog' | 'business' | 'online' | null>(null);
  const navMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openNavGroup) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (navMenuRef.current && !navMenuRef.current.contains(e.target as Node)) {
        setOpenNavGroup(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenNavGroup(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openNavGroup]);

  // Load & subscribe to real-time online COD orders
  useEffect(() => {
    if (!isAuthenticated) return;
    void loadOnlineOrders();
    const client = getSupabaseClient();
    if (!client) return;
    const channel = client
      .channel('pos_online_orders_feed')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'online_orders' }, async (payload: any) => {
        await loadOnlineOrders();
        const allowPopup = useStorefrontConfigStore.getState().config.enableIncomingOrderPopup !== false;
        if (allowPopup) {
          playCashChime();
          if (payload?.new?.id) {
            setIncomingOrderPopupId(String(payload.new.id));
          }
        }
        const num = payload?.new?.order_number || 'New Order';
        const cname = payload?.new?.customer_name || 'Online Customer';
        setToasts((prev) => [
          ...prev,
          { id: String(Date.now() + Math.random()), type: 'info', title: `New COD Order ${num}`, description: `From ${cname}` },
        ]);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'online_orders' }, () => {
        void loadOnlineOrders();
      })
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [isAuthenticated, loadOnlineOrders]);

  // Preload lazy workspace tab chunks during idle time after login for instant tab switching
  useEffect(() => {
    if (!isAuthenticated) return;
    const preloadTabs = () => {
      void import('./components/products/ProductsSection');
      void import('./components/inventory/InventorySection');
      void import('./components/customers/CustomersSection');
      void import('./components/sales/SalesSection');
      void import('./components/settings/SettingsSection');
    };
    const w = window as any;
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preloadTabs, { timeout: 2000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(preloadTabs, 1200);
    return () => clearTimeout(t);
  }, [isAuthenticated]);
  const toggleChatbot = useChatbotStore((state) => state.toggleOpen);
  const { status: realtimeStatus, connectedDevices, latencyMs } = useRealtimeStore();

  // Invoicing is the main default page whenever opening the app
  const [activeSection, setActiveSection] = useState<MainSection>(getInitialSection);
  const activeSectionRef = useRef<MainSection>(activeSection);
  activeSectionRef.current = activeSection;

  const { shopProfile, billingSettings, loadSettings } = useSettingsStore();
  const isPinLockActive = Boolean(billingSettings?.pinLockEnabled && billingSettings?.adminPinHash);
  const PROTECTED_SECTIONS: MainSection[] = ['products', 'inventory', 'settings'];
  const [unlockedSection, setUnlockedSection] = useState<MainSection | null>(null);
  const [pendingProtectedAction, setPendingProtectedAction] = useState<{
    section: MainSection;
    afterUnlock?: () => void;
  } | null>(null);

  const navigateToSection = (target: MainSection, afterUnlock?: () => void) => {
    if (PROTECTED_SECTIONS.includes(target) && isPinLockActive) {
      if (activeSection === target && unlockedSection === target) {
        afterUnlock?.();
        return;
      }
      setPendingProtectedAction({ section: target, afterUnlock });
      return;
    }
    setUnlockedSection(null);
    setActiveSection(target);
    afterUnlock?.();
  };

  const navigateToSectionRef = useRef(navigateToSection);
  navigateToSectionRef.current = navigateToSection;

  useEffect(() => {
    if (window.location.hash !== `#${activeSection}`) {
      window.location.hash = activeSection;
    }
  }, [activeSection]);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '') as MainSection;
      if (hash === activeSectionRef.current) return;
      if (['billing', 'products', 'inventory', 'customers', 'sales', 'settings'].includes(hash)) {
        navigateToSectionRef.current(hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (!PROTECTED_SECTIONS.includes(activeSection) && unlockedSection !== null) {
      setUnlockedSection(null);
    }
  }, [activeSection, unlockedSection]);

  const [isCashRegisterOpen, setIsCashRegisterOpen] = useState(false);
  const [isEssentialReportsOpen, setIsEssentialReportsOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);

  // Fullscreen state with bi-directional event synchronization
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isDocFullscreen = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsFullscreen(isDocFullscreen);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!isFullscreen) {
        const docEl = document.documentElement as any;
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        } else if (docEl.msRequestFullscreen) {
          await docEl.msRequestFullscreen();
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        } else if ((document as any).msExitFullscreen) {
          await (document as any).msExitFullscreen();
        }
      }
    } catch (err) {
      console.warn('Fullscreen toggle failed or blocked by browser permissions:', err);
    }
  };

  const isSyncingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const initializeAppData = async () => {
      // Clear any legacy localStorage / IndexedDB cache in live online mode
      if (typeof window !== 'undefined') {
        try {
          localStorage.clear();
          await db.transaction('rw', [
            db.products, db.invoices, db.drafts, db.stockMovements,
            db.customers, db.suppliers, db.purchaseInvoices, db.keyValueSettings
          ], async () => {
            await db.stockMovements.clear();
            await db.products.clear();
            await db.invoices.clear();
            await db.drafts.clear();
            await db.purchaseInvoices.clear();
            await db.suppliers.clear();
            await db.customers.clear();
            await db.keyValueSettings.delete('activeBillingCart');
          });
          useBillingStore.getState().clearBill();
        } catch (_) {}
      }

      if (cancelled) return;

      // Initial data load from new Supabase Realtime project
      loadProducts(true);
      useBatchStore.getState().loadBatches(true);
      loadCustomers(true);
      loadInvoices(true);
      loadSettings();
      initializeRealtimeLiveSync();
      void updateRealtimePresence();

      // Phase 4: Weekly automatic storage retention (prunes >45d audit_logs, >90d drafts, >180d stock_movements)
      try {
        const lastPrune = Number(localStorage.getItem('webrajya_last_db_prune') || 0);
        const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
        if (Date.now() - lastPrune > SEVEN_DAYS_MS) {
          const sb = getSupabaseClient();
          if (sb) {
            Promise.resolve(sb.rpc('prune_old_records'))
              .then(({ error }) => {
                if (!error) {
                  localStorage.setItem('webrajya_last_db_prune', String(Date.now()));
                }
              })
              .catch(() => {});
          }
        }
      } catch (_) {}
    };

    initializeAppData();

    // Event-driven & adaptive background synchronization with Mutex
    let lastSilentSyncAt = Date.now();
    const MIN_SYNC_COOLDOWN_MS = 120_000; // 2 minutes cooldown between focus/fallback syncs

    const runSilentSync = async (force = false) => {
      if (isSyncingRef.current || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) {
        return;
      }
      // Skip REST polling when Supabase Realtime WebSocket is connected (live updates arrive via push)
      const isRealtimeConnected = useRealtimeStore.getState().status === 'connected';
      if (!force && isRealtimeConnected) {
        return;
      }
      const now = Date.now();
      if (!force && now - lastSilentSyncAt < MIN_SYNC_COOLDOWN_MS) {
        return;
      }

      isSyncingRef.current = true;
      try {
        await Promise.allSettled([
          loadCustomers(true),
          loadInvoices(true),
          loadSettings()
        ]);
        lastSilentSyncAt = Date.now();
      } catch (_) {
        // Silent background suppression
      } finally {
        isSyncingRef.current = false;
      }
    };

    // Fallback 5-minute safety net (only runs when Realtime WebSocket is disconnected)
    const heartbeatInterval = setInterval(() => {
      void runSilentSync(false);
    }, 300_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runSilentSync(false);
      }
    };

    const handleOnlineSync = () => {
      void runSilentSync(true);
    };

    window.addEventListener('online', handleOnlineSync);
    window.addEventListener('focus', handleVisibilityChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(heartbeatInterval);
      window.removeEventListener('online', handleOnlineSync);
      window.removeEventListener('focus', handleVisibilityChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadProducts, loadCustomers, loadInvoices, loadSettings]);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isAddProductOpenFromApp, setIsAddProductOpenFromApp] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isShareReportsOpen, setIsShareReportsOpen] = useState(false);

  const { 
    hasNativePrompt, isInstalled, isStandalone, isIos, promptInstall 
  } = usePwaInstall();
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [installModalTab, setInstallModalTab] = useState<'windows' | 'pwa'>('windows');
  const isInsideElectron = typeof window !== 'undefined' && !!window.electronAPI?.isElectron;

  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(event.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsToolsMenuOpen(false);
      }
    };
    if (isToolsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isToolsMenuOpen]);

  const [showBackupAlert, setShowBackupAlert] = useState<boolean>(false);

  const addToast = (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => {
    if (type !== 'error' && type !== 'warning') return;
    const id = 'toast_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    setToasts((prev) => {
      // Avoid stacking duplicate toast messages
      const isDuplicate = prev.some(t => t.title === title && t.description === description);
      if (isDuplicate) return prev;
      // Keep maximum 3 visible toasts on screen
      const trimmed = prev.length >= 3 ? prev.slice(-2) : prev;
      return [...trimmed, { id, type, title, description }];
    });
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Global Keyboard Navigation Shortcuts
  useKeyboardShortcuts({
    onF2_NewBill: () => {
      setActiveSection('billing');
    },
    onF4_SearchProduct: () => {
      setActiveSection('billing');
    },
    onF8_QuickPay: () => {
      if (activeSection !== 'billing') setActiveSection('billing');
    },
    onF9_SaveAndPrint: () => {
      if (activeSection !== 'billing') setActiveSection('billing');
    },
    onF10_HoldDraft: () => {
      if (activeSection !== 'billing') setActiveSection('billing');
    }
  });

  const isAdmin = user?.role === 'admin' || Boolean(user?.permissions?.settings) || Boolean(user?.permissions?.staffAdmin);
  const effectivePermissions = user?.permissions || ROLE_PERMISSION_PRESETS[user?.role || 'admin'];

  const allNavItems: { id: MainSection; label: string; icon: React.ReactNode; shortcut: string; adminOnly?: boolean }[] = [
    { id: 'billing', label: 'Invoicing', icon: <ShoppingCart className="w-4 h-4 text-current" />, shortcut: 'F2' },
    { id: 'products', label: 'Products', icon: <Package className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'inventory', label: 'Stock', icon: <Boxes className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'customers', label: 'Khata', icon: <Users className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'sales', label: 'Sales', icon: <Receipt className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'orders', label: 'Orders', icon: <ShoppingBag className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'onlineStore', label: 'Online Store', icon: <Store className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'pickerPortal', label: 'Packer Station', icon: <Package className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'deliveryPortal', label: 'Delivery Partner', icon: <Truck className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'promotions', label: 'Offers', icon: <Tag className="w-4 h-4 text-current" />, shortcut: '' },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4 text-current" />, shortcut: '', adminOnly: true },
  ];
  const navItems = allNavItems.filter((item) => {
    if (item.id === 'pickerPortal' || item.id === 'deliveryPortal') {
      return Boolean(effectivePermissions[item.id]);
    }
    return effectivePermissions[item.id] !== false;
  });

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    if (user.role === 'picker' && activeSection !== 'pickerPortal') {
      setActiveSection('pickerPortal');
    } else if (user.role === 'delivery_partner' && activeSection !== 'deliveryPortal') {
      setActiveSection('deliveryPortal');
    }
  }, [isAuthenticated, user, activeSection]);
  const desktopNavItems = navItems.filter((item) => item.id !== 'settings');
  const canAccessSettings = effectivePermissions['settings'] !== false;

  // Render Login Page if user is not authenticated
  if (!isAuthenticated) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F7F4EC] flex items-center justify-center font-bold text-[#0F172A]">Loading WebRajya...</div>}>
        <LoginPage onOpenSupport={() => setIsSupportOpen(true)} />
        {isSupportOpen && <SupportModal isOpen={isSupportOpen} onClose={() => setIsSupportOpen(false)} />}
      </Suspense>
    );
  }

  const addStandaloneToast = (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => {
    const id = 'toast_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    setToasts((prev) => [...prev.slice(-2), { id, type, title, description }]);
  };

  // Dedicated standalone apps for Packer (/packer or picker role) and Delivery Partner (/partner or delivery_partner role)
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isPackerPath = currentPath.startsWith('/packer');
  const isPartnerPath = currentPath.startsWith('/partner');

  if (user?.role === 'picker' || (isPackerPath && user?.role !== 'delivery_partner')) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F4F6FB] flex items-center justify-center font-bold text-[#10213F]">Loading Packer Station...</div>}>
        <PickerPortalSection
          standalone
          onToast={addStandaloneToast}
          realtimeStatus={realtimeStatus}
          onLogout={() => useAuthStore.getState().logout()}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </Suspense>
    );
  }

  if (user?.role === 'delivery_partner' || isPartnerPath) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F4F6FB] flex items-center justify-center font-bold text-[#10213F]">Loading Delivery Partner App...</div>}>
        <DeliveryPartnerPortalSection
          standalone
          onToast={addStandaloneToast}
          realtimeStatus={realtimeStatus}
          onLogout={() => useAuthStore.getState().logout()}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex flex-col antialiased">
      {/* Unified Single-Row Application Header */}
      <header className="no-print bg-[#0F172A] text-white shrink-0 border-b border-white/10 sticky top-0 z-40 px-4 lg:px-6 min-h-[60px] md:h-[64px] flex items-center justify-between gap-2 safe-area-pt">
        {/* LEFT: Brand Identity + Vertical Separator */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-white p-0.5 shrink-0 flex items-center justify-center overflow-hidden border border-white/15">
            <img src="/logo.png" alt="WebRajya Invoice" className="w-full h-full object-contain" />
          </div>
          <div className="flex flex-col leading-none">
            <h1 className="text-sm font-semibold text-white leading-tight">
              WebRajya
            </h1>
            <span className="text-[11px] font-medium text-white/60 leading-tight">
              Invoice POS
            </span>
          </div>
          <div className="hidden md:block h-6 w-px bg-white/15 ml-2 mr-1" />
        </div>

        {/* CENTER: Categorized Desktop Navigation */}
        <nav ref={navMenuRef} className="hidden md:flex items-center gap-1.5 py-1 min-w-0">
          {desktopNavItems
            .filter((item) => item.id === 'billing')
            .map((item) => {
              const isActive = activeSection === item.id;
              const tooltip = item.shortcut ? `${item.label} (${item.shortcut})` : item.label;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setOpenNavGroup(null);
                    navigateToSection(item.id);
                  }}
                  title={tooltip}
                  aria-label={item.label}
                  className={`relative flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-[8px] text-[13px] font-semibold tracking-wide transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-[#2161E8] text-white shadow-xs'
                      : 'text-white/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.id === 'billing' && cartItemsCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#E5484D] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                      {cartItemsCount}
                    </span>
                  )}
                </button>
              );
            })}

          {([
            {
              key: 'catalog' as const,
              label: 'Catalog',
              icon: <Package className="w-4 h-4" />,
              ids: ['products', 'inventory', 'promotions'] as MainSection[],
              badgeCount: lowStockCount,
              badgeColor: 'bg-[#F97316]',
              pulse: false,
            },
            {
              key: 'business' as const,
              label: 'Business',
              icon: <Users className="w-4 h-4" />,
              ids: ['customers', 'sales'] as MainSection[],
              badgeCount: 0,
              badgeColor: '',
              pulse: false,
            },
            {
              key: 'online' as const,
              label: 'Online Store',
              icon: <Store className="w-4 h-4" />,
              ids: ['orders', 'onlineStore', 'pickerPortal', 'deliveryPortal'] as MainSection[],
              badgeCount: pendingOrdersCount,
              badgeColor: 'bg-[#E5484D]',
              pulse: true,
            },
          ]).map((group) => {
            const groupItems = desktopNavItems.filter((item) => group.ids.includes(item.id));
            if (groupItems.length === 0) return null;
            const isGroupActive = groupItems.some((item) => item.id === activeSection);
            const isOpen = openNavGroup === group.key;
            return (
              <div key={group.key} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenNavGroup((prev) => (prev === group.key ? null : group.key))}
                  aria-expanded={isOpen}
                  aria-haspopup="true"
                  className={`flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-[8px] text-[13px] font-semibold tracking-wide transition-colors cursor-pointer ${
                    isGroupActive || isOpen
                      ? 'bg-[#2161E8] text-white shadow-xs'
                      : 'text-white/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {group.icon}
                  <span>{group.label}</span>
                  {group.badgeCount > 0 && (
                    <span
                      className={`min-w-[18px] h-[18px] px-1.5 rounded-full ${group.badgeColor} text-white text-[10px] tabular-nums font-bold flex items-center justify-center ${
                        group.pulse ? 'animate-pulse' : ''
                      }`}
                    >
                      {group.badgeCount}
                    </span>
                  )}
                  <ChevronDown className={`w-3.5 h-3.5 opacity-80 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {isOpen && (
                  <div className="absolute left-0 top-full mt-1.5 w-60 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 text-slate-800">
                    {group.key === 'online' && (() => {
                      const isStoreOpen = storefrontConfig.isStoreOpen !== false;
                      const allOnlineOn =
                        isStoreOpen &&
                        storefrontConfig.showHeroBanner !== false &&
                        storefrontConfig.showPromoCards !== false &&
                        storefrontConfig.showCategoriesGrid !== false &&
                        storefrontConfig.enableOrderAgain !== false &&
                        storefrontConfig.showOutOfStockOnline !== false &&
                        storefrontConfig.codEnabled !== false &&
                        storefrontConfig.geofenceEnabled !== false &&
                        storefrontConfig.enableIncomingOrderPopup !== false &&
                        storefrontConfig.enablePackerPartnerFlow !== false;
                      return (
                        <div className="px-3.5 py-2.5 border-b border-slate-100 space-y-2.5 bg-slate-50/70 rounded-t-xl -mt-1.5 mb-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[12px] font-bold text-slate-900 leading-tight">Store Live</div>
                              <div className="text-[10px] text-slate-500">
                                {isStoreOpen ? 'Storefront is Open' : 'Storefront is Closed'}
                              </div>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={isStoreOpen}
                                onChange={async (e) => {
                                  const nextVal = e.target.checked;
                                  const res = await saveStorefrontConfig({ isStoreOpen: nextVal });
                                  if (res.success) {
                                    addToast('success', `Online Store ${nextVal ? 'ON (Live)' : 'OFF (Closed)'}`);
                                  } else {
                                    addToast('error', 'Update Failed', res.error || 'Could not toggle store');
                                  }
                                }}
                                className="sr-only peer"
                              />
                              <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#0C831F]"></div>
                            </label>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold text-slate-800 leading-tight">All Online Settings</div>
                              <div className="text-[10px] text-slate-500">
                                {allOnlineOn ? 'All 10 features ON' : 'Toggle all 10 ON/OFF'}
                              </div>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={allOnlineOn}
                                onChange={async (e) => {
                                  const nextVal = e.target.checked;
                                  const res = await saveStorefrontConfig({
                                    isStoreOpen: nextVal,
                                    showHeroBanner: nextVal,
                                    showPromoCards: nextVal,
                                    showCategoriesGrid: nextVal,
                                    enableOrderAgain: nextVal,
                                    showOutOfStockOnline: nextVal,
                                    codEnabled: nextVal,
                                    geofenceEnabled: nextVal,
                                    enableIncomingOrderPopup: nextVal,
                                    enablePackerPartnerFlow: nextVal,
                                  });
                                  if (res.success) {
                                    addToast('success', `All Online Settings ${nextVal ? 'ON' : 'OFF'}`);
                                  } else {
                                    addToast('error', 'Update Failed', res.error || 'Could not update settings');
                                  }
                                }}
                                className="sr-only peer"
                              />
                              <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#2161E8]"></div>
                            </label>
                          </div>
                        </div>
                      );
                    })()}
                    {groupItems.map((item) => {
                      const isActive = activeSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setOpenNavGroup(null);
                            navigateToSection(item.id);
                          }}
                          className={`w-full px-3.5 py-2 text-left text-[13px] font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-blue-50 text-[#2161E8]'
                              : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span className={isActive ? 'text-[#2161E8]' : 'text-slate-400'}>{item.icon}</span>
                            <span>{item.label}</span>
                          </span>
                          {item.id === 'inventory' && lowStockCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#F97316] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                              {lowStockCount}
                            </span>
                          )}
                          {item.id === 'orders' && pendingOrdersCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#E5484D] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                              {pendingOrdersCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* RIGHT: Tools Dropdown, Settings, Fullscreen & Logout */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          {/* Mobile-only Live Sync & User Pill */}
          <button
            type="button"
            onClick={() => setIsSyncModalOpen(true)}
            className={`md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold border cursor-pointer ${
              realtimeStatus === 'connected'
                ? 'bg-[#0B1830] text-emerald-300 border-emerald-500/40'
                : 'bg-[#0B1830] text-amber-300 border-amber-400/40'
            }`}
            title="Live Sync Status"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${realtimeStatus === 'connected' ? 'bg-[#159B55]' : 'bg-amber-400'}`} />
            <span>{realtimeStatus === 'connected' ? 'Live' : 'Sync'}</span>
          </button>

          <div
            className="md:hidden flex items-center gap-1 px-2 py-1 rounded-md bg-[#334155] border border-white/15 text-white text-[10px] font-bold max-w-[90px]"
            title={`Logged in as ${user?.name || user?.email || 'Admin'}`}
          >
            <span className="truncate">{user?.name || user?.email || 'Admin'}</span>
          </div>

          {/* Single Unified Menu for App Download, CA Reports, Register & Support */}
          <div className="relative" ref={toolsMenuRef}>
            <button
              type="button"
              onClick={() => setIsToolsMenuOpen((prev) => !prev)}
              className={`text-[13px] font-medium px-2.5 lg:px-3 py-1.5 rounded-[8px] border flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                isToolsMenuOpen
                  ? 'bg-[#2161E8] text-white border-[#2161E8]'
                  : 'bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white border-white/15'
              }`}
              title="Tools (Install App, CA Reports, Cash Register, Support)"
              aria-expanded={isToolsMenuOpen}
              aria-haspopup="true"
            >
              <Wrench className="w-3.5 h-3.5 text-white/85 shrink-0" />
              <span>Tools</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-white/70 shrink-0 transition-transform duration-200 ${
                  isToolsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Dropdown Menu Popup */}
            {isToolsMenuOpen && (
              <div
                className="absolute right-0 top-full mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 text-slate-800 z-50"
                role="menu"
              >
                <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500">
                    Quick tools
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">6 items</span>
                </div>

                <div className="py-1 space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleChatbot(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <img src="/logo.png" alt="WebRajya" className="w-5 h-5 object-contain" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-xs text-slate-900">WebRajya Assistant</div>
                      <p className="text-[11px] text-slate-500 truncate">Software help and store guidance</p>
                    </div>
                  </button>

                  {!isInsideElectron ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setInstallModalTab(typeof navigator !== 'undefined' && /win/i.test(navigator.userAgent) ? 'windows' : 'pwa');
                        setIsInstallModalOpen(true);
                        setIsToolsMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Download className="w-4 h-4" strokeWidth={1.5} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-xs text-slate-900">
                          {isInstalled || isStandalone ? 'App Ready' : 'Install Desktop / Mobile App'}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">Windows .exe and Mobile PWA</p>
                      </div>
                    </button>
                  ) : (
                    <div className="w-full flex items-center gap-3 p-2 rounded-lg text-left bg-slate-50">
                      <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                        <Monitor className="w-4 h-4" strokeWidth={1.5} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-xs text-slate-900">Windows App Active</div>
                        <p className="text-[11px] text-slate-500 truncate">Desktop Edition</p>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsEssentialReportsOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <BarChart3 className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-xs text-slate-900">Essential Reports</div>
                      <p className="text-[11px] text-slate-500 truncate">Sales, gross profit, low stock, khata & GST</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsShareReportsOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-xs text-slate-900">CA Reports</div>
                      <p className="text-[11px] text-slate-500 truncate">Export monthly sales and tax spreadsheets</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsCashRegisterOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <Calculator className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-xs text-slate-900">Cash Register</div>
                      <p className="text-[11px] text-slate-500 truncate">Daily cash drawer and day-end balance</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSupportOpen(true);
                      setIsToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <Headphones className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-xs text-slate-900">Support</div>
                      <p className="text-[11px] text-slate-500 truncate">Call or WhatsApp: 9630013483</p>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Notification Bell (Updates & Fixes) */}
          <button
            type="button"
            onClick={() => setIsNotificationBoxOpen(true)}
            className="relative inline-flex items-center justify-center p-2 rounded-[8px] border bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white border-white/15 transition-colors cursor-pointer"
            title="Software Updates & Fixes"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
                {unreadNotifCount}
              </span>
            )}
          </button>

          {/* Fullscreen Kiosk Mode Toggle (Laptop / Desktop Viewports Only) */}
          {canAccessSettings && (
            <button
              type="button"
              onClick={() => navigateToSection('settings')}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeSection === 'settings'
                  ? 'bg-[#2161E8] text-white border-[#2161E8]'
                  : 'bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white border-white/15'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className={`hidden lg:inline-flex items-center justify-center p-2 rounded-[8px] border transition-colors cursor-pointer ${
              isFullscreen
                ? 'bg-[#2161E8] text-white border-[#2161E8]'
                : 'bg-[#192F56] hover:bg-[#223C6A] text-white/90 hover:text-white border-white/15'
            }`}
            title={isFullscreen ? 'Exit Full Screen (Esc / F11)' : 'Enter Full Screen (F11 Kiosk Mode)'}
            aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 shrink-0" />
            ) : (
              <Maximize2 className="w-4 h-4 shrink-0" />
            )}
          </button>

          <button
            onClick={() => openClosingModal()}
            className="bg-[#192F56] hover:bg-[#223C6A] text-white/95 hover:text-white font-medium text-[13px] px-2.5 lg:px-3 py-1.5 rounded-[8px] border border-white/15 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Close Cash Session & Logout"
          >
            <LogOut className="w-3.5 h-3.5 text-white/85 shrink-0" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* 7-Day Safety Net Automated Backup Reminder */}
      {showBackupAlert && (
        <div className="no-print bg-gradient-to-r from-amber-600 to-amber-700 text-white px-3 sm:px-4 py-2 text-xs flex items-center justify-between shadow-sm shrink-0 border-b border-amber-800">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <ShieldCheck className="w-4 h-4 text-amber-200 shrink-0" />
            <span className="truncate">
              <strong>Database Safety Reminder:</strong> No offline backup taken in the last 7 days. Download your JSON backup to protect sales and stock records.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                navigateToSection('settings', () => setShowBackupAlert(false));
              }}
              className="px-2.5 py-1 bg-white hover:bg-amber-50 text-amber-900 rounded-md font-black text-[11px] shadow-2xs transition-colors cursor-pointer"
            >
              Backup Now
            </button>
            <button
              onClick={() => {
                sessionStorage.setItem('webrajya_backup_banner_dismissed', 'true');
                setShowBackupAlert(false);
              }}
              className="p-1 hover:bg-white/20 rounded transition-colors text-white/90 cursor-pointer"
              title="Dismiss for this session"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Workspace Body: Full-Width Main Content */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Main Workspace Area (#F3F6FC background) */}
        <main className="no-print flex-1 min-w-0 p-2 pb-28 md:px-4 md:py-3 md:pb-2 w-full mx-auto overflow-x-hidden">
          <WorkspaceErrorBoundary onReset={() => setActiveSection('billing')}>
            <Suspense fallback={
              <div className="flex items-center justify-center min-h-[350px] text-xs font-bold text-[#64748B]">
                <div className="w-5 h-5 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mr-2" />
                Loading workspace...
              </div>
            }>
              {/* Keep POS BillingSection mounted to eliminate re-mount lag when switching tabs */}
              <div className={activeSection === 'billing' ? 'block' : 'hidden'}>
                <BillingSection 
                  isActiveTab={activeSection === 'billing'}
                  onToast={addToast} 
                  onOpenSyncModal={() => setIsSyncModalOpen(true)}
                  onOpenAddProductModal={() => {
                    navigateToSection('products', () => setIsAddProductOpenFromApp(true));
                  }} 
                />
              </div>
            {isPinLockActive && PROTECTED_SECTIONS.includes(activeSection) && unlockedSection !== activeSection ? (
              <div className="max-w-md mx-auto mt-12 p-6 bg-white border border-[#D8E1EC] rounded-2xl text-center shadow-sm space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#DBEAFE] text-[#2563EB] flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <h3 className="text-base font-black text-[#172B4D]">PIN Lock Enabled</h3>
                <p className="text-xs text-[#64748B]">
                  Enter your admin PIN to access {activeSection === 'products' ? 'Products' : activeSection === 'inventory' ? 'Stock' : 'Settings'}.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveSection('billing')}
                    className="px-4 py-2 rounded-lg text-xs font-bold text-[#475569] bg-slate-100 hover:bg-slate-200 cursor-pointer"
                  >
                    Back to Billing
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingProtectedAction({ section: activeSection })}
                    className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] cursor-pointer"
                  >
                    Unlock with PIN
                  </button>
                </div>
              </div>
            ) : (
              <>
                {activeSection === 'products' && (
                  <ProductsSection 
                    onToast={addToast} 
                    isAddModalOpenFromExternal={isAddProductOpenFromApp}
                    onCloseExternalModal={() => setIsAddProductOpenFromApp(false)}
                  />
                )}
                {activeSection === 'inventory' && <InventorySection onToast={addToast} />}
                {activeSection === 'customers' && <CustomersSection onToast={addToast} />}
                {activeSection === 'sales' && <SalesSection onToast={addToast} onNavigateToBilling={() => navigateToSection('billing')} />}
                {activeSection === 'orders' && (
                  <OrdersSection
                    onToast={addToast}
                    onOrderAccepted={(order) => {
                      useBillingStore.getState().openOnlineOrderCart(order);
                      navigateToSection('billing');
                    }}
                  />
                )}
                {activeSection === 'onlineStore' && (
                  <OnlineStoreSection onToast={addToast} onCancel={() => navigateToSection('billing')} />
                )}
                {activeSection === 'pickerPortal' && <PickerPortalSection onToast={addToast} />}
                {activeSection === 'deliveryPortal' && <DeliveryPartnerPortalSection onToast={addToast} />}
                {activeSection === 'promotions' && <PromotionsSection onToast={addToast} />}
                {activeSection === 'settings' && (isAdmin ? (
                  <SettingsSection onToast={addToast} />
                ) : (
                  <div className="p-8 text-center text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
                    Access Denied: Administrator role required to view Settings.
                  </div>
                ))}
              </>
            )}
            </Suspense>
          </WorkspaceErrorBoundary>
        </main>
      </div>

      {/* Mobile Fixed 5-Tab Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#10213F] text-white border-t border-[#E5AD45] flex items-center justify-around py-1.5 px-2 shadow-2xl safe-area-pb">
        {navItems
          .filter((item) => ['billing', 'inventory', 'customers', 'sales'].includes(item.id))
          .map((item) => {
            const isActive = activeSection === item.id;
            const shortLabel = item.id === 'billing' ? 'Billing' : item.label;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setIsMobileMoreOpen(false);
                  navigateToSection(item.id);
                }}
                className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-bold transition-all cursor-pointer flex-1 active:scale-95 ${
                  isActive
                    ? 'bg-[#2161E8] text-white shadow-xs font-black'
                    : 'text-blue-200/80 hover:text-white'
                }`}
              >
                <div className="relative w-5 h-5 flex items-center justify-center">
                  {item.icon}
                  {item.id === 'billing' && cartItemsCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[9px] font-mono font-black flex items-center justify-center border border-[#10213F]">
                      {cartItemsCount}
                    </span>
                  )}
                  {item.id === 'inventory' && lowStockCount > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[8px] font-mono font-black flex items-center justify-center border border-[#10213F]">
                      {lowStockCount > 99 ? '99+' : lowStockCount}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 leading-none truncate max-w-full">{shortLabel}</span>
              </button>
            );
          })}

        <button
          type="button"
          onClick={() => setIsMobileMoreOpen((prev) => !prev)}
          className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-bold transition-all cursor-pointer flex-1 active:scale-95 ${
            isMobileMoreOpen || ['products', 'promotions', 'settings'].includes(activeSection)
              ? 'bg-[#2161E8] text-white shadow-xs font-black'
              : 'text-blue-200/80 hover:text-white'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span className="mt-0.5 leading-none">More</span>
        </button>
      </nav>

      {/* Mobile "More" Menu Bottom Sheet (Products, Offers, Settings, Sync, User) */}
      {isMobileMoreOpen && (
        <div
          onClick={() => setIsMobileMoreOpen(false)}
          className="md:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-end animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white rounded-t-2xl p-4 pb-8 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-black text-[#10213F]">All Menu & Tools</h3>
                <p className="text-[11px] text-slate-500">
                  Logged in as <strong className="text-[#10213F]">{user?.name || user?.email || 'Admin'}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMoreOpen(false)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); navigateToSection('products'); }}
                className="p-3 rounded-xl bg-blue-50 border border-blue-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Package className="w-5 h-5 text-[#2161E8]" />
                <span>Products</span>
              </button>
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); navigateToSection('promotions'); }}
                className="p-3 rounded-xl bg-amber-50 border border-amber-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Tag className="w-5 h-5 text-amber-600" />
                <span>Offers</span>
              </button>
              {canAccessSettings && (
                <button
                  type="button"
                  onClick={() => { setIsMobileMoreOpen(false); navigateToSection('settings'); }}
                  className="p-3 rounded-xl bg-slate-100 border border-slate-200 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
                >
                  <Settings className="w-5 h-5 text-slate-700" />
                  <span>Settings</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); setIsSyncModalOpen(true); }}
                className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Sparkles className="w-5 h-5 text-emerald-600" />
                <span>Live Sync</span>
              </button>
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); setIsCashRegisterOpen(true); }}
                className="p-3 rounded-xl bg-indigo-50 border border-indigo-100 flex flex-col items-center gap-1.5 text-xs font-bold text-[#10213F]"
              >
                <Calculator className="w-5 h-5 text-indigo-600" />
                <span>Register</span>
              </button>
              <button
                type="button"
                onClick={() => { setIsMobileMoreOpen(false); openClosingModal(); }}
                className="p-3 rounded-xl bg-rose-50 border border-rose-100 flex flex-col items-center gap-1.5 text-xs font-bold text-rose-700"
              >
                <LogOut className="w-5 h-5 text-rose-600" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals rendered on-demand inside Suspense */}
      <Suspense fallback={null}>
        {/* Support Contact Modal */}
        {isSupportOpen && <SupportModal isOpen={isSupportOpen} onClose={() => setIsSupportOpen(false)} />}

        {/* Share Reports with CA Modal */}
        {isShareReportsOpen && (
          <ShareReportsModal
            isOpen={isShareReportsOpen}
            onClose={() => setIsShareReportsOpen(false)}
            onToast={addToast}
          />
        )}

        {/* PWA / Windows Install Modal (Laptop, Tablet & Mobile) */}
        {isInstallModalOpen && (
          <PwaInstallModal
            isOpen={isInstallModalOpen}
            onClose={() => setIsInstallModalOpen(false)}
            onInstall={promptInstall}
            hasNativePrompt={hasNativePrompt}
            isInstalled={isInstalled}
            isIos={isIos}
            initialTab={installModalTab}
          />
        )}

        {/* Mandatory Login / Logout Cash Session Flow */}
        <CashSessionFlowModal />

        {/* Daily Cash Register & Day-End Cash Closure Modal */}
        {isCashRegisterOpen && (
          <DailyCashRegisterModal
            isOpen={isCashRegisterOpen}
            onClose={() => setIsCashRegisterOpen(false)}
            shopProfile={shopProfile}
            onToast={addToast}
          />
        )}

        {isEssentialReportsOpen && (
          <EssentialReportsModal
            isOpen={isEssentialReportsOpen}
            onClose={() => setIsEssentialReportsOpen(false)}
            onNavigate={(sec) => navigateToSection(sec)}
            onOpenCaReports={() => setIsShareReportsOpen(true)}
            onOpenCashRegister={() => setIsCashRegisterOpen(true)}
            onOpenInventoryChangeLog={() => setIsInventoryChangeLogOpen(true)}
            onToast={addToast}
          />
        )}

        {isInventoryChangeLogOpen && (
          <InventoryChangeLogModal
            isOpen={isInventoryChangeLogOpen}
            onClose={() => setIsInventoryChangeLogOpen(false)}
            onToast={addToast}
          />
        )}

        {isNotificationBoxOpen && (
          <NotificationBoxModal
            isOpen={isNotificationBoxOpen}
            onClose={() => {
              markAllNotificationsRead();
              setIsNotificationBoxOpen(false);
            }}
            lastSeenId={lastSeenNotifId}
            onMarkAllRead={markAllNotificationsRead}
          />
        )}

        {/* Multi-Device Live Sync Status & Diagnostic Modal */}
        {isSyncModalOpen && (
          <MultiDeviceSyncModal
            isOpen={isSyncModalOpen}
            onClose={() => setIsSyncModalOpen(false)}
            onNavigateToSettings={() => {
              setIsSyncModalOpen(false);
              navigateToSection('settings');
            }}
          />
        )}

        {/* 100% Free WebRajya Invoice Chatbot */}
        <AICopilotModal
          onNavigateSection={(sec) => {
            navigateToSection(sec);
          }}
          onOpenModal={(modalType) => {
            navigateToSection('inventory', () => {
              setTimeout(() => {
                window.dispatchEvent(new CustomEvent('open-inventory-modal', { detail: modalType }));
              }, 80);
            });
          }}
        />
      </Suspense>

      {/* Global New Online COD Order Pop-Up Modal */}
      {(() => {
        const popupOrder = incomingOrderPopupId
          ? onlineOrders.find((o) => o.id === incomingOrderPopupId && o.status === 'pending')
          : null;
        if (!popupOrder) return null;
        const addr = popupOrder.deliveryAddress;
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl overflow-hidden border-2 border-[#0C831F]">
              <div className="bg-[#0C831F] text-white p-5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-100">
                    New Online COD Order
                  </div>
                  <h3 className="text-xl font-black mt-0.5">{popupOrder.orderNumber}</h3>
                </div>
                <div className="text-right">
                  <div className="text-xl font-black">₹{popupOrder.netPayable.toFixed(0)}</div>
                  <div className="text-[10px] font-bold uppercase text-emerald-100">Cash on Delivery</div>
                </div>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-black text-sm text-[#10213F]">{popupOrder.customerName}</div>
                  <div className="text-slate-600 font-semibold">{popupOrder.customerMobile}</div>
                  <div className="text-slate-500">
                    {addr.addressLine1}, {addr.city} - {addr.pincode}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-40 overflow-y-auto">
                  {popupOrder.items.map((item) => (
                    <div key={item.id} className="px-3 py-2 flex items-center justify-between">
                      <span className="font-bold text-slate-800">
                        {item.productName} × {item.qty} {item.unit}
                      </span>
                      <span className="font-bold text-slate-700">₹{item.lineTotal.toFixed(0)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIncomingOrderPopupId(null);
                      navigateToSection('orders');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                  >
                    Open Orders
                  </button>
                  <button
                    type="button"
                    disabled={isAcceptingPopupOrder}
                    onClick={async () => {
                      setIsAcceptingPopupOrder(true);
                      const res = await useOnlineOrderStore.getState().transitionOrderStatus({
                        orderId: popupOrder.id,
                        nextStatus: 'accepted',
                        staffId: user?.id,
                        staffName: user?.name || user?.email || 'POS Staff',
                      });
                      setIsAcceptingPopupOrder(false);
                      if (!res.success) {
                        addToast('error', 'Could not accept order', res.error);
                        return;
                      }
                      setIncomingOrderPopupId(null);
                      useBillingStore.getState().openOnlineOrderCart(res.order || popupOrder);
                      navigateToSection('billing');
                      addToast('success', `${popupOrder.orderNumber} Accepted`, 'Scan products to verify & pack.');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    {isAcceptingPopupOrder ? 'Accepting...' : '✓ Accept & Pack'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* PIN Lock Gate Modal for Products, Stock & Settings */}
      <PinUnlockModal
        isOpen={pendingProtectedAction !== null}
        title={`Unlock ${
          pendingProtectedAction?.section === 'products'
            ? 'Products'
            : pendingProtectedAction?.section === 'inventory'
            ? 'Stock'
            : 'Settings'
        }`}
        subtitle="Enter your admin PIN to open this section"
        expectedPinHash={billingSettings?.adminPinHash || ''}
        onClose={() => {
          const wasBlockedCurrent =
            pendingProtectedAction &&
            activeSection === pendingProtectedAction.section &&
            unlockedSection !== activeSection;
          setPendingProtectedAction(null);
          if (wasBlockedCurrent) {
            setActiveSection('billing');
          }
        }}
        onSuccess={() => {
          if (!pendingProtectedAction) return;
          const { section, afterUnlock } = pendingProtectedAction;
          setPendingProtectedAction(null);
          setUnlockedSection(section);
          setActiveSection(section);
          afterUnlock?.();
        }}
      />

      {/* Toast Notification Container */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
