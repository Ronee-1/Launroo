'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { DriverManifest, ManifestOrder } from '@/lib/types';
import { statusLabel, tipeLabel } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MapPin, Navigation, RefreshCw, Wifi, WifiOff, CheckCircle, Truck } from 'lucide-react';

interface OfflineAction {
  orderId: string;
  status: string;
  timestamp: string;
}

const OFFLINE_KEY = 'laundro_offline_queue';

function loadOfflineQueue(kurirId: string): OfflineAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${OFFLINE_KEY}_${kurirId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(kurirId: string, queue: OfflineAction[]) {
  localStorage.setItem(`${OFFLINE_KEY}_${kurirId}`, JSON.stringify(queue));
}

export default function CourierManifestPage() {
  const params = useParams();
  const kurirId = params.kurirId as string;

  const [manifest, setManifest] = useState<DriverManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [pendingSync, setPendingSync] = useState(0);

  const loadManifest = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getManifest(kurirId);
      setManifest(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat manifest');
    } finally {
      setLoading(false);
    }
  }, [kurirId]);

  const syncOfflineQueue = useCallback(async () => {
    const queue = loadOfflineQueue(kurirId);
    if (queue.length === 0) return;
    try {
      await api.syncOffline(kurirId, queue);
      saveOfflineQueue(kurirId, []);
      setPendingSync(0);
      await loadManifest();
    } catch {
      // keep queue for retry
    }
  }, [kurirId, loadManifest]);

  useEffect(() => {
    loadManifest();
    setPendingSync(loadOfflineQueue(kurirId).length);

    const handleOnline = () => {
      setOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => setOnline(false);

    setOnline(navigator.onLine);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [kurirId, loadManifest, syncOfflineQueue]);

  const updateStatus = async (order: ManifestOrder, newStatus: string) => {
    setUpdating(order.id);
    setError(null);
    const timestamp = new Date().toISOString();

    if (!navigator.onLine) {
      const queue = loadOfflineQueue(kurirId);
      queue.push({ orderId: order.id, status: newStatus, timestamp });
      saveOfflineQueue(kurirId, queue);
      setPendingSync(queue.length);
      setUpdating(null);
      return;
    }

    try {
      await api.updateOrderStatus(order.id, newStatus, timestamp);
      await loadManifest();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal update status');
    } finally {
      setUpdating(null);
    }
  };

  const renderActions = (order: ManifestOrder) => {
    if (order.status === 'Done' || order.status === 'Cancelled') {
      return <Badge tone="success">{statusLabel(order.status)}</Badge>;
    }

    if (order.status === 'On Route') {
      return (
        <Button
          size="lg"
          className="w-full"
          onClick={() => updateStatus(order, 'Arrived')}
          loading={updating === order.id}
        >
          <MapPin className="h-5 w-5" /> Sudah Tiba
        </Button>
      );
    }

    if (order.status === 'Arrived') {
      const label = order.tipe === 'pickup' ? 'Diambil (Picked Up)' : 'Terkirim (Delivered)';
      return (
        <Button
          size="lg"
          variant="success"
          className="w-full"
          onClick={() => updateStatus(order, 'Done')}
          loading={updating === order.id}
        >
          <CheckCircle className="h-5 w-5" /> {label}
        </Button>
      );
    }

    return null;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-lg font-semibold text-slate-900">Memuat manifest...</p>
      </div>
    );
  }

  if (manifest?.message || !manifest?.orders?.length) {
    return (
      <div className="px-4 py-8 text-center">
        <Truck className="h-12 w-12 mx-auto text-slate-400 mb-4" />
        <p className="text-lg font-bold text-slate-900">{manifest?.message || 'Tidak ada rute aktif'}</p>
        <Button variant="secondary" className="mt-4" onClick={loadManifest}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
        <Link href="/courier" className="block mt-4 text-sm text-teal-700">← Pilih kurir lain</Link>
      </div>
    );
  }

  const orders = manifest.orders!;

  return (
    <div className="pb-8">
      {/* Header — DC-002 high contrast */}
      <header className="sticky top-0 z-30 border-b-2 border-slate-900 bg-white px-4 py-4">
        <div className="flex items-center justify-between mb-2">
          <Link href="/courier" className="text-xs font-semibold text-slate-700">← Kurir</Link>
          <div className="flex items-center gap-2 text-xs font-bold">
            {online ? (
              <span className="flex items-center gap-1 text-emerald-700"><Wifi className="h-3 w-3" /> Online</span>
            ) : (
              <span className="flex items-center gap-1 text-red-700"><WifiOff className="h-3 w-3" /> Offline</span>
            )}
            {pendingSync > 0 && (
              <span className="bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full">{pendingSync} antrian</span>
            )}
          </div>
        </div>
        <h1 className="text-xl font-black text-slate-900">Tugas Harian</h1>
        <p className="text-sm font-semibold text-slate-800 mt-1">
          {manifest.nopol} · {manifest.jenis} · {orders.length} stop
        </p>
        <button onClick={loadManifest} className="mt-2 text-xs font-bold text-teal-800 flex items-center gap-1">
          <RefreshCw className="h-3 w-3" /> Perbarui Manifest
        </button>
      </header>

      {error && (
        <div className="mx-4 mt-4 rounded-lg border-2 border-red-600 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900">
          {error}
        </div>
      )}

      {/* FR-001: Sorted route list */}
      <ol className="px-4 py-4 space-y-4">
        {orders.map((order) => (
          <li
            key={order.id}
            className="rounded-2xl border-2 border-slate-900 bg-white overflow-hidden shadow-sm"
          >
            <div className="bg-slate-900 text-white px-4 py-2 flex items-center justify-between">
              <span className="text-lg font-black">#{order.route_sequence}</span>
              <div className="flex gap-2">
                <Badge tone="info">{tipeLabel(order.tipe)}</Badge>
                <Badge tone={order.status === 'Done' ? 'success' : 'default'}>{statusLabel(order.status)}</Badge>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <p className="text-xs font-bold uppercase text-slate-600 tracking-wide">Pelanggan</p>
                <p className="text-lg font-black text-slate-900">{order.pelanggan_nama}</p>
                <p className="text-base font-semibold text-slate-800">{order.pelanggan_no_hp}</p>
              </div>

              <div>
                <p className="text-xs font-bold uppercase text-slate-600 tracking-wide">Alamat Jemput</p>
                <p className="text-base font-semibold text-slate-900 leading-snug">{order.alamat_jemput}</p>
              </div>

              {/* FR-002: Google Maps external link */}
              <a
                href={order.google_maps_link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full rounded-xl border-2 border-teal-700 bg-teal-50 py-3 text-base font-bold text-teal-900 touch-target active:bg-teal-100"
              >
                <Navigation className="h-5 w-5" />
                Buka Google Maps
              </a>

              {/* FR-003: Quick status actions */}
              {renderActions(order)}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
