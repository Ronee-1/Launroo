'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shared/AppShell';
import { DiscrepancyAlert, CashflowChart } from '@/components/owner/FinanceWidgets';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { api } from '@/lib/api';
import { FinanceDashboard } from '@/lib/types';
import { currentPeriod, formatRupiah } from '@/lib/format';
import { TrendingUp, TrendingDown, PiggyBank } from 'lucide-react';

export default function OwnerDashboardPage() {
  const [dashboard, setDashboard] = useState<FinanceDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const period = currentPeriod();

  useEffect(() => {
    api.getDashboard(period)
      .then(setDashboard)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [period]);

  return (
    <AppShell role="owner" title={`Dashboard Eksekutif — ${period} (FR-009)`}>
      {dashboard?.has_discrepancy_alert && (
        <div className="mb-4"><DiscrepancyAlert active /></div>
      )}

      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <Card className="!p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-emerald-100 p-2"><TrendingUp className="h-5 w-5 text-emerald-700" /></div>
            <div>
              <p className="text-xs text-slate-500">Total Pemasukan</p>
              <p className="text-lg font-bold text-emerald-700">{loading ? '—' : formatRupiah(dashboard!.inflow)}</p>
            </div>
          </div>
        </Card>
        <Card className="!p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-red-100 p-2"><TrendingDown className="h-5 w-5 text-red-700" /></div>
            <div>
              <p className="text-xs text-slate-500">Total Pengeluaran</p>
              <p className="text-lg font-bold text-red-700">{loading ? '—' : formatRupiah(dashboard!.outflow)}</p>
            </div>
          </div>
        </Card>
        <Card className="!p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-teal-100 p-2"><PiggyBank className="h-5 w-5 text-teal-700" /></div>
            <div>
              <p className="text-xs text-slate-500">Laba Bersih (Net)</p>
              <p className="text-lg font-bold">{loading ? '—' : formatRupiah(dashboard!.net_profit)}</p>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Arus Kas Harian">
          {loading ? <p className="text-slate-400 text-sm">Memuat...</p> : <CashflowChart data={dashboard!.chart_data} />}
        </Card>

        <Card title="Status Pagu Anggaran">
          {loading ? (
            <p className="text-slate-400 text-sm">Memuat...</p>
          ) : dashboard!.budgets.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada pagu dikonfigurasi. Atur di menu Pagu Anggaran.</p>
          ) : (
            <div className="space-y-3">
              {dashboard!.budgets.map((b) => {
                const pct = b.pagu_limit > 0 ? (b.terpakai / b.pagu_limit) * 100 : 0;
                const over = b.sisa <= 0;
                return (
                  <div key={b.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-semibold text-sm">{b.kategori}</span>
                      {over ? <Badge tone="critical">Habis</Badge> : pct > 80 ? <Badge tone="warning">Hampir Habis</Badge> : <Badge tone="success">Aman</Badge>}
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden mb-1">
                      <div
                        className={`h-full rounded-full ${over ? 'bg-red-500' : pct > 80 ? 'bg-amber-500' : 'bg-teal-500'}`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Terpakai: {formatRupiah(b.terpakai)}</span>
                      <span>Sisa: {formatRupiah(b.sisa)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
