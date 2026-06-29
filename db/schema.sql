-- Laundro Truck: Production-Grade Database Schema (PostgreSQL)
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Drop existing tables if they exist
DROP TABLE IF EXISTS audit_reconciliation CASCADE;
DROP TABLE IF EXISTS transaksi_keuangan CASCADE;
DROP TABLE IF EXISTS pagu_finansial CASCADE;
DROP TABLE IF EXISTS inventaris CASCADE;
DROP TABLE IF EXISTS offline_queue CASCADE;
DROP TABLE IF EXISTS notifikasi CASCADE;
DROP TABLE IF EXISTS laporan_kendala CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS batch CASCADE;
DROP TABLE IF EXISTS pelanggan CASCADE;
DROP TABLE IF EXISTS kurir CASCADE;
DROP TABLE IF EXISTS kendaraan CASCADE;
DROP TABLE IF EXISTS geocoding_cache CASCADE;

-- Drop existing types if they exist
DROP TYPE IF EXISTS vehicle_type CASCADE;
DROP TYPE IF EXISTS vehicle_status CASCADE;
DROP TYPE IF EXISTS batch_status CASCADE;
DROP TYPE IF EXISTS order_status CASCADE;
DROP TYPE IF EXISTS order_type CASCADE;
DROP TYPE IF EXISTS transaction_type CASCADE;
DROP TYPE IF EXISTS audit_status CASCADE;

-- ENUM TYPES
CREATE TYPE vehicle_type AS ENUM ('motor', 'mobil');
CREATE TYPE vehicle_status AS ENUM ('available', 'bertugas');
CREATE TYPE batch_status AS ENUM ('terjadwal', 'berjalan', 'selesai');
CREATE TYPE order_status AS ENUM ('Pending', 'On Route', 'Arrived', 'Done', 'Bermasalah', 'Cancelled');
CREATE TYPE order_type AS ENUM ('pickup', 'delivery');
CREATE TYPE transaction_type AS ENUM ('inflow', 'outflow');
CREATE TYPE audit_status AS ENUM ('Audited & Reconciled', 'Discrepancy / Selisih Dana Operasional');

