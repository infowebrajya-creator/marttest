import { create } from 'zustand';
import { getSupabaseClient } from '../lib/supabase';
import { useProductStore } from './useProductStore';
import type {
  DeliveryAddressSnapshot,
  GstRate,
  OnlineOrder,
  OnlineOrderItem,
  OnlineOrderStatus,
  TaxType,
  UnitType,
} from '../types';

function mapRemoteOrderItem(row: any): OnlineOrderItem {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    productId: String(row.product_id),
    productName: String(row.product_name || ''),
    sku: String(row.sku || ''),
    unit: (row.unit || 'Pcs') as UnitType,
    mrp: Number(row.mrp || 0),
    unitRate: Number(row.unit_rate || 0),
    gstRate: Number(row.gst_rate || 0) as GstRate,
    taxType: (row.tax_type || 'inclusive') as TaxType,
    qty: Number(row.qty || 0),
    lineTotal: Number(row.line_total || 0),
  };
}

export function mapRemoteOnlineOrder(row: any): OnlineOrder {
  const rawAddr = row.delivery_address || {};
  const deliveryAddress: DeliveryAddressSnapshot = {
    label: rawAddr.label,
    recipientName: rawAddr.recipientName || rawAddr.recipient_name || row.customer_name || '',
    mobile: rawAddr.mobile || row.customer_mobile || '',
    addressLine1: rawAddr.addressLine1 || rawAddr.address_line1 || '',
    addressLine2: rawAddr.addressLine2 || rawAddr.address_line2,
    landmark: rawAddr.landmark,
    city: rawAddr.city || '',
    state: rawAddr.state,
    pincode: rawAddr.pincode || '',
  };

  return {
    id: String(row.id),
    orderNumber: String(row.order_number || ''),
    customerId: row.customer_id || undefined,
    authUserId: row.auth_user_id || undefined,
    customerName: String(row.customer_name || 'Online Customer'),
    customerMobile: String(row.customer_mobile || ''),
    deliveryAddress,
    paymentMode: 'cod',
    status: (row.status || 'pending') as OnlineOrderStatus,
    subtotal: Number(row.subtotal || 0),
    discountTotal: Number(row.discount_total || 0),
    deliveryFee: Number(row.delivery_fee || 0),
    taxTotal: Number(row.tax_total || 0),
    netPayable: Number(row.net_payable || 0),
    customerNotes: row.customer_notes || undefined,
    declineReason: row.decline_reason || undefined,
    handledBy: row.handled_by || undefined,
    handledByName: row.handled_by_name || undefined,
    pickerId: row.picker_id || undefined,
    pickerName: row.picker_name || undefined,
    pickedAt: row.picked_at || undefined,
    deliveryPartnerId: row.delivery_partner_id || undefined,
    deliveryPartnerName: row.delivery_partner_name || undefined,
    invoiceId: row.invoice_id || undefined,
    acceptedAt: row.accepted_at || undefined,
    dispatchedAt: row.dispatched_at || undefined,
    deliveredAt: row.delivered_at || undefined,
    declinedAt: row.declined_at || undefined,
    cancelledAt: row.cancelled_at || undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || undefined,
    items: Array.isArray(row.online_order_items)
      ? row.online_order_items.map(mapRemoteOrderItem)
      : [],
  };
}

interface OnlineOrderState {
  orders: OnlineOrder[];
  isLoading: boolean;
  error: string | null;
  loadOrders: () => Promise<void>;
  transitionOrderStatus: (params: {
    orderId: string;
    nextStatus: OnlineOrderStatus;
    staffId?: string;
    staffName?: string;
    reason?: string;
    invoiceId?: string;
  }) => Promise<{ success: boolean; error?: string; order?: OnlineOrder }>;
  assignOrderStaff: (params: {
    orderId: string;
    role: 'picker' | 'delivery_partner';
    staffId: string | null;
    staffName: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
}

export const useOnlineOrderStore = create<OnlineOrderState>((set, get) => ({
  orders: [],
  isLoading: false,
  error: null,

  loadOrders: async () => {
    const client = getSupabaseClient();
    if (!client) return;
    set({ isLoading: true, error: null });
    try {
      const { data, error } = await client
        .from('online_orders')
        .select('*, online_order_items(*)')
        .order('created_at', { ascending: false })
        .limit(250);

      if (error) {
        set({ isLoading: false, error: error.message });
        return;
      }
      set({
        orders: (data || []).map(mapRemoteOnlineOrder),
        isLoading: false,
        error: null,
      });
    } catch (err: any) {
      set({ isLoading: false, error: err?.message || 'Failed to load online orders' });
    }
  },

  transitionOrderStatus: async ({ orderId, nextStatus, staffId, staffName, reason, invoiceId }) => {
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, error: 'Supabase is not configured' };
    }
    try {
      const { data, error } = await client.rpc('transition_online_order_status', {
        p_order_id: orderId,
        p_next_status: nextStatus,
        p_staff_id: staffId || null,
        p_staff_name: staffName || null,
        p_reason: reason || null,
        p_invoice_id: invoiceId || null,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      // Refresh order list & product stock when stock changes
      await get().loadOrders();
      if (nextStatus === 'accepted' || nextStatus === 'cancelled') {
        void useProductStore.getState().loadProducts();
      }

      const updated = get().orders.find((o) => o.id === orderId) || (data ? mapRemoteOnlineOrder(data) : undefined);
      return { success: true, order: updated };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Order status update failed' };
    }
  },

  assignOrderStaff: async ({ orderId, role, staffId, staffName }) => {
    const client = getSupabaseClient();
    if (!client) return { success: false, error: 'Supabase not configured' };
    const patch =
      role === 'picker'
        ? { picker_id: staffId, picker_name: staffName, updated_at: new Date().toISOString() }
        : { delivery_partner_id: staffId, delivery_partner_name: staffName, updated_at: new Date().toISOString() };
    const { error } = await client.from('online_orders').update(patch).eq('id', orderId);
    if (error) return { success: false, error: error.message };
    await get().loadOrders();
    return { success: true };
  },
}));
