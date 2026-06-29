'use client';

import { FinanceDashboard } from '@/lib/types';
import { formatRupiah } from '@/lib/format';
import { Alert } from '@/components/ui/Alert';

export function CashflowChart({ data }: { data: FinanceDashboard['chart_data'] }) {
  if (!data.length) {
    return <p className="text-sm text-slate-500 py-8 text-center">Belum ada transaksi pada periode ini.</p>;
  }

  const maxVal = Math.max(...data.flatMap((d) => [d.inflow, d.outflow]), 1);

  return (
    <div className="space-y-3">
      {data.map((day) => (
        <div key={day.date} className="space-y-1">
          <p className="text-xs font-semibold text-slate-600">{day.date}</p>
          <div className="flex gap-2 items-center">
            <div className="flex-1">
              <div className="h-3 rounded bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded"
                  style={{ width: `${(day.inflow / maxVal) * 100}%` }}
                  title={`Masuk: ${formatRupiah(day.inflow)}`}
                />
              </div>
            </div>
            <span className="text-xs text-emerald-700 w-24 text-right">{formatRupiah(day.inflow)}</span>
          </div>
          <div className="flex gap-2 items-center">
            <div className="flex-1">
              <div className="h-3 rounded bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-red-400 rounded"
                  style={{ width: `${(day.outflow / maxVal) * 100}%` }}
                  title={`Keluar: ${formatRupiah(day.outflow)}`}
                />
              </div>
            </div>
            <span className="text-xs text-red-700 w-24 text-right">{formatRupiah(day.outflow)}</span>
          </div>
        </div>
      ))}
      <div className="flex gap-4 text-xs pt-2">
        <span className="flex items-center gap-1"><span className="h-2 w-4 bg-emerald-500 rounded" /> Pemasukan</span>
        <span className="flex items-center gap-1"><span className="h-2 w-4 bg-red-400 rounded" /> Pengeluaran</span>
      </div>
    </div>
  );
}

export function DiscrepancyAlert({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <Alert tone="error" title="Selisih Dana Operasional" blink>
      Terdapat periode audit dengan selisih kas fisik vs digital yang belum ditutup. Segera lakukan rekonsiliasi di menu Audit.
    </Alert>
  );
}
