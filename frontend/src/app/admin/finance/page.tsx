'use client';

import { useState } from 'react';
import { AppShell } from '@/components/shared/AppShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { api, ApiError } from '@/lib/api';
import { currentPeriod, todayDate, formatRupiah } from '@/lib/format';
import { Wallet, TrendingDown, TrendingUp } from 'lucide-react';

export default function AdminFinancePage() {
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [expense, setExpense] = useState({
    kategori: 'Bensin',
    jumlah: '',
    keterangan: '',
    tanggal: todayDate(),
  });

  const [inflow, setInflow] = useState({
    kategori: 'Pemasukan Laundry',
    jumlah: '',
    keterangan: '',
    tanggal: todayDate(),
  });

  const handleExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await api.recordExpense(
        expense.kategori,
        parseFloat(expense.jumlah),
        expense.keterangan,
        expense.tanggal
      );
      setMessage({ type: 'success', text: `Pengeluaran ${formatRupiah(parseFloat(expense.jumlah))} berhasil dicatat.` });
      setExpense({ ...expense, jumlah: '', keterangan: '' });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Gagal mencatat pengeluaran';
      setMessage({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleInflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await api.recordInflow(
        inflow.kategori,
        parseFloat(inflow.jumlah),
        inflow.keterangan,
        inflow.tanggal
      );
      setMessage({ type: 'success', text: `Pemasukan ${formatRupiah(parseFloat(inflow.jumlah))} berhasil dicatat.` });
      setInflow({ ...inflow, jumlah: '', keterangan: '' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal mencatat pemasukan' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell role="admin" title="Pencatatan Keuangan Operasional">
      {message && (
        <Alert
          tone={message.type === 'success' ? 'success' : 'error'}
          title={message.type === 'error' && message.text.includes('Overbudget') ? 'Overbudget — Transaksi Ditolak (FR-011)' : undefined}
          className="mb-4"
          blink={message.type === 'error' && message.text.includes('Overbudget')}
        >
          {message.text}
        </Alert>
      )}

      <p className="text-sm text-slate-600 mb-4">
        Periode aktif: <strong>{currentPeriod()}</strong>. Pagu anggaran dikonfigurasi oleh Owner. Pengeluaran melebihi sisa pagu akan ditolak server-side.
      </p>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Catat Pengeluaran Operasional">
          <form onSubmit={handleExpense} className="space-y-3">
            <Input label="Kategori" value={expense.kategori} onChange={(e) => setExpense({ ...expense, kategori: e.target.value })} required placeholder="Bensin, Deterjen, dll." />
            <Input label="Jumlah (Rp)" type="number" min="1" value={expense.jumlah} onChange={(e) => setExpense({ ...expense, jumlah: e.target.value })} required />
            <Input label="Keterangan" value={expense.keterangan} onChange={(e) => setExpense({ ...expense, keterangan: e.target.value })} placeholder="Nota bensin, dll." />
            <Input label="Tanggal" type="date" value={expense.tanggal} onChange={(e) => setExpense({ ...expense, tanggal: e.target.value })} required />
            <Button type="submit" variant="danger" loading={submitting} className="w-full">
              <TrendingDown className="h-4 w-4" /> Simpan Pengeluaran
            </Button>
          </form>
        </Card>

        <Card title="Catat Pemasukan Laundry">
          <form onSubmit={handleInflow} className="space-y-3">
            <Input label="Kategori" value={inflow.kategori} onChange={(e) => setInflow({ ...inflow, kategori: e.target.value })} required />
            <Input label="Jumlah (Rp)" type="number" min="1" value={inflow.jumlah} onChange={(e) => setInflow({ ...inflow, jumlah: e.target.value })} required />
            <Input label="Keterangan" value={inflow.keterangan} onChange={(e) => setInflow({ ...inflow, keterangan: e.target.value })} />
            <Input label="Tanggal" type="date" value={inflow.tanggal} onChange={(e) => setInflow({ ...inflow, tanggal: e.target.value })} required />
            <Button type="submit" variant="success" loading={submitting} className="w-full">
              <TrendingUp className="h-4 w-4" /> Simpan Pemasukan
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
