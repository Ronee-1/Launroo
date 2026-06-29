'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shared/AppShell';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { api, ApiError } from '@/lib/api';
import { AuditRecord } from '@/lib/types';
import { currentPeriod, formatRupiah } from '@/lib/format';
import { ClipboardCheck, Lock } from 'lucide-react';

export default function OwnerAuditsPage() {
  const period = currentPeriod();
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [justifying, setJustifying] = useState<string | null>(null);
  const [justification, setJustification] = useState('');

  const [reconcileForm, setReconcileForm] = useState({
    tanggal_mulai: `${period}-01`,
    tanggal_selesai: `${period}-28`,
    saldo_fisik: '',
  });

  const load = () => {
    setLoading(true);
    api.getAudits()
      .then(setAudits)
      .catch((e) => setMessage({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      const result = await api.reconcilePeriod(
        reconcileForm.tanggal_mulai,
        reconcileForm.tanggal_selesai,
        parseFloat(reconcileForm.saldo_fisik)
      );
      setMessage({
        type: result.status.includes('Discrepancy') ? 'error' : 'success',
        text: `Audit selesai. Status: ${result.status}. Selisih: ${formatRupiah(result.selisih)}`,
      });
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal rekonsiliasi' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleJustify = async (auditId: string) => {
    if (!justification.trim()) {
      setMessage({ type: 'error', text: 'Justifikasi tertulis wajib diisi.' });
      return;
    }
    setSubmitting(true);
    try {
      await api.justifyDiscrepancy(auditId, justification);
      setMessage({ type: 'success', text: 'Periode audit berhasil ditutup dan dikunci.' });
      setJustifying(null);
      setJustification('');
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : 'Gagal submit justifikasi' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell role="owner" title="Audit & Rekonsiliasi Finansial (FR-010)">
      {message && (
        <Alert
          tone={message.type === 'success' ? 'success' : 'error'}
          blink={message.text.includes('Discrepancy') || message.text.includes('Selisih')}
          className="mb-4"
        >
          {message.text}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Tutup Periode — Rekonsiliasi Kas" className="lg:col-span-1">
          <form onSubmit={handleReconcile} className="space-y-3">
            <Input label="Tanggal Mulai" type="date" value={reconcileForm.tanggal_mulai} onChange={(e) => setReconcileForm({ ...reconcileForm, tanggal_mulai: e.target.value })} required />
            <Input label="Tanggal Selesai" type="date" value={reconcileForm.tanggal_selesai} onChange={(e) => setReconcileForm({ ...reconcileForm, tanggal_selesai: e.target.value })} required />
            <Input label="Saldo Kas Fisik (Rp)" type="number" min="0" value={reconcileForm.saldo_fisik} onChange={(e) => setReconcileForm({ ...reconcileForm, saldo_fisik: e.target.value })} required placeholder="Jumlah uang fisik di laci" />
            <Button type="submit" loading={submitting} className="w-full">
              <ClipboardCheck className="h-4 w-4" /> Proses Rekonsiliasi
            </Button>
          </form>
          <p className="text-xs text-slate-500 mt-3">
            Jika kas fisik ≠ saldo digital, status akan ditandai merah dan periode dibekukan hingga justifikasi diberikan.
          </p>
        </Card>

        <Card title="Riwayat Audit" className="lg:col-span-2">
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="admin-table w-full">
              <thead className="sticky top-0">
                <tr>
                  <th>Periode</th>
                  <th>Digital</th>
                  <th>Fisik</th>
                  <th>Selisih</th>
                  <th>Status</th>
                  <th>Locked</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} className="text-center py-8 text-slate-400">Memuat...</td></tr>
                ) : audits.length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-8 text-slate-400">Belum ada audit</td></tr>
                ) : (
                  audits.map((a) => (
                    <tr key={a.id} className={a.status.includes('Discrepancy') && !a.locked ? 'bg-red-50' : ''}>
                      <td className="text-xs">{a.tanggal_mulai} — {a.tanggal_selesai}</td>
                      <td>{formatRupiah(a.saldo_digital)}</td>
                      <td>{formatRupiah(a.saldo_fisik)}</td>
                      <td className={a.selisih !== 0 ? 'text-red-700 font-bold' : ''}>{formatRupiah(a.selisih)}</td>
                      <td>
                        {a.status.includes('Discrepancy') ? (
                          <Badge tone="critical">Selisih Dana</Badge>
                        ) : (
                          <Badge tone="success">Reconciled</Badge>
                        )}
                      </td>
                      <td>{a.locked ? <Lock className="h-4 w-4 text-slate-500" /> : '—'}</td>
                      <td>
                        {a.status.includes('Discrepancy') && !a.locked && (
                          justifying === a.id ? (
                            <div className="space-y-1 min-w-[200px]">
                              <textarea
                                value={justification}
                                onChange={(e) => setJustification(e.target.value)}
                                rows={2}
                                placeholder="Justifikasi tertulis..."
                                className="w-full text-xs border rounded p-1"
                              />
                              <Button size="sm" onClick={() => handleJustify(a.id)} loading={submitting}>Kirim</Button>
                            </div>
                          ) : (
                            <Button size="sm" variant="secondary" onClick={() => setJustifying(a.id)}>Justifikasi</Button>
                          )
                        )}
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
