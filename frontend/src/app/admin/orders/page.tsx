'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shared/AppShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { api, ApiError } from '@/lib/api';
import { PendingOrder } from '@/lib/types';
import { statusLabel, tipeLabel } from '@/lib/format';
import { Route, Plus, XCircle } from 'lucide-react';

export default function AdminOrdersPage() {
  const [pending, setPending] = useState<PendingOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [batching, setBatching] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({
    nama: '',
    no_hp: '',
    alamat_lengkap: '',
    tipe: 'pickup' as 'pickup' | 'delivery',
  });

  const loadPending = () => {
    setLoading(true);
    api.getPendingOrders()
      .then(setPending)
      .catch((e) => setMessage({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadPending(); }, []);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      const result = await api.createOrder(form);
      setMessage({
        type: 'success',
        text: `Order berhasil dibuat (ID: ${result.order_id.substring(0, 8)}…). Koordinat: ${result.coords.lat.toFixed(4)}, ${result.coords.lng.toFixed(4)}`,
      });
      setForm({ nama: '', no_hp: '', alamat_lengkap: '', tipe: 'pickup' });
      loadPending();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat order' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateBatch = async () => {
    setBatching(true);
    setMessage(null);
    try {
      const result = await api.generateBatches();
      setMessage({ type: 'success', text: result.message });
      loadPending();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal generate batch' });
    } finally {
      setBatching(false);
    }
  };

  const handleCancel = async (orderId: string) => {
    if (!confirm('Batalkan order ini? Rute kurir akan direkalkulasi.')) return;
    try {
      await api.cancelOrder(orderId);
      setMessage({ type: 'success', text: 'Order dibatalkan, manifest direkalkulasi.' });
      loadPending();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal membatalkan' });
    }
  };

  return (
    <AppShell role="admin" title="Logistik & Order Manual (FR-004, FR-005)">
      {message && (
        <Alert tone={message.type === 'success' ? 'success' : 'error'} className="mb-4">
          {message.text}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* FR-004: Manual order form from WhatsApp */}
        <Card title="Input Order dari WhatsApp" className="lg:col-span-2">
          <form onSubmit={handleCreateOrder} className="space-y-3">
            <Input
              label="Nama Pelanggan"
              value={form.nama}
              onChange={(e) => setForm({ ...form, nama: e.target.value })}
              required
              placeholder="Contoh: Budi Santoso"
            />
            <Input
              label="No. WhatsApp"
              value={form.no_hp}
              onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
              required
              placeholder="08xxxxxxxxxx"
              type="tel"
            />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap</label>
              <textarea
                value={form.alamat_lengkap}
                onChange={(e) => setForm({ ...form, alamat_lengkap: e.target.value })}
                required
                rows={3}
                placeholder="Jl. ..., Kelurahan, Kota"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            <Select
              label="Tipe Layanan"
              value={form.tipe}
              onChange={(e) => setForm({ ...form, tipe: e.target.value as 'pickup' | 'delivery' })}
              options={[
                { value: 'pickup', label: 'Jemput (Pickup)' },
                { value: 'delivery', label: 'Antar (Delivery)' },
              ]}
            />
            <Button type="submit" loading={submitting} className="w-full">
              <Plus className="h-4 w-4" /> Simpan Order
            </Button>
          </form>
        </Card>

        {/* FR-005 + pending list */}
        <div className="lg:col-span-3 space-y-4">
          <Card
            title="Order Menunggu Batch"
            action={
              <Button onClick={handleGenerateBatch} loading={batching} size="sm">
                <Route className="h-4 w-4" /> Generate Batch/Rute
              </Button>
            }
          >
            <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="admin-table w-full">
                <thead className="sticky top-0">
                  <tr>
                    <th>Pelanggan</th>
                    <th>WA</th>
                    <th>Tipe</th>
                    <th>Alamat Jemput</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={6} className="text-center py-8 text-slate-400">Memuat...</td></tr>
                  ) : pending.length === 0 ? (
                    <tr><td colSpan={6} className="text-center py-8 text-slate-400">Tidak ada order pending</td></tr>
                  ) : (
                    pending.map((o) => (
                      <tr key={o.id}>
                        <td className="font-medium">{o.pelanggan_nama}</td>
                        <td className="text-xs">{o.pelanggan_no_hp}</td>
                        <td><Badge tone="info">{tipeLabel(o.tipe)}</Badge></td>
                        <td className="max-w-[200px] truncate text-xs" title={o.alamat_jemput}>{o.alamat_jemput}</td>
                        <td><Badge>{statusLabel(o.status)}</Badge></td>
                        <td>
                          <button
                            onClick={() => handleCancel(o.id)}
                            className="text-red-600 hover:text-red-800 p-1"
                            title="Batalkan order"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
