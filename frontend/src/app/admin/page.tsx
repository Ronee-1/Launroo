'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/shared/AppShell';
import { CriticalStockBanner } from '@/components/shared/CriticalStockBanner';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { InventoryItem, PendingOrder, Kurir } from '@/lib/types';
import { ClipboardList, Package, Route, Users } from 'lucide-react';

export default function AdminOverviewPage() {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [pending, setPending] = useState<PendingOrder[]>([]);
  const [kurirs, setKurirs] = useState<Kurir[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getInventory(), api.getPendingOrders(), api.getKurirList()])
      .then(([inv, pend, k]) => {
        setInventory(inv);
        setPending(pend);
        setKurirs(k);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const criticalCount = inventory.filter((i) => i.alert_level === 'critical').length;

  return (
    <AppShell role="admin" title="Panel Admin Operasional">
      <CriticalStockBanner items={inventory} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <Card className="!p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-amber-100 p-2"><ClipboardList className="h-5 w-5 text-amber-700" /></div>
            <div>
              <p className="text-xs text-slate-500">Order Pending</p>
              <p className="text-2xl font-bold">{loading ? '—' : pending.length}</p>
            </div>
          </div>
        </Card>
        <Card className="!p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-teal-100 p-2"><Users className="h-5 w-5 text-teal-700" /></div>
            <div>
              <p className="text-xs text-slate-500">Kurir Aktif</p>
              <p className="text-2xl font-bold">{loading ? '—' : kurirs.length}</p>
            </div>
          </div>
        </Card>
        <Card className="!p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-red-100 p-2"><Package className="h-5 w-5 text-red-700" /></div>
            <div>
              <p className="text-xs text-slate-500">Stok Kritis</p>
              <p className="text-2xl font-bold text-red-600">{loading ? '—' : criticalCount}</p>
            </div>
          </div>
        </Card>
        <Card className="!p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-sky-100 p-2"><Route className="h-5 w-5 text-sky-700" /></div>
            <div>
              <p className="text-xs text-slate-500">Aksi Cepat</p>
              <Link href="/admin/orders"><Button size="sm" className="mt-1">Generate Rute</Button></Link>
            </div>
          </div>
        </Card>
      </div>

      <Card title="Kurir & Link Manifest">
        <div className="overflow-x-auto">
          <table className="admin-table w-full">
            <thead>
              <tr>
                <th>Nama Kurir</th>
                <th>Kendaraan</th>
                <th>Status</th>
                <th>Link Tugas Harian</th>
              </tr>
            </thead>
            <tbody>
              {kurirs.map((k) => (
                <tr key={k.id}>
                  <td className="font-medium">{k.nama}</td>
                  <td>{k.nopol || '—'} ({k.jenis || '—'})</td>
                  <td>{k.kendaraan_status || '—'}</td>
                  <td>
                    <Link href={`/courier/${k.id}`} className="text-teal-600 hover:underline text-xs font-semibold">
                      /courier/{k.id.substring(0, 8)}…
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}
