"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const index_1 = __importDefault(require("./index"));
const encryption_1 = require("../utils/encryption");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
async function seed() {
    const client = await index_1.default.connect();
    try {
        await client.query('BEGIN');
        // Clear existing data
        console.log('Clearing old data...');
        await client.query('TRUNCATE notifikasi, laporan_kendala, orders, batch, kurir, pelanggan, kendaraan CASCADE');
        // 1. Insert Vehicles (Kendaraan)
        console.log('Seeding kendaraan...');
        const vehicles = [
            // Motor: Max weight 25kg, max volume 0.1 m3
            { nopol: 'B 1234 ABC', jenis: 'motor', kapasitas_berat_maks: 25.00, kapasitas_volume_maks: 0.10, status: 'available' },
            { nopol: 'B 5678 DEF', jenis: 'motor', kapasitas_berat_maks: 25.00, kapasitas_volume_maks: 0.10, status: 'available' },
            { nopol: 'B 9012 GHI', jenis: 'motor', kapasitas_berat_maks: 25.00, kapasitas_volume_maks: 0.10, status: 'available' },
            // Mobil: Max weight 200kg, max volume 1.5 m3
            { nopol: 'B 3456 JKL', jenis: 'mobil', kapasitas_berat_maks: 200.00, kapasitas_volume_maks: 1.50, status: 'available' },
            { nopol: 'B 7890 MNO', jenis: 'mobil', kapasitas_berat_maks: 200.00, kapasitas_volume_maks: 1.50, status: 'available' },
        ];
        const vehicleIds = [];
        for (const v of vehicles) {
            const res = await client.query(`INSERT INTO kendaraan (nopol, jenis, kapasitas_berat_maks, kapasitas_volume_maks, status)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`, [v.nopol, v.jenis, v.kapasitas_berat_maks, v.kapasitas_volume_maks, v.status]);
            vehicleIds.push(res.rows[0].id);
        }
        // 2. Insert Drivers (Kurir)
        console.log('Seeding kurir...');
        const passwordHash = await bcryptjs_1.default.hash('password123', 10);
        const drivers = [
            { nama: 'Budi Santoso', no_hp: (0, encryption_1.encrypt)('081234567890'), email: 'budi@laundrotruck.com', kendaraan_id: vehicleIds[0] },
            { nama: 'Joko Widodo', no_hp: (0, encryption_1.encrypt)('082345678901'), email: 'joko@laundrotruck.com', kendaraan_id: vehicleIds[1] },
            { nama: 'Andi Wijaya', no_hp: (0, encryption_1.encrypt)('083456789012'), email: 'andi@laundrotruck.com', kendaraan_id: vehicleIds[2] },
            { nama: 'Siti Rahma', no_hp: (0, encryption_1.encrypt)('084567890123'), email: 'siti@laundrotruck.com', kendaraan_id: vehicleIds[3] },
        ];
        const driverIds = [];
        for (const d of drivers) {
            const res = await client.query(`INSERT INTO kurir (nama, no_hp, email, password_hash, kendaraan_id)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`, [d.nama, d.no_hp, d.email, passwordHash, d.kendaraan_id]);
            driverIds.push(res.rows[0].id);
        }
        // 3. Insert Customers (Pelanggan) in different areas of Jakarta
        // South Jakarta (around Kemang): -6.2738, 106.8206
        // Central Jakarta (around Menteng): -6.1915, 106.8315
        // West Jakarta (around Kebon Jeruk): -6.1906, 106.7642
        console.log('Seeding pelanggan...');
        const customers = [
            // South Jakarta Cluster
            { nama: 'Rian Ekky', no_hp: (0, encryption_1.encrypt)('085678901234'), alamat: (0, encryption_1.encrypt)('Jl. Kemang Raya No. 10, Jakarta Selatan'), lat: -6.2738, lng: 106.8206 },
            { nama: 'Indah Permata', no_hp: (0, encryption_1.encrypt)('086789012345'), alamat: (0, encryption_1.encrypt)('Jl. Bangka Raya No. 5, Jakarta Selatan'), lat: -6.2715, lng: 106.8190 },
            { nama: 'Bambang Pamungkas', no_hp: (0, encryption_1.encrypt)('087890123456'), alamat: (0, encryption_1.encrypt)('Jl. Ampera Raya No. 12, Jakarta Selatan'), lat: -6.2801, lng: 106.8215 },
            // Central Jakarta Cluster
            { nama: 'Clara Shinta', no_hp: (0, encryption_1.encrypt)('088901234567'), alamat: (0, encryption_1.encrypt)('Jl. Teuku Umar No. 8, Menteng, Jakarta Pusat'), lat: -6.1915, lng: 106.8315 },
            { nama: 'Dewi Lestari', no_hp: (0, encryption_1.encrypt)('089012345678'), alamat: (0, encryption_1.encrypt)('Jl. Cikini Raya No. 24, Menteng, Jakarta Pusat'), lat: -6.1985, lng: 106.8385 },
            // West Jakarta Cluster
            { nama: 'Eko Patrio', no_hp: (0, encryption_1.encrypt)('089123456789'), alamat: (0, encryption_1.encrypt)('Jl. Kebon Jeruk Raya No. 50, Jakarta Barat'), lat: -6.1906, lng: 106.7642 },
            { nama: 'Ferry Salim', no_hp: (0, encryption_1.encrypt)('089234567890'), alamat: (0, encryption_1.encrypt)('Jl. Arjuna Utara No. 15, Kebon Jeruk, Jakarta Barat'), lat: -6.1880, lng: 106.7610 },
        ];
        const customerIds = [];
        for (const c of customers) {
            const res = await client.query(`INSERT INTO pelanggan (nama, no_hp, alamat_lengkap, geolocation)
         VALUES ($1, $2, $3, point($4, $5)) RETURNING id`, [c.nama, c.no_hp, c.alamat, c.lat, c.lng]);
            customerIds.push(res.rows[0].id);
        }
        // 4. Insert Orders (Pending)
        console.log('Seeding orders...');
        const orders = [
            // South Jakarta Orders (Pickup)
            { pelanggan_id: customerIds[0], tipe: 'pickup', alamat_jemput: (0, encryption_1.encrypt)('Jl. Kemang Raya No. 10, Jakarta Selatan'), alamat_tujuan: (0, encryption_1.encrypt)('Laundro Truck Hub South') },
            { pelanggan_id: customerIds[1], tipe: 'pickup', alamat_jemput: (0, encryption_1.encrypt)('Jl. Bangka Raya No. 5, Jakarta Selatan'), alamat_tujuan: (0, encryption_1.encrypt)('Laundro Truck Hub South') },
            { pelanggan_id: customerIds[2], tipe: 'pickup', alamat_jemput: (0, encryption_1.encrypt)('Jl. Ampera Raya No. 12, Jakarta Selatan'), alamat_tujuan: (0, encryption_1.encrypt)('Laundro Truck Hub South') },
            // Central Jakarta Orders
            { pelanggan_id: customerIds[3], tipe: 'pickup', alamat_jemput: (0, encryption_1.encrypt)('Jl. Teuku Umar No. 8, Menteng, Jakarta Pusat'), alamat_tujuan: (0, encryption_1.encrypt)('Laundro Truck Hub Central') },
            { pelanggan_id: customerIds[4], tipe: 'pickup', alamat_jemput: (0, encryption_1.encrypt)('Jl. Cikini Raya No. 24, Menteng, Jakarta Pusat'), alamat_tujuan: (0, encryption_1.encrypt)('Laundro Truck Hub Central') },
            // West Jakarta Orders
            { pelanggan_id: customerIds[5], tipe: 'pickup', alamat_jemput: (0, encryption_1.encrypt)('Jl. Kebon Jeruk Raya No. 50, Jakarta Barat'), alamat_tujuan: (0, encryption_1.encrypt)('Laundro Truck Hub West') },
            { pelanggan_id: customerIds[6], tipe: 'pickup', alamat_jemput: (0, encryption_1.encrypt)('Jl. Arjuna Utara No. 15, Kebon Jeruk, Jakarta Barat'), alamat_tujuan: (0, encryption_1.encrypt)('Laundro Truck Hub West') },
        ];
        for (const o of orders) {
            await client.query(`INSERT INTO orders (pelanggan_id, status, tipe, alamat_jemput, alamat_tujuan)
         VALUES ($1, 'Pending', $2, $3, $4)`, [o.pelanggan_id, o.tipe, o.alamat_jemput, o.alamat_tujuan]);
        }
        await client.query('COMMIT');
        console.log('Seeding database completed successfully!');
    }
    catch (error) {
        await client.query('ROLLBACK');
        console.error('Seeding database failed:', error);
        process.exit(1);
    }
    finally {
        client.release();
        await index_1.default.end();
    }
}
seed();
