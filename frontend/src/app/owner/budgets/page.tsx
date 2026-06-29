'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shared/AppShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { api, ApiError } from '@/lib/api';
import { BudgetCeiling } from '@/lib/types';
import { currentPeriod, formatRupiah } from '@/lib/format';
import { Settings } from 'lucide-react';

const DEFAULT_CATEGORIES = ['Bensin', 'Deterjen', 'Gaji Kurir', 'Maintenance Kendaraan', 'Utilitas'];

export default function OwnerBudgetsPage() {
  const period = currentPeriod();
  const [budgets, setBudgets] = useState<BudgetCeiling[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ kategori: 'Bensin', limit: '' });

  const load = () => {
    setLoading(true);
    api.getBudgets(period)
      .then(setBudgets)
      .catch((e) => setMessage({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [period]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await api.setBudgetCeiling(form.kategori, period, parseFloat(form.limit));
      setMessage({ type: 'success', text: `Pagu ${form.kategori} periode ${period} berhasil disimpan.` });
      setForm({ ...form, limit: '' });
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyimpan pagu' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell role="owner" title={`Pagu Anggaran Bulanan (FR-008) — ${period}`}>
      {message && <Alert tone={message.type === 'success' ? 'success' : 'error'} className="mb-4">{message.text}</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Set Pagu Baru" className="lg:col-span-1">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">Kategori</label>
              <select
                value={form.kategori}
                onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {DEFAULT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <Input
              label="Pagu Limit (Rp/bulan)"
              type="number"
              min="0"
              value={form.limit}
              onChange={(e) => setForm({ ...form, limit: e.target.value })}
              required
              placeholder="500000"
            />
            <Button type="submit" loading={submitting} className="w-full">
              <Settings className="h-4 w-4" /> Simpan Pagu
            </Button>
          </form>
        </Card>

        <Card title="Pagu Aktif Periode Ini" className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="admin-table w-full">
              <thead>
                <tr>
                  <th>Kategori</th>
                  <th>Pagu Limit</th>
                  <th>Terpakai</th>
                  <th>Sisa</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={5} className="text-center py-8 text-slate-400">Memuat...</td></tr>
                ) : budgets.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-8 text-slate-400">Belum ada pagu dikonfigurasi</td></tr>
                ) : (
                  budgets.map((b) => (
                    <tr key={b.id}>
                      <td className="font-semibold">{b.kategori}</td>
                      <td>{formatRupiah(b.pagu_limit)}</td>
                      <td>{formatRupiah(b.terpakai)}</td>
                      <td className={b.sisa <= 0 ? 'text-red-700 font-bold' : ''}>{formatRupiah(b.sisa)}</td>
                      <td>
                        {b.sisa <= 0 ? <Badge tone="critical">Overbudget</Badge> : <Badge tone="success">Aktif</Badge>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
