import { create } from 'zustand';
import { ShopProfile, PrintSettings, BillingSettings, SupabaseConfig } from '../types';
import { db, DEFAULT_SHOP_PROFILE, DEFAULT_PRINT_SETTINGS, DEFAULT_BILLING_SETTINGS, DEFAULT_SUPABASE_CONFIG } from '../lib/db';
import { resetSupabaseClient, testSupabaseConnection, getSupabaseClient } from '../lib/supabase';
import { useBillingStore } from './useBillingStore';
import { usePurchaseStore } from './usePurchaseStore';
import { setSoundEnabled } from '../utils/audio';
import {
  fetchAllCloudRows,
  upsertInChunks,
  mapProductToCloud,
  mapCustomerToCloud,
  mapSupplierToCloud,
  mapBatchToCloud,
  mapMovementToCloud,
  mapInvoiceToCloud,
} from '../lib/supabaseSyncHelper';

function applyRuntimeSettingsFromBilling(b: BillingSettings) {
  useBillingStore.setState((prev) => ({
    restrictZeroStockBilling: b.restrictZeroStockBilling === true,
    defaultInvoiceType: b.defaultInvoiceType || 'simple',
    invoiceType: prev.items.length === 0 ? (b.defaultInvoiceType || 'simple') : prev.invoiceType,
  }));

  const purchaseState = usePurchaseStore.getState();
  if (b.geminiApiKey !== undefined && b.geminiApiKey.trim()) {
    purchaseState.setGeminiApiKey(b.geminiApiKey);
  }
  if (b.openaiApiKey !== undefined && b.openaiApiKey.trim()) {
    purchaseState.setOpenaiApiKey(b.openaiApiKey);
  }
  if (b.aiProvider === 'gemini' || b.aiProvider === 'openai') {
    purchaseState.setAiProvider(b.aiProvider);
  }
  if (b.chatGptUrl && typeof window !== 'undefined') {
    try {
      localStorage.setItem('webrajya_chatgpt_project_url', b.chatGptUrl);
    } catch {}
  }
  if (typeof b.soundEnabled === 'boolean') {
    setSoundEnabled(b.soundEnabled);
  }
}

interface SettingsState {
  shopProfile: ShopProfile;
  printSettings: PrintSettings;
  billingSettings: BillingSettings;
  supabaseConfig: SupabaseConfig;
  isLoading: boolean;
  isTestingConnection: boolean;
  connectionStatus: { success: boolean; message: string } | null;

  loadSettings: () => Promise<void>;
  saveShopProfile: (profile: ShopProfile) => Promise<void>;
  savePrintSettings: (settings: PrintSettings) => Promise<void>;
  saveBillingSettings: (settings: BillingSettings) => Promise<void>;
  saveSupabaseConfig: (config: SupabaseConfig) => Promise<void>;
  testConnection: (url: string, key: string) => Promise<{ success: boolean; message: string }>;
  resetToDefaults: () => Promise<void>;
  exportBackupJSON: () => Promise<string>;
  importBackupJSON: (jsonString: string) => Promise<{ success: boolean; message: string }>;
  clearAllDemoData: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  shopProfile: DEFAULT_SHOP_PROFILE,
  printSettings: DEFAULT_PRINT_SETTINGS,
  billingSettings: DEFAULT_BILLING_SETTINGS,
  supabaseConfig: DEFAULT_SUPABASE_CONFIG,
  isLoading: false,
  isTestingConnection: false,
  connectionStatus: null,

