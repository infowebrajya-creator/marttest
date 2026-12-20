import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Mail,
  Phone,
  MapPin,
  Download,
  RefreshCw,
  ShoppingBag,
  Copy,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabase';
import type { Customer, CustomerAddress, OnlineOrder } from '../../types';

interface OnlineCustomersPanelProps {
  orders: OnlineOrder[];
  onViewCustomerOrders: (searchTerm: string) => void;
}

interface OnlineCustomerRow extends Customer {
  addresses: CustomerAddress[];
  orderCount: number;
  deliveredCount: number;
  totalSpent: number;
  lastOrderAt?: string;
}

function formatMoney(n: number) {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export const OnlineCustomersPanel: React.FC<OnlineCustomersPanelProps> = ({
  orders,
  onViewCustomerOrders,
}) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const loadOnlineCustomers = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setIsLoading(true);
    try {
      const [{ data: custRows }, { data: addrRows }] = await Promise.all([
        client
          .from('customers')
          .select('id, name, mobile, email, auth_user_id, address, city, state, pincode, created_at, updated_at')
          .not('auth_user_id', 'is', null)
          .order('created_at', { ascending: false }),
        client.from('customer_addresses').select('*').order('is_default', { ascending: false }),
      ]);

      setCustomers(
        (custRows || []).map((r: any) => ({
          id: String(r.id),
          name: String(r.name || 'Online Customer'),
          mobile: String(r.mobile || ''),
          email: r.email || '',
          authUserId: r.auth_user_id || undefined,
          address: r.address || undefined,
          city: r.city || undefined,
          state: r.state || undefined,
          pincode: r.pincode || undefined,
          creditBalance: 0,
          createdAt: r.created_at || new Date().toISOString(),
          updatedAt: r.updated_at || undefined,
        }))
      );

      setAddresses(
        (addrRows || []).map((r: any) => ({
          id: String(r.id),
          customerId: String(r.customer_id),
          authUserId: r.auth_user_id || undefined,
          label: r.label || 'Home',
          recipientName: String(r.recipient_name || ''),
          mobile: String(r.mobile || ''),
          addressLine1: String(r.address_line1 || ''),
          addressLine2: r.address_line2 || undefined,
          landmark: r.landmark || undefined,
          city: String(r.city || ''),
          state: r.state || '',
          pincode: String(r.pincode || ''),
          isDefault: Boolean(r.is_default),
          createdAt: r.created_at,
        }))
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadOnlineCustomers();
  }, []);

  const enrichedCustomers = useMemo<OnlineCustomerRow[]>(() => {
    return customers.map((c) => {
      const custAddresses = addresses.filter(
        (a) => a.customerId === c.id || (c.authUserId && a.authUserId === c.authUserId)
      );
      const custOrders = orders.filter(
        (o) =>
          o.customerId === c.id ||
          (c.authUserId && o.authUserId === c.authUserId) ||
          (c.mobile && o.customerMobile === c.mobile)
      );
      const deliveredCount = custOrders.filter((o) => o.status === 'delivered').length;
      const totalSpent = custOrders
        .filter((o) => o.status !== 'declined' && o.status !== 'cancelled')
        .reduce((sum, o) => sum + o.netPayable, 0);
      const lastOrderAt = custOrders[0]?.createdAt;

      return {
        ...c,
        addresses: custAddresses,
        orderCount: custOrders.length,
        deliveredCount,
        totalSpent,
        lastOrderAt,
      };
    });
  }, [customers, addresses, orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrichedCustomers;
    return enrichedCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.mobile || '').toLowerCase().includes(q) ||
        c.addresses.some(
          (a) =>
            a.city.toLowerCase().includes(q) ||
            a.pincode.toLowerCase().includes(q) ||
            a.addressLine1.toLowerCase().includes(q)
        )
    );
  }, [enrichedCustomers, search]);

  const selectedCustomer = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.find((c) => c.id === selectedId) || filtered[0];
  }, [filtered, selectedId]);

  const handleExportCsv = () => {
    const headers = ['Name', 'Email', 'Mobile', 'Saved Addresses', 'Total Orders', 'Total COD Spend', 'Joined'];
    const rows = filtered.map((c) => [
      `"${(c.name || '').replace(/"/g, '""')}"`,
      `"${(c.email || '').replace(/"/g, '""')}"`,
      `"${(c.mobile || '').replace(/"/g, '""')}"`,
      c.addresses.length,
      c.orderCount,
      c.totalSpent.toFixed(2),
      `"${new Date(c.createdAt).toLocaleDateString('en-IN')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Online_Customers_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#0C831F] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-[#10213F]">
              Online Store Customers ({enrichedCustomers.length})
            </h3>
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0C831F]" />
              Separated from POS Khata • Passwords are never stored or exposed
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, Gmail, mobile, city..."
              className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none w-64"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadOnlineCustomers()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#10213F] hover:bg-[#1b3666] text-white cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
          <h4 className="text-sm font-bold text-slate-700">No online customers found</h4>
          <p className="text-xs text-slate-500 mt-1">
            Customers who sign up on your online storefront (/store) will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Customer List */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="max-h-[68vh] overflow-y-auto overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3.5 py-2.5">Customer</th>
                    <th className="text-left px-3.5 py-2.5">Email / Gmail</th>
                    <th className="text-left px-3.5 py-2.5">Mobile</th>
                    <th className="text-center px-3.5 py-2.5">Orders</th>
                    <th className="text-right px-3.5 py-2.5">COD Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c) => {
                    const isSelected = selectedCustomer?.id === c.id;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3.5 py-3">
                          <div className="font-bold text-[#10213F]">{c.name}</div>
                          <div className="text-[10px] text-slate-400">
                            Joined {new Date(c.createdAt).toLocaleDateString('en-IN')}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-slate-700">{c.email || '—'}</td>
                        <td className="px-3.5 py-3 font-semibold text-slate-700">{c.mobile || '—'}</td>
                        <td className="px-3.5 py-3 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold text-[11px]">
                            {c.orderCount}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-right font-black text-[#0C831F]">
                          {formatMoney(c.totalSpent)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Customer Profile & Saved Addresses */}
          {selectedCustomer && (
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#0C831F] border border-emerald-200 text-[10px] font-bold uppercase">
                    Online Store Account
                  </span>
                  <h4 className="text-base font-black text-[#10213F] mt-1">{selectedCustomer.name}</h4>
                  <p className="text-[11px] text-slate-400">
                    Joined {new Date(selectedCustomer.createdAt).toLocaleString('en-IN')}
                  </p>
                </div>

                {selectedCustomer.orderCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onViewCustomerOrders(selectedCustomer.mobile || selectedCustomer.name)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2161E8] hover:bg-[#1a52cc] text-white text-xs font-bold cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    View Orders ({selectedCustomer.orderCount})
                  </button>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-semibold text-slate-800 truncate">
                      {selectedCustomer.email || 'No email'}
                    </span>
                  </div>
                  {selectedCustomer.email && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(selectedCustomer.email || '');
                        setCopiedEmail(selectedCustomer.email || '');
                        setTimeout(() => setCopiedEmail(null), 1500);
                      }}
                      className="text-slate-500 hover:text-[#2161E8] cursor-pointer"
                      title="Copy email"
                    >
                      {copiedEmail === selectedCustomer.email ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                    <a
                      href={`tel:${selectedCustomer.mobile}`}
                      className="font-bold text-[#2161E8] hover:underline"
                    >
                      {selectedCustomer.mobile || 'No mobile'}
                    </a>
                  </div>
                  <span className="text-[11px] font-bold text-[#0C831F]">
                    {selectedCustomer.deliveredCount} Delivered • {formatMoney(selectedCustomer.totalSpent)}
                  </span>
                </div>
              </div>

              {/* Saved Addresses */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Saved Delivery Addresses ({selectedCustomer.addresses.length})
                </div>
                {selectedCustomer.addresses.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-400">
                    No saved delivery addresses yet.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {selectedCustomer.addresses.map((addr) => (
                      <div
                        key={addr.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-0.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#10213F] flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#0C831F]" />
                            {addr.label || 'Home'} • {addr.recipientName}
                          </span>
                          {addr.isDefault && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              Default
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600">
                          {addr.addressLine1}
                          {addr.addressLine2 ? `, ${addr.addressLine2}` : ''}
                        </div>
                        {addr.landmark && (
                          <div className="text-slate-500">Landmark: {addr.landmark}</div>
                        )}
                        <div className="text-slate-700 font-semibold">
                          {addr.city}
                          {addr.state ? `, ${addr.state}` : ''} - {addr.pincode} ({addr.mobile})
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
