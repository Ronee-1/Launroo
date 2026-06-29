export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function currentPeriod(): string {
  return new Date().toISOString().substring(0, 7);
}

export function todayDate(): string {
  return new Date().toISOString().substring(0, 10);
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    Pending: 'Menunggu',
    'On Route': 'Dalam Perjalanan',
    Arrived: 'Sudah Tiba',
    Done: 'Selesai',
    Cancelled: 'Dibatalkan',
    Bermasalah: 'Bermasalah',
    terjadwal: 'Terjadwal',
    selesai: 'Selesai',
  };
  return map[status] || status;
}

export function tipeLabel(tipe: string): string {
  return tipe === 'pickup' ? 'Jemput' : 'Antar';
}