  loadSettings: async () => {
    try {
      // Load from Dexie IndexedDB (test fallback)
      const shopRec = await db.keyValueSettings.get('shopProfile');
      const printRec = await db.keyValueSettings.get('printSettings');
      const billingRec = await db.keyValueSettings.get('billingSettings');
      const supaRec = await db.keyValueSettings.get('supabaseConfig');

      let currentShop = shopRec ? shopRec.value : DEFAULT_SHOP_PROFILE;
      if (!shopRec) {
        currentShop = DEFAULT_SHOP_PROFILE;
        await db.keyValueSettings.put({ key: 'shopProfile', value: DEFAULT_SHOP_PROFILE });
      }

      const currentPrint = printRec ? { ...DEFAULT_PRINT_SETTINGS, ...printRec.value } : DEFAULT_PRINT_SETTINGS;
      const currentBilling = {
        ...DEFAULT_BILLING_SETTINGS,
        ...(billingRec ? billingRec.value : {})
      };

      set({
        shopProfile: currentShop,
        printSettings: currentPrint,
        billingSettings: currentBilling,
        supabaseConfig: supaRec ? supaRec.value : DEFAULT_SUPABASE_CONFIG,
        isLoading: false
      });
      applyRuntimeSettingsFromBilling(currentBilling);

      // 3. Non-blocking Cloud Sync: Fetch Shop Profile from Supabase
      const client = getSupabaseClient();
      if (client) {
        try {
          const { data: remoteData } = await client
            .from('store_settings')
            .select('*')
            .limit(1)
            .maybeSingle();

          if (remoteData && remoteData.store_name) {
            const remoteShop: ShopProfile = {
              shopName: remoteData.store_name,
              tagline: remoteData.tagline || '',
              address: remoteData.address || '',
              phone: remoteData.phone || '',
              email: remoteData.email || '',
              gstin: remoteData.gstin || '',
              state: remoteData.state_name !== undefined && remoteData.state_name !== null ? remoteData.state_name : (currentShop.state ?? ''),
              pincode: remoteData.pincode || '',
              bankName: remoteData.bank_name || '',
              accountNo: remoteData.account_no || '',
              ifscCode: remoteData.ifsc_code || '',
              upiId: remoteData.upi_id || '',
              invoicePrefix: remoteData.invoice_prefix || 'INV-',
              termsAndConditions: remoteData.terms_and_conditions || currentShop.termsAndConditions
            };
            await db.keyValueSettings.put({ key: 'shopProfile', value: remoteShop });
            set({ shopProfile: remoteShop });
          }

          if (remoteData?.print_settings && Object.keys(remoteData.print_settings).length > 0) {
            const remotePrint: PrintSettings = { ...DEFAULT_PRINT_SETTINGS, ...remoteData.print_settings };
            await db.keyValueSettings.put({ key: 'printSettings', value: remotePrint });
            set({ printSettings: remotePrint });
          }

          if (remoteData?.billing_settings && Object.keys(remoteData.billing_settings).length > 0) {
            const remoteBilling: BillingSettings = { ...DEFAULT_BILLING_SETTINGS, ...remoteData.billing_settings };
            const { geminiApiKey: _g, openaiApiKey: _o, ...localOnlyBilling } = remoteBilling;
            await db.keyValueSettings.put({ key: 'billingSettings', value: localOnlyBilling });
            set({ billingSettings: remoteBilling });
            applyRuntimeSettingsFromBilling(remoteBilling);
          }
        } catch (_) {}
      }
    } catch (err) {
      set({ isLoading: false });
    }
  },

