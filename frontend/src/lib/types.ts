export interface Kurir {
  id: string;
  nama: string;
  email: string;
  no_hp: string;
  nopol: string | null;
  jenis: string | null;
  kapasitas_berat_maks: number;
  kendaraan_status: string | null;
}

export interface PendingOrder {
  id: string;
  tipe: string;
  alamat_jemput: string;
  alamat_tujuan: string;
  status: string;
  pelanggan_nama: string;
  pelanggan_no_hp: string;
}

export interface ManifestOrder {
  id: string;
  status: string;
  tipe: string;
  route_sequence: number;
  berat_input: number | null;
  pelanggan_nama: string;
  pelanggan_no_hp: string;
  alamat_jemput: string;
  alamat_tujuan: string;
  lat: number;
  lng: number;
  google_maps_link: string;
}

export interface DriverManifest {
  batch_id?: string;
  batch_status?: string;
  nopol?: string;
  jenis?: string;
  kapasitas_berat_maks?: number;
  total_weight_outlet?: number;
  orders?: ManifestOrder[];
  message?: string;
}

export interface InventoryItem {
  id: string;
  nama: string;
  qty: number;
  min_qty: number;
  unit: string;
  updated_at: string;
  alert_level: 'ok' | 'warning' | 'critical';
}

export interface BudgetCeiling {
  id: string;
  kategori: string;
  tahun_bulan: string;
  pagu_limit: number;
  terpakai: number;
  sisa: number;
}

export interface FinanceDashboard {
  period: string;
  inflow: number;
  outflow: number;
  net_profit: number;
  budgets: BudgetCeiling[];
  has_discrepancy_alert: boolean;
  chart_data: { date: string; inflow: number; outflow: number }[];
}

export interface AuditRecord {
  id: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  saldo_digital: number;
  saldo_fisik: number;
  selisih: number;
  status: string;
  justifikasi: string | null;
  locked: boolean;
  created_at: string;
  updated_at: string;
}
