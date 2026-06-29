'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Kurir } from '@/lib/types';
import { Truck, ArrowRight } from 'lucide-react';

export default function CourierSelectPage() {
  const [kurirs, setKurirs] = useState<Kurir[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getKurirList()
      .then(setKurirs)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="courier-surface min-h-screen">
      <header className="border-b-2 border-slate-900 bg-white px-4 py-6">
        <Link href="/" className="text-xs text-slate-600 mb-2 inline-block">← Ganti Peran</Link>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Truck className="h-6 w-6" /> Pilih Kurir
        </h1>
        <p className="text-sm text-slate-700 mt-1">Akses manifest tugas harian via link unik</p>
      </header>

      <main className="px-4 py-6 max-w-md mx-auto space-y-3">
        {loading ? (
          <p className="text-center text-slate-600 py-10">Memuat daftar kurir...</p>
        ) : (
          kurirs.map((k) => (
            <Link
              key={k.id}
              href={`/courier/${k.id}`}
              className="flex items-center justify-between rounded-xl border-2 border-slate-900 bg-white p-4 active:bg-slate-100"
            >
              <div>
                <p className="font-bold text-slate-900 text-lg">{k.nama}</p>
                <p className="text-sm text-slate-700">{k.nopol || 'Tanpa kendaraan'} · {k.jenis || '—'}</p>
              </div>
              <ArrowRight className="h-6 w-6 text-slate-900" />
            </Link>
          ))
        )}
      </main>
    </div>
  );
}
