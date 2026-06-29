'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shared/AppShell';
import { CriticalStockBanner } from '@/components/shared/CriticalStockBanner';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { api, ApiError } from '@/lib/api';
import { InventoryItem } from '@/lib/types';
import { Select } from '@/components/ui/Select';
import { Minus, Plus, Settings } from 'lucide-react';

export default function AdminInventoryPage() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedId, setSelectedId] = useState('detergent');
  const [changeQty, setChangeQty] = useState('');
  const [minQty, setMinQty] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    setLoading(true);
    api.getInventory()
      .then(setItems)
      .catch((e) => setMessage({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const item = items.find((i) => i.id === selectedId);
    if (item) setMinQty(String(item.min_qty));
  }, [selectedId, items]);

  const handleStockChange = async (sign: 1 | -1) => {
    const qty = parseFloat(changeQty);
    if (!qty || qty <= 0) {
      setMessage({ type: 'error', text: 'Masukkan jumlah yang valid' });
      return;
    }
    setSubmitting(true);
    try {
      const result = await api.recordStockChange(selectedId, sign * qty);
      setMessage({ type: 'success', text: result.message });
      setChangeQty('');
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal update stok' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfigMin = async () => {
    const min = parseFloat(minQty);
    if (isNaN(min) || min < 0) {
      setMessage({ type: 'error', text: 'Batas stok aman tidak valid' });
      return;
    }
    setSubmitting(true);
    try {
      const result = await api.configureSafetyStock(selectedId, min);
      setMessage({ type: 'success', text: result.message });
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal konfigurasi' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell role="admin" title="Inventaris & Stok Kritis (FR-006, FR-007)">
      <CriticalStockBanner items={items} />

      {message && (
        <Alert tone={message.type === 'success' ? 'success' : 'error'} className="mb-4">
          {message.text}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Stok Bahan Baku" className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="admin-table w-full">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Unit</th>
                  <th>Batas Aman</th>
                  <th>Alert</th>
                  <th>Diperbarui</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="text-center py-8 text-slate-400">Memuat...</td></tr>
                ) : (
                  items.map((item) => (
                    <tr
                      key={item.id}
                      className={item.alert_level === 'critical' ? 'alert-critical-blink' : item.alert_level === 'warning' ? 'alert-warning-pulse' : ''}
                    >
                      <td className="font-semibold">{item.nama}</td>
                      <td className={item.alert_level === 'critical' ? 'text-red-700 font-bold' : ''}>{item.qty}</td>
                      <td>{item.unit}</td>
                      <td>{item.min_qty}</td>
                      <td>
                        {item.alert_level === 'critical' ? (
                          <Badge tone="critical">Stok Kritis</Badge>
                        ) : item.alert_level === 'warning' ? (
                          <Badge tone="warning">Menipis</Badge>
                        ) : (
                          <Badge tone="success">OK</Badge>
                        )}
                      </td>
                      <td className="text-xs text-slate-500">{new Date(item.updated_at).toLocaleString('id-ID')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="Stok Masuk / Keluar">
            <div className="space-y-3">
              <Select
                label="Pilih Item"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                options={items.map((i) => ({ value: i.id, label: i.nama }))}
              />
              <Input
                label="Jumlah"
                type="number"
                step="0.01"
                min="0"
                value={changeQty}
                onChange={(e) => setChangeQty(e.target.value)}
                placeholder="Contoh: 10"
              />
              <div className="flex gap-2">
                <Button variant="success" className="flex-1" onClick={() => handleStockChange(1)} loading={submitting}>
                  <Plus className="h-4 w-4" /> Masuk
                </Button>
                <Button variant="danger" className="flex-1" onClick={() => handleStockChange(-1)} loading={submitting}>
                  <Minus className="h-4 w-4" /> Keluar
                </Button>
              </div>
            </div>
          </Card>

          <Card title="Konfigurasi Batas Aman">
            <div className="space-y-3">
              <Input
                label="Minimum Safety Stock"
                type="number"
                step="0.01"
                min="0"
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
              />
              <Button variant="secondary" className="w-full" onClick={handleConfigMin} loading={submitting}>
                <Settings className="h-4 w-4" /> Simpan Batas
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
