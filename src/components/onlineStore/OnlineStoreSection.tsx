import React, { useEffect, useMemo, useState } from 'react';
import {
  Store,
  Search,
  CheckCircle2,
  Eye,
  EyeOff,
  Star,
  Image as ImageIcon,
  Sparkles,
  Settings2,
  LayoutGrid,
  ExternalLink,
  Save,
  Plus,
  Trash2,
  Edit3,
  X,
  Power,
} from 'lucide-react';
import { ProductImagePicker } from '../common/ProductImagePicker';
import { useProductStore } from '../../store/useProductStore';
import { useStorefrontConfigStore } from '../../store/useStorefrontConfigStore';
import { getSupabaseClient } from '../../lib/supabase';
import { db } from '../../lib/db';
import { VASUDEV_NAGAR_DEFAULT } from '../../utils/geofence';
import type { Product, StorefrontConfig, StorefrontPromoCard } from '../../types';

interface OnlineStoreSectionProps {
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
  onCancel?: () => void;
}

type SubTab = 'products' | 'banners' | 'categories' | 'settings';

export const OnlineStoreSection: React.FC<OnlineStoreSectionProps> = ({ onToast, onCancel }) => {
  const products = useProductStore((s) => s.products);
  const updateProduct = useProductStore((s) => s.updateProduct);
  const { config, isSaving, loadConfig, saveConfig } = useStorefrontConfigStore();

  const [subTab, setSubTab] = useState<SubTab>('products');
  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'published' | 'hidden'>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(100);

  useEffect(() => {
    setVisibleLimit(100);
  }, [search, visibilityFilter, categoryFilter]);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editOnlinePrice, setEditOnlinePrice] = useState('');
  const [editOnlineBadge, setEditOnlineBadge] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const [draftConfig, setDraftConfig] = useState<StorefrontConfig>(config);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);
  const publishedCount = useMemo(
    () => activeProducts.filter((p) => p.showOnline === true).length,
    [activeProducts]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProducts) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const isOnline = p.showOnline === true;
      if (visibilityFilter === 'published' && !isOnline) return false;
      if (visibilityFilter === 'hidden' && isOnline) return false;
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, visibilityFilter, categoryFilter, search]);

  const handleToggleProductOnline = async (product: Product) => {
    const next = !(product.showOnline === true);
    await updateProduct(product.id, { showOnline: next });
    onToast('success', next ? 'Published to Storefront' : 'Hidden from Storefront', product.name);
  };

  const handleToggleFeatured = async (product: Product) => {
    const next = !product.isFeaturedOnline;
    await updateProduct(product.id, { isFeaturedOnline: next });
    onToast('info', next ? 'Marked as Featured' : 'Removed from Featured', product.name);
  };

  const handleBulkPublish = async (showOnline: boolean, targetIds?: string[]) => {
    const ids = targetIds ?? Array.from(selectedIds);
    if (ids.length === 0 || isBulkUpdating) return;
    setIsBulkUpdating(true);
    try {
      const now = new Date().toISOString();
      const idSet = new Set(ids);
      const toUpdate = products
        .filter((p) => idSet.has(p.id) && Boolean(p.showOnline) !== showOnline)
        .map((p) => ({ ...p, showOnline, updatedAt: now }));

      if (toUpdate.length > 0) {
        await db.products.bulkPut(toUpdate);
        useProductStore.setState((state) => ({
          products: state.products.map((p) => (idSet.has(p.id) ? { ...p, showOnline, updatedAt: now } : p)),
        }));

        const client = getSupabaseClient();
        if (client) {
          if (ids.length >= activeProducts.length) {
            await client.from('products').update({ show_online: showOnline, updated_at: now }).eq('is_active', true);
          } else {
            for (let i = 0; i < ids.length; i += 500) {
              await client
                .from('products')
                .update({ show_online: showOnline, updated_at: now })
                .in('id', ids.slice(i, i + 500));
            }
          }
        }
      }

      setSelectedIds(new Set());
      onToast(
        'success',
        showOnline ? `Published ${ids.length} products` : `Hidden ${ids.length} products`,
        'Storefront catalog updated instantly'
      );
    } catch (err: any) {
      onToast('error', 'Bulk Update Failed', err?.message || 'Could not update products');
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const handleCancelAllOnline = async () => {
    const published = activeProducts.filter((p) => p.showOnline === true);
    if (published.length === 0) return;
    if (!window.confirm(`Turn OFF all ${published.length} published product(s) from the online storefront?`)) {
      return;
    }
    try {
      const updated = published.map((p) => ({
        ...p,
        showOnline: false,
        updatedAt: new Date().toISOString(),
      }));
      await db.products.bulkPut(updated);
      const client = getSupabaseClient();
      if (client) {
        await client.from('products').update({ show_online: false }).eq('show_online', true);
      }
      await useProductStore.getState().loadProducts();
      onToast('success', 'All Storefront Products Hidden', `Turned OFF ${published.length} product(s).`);
    } catch (err: any) {
      onToast('error', 'Failed to Turn Off All', err?.message || 'Could not update products');
    }
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setEditImageUrl(p.imageUrl || '');
    setEditOnlinePrice(p.onlinePrice !== undefined ? String(p.onlinePrice) : '');
    setEditOnlineBadge(p.onlineBadge || '');
    setEditDescription(p.description || '');
  };

  const saveProductOnlineMeta = async () => {
    if (!editingProduct) return;
    const parsedPrice = editOnlinePrice.trim() ? Number(editOnlinePrice) : undefined;
    await updateProduct(editingProduct.id, {
      imageUrl: editImageUrl.trim() || undefined,
      onlinePrice: parsedPrice && !Number.isNaN(parsedPrice) ? parsedPrice : undefined,
      onlineBadge: editOnlineBadge.trim() || undefined,
      description: editDescription.trim() || undefined,
    });
    setEditingProduct(null);
    onToast('success', 'Product storefront details saved');
  };

  const handleSaveConfig = async (partial?: Partial<StorefrontConfig>) => {
    const payload = partial ? { ...draftConfig, ...partial } : draftConfig;
    const res = await saveConfig(payload);
    if (!res.success) {
      onToast('error', 'Failed to save storefront settings', res.error);
      return;
    }
    onToast('success', 'Storefront settings saved', 'Live on /store');
  };

  const toggleSelectAllFiltered = () => {
    if (selectedIds.size === filteredProducts.length && filteredProducts.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Control Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0C831F]/10 text-[#0C831F] flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-semibold text-[#0F172A]">Online Store Control</h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                    draftConfig.isStoreOpen
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${draftConfig.isStoreOpen ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                  {draftConfig.isStoreOpen ? 'Store live' : 'Store closed'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Curate which products appear on your storefront ({publishedCount} of{' '}
                {activeProducts.length} products published)
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDraftConfig(config);
              if (onCancel) {
                onCancel();
              } else {
                onToast('info', 'Changes discarded', 'Storefront draft reset to saved settings.');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>

          <button
            type="button"
            onClick={() => {
              const nextOpen = !draftConfig.isStoreOpen;
              setDraftConfig((d) => ({ ...d, isStoreOpen: nextOpen }));
              void handleSaveConfig({ isStoreOpen: nextOpen });
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
              draftConfig.isStoreOpen
                ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {draftConfig.isStoreOpen ? 'Close Store' : 'Open Store'}
          </button>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0C831F] hover:bg-[#096b19] text-white shadow-xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Storefront (/)
          </a>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {[
          { id: 'products' as SubTab, label: `Selected Products (${publishedCount})`, icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
          { id: 'banners' as SubTab, label: 'Hero & Promo Banners', icon: <ImageIcon className="w-3.5 h-3.5" /> },
          { id: 'categories' as SubTab, label: 'Categories', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
          { id: 'settings' as SubTab, label: 'Delivery, Charges & Store Info', icon: <Settings2 className="w-3.5 h-3.5" /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
              subTab === t.id
                ? 'bg-[#10213F] text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: SELECTED PRODUCTS CURATION */}
      {subTab === 'products' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search POS products..."
                  className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none w-56"
                />
              </div>

              <select
                value={visibilityFilter}
                onChange={(e) => setVisibilityFilter(e.target.value as any)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white"
              >
                <option value="all">All Products ({activeProducts.length})</option>
                <option value="published">Published Online ({publishedCount})</option>
                <option value="hidden">Hidden ({activeProducts.length - publishedCount})</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
            </div>

            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">{selectedIds.size} selected</span>
                <button
                  type="button"
                  onClick={() => void handleBulkPublish(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0C831F] text-white text-xs font-bold cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Publish Selected
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkPublish(false)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  Hide Selected
                </button>
              </div>
            )}
          </div>

          <div
            onScroll={(e) => {
              const el = e.currentTarget;
              if (
                visibleLimit < filteredProducts.length &&
                el.scrollHeight - el.scrollTop - el.clientHeight < 180
              ) {
                setVisibleLimit((v) => Math.min(filteredProducts.length, v + 100));
              }
            }}
            className="max-h-[65vh] overflow-y-auto overflow-x-auto border border-slate-200 rounded-xl"
          >
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 font-bold border-b border-slate-200 shadow-2xs">
                <tr>
                  <th className="px-3 py-2.5 text-left w-8">
                    <input
                      type="checkbox"
                      checked={filteredProducts.length > 0 && selectedIds.size === filteredProducts.length}
                      onChange={toggleSelectAllFiltered}
                      className="accent-[#0C831F]"
                    />
                  </th>
                  <th className="px-3 py-2.5 text-left">Product</th>
                  <th className="px-3 py-2.5 text-left">Category</th>
                  <th className="px-3 py-2.5 text-right">POS Rate</th>
                  <th className="px-3 py-2.5 text-right">Online Price</th>
                  <th className="px-3 py-2.5 text-center">Stock</th>
                  <th className="px-3 py-2.5 text-center">Featured</th>
                  <th className="px-3 py-2.5 text-center">
                    <div className="inline-flex items-center gap-1.5 justify-center">
                      <span>Show on Store</span>
                      {publishedCount < activeProducts.length && (
                        <button
                          type="button"
                          disabled={isBulkUpdating}
                          onClick={() => void handleBulkPublish(true, activeProducts.map((p) => p.id))}
                          className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-[#0C831F] border border-emerald-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          title="Turn ON all active products in 1 click"
                        >
                          {isBulkUpdating ? 'Updating...' : 'Show All'}
                        </button>
                      )}
                      {publishedCount > 0 && (
                        <button
                          type="button"
                          disabled={isBulkUpdating}
                          onClick={() => void handleCancelAllOnline()}
                          className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          title="Turn OFF all published products"
                        >
                          Cancel All
                        </button>
                      )}
                    </div>
                  </th>
                  <th className="px-3 py-2.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.slice(0, visibleLimit).map((p) => {
                  const isOnline = p.showOnline === true;
                  return (
                    <tr key={p.id} className={isOnline ? 'bg-emerald-50/25' : ''}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(p.id)}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(p.id);
                            else next.delete(p.id);
                            setSelectedIds(next);
                          }}
                          className="accent-[#0C831F]"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            title="Click to add or edit product image URL"
                            className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 hover:border-[#0C831F] flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                          >
                            {p.imageUrl ? (
                              <img src={p.imageUrl} alt={p.name} className="w-full h-full object-contain" />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                          <div>
                            <div className="font-bold text-[#10213F]">{p.name}</div>
                            <div className="text-[11px] text-slate-400">
                              SKU: {p.sku} • {p.packInfo || p.unit}
                              {p.onlineBadge && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-bold">
                                  {p.onlineBadge}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{p.category}</td>
                      <td className="px-3 py-2.5 text-right font-semibold">₹{p.saleRate.toFixed(2)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-[#0C831F]">
                        ₹{(p.onlinePrice ?? p.saleRate).toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.stockQty > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {p.stockQty} {p.unit}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(p)}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            p.isFeaturedOnline ? 'text-amber-500 bg-amber-50' : 'text-slate-300 hover:text-slate-500'
                          }`}
                          title="Feature on storefront home"
                        >
                          <Star className={`w-4 h-4 ${p.isFeaturedOnline ? 'fill-amber-400' : ''}`} />
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => void handleToggleProductOnline(p)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                            isOnline
                              ? 'bg-[#0C831F] text-white'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {isOnline ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                          {isOnline ? 'ON' : 'OFF'}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] font-bold cursor-pointer"
                            title="Add or update product picture URL"
                          >
                            <ImageIcon className="w-3 h-3" />
                            {p.imageUrl ? 'Photo' : '+ Photo'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
            <span>
              Showing <strong className="text-[#10213F]">{Math.min(visibleLimit, filteredProducts.length)}</strong> of{' '}
              <strong className="text-[#10213F]">{filteredProducts.length}</strong> products
            </span>
            {visibleLimit < filteredProducts.length && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => Math.min(filteredProducts.length, v + 200))}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Load +200 more
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLimit(filteredProducts.length)}
                  className="px-3 py-1.5 rounded-lg bg-[#0C831F]/10 hover:bg-[#0C831F]/20 text-[#0C831F] font-bold cursor-pointer"
                >
                  Load All ({filteredProducts.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: BANNERS & PROMOS */}
      {subTab === 'banners' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-black text-[#10213F]">Hero Banner</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Headline</label>
                <input
                  type="text"
                  value={draftConfig.heroBanner.title}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      heroBanner: { ...draftConfig.heroBanner, title: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Subtitle</label>
                <textarea
                  rows={2}
                  value={draftConfig.heroBanner.subtitle}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      heroBanner: { ...draftConfig.heroBanner, subtitle: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Button Text</label>
                  <input
                    type="text"
                    value={draftConfig.heroBanner.ctaText}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        heroBanner: { ...draftConfig.heroBanner, ctaText: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Background Color</label>
                  <input
                    type="color"
                    value={draftConfig.heroBanner.bgColor}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        heroBanner: { ...draftConfig.heroBanner, bgColor: e.target.value },
                      })
                    }
                    className="w-full h-9 rounded-xl border border-slate-200 cursor-pointer"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Banner Image URL (Optional)</label>
                <input
                  type="url"
                  value={draftConfig.heroBanner.imageUrl || ''}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      heroBanner: { ...draftConfig.heroBanner, imageUrl: e.target.value },
                    })
                  }
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#10213F]">Promo Strip Cards</h3>
              <button
                type="button"
                onClick={() => {
                  const nextCard: StorefrontPromoCard = {
                    id: `promo_${Date.now()}`,
                    title: 'New Offer Card',
                    subtitle: 'Fresh deals delivered fast',
                    ctaText: 'Order Now',
                    bgColor: '#0891B2',
                    targetCategory: 'All',
                  };
                  setDraftConfig({ ...draftConfig, promoCards: [...draftConfig.promoCards, nextCard] });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Card
              </button>
            </div>

            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {draftConfig.promoCards.map((card, idx) => (
                <div key={card.id} className="p-3 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">Card #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig({
                          ...draftConfig,
                          promoCards: draftConfig.promoCards.filter((c) => c.id !== card.id),
                        })
                      }
                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={card.title}
                    onChange={(e) => {
                      const next = [...draftConfig.promoCards];
                      next[idx] = { ...card, title: e.target.value };
                      setDraftConfig({ ...draftConfig, promoCards: next });
                    }}
                    placeholder="Card Title"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold"
                  />
                  <input
                    type="text"
                    value={card.subtitle}
                    onChange={(e) => {
                      const next = [...draftConfig.promoCards];
                      next[idx] = { ...card, subtitle: e.target.value };
                      setDraftConfig({ ...draftConfig, promoCards: next });
                    }}
                    placeholder="Card Subtitle"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={card.ctaText}
                      onChange={(e) => {
                        const next = [...draftConfig.promoCards];
                        next[idx] = { ...card, ctaText: e.target.value };
                        setDraftConfig({ ...draftConfig, promoCards: next });
                      }}
                      placeholder="CTA"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200"
                    />
                    <select
                      value={card.targetCategory || 'All'}
                      onChange={(e) => {
                        const next = [...draftConfig.promoCards];
                        next[idx] = { ...card, targetCategory: e.target.value };
                        setDraftConfig({ ...draftConfig, promoCards: next });
                      }}
                      className="px-2 py-1.5 rounded-lg border border-slate-200"
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      type="color"
                      value={card.bgColor}
                      onChange={(e) => {
                        const next = [...draftConfig.promoCards];
                        next[idx] = { ...card, bgColor: e.target.value };
                        setDraftConfig({ ...draftConfig, promoCards: next });
                      }}
                      className="w-full h-8 rounded-lg border border-slate-200 cursor-pointer"
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveConfig()}
              className="w-full py-2.5 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Saving...' : 'Save Banners & Promos'}
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: CATEGORIES OVERVIEW */}
      {subTab === 'categories' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-black text-[#10213F]">Storefront Categories</h3>
          <p className="text-xs text-slate-500">
            Categories automatically appear on your Blinkit storefront whenever at least one product in that category is
            published (`Show on Store = ON`).
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2">
            {categories
              .filter((c) => c !== 'All')
              .map((cat) => {
                const count = activeProducts.filter((p) => p.category === cat && p.showOnline).length;
                const total = activeProducts.filter((p) => p.category === cat).length;
                return (
                  <div key={cat} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="text-xs font-black text-[#10213F] truncate">{cat}</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      <span className="font-bold text-[#0C831F]">{count}</span> / {total} published
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: DELIVERY, CHARGES & STORE INFO */}
      {subTab === 'settings' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Storefront Name</label>
              <input
                type="text"
                value={draftConfig.storeName}
                onChange={(e) => setDraftConfig({ ...draftConfig, storeName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Delivery ETA Headline</label>
              <input
                type="text"
                value={draftConfig.deliveryEtaText}
                onChange={(e) => setDraftConfig({ ...draftConfig, deliveryEtaText: e.target.value })}
                placeholder="Delivery in 15 minutes"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Default City / Area</label>
              <input
                type="text"
                value={draftConfig.defaultCity}
                onChange={(e) => setDraftConfig({ ...draftConfig, defaultCity: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Delivery Charge (₹)</label>
              <input
                type="number"
                min={0}
                value={draftConfig.deliveryFee}
                onChange={(e) => setDraftConfig({ ...draftConfig, deliveryFee: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Free Delivery Above (₹)</label>
              <input
                type="number"
                min={0}
                value={draftConfig.freeDeliveryAbove}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, freeDeliveryAbove: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Handling Charge (₹)</label>
              <input
                type="number"
                min={0}
                value={draftConfig.handlingCharge}
                onChange={(e) => setDraftConfig({ ...draftConfig, handlingCharge: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-600 mb-1">Cancellation Policy (Shown in Cart)</label>
              <textarea
                rows={2}
                value={draftConfig.cancellationPolicy}
                onChange={(e) => setDraftConfig({ ...draftConfig, cancellationPolicy: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="md:col-span-2 pt-3 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black text-slate-800 uppercase tracking-wide">
                    Delivery Geofence (Radius & Pincodes)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Orders outside this radius or pincode list are automatically blocked on the storefront.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDraftConfig({
                      ...draftConfig,
                      defaultCity: VASUDEV_NAGAR_DEFAULT.label,
                      storeLat: VASUDEV_NAGAR_DEFAULT.lat,
                      storeLng: VASUDEV_NAGAR_DEFAULT.lng,
                      serviceRadiusKm: VASUDEV_NAGAR_DEFAULT.radiusKm,
                      serviceablePincodes: VASUDEV_NAGAR_DEFAULT.pincodes,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold hover:bg-emerald-100 cursor-pointer"
                >
                  Preset: Vasudev Nagar, Nagpur (5 km)
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Store Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={draftConfig.storeLat ?? VASUDEV_NAGAR_DEFAULT.lat}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        storeLat: Number(e.target.value) || VASUDEV_NAGAR_DEFAULT.lat,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Store Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={draftConfig.storeLng ?? VASUDEV_NAGAR_DEFAULT.lng}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        storeLng: Number(e.target.value) || VASUDEV_NAGAR_DEFAULT.lng,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Max Delivery Radius (km)</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    step="0.5"
                    value={draftConfig.serviceRadiusKm ?? VASUDEV_NAGAR_DEFAULT.radiusKm}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        serviceRadiusKm: Math.max(0.5, Number(e.target.value) || 5),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">
                  Allowed Pincodes (comma-separated)
                </label>
                <input
                  type="text"
                  value={(draftConfig.serviceablePincodes || []).join(', ')}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      serviceablePincodes: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="440022, 440036, 440016, 440010, 440020, 440025"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveConfig()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-xs font-black cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Saving...' : 'Save Storefront Settings'}
            </button>
          </div>
        </div>
      )}

      {/* Edit Product Online Details Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#10213F]">Edit Storefront Details</h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs font-bold text-slate-700">{editingProduct.name}</div>

            <div className="space-y-3 text-xs">
              <ProductImagePicker
                value={editImageUrl}
                onChange={setEditImageUrl}
                productId={editingProduct.id}
                label="Product Image"
                onError={(msg) => onToast('error', 'Image Upload Failed', msg)}
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">
                    Online Price Override (POS: ₹{editingProduct.saleRate})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editOnlinePrice}
                    onChange={(e) => setEditOnlinePrice(e.target.value)}
                    placeholder={String(editingProduct.saleRate)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Badge (Optional)</label>
                  <input
                    type="text"
                    value={editOnlineBadge}
                    onChange={(e) => setEditOnlineBadge(e.target.value)}
                    placeholder="e.g. Best Seller"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Short product description for online shoppers..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveProductOnlineMeta()}
                className="px-4 py-2 rounded-xl bg-[#0C831F] text-white text-xs font-bold cursor-pointer"
              >
                Save Details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