-- 1. KENDARAAN (Vehicles)
CREATE TABLE kendaraan (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nopol VARCHAR(20) UNIQUE NOT NULL,
    jenis vehicle_type NOT NULL,
    kapasitas_berat_maks DECIMAL(10, 2) NOT NULL, -- in kg
    kapasitas_volume_maks DECIMAL(10, 2) NOT NULL, -- in cubic meters
    status vehicle_status DEFAULT 'available',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_kendaraan_status ON kendaraan(status);

-- 2. KURIR (Couriers)
CREATE TABLE kurir (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nama VARCHAR(255) NOT NULL,
    no_hp TEXT NOT NULL, -- Encrypted AES-256 (PDP Compliance)
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    kendaraan_id UUID UNIQUE REFERENCES kendaraan(id) ON DELETE SET NULL,
    status vehicle_status DEFAULT 'available',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_kurir_status ON kurir(status);
CREATE INDEX idx_kurir_kendaraan ON kurir(kendaraan_id);

-- 3. PELANGGAN (Customers)
CREATE TABLE pelanggan (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nama VARCHAR(255) NOT NULL, -- Decrypted in App Layer, Encrypted in DB (PDP Compliance) or masked
    no_hp TEXT NOT NULL, -- Encrypted AES-256 (PDP Compliance)
    alamat_lengkap TEXT NOT NULL, -- Encrypted AES-256 (PDP Compliance)
    geolocation POINT NOT NULL, -- (latitude, longitude)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. BATCH (Route Groupings / Assignments)
CREATE TABLE batch (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    kendaraan_id UUID REFERENCES kendaraan(id) ON DELETE RESTRICT,
    kurir_id UUID REFERENCES kurir(id) ON DELETE SET NULL,
    status batch_status DEFAULT 'terjadwal',
    waktu_dibuat TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_batch_kurir ON batch(kurir_id);
CREATE INDEX idx_batch_status ON batch(status);

-- 5. ORDERS (Customer Laundry Orders)
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pelanggan_id UUID REFERENCES pelanggan(id) ON DELETE RESTRICT NOT NULL,
    batch_id UUID REFERENCES batch(id) ON DELETE SET NULL,
    status order_status DEFAULT 'Pending',
    tipe order_type NOT NULL,
    berat_input DECIMAL(10, 2), -- Laundry physical weight (entered post-processing by admin at outlet)
    alamat_jemput TEXT NOT NULL, -- Encrypted
    alamat_tujuan TEXT NOT NULL, -- Encrypted
    route_sequence INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_batch ON orders(batch_id);
CREATE INDEX idx_orders_pelanggan ON orders(pelanggan_id);

-- 6. INVENTARIS (Inventory Items - FR-006)
CREATE TABLE inventaris (
    id VARCHAR(50) PRIMARY KEY, -- 'detergent', 'softener', 'plastic'
    nama VARCHAR(255) NOT NULL,
    qty DECIMAL(10, 2) NOT NULL DEFAULT 0,
    min_qty DECIMAL(10, 2) NOT NULL DEFAULT 0, -- Safety stock limit threshold
    unit VARCHAR(20) NOT NULL, -- 'kg', 'liter', 'pcs'
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. PAGU_FINANSIAL (Financial Budget Ceiling per Store Category - FR-008)
CREATE TABLE pagu_finansial (
    id VARCHAR(100) PRIMARY KEY, -- 'category-YYYY-MM'
    kategori VARCHAR(100) NOT NULL, -- e.g., 'Bensin', 'Sabun', 'Operasional', 'Gaji'
    tahun_bulan VARCHAR(7) NOT NULL, -- 'YYYY-MM'
    pagu_limit DECIMAL(12, 2) NOT NULL, -- Maximum budget ceiling amount
    terpakai DECIMAL(12, 2) NOT NULL DEFAULT 0, -- Accumulated expenses
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT uq_kategori_periode UNIQUE (kategori, tahun_bulan)
);

CREATE INDEX idx_pagu_periode ON pagu_finansial(tahun_bulan);

-- 8. TRANSAKSI_KEUANGAN (Financial transactions for cashflow - FR-009)
CREATE TABLE transaksi_keuangan (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    kategori VARCHAR(100) NOT NULL, -- e.g. 'Bensin', 'Sabun', 'Operasional', 'Pemasukan Laundry'
    tipe transaction_type NOT NULL, -- 'inflow' (revenue) or 'outflow' (expense)
    jumlah DECIMAL(12, 2) NOT NULL,
    keterangan TEXT,
    tanggal DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_transaksi_tanggal ON transaksi_keuangan(tanggal);
CREATE INDEX idx_transaksi_tipe ON transaksi_keuangan(tipe);

-- 9. AUDIT_RECONCILIATION (Period-closing and cash balancing - FR-010)
CREATE TABLE audit_reconciliation (
    id VARCHAR(50) PRIMARY KEY, -- Period identifier e.g., 'YYYY-MM-DD_YYYY-MM-DD' or 'YYYY-WW'
    tanggal_mulai DATE NOT NULL,
    tanggal_selesai DATE NOT NULL,
    saldo_digital DECIMAL(12, 2) NOT NULL, -- Sum of inflows - outflows in app
    saldo_fisik DECIMAL(12, 2) NOT NULL, -- Actual physical cash counted
    selisih DECIMAL(12, 2) NOT NULL, -- saldo_fisik - saldo_digital
    status audit_status NOT NULL, -- Reconciled or Discrepancy
    justifikasi TEXT, -- Required if there's a discrepancy (selisih != 0)
    locked BOOLEAN DEFAULT FALSE, -- Once audited and closed, it is frozen
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 10. OFFLINE_QUEUE (Local SQLite/Service Worker caching - NFR-02 / Edge Case 1)
CREATE TABLE offline_queue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    kurir_id UUID REFERENCES kurir(id) ON DELETE CASCADE,
    action VARCHAR(50) NOT NULL, -- e.g. 'update_status'
    payload JSONB NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
    synced BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 11. GEOCODING_CACHE (Google Maps API Cost Minimizer - DC-004)
CREATE TABLE geocoding_cache (
    id SERIAL PRIMARY KEY,
    alamat VARCHAR(64) UNIQUE NOT NULL, -- SHA-256 of the address (PDP Compliance)
    latitude DECIMAL(10, 8) NOT NULL,
    longitude DECIMAL(11, 8) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexing for lookup speed
CREATE INDEX idx_geocoding_alamat ON geocoding_cache(alamat);