  saveShopProfile: async (shopProfile) => {
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('webrajya_settings_updated', { detail: shopProfile }));
      } catch (_) {}
    }
    await db.keyValueSettings.put({ key: 'shopProfile', value: shopProfile });
    set({ shopProfile });

    // Cloud sync to Supabase store_settings table
    const client = getSupabaseClient();
    if (client) {
      try {
        const payload = {
          store_name: shopProfile.shopName,
          tagline: shopProfile.tagline || '',
          address: shopProfile.address || '',
          phone: shopProfile.phone || '',
          email: shopProfile.email || '',
          gstin: shopProfile.gstin || '',
          state_name: shopProfile.state || '',
          state_code: shopProfile.state ? (shopProfile.state.match(/\((\d+)\)/)?.[1] || '23') : '23',
          pincode: shopProfile.pincode || '',
          bank_name: shopProfile.bankName || '',
          account_no: shopProfile.accountNo || '',
          ifsc_code: shopProfile.ifscCode || '',
          upi_id: shopProfile.upiId || '',
          invoice_prefix: shopProfile.invoicePrefix || 'INV-',
          terms_and_conditions: shopProfile.termsAndConditions || '',
          updated_at: new Date().toISOString()
        };
        const { data: existing } = await client.from('store_settings').select('id').limit(1).maybeSingle();
        if (existing?.id) {
          await client.from('store_settings').update(payload).eq('id', existing.id);
        } else {
          await client.from('store_settings').insert(payload);
        }
      } catch (e) {
        console.warn('[useSettingsStore] Cloud store_settings sync note:', e);
      }
    }
  },

  savePrintSettings: async (printSettings) => {
    await db.keyValueSettings.put({ key: 'printSettings', value: printSettings });
    set({ printSettings });

    const client = getSupabaseClient();
    if (client) {
      try {
        const payload = { print_settings: printSettings, updated_at: new Date().toISOString() };
        const { data: existing } = await client.from('store_settings').select('id').limit(1).maybeSingle();
        if (existing?.id) {
          await client.from('store_settings').update(payload).eq('id', existing.id);
        } else {
          await client.from('store_settings').insert(payload);
        }
      } catch (e) {
        console.warn('[useSettingsStore] Cloud print_settings sync note:', e);
      }
    }
  },

  saveBillingSettings: async (billingSettings) => {
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('webrajya_billing_settings_updated', { detail: billingSettings }));
      } catch (_) {}
    }
    // Strip API keys before writing local browser IndexedDB; keys live in Supabase only
    const { geminiApiKey: _g, openaiApiKey: _o, ...localOnlyBilling } = billingSettings;
    await db.keyValueSettings.put({ key: 'billingSettings', value: localOnlyBilling });
    set({ billingSettings });
    useBillingStore.setState((prev) => ({
      restrictZeroStockBilling: billingSettings.restrictZeroStockBilling === true,
      defaultInvoiceType: billingSettings.defaultInvoiceType || 'simple',
      invoiceType: prev.items.length === 0 ? (billingSettings.defaultInvoiceType || 'simple') : prev.invoiceType
    }));

    const client = getSupabaseClient();
    const hasAiKeys = Boolean(billingSettings.geminiApiKey?.trim() || billingSettings.openaiApiKey?.trim());
    if (!client) {
      if (hasAiKeys) {
        throw new Error('Supabase is not connected. Cannot save AI API keys directly to Supabase.');
      }
      return;
    }

    const payload = { billing_settings: billingSettings, updated_at: new Date().toISOString() };
    const { data: existing, error: selErr } = await client.from('store_settings').select('id').limit(1).maybeSingle();
    if (selErr) throw selErr;
    if (existing?.id) {
      const { error: updErr } = await client.from('store_settings').update(payload).eq('id', existing.id);
      if (updErr) throw updErr;
    } else {
      const { error: insErr } = await client.from('store_settings').insert(payload);
      if (insErr) throw insErr;
    }
  },

  saveSupabaseConfig: async (supabaseConfig) => {
    await db.keyValueSettings.put({ key: 'supabaseConfig', value: supabaseConfig });
    resetSupabaseClient();
    set({ supabaseConfig });
  },

  testConnection: async (url, key) => {
    set({ isTestingConnection: true, connectionStatus: null });
    const result = await testSupabaseConnection(url, key);
    set({ isTestingConnection: false, connectionStatus: result });
    return result;
  },

  resetToDefaults: async () => {
    await db.keyValueSettings.put({ key: 'shopProfile', value: DEFAULT_SHOP_PROFILE });
    await db.keyValueSettings.put({ key: 'printSettings', value: DEFAULT_PRINT_SETTINGS });
    await db.keyValueSettings.put({ key: 'billingSettings', value: DEFAULT_BILLING_SETTINGS });
    await db.keyValueSettings.put({ key: 'supabaseConfig', value: DEFAULT_SUPABASE_CONFIG });
    resetSupabaseClient();
    set({
      shopProfile: DEFAULT_SHOP_PROFILE,
      printSettings: DEFAULT_PRINT_SETTINGS,
      billingSettings: DEFAULT_BILLING_SETTINGS,
      supabaseConfig: DEFAULT_SUPABASE_CONFIG
    });
  },

  exportBackupJSON: async () => {
    const [
      localProducts,
      localInvoices,
      localMovements,
      localCustomers,
      localSuppliers,
      localPurchases,
      localBatches,
      settings,
    ] = await Promise.all([
      db.products.toArray(),
      db.invoices.toArray(),
      db.stockMovements.toArray(),
      db.customers.toArray(),
      db.suppliers.toArray(),
      db.purchaseInvoices.toArray(),
      db.productBatches.toArray().catch(() => []),
      db.keyValueSettings.toArray(),
    ]);

    let products = localProducts;
    let customers = localCustomers;
    let suppliers = localSuppliers;
    let invoices = localInvoices;
    let stockMovements = localMovements;
    let productBatches = localBatches;

    const client = getSupabaseClient();
    if (client) {
      try {
        const [cloudProds, cloudCusts, cloudSups, cloudInvs, cloudMovs, cloudBatches] = await Promise.all([
          fetchAllCloudRows(client, 'products'),
          fetchAllCloudRows(client, 'customers'),
          fetchAllCloudRows(client, 'suppliers'),
          fetchAllCloudRows(client, 'invoices'),
          fetchAllCloudRows(client, 'stock_movements'),
          fetchAllCloudRows(client, 'product_batches'),
        ]);
        if (cloudProds.length > localProducts.length) {
          products = cloudProds.map((r: any) => ({
            id: r.id,
            sku: r.sku || '',
            barcode: r.barcode || '',
            name: r.name || '',
            category: r.category || 'UNCATEGORIZED',
            packInfo: r.pack_info || '1*1',
            unit: r.unit || 'Pcs',
            hsnCode: r.hsn_code || '4820',
            gstRate: Number(r.gst_rate ?? 12) as any,
            taxType: r.tax_type || 'inclusive',
            mrp: Number(r.mrp || 0),
            purchaseRate: Number(r.purchase_rate || 0),
            saleRate: Number(r.sale_rate || 0),
            stockQty: Number(r.stock_qty || 0),
            minStockLevel: Number(r.min_stock_level ?? 5),
            isActive: r.is_active !== false,
            showOnline: Boolean(r.show_online),
            imageUrl: r.image_url || undefined,
            createdAt: r.created_at || new Date().toISOString(),
            updatedAt: r.updated_at || new Date().toISOString(),
            synced: true,
          }));
        }
        if (cloudCusts.length > localCustomers.length) {
          customers = cloudCusts.map((r: any) => ({
            id: r.id,
            name: r.name || '',
            mobile: r.mobile || '',
            email: r.email || '',
            gstin: r.gstin || '',
            address: r.address || '',
            city: r.city || '',
            creditBalance: Number(r.credit_balance || 0),
            walletBalance: Number(r.wallet_balance || 0),
            isActive: r.is_active !== false,
            createdAt: r.created_at || new Date().toISOString(),
            updatedAt: r.updated_at || new Date().toISOString(),
            synced: true,
          }));
        }
        if (cloudSups.length > localSuppliers.length) {
          suppliers = cloudSups.map((r: any) => ({
            id: r.id,
            name: r.name || '',
            mobile: r.mobile || '',
            gstin: r.gstin || '',
            address: r.address || '',
            balancePayable: 0,
            createdAt: r.created_at || new Date().toISOString(),
            updatedAt: r.updated_at || new Date().toISOString(),
            synced: true,
          }));
        }
        if (cloudInvs.length > localInvoices.length) {
          invoices = cloudInvs as any;
        }
        if (cloudMovs.length > localMovements.length) {
          stockMovements = cloudMovs as any;
        }
        if (cloudBatches.length > localBatches.length) {
          productBatches = cloudBatches as any;
        }
      } catch {
        // Fallback to local Dexie arrays
      }
    }

    const data = {
      version: '2.1',
      exportedAt: new Date().toISOString(),
      products,
      invoices,
      stockMovements,
      customers,
      suppliers,
      purchaseInvoices: localPurchases,
      productBatches,
      settings,
    };

    return JSON.stringify(data, null, 2);
  },

  importBackupJSON: async (jsonString) => {
    try {
      const parsed = JSON.parse(jsonString);
      const data = Array.isArray(parsed) ? { products: parsed } : parsed;
      const hasAnyTable =
        Array.isArray(data.products) ||
        Array.isArray(data.customers) ||
        Array.isArray(data.suppliers) ||
        Array.isArray(data.invoices) ||
        Array.isArray(data.stockMovements) ||
        Array.isArray(data.productBatches);

      if (!hasAnyTable) {
        return { success: false, message: 'Invalid backup file format: no recognizable tables found.' };
      }

      const now = new Date().toISOString();
      const products = Array.isArray(data.products) ? data.products : [];
      const customers = Array.isArray(data.customers) ? data.customers : [];
      const suppliers = Array.isArray(data.suppliers) ? data.suppliers : [];
      const invoices = Array.isArray(data.invoices) ? data.invoices : [];
      const stockMovements = Array.isArray(data.stockMovements) ? data.stockMovements : [];
      const purchaseInvoices = Array.isArray(data.purchaseInvoices) ? data.purchaseInvoices : [];
      const productBatches = Array.isArray(data.productBatches) ? data.productBatches : [];
      const settings = Array.isArray(data.settings) ? data.settings : [];

      await db.transaction(
        'rw',
        [
          db.products,
          db.invoices,
          db.stockMovements,
          db.customers,
          db.suppliers,
          db.purchaseInvoices,
          db.productBatches,
          db.keyValueSettings,
        ],
        async () => {
          if (products.length) await db.products.bulkPut(products);
          if (invoices.length) await db.invoices.bulkPut(invoices);
          if (stockMovements.length) await db.stockMovements.bulkPut(stockMovements);
          if (customers.length) await db.customers.bulkPut(customers);
          if (suppliers.length) await db.suppliers.bulkPut(suppliers);
          if (purchaseInvoices.length) await db.purchaseInvoices.bulkPut(purchaseInvoices);
          if (productBatches.length) await db.productBatches.bulkPut(productBatches);
          if (settings.length) await db.keyValueSettings.bulkPut(settings);
        }
      );

      // Push imported records directly to Supabase Cloud in 200-row chunks
      const client = getSupabaseClient();
      const cloudErrors: string[] = [];
      let cloudSyncedCount = 0;

      if (client) {
        const tasks: Promise<{ count: number; error?: string }>[] = [];
        if (products.length) {
          tasks.push(upsertInChunks(client, 'products', products.map((p: any) => mapProductToCloud(p, now))));
        }
        if (customers.length) {
          tasks.push(upsertInChunks(client, 'customers', customers.map((c: any) => mapCustomerToCloud(c, now))));
        }
        if (suppliers.length) {
          tasks.push(upsertInChunks(client, 'suppliers', suppliers.map((s: any) => mapSupplierToCloud(s, now))));
        }
        if (productBatches.length) {
          tasks.push(upsertInChunks(client, 'product_batches', productBatches.map((b: any) => mapBatchToCloud(b, now))));
        }
        if (invoices.length) {
          tasks.push(upsertInChunks(client, 'invoices', invoices.map((inv: any) => mapInvoiceToCloud(inv, now))));
        }
        if (stockMovements.length) {
          tasks.push(upsertInChunks(client, 'stock_movements', stockMovements.map((m: any) => mapMovementToCloud(m, now))));
        }

        const results = await Promise.all(tasks);
        for (const r of results) {
          cloudSyncedCount += r.count;
          if (r.error) cloudErrors.push(r.error);
        }
      }

      await get().loadSettings();

      // Refresh live Zustand stores so UI reflects restored & cloud-synced records
      try {
        const [{ useProductStore }, { useCustomerStore }, { useSalesStore }] = await Promise.all([
          import('./useProductStore'),
          import('./useCustomerStore'),
          import('./useSalesStore'),
        ]);
        await Promise.all([
          useProductStore.getState().loadProducts(true),
          useCustomerStore.getState().loadCustomers(),
          useSalesStore.getState().loadInvoices(),
        ]);
      } catch {
        // Store refresh fallback
      }

      if (!client) {
        return {
          success: true,
          message: `Imported locally (${products.length} products, ${customers.length} customers, ${invoices.length} bills). Connect Supabase to sync to cloud.`,
        };
      }

      if (cloudErrors.length > 0) {
        return {
          success: false,
          message: `Saved locally, but Supabase sync had errors (${cloudSyncedCount} rows synced): ${cloudErrors.join(' | ')}`,
        };
      }

      return {
        success: true,
        message: `Imported & synced ${cloudSyncedCount} records to Supabase (${products.length} products, ${customers.length} customers, ${invoices.length} bills).`,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to import backup.' };
    }
  },

  clearAllDemoData: async () => {
    await db.transaction('rw', [
      db.products, db.invoices, db.drafts, db.stockMovements,
      db.customers, db.suppliers, db.purchaseInvoices, db.auditLogs,
      db.keyValueSettings
    ], async () => {
      await db.products.clear();
      await db.invoices.clear();
      await db.drafts.clear();
      await db.stockMovements.clear();
      await db.customers.clear();
      await db.suppliers.clear();
      await db.purchaseInvoices.clear();
      await db.auditLogs.clear();
      await db.keyValueSettings.delete('activeBillingCart');
    });

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('webrajya_backup_banner_dismissed', 'true');
      } catch (_) {}
    }
    useBillingStore.getState().clearBill();

    // Wipe remote test rows from Supabase (preserving API keys, credentials, categories & settings!)
    const client = getSupabaseClient();
    if (client) {
      try {
        await client.from('stock_movements').delete().neq('id', 'keep_none');
        await client.from('invoice_items').delete().neq('id', 'keep_none');
        await client.from('invoices').delete().neq('id', 'keep_none');
        await client.from('purchase_invoice_items').delete().neq('id', 'keep_none');
        await client.from('purchase_invoices').delete().neq('id', 'keep_none');
        await client.from('products').delete().neq('id', 'keep_none');
        await client.from('suppliers').delete().neq('id', 'keep_none');
        await client.from('customers').delete().neq('id', 'cust_default_cash');
      } catch (err) {
        console.warn('[clearAllDemoData] Supabase remote cleanup notice:', err);
      }
    }
  }
}));

// Window event listener for in-app reactive settings updates
if (typeof window !== 'undefined') {
  window.addEventListener('webrajya_settings_updated', ((e: CustomEvent) => {
    if (e.detail) {
      useSettingsStore.setState({ shopProfile: e.detail });
    }
  }) as EventListener);

  window.addEventListener('webrajya_billing_settings_updated', ((e: CustomEvent) => {
    if (e.detail) {
      useSettingsStore.setState({ billingSettings: e.detail });
    }
  }) as EventListener);
}
