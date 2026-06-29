const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }

  return data as T;
}

export const api = {
  // Logistics
  createOrder: (body: { nama: string; no_hp: string; alamat_lengkap: string; tipe: 'pickup' | 'delivery' }) =>
    request<{ order_id: string; customer_id: string; coords: { lat: number; lng: number } }>(
      '/api/logistics/orders',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  generateBatches: () =>
    request<{ message: string; batch_count: number }>('/api/logistics/batching/generate', { method: 'POST' }),

  getKurirList: () => request<import('./types').Kurir[]>('/api/logistics/kurir'),

  getPendingOrders: () => request<import('./types').PendingOrder[]>('/api/logistics/orders/pending'),

  getManifest: (kurirId: string) =>
    request<import('./types').DriverManifest>(`/api/logistics/kurir/${kurirId}/manifest`),

  updateOrderStatus: (orderId: string, status: string, timestamp?: string) =>
    request<{ success: boolean; message: string }>(`/api/logistics/orders/${orderId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, timestamp }),
    }),

  cancelOrder: (orderId: string) =>
    request<{ success: boolean; message: string }>(`/api/logistics/orders/${orderId}/cancel`, { method: 'POST' }),

  forceOrderStatus: (orderId: string, status: string, notes: string) =>
    request<{ success: boolean; message: string }>(`/api/logistics/orders/${orderId}/force-status`, {
      method: 'POST',
      body: JSON.stringify({ status, notes }),
    }),

  syncOffline: (kurirId: string, queue: unknown[]) =>
    request<{ success: boolean; synced_items_count: number }>('/api/logistics/sync-offline', {
      method: 'POST',
      body: JSON.stringify({ kurirId, queue }),
    }),

  // Inventory
  getInventory: () => request<import('./types').InventoryItem[]>('/api/inventory'),

  recordStockChange: (itemId: string, changeQty: number) =>
    request<{ success: boolean; message: string; new_qty: number }>('/api/inventory/stock-change', {
      method: 'POST',
      body: JSON.stringify({ itemId, changeQty }),
    }),

  configureSafetyStock: (itemId: string, minQty: number) =>
    request<{ success: boolean; message: string }>('/api/inventory/config', {
      method: 'POST',
      body: JSON.stringify({ itemId, minQty }),
    }),

  // Finance
  setBudgetCeiling: (kategori: string, tahunBulan: string, limit: number) =>
    request<import('./types').BudgetCeiling>('/api/finance/budgets', {
      method: 'POST',
      body: JSON.stringify({ kategori, tahunBulan, limit }),
    }),

  getBudgets: (period: string) =>
    request<import('./types').BudgetCeiling[]>(`/api/finance/budgets?period=${period}`),

  recordExpense: (kategori: string, jumlah: number, keterangan: string, tanggal: string) =>
    request<{ id: string }>('/api/finance/expenses', {
      method: 'POST',
      body: JSON.stringify({ kategori, jumlah, keterangan, tanggal }),
    }),

  recordInflow: (kategori: string, jumlah: number, keterangan: string, tanggal: string) =>
    request<{ id: string }>('/api/finance/inflows', {
      method: 'POST',
      body: JSON.stringify({ kategori, jumlah, keterangan, tanggal }),
    }),

  getDashboard: (period: string) =>
    request<import('./types').FinanceDashboard>(`/api/finance/dashboard?period=${period}`),

  getAudits: () => request<import('./types').AuditRecord[]>('/api/finance/audits'),

  reconcilePeriod: (tanggal_mulai: string, tanggal_selesai: string, saldo_fisik: number) =>
    request<import('./types').AuditRecord>('/api/finance/audits/reconcile', {
      method: 'POST',
      body: JSON.stringify({ tanggal_mulai, tanggal_selesai, saldo_fisik }),
    }),

  justifyDiscrepancy: (auditId: string, justifikasi: string) =>
    request<{ success: boolean; message: string }>(`/api/finance/audits/${auditId}/justify`, {
      method: 'POST',
      body: JSON.stringify({ justifikasi }),
    }),
};

export { ApiError };
