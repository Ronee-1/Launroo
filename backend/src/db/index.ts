import { Pool, PoolClient } from 'pg';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

dotenv.config();

// Determine JSON Database File Path
const JSON_DB_DIR = path.resolve(__dirname, '../../../db');
const JSON_DB_PATH = path.join(JSON_DB_DIR, 'laundro_truck.json');

// Initialize JSON database structure
function initJsonDb() {
  if (!fs.existsSync(JSON_DB_DIR)) {
    fs.mkdirSync(JSON_DB_DIR, { recursive: true });
  }
  if (!fs.existsSync(JSON_DB_PATH)) {
    const initialData = {
      kendaraan: [],
      kurir: [],
      pelanggan: [],
      batch: [],
      orders: [],
      geocoding_cache: [],
      inventaris: [
        { id: 'detergent', nama: 'Deterjen', qty: 50.0, min_qty: 10.0, unit: 'kg', updated_at: new Date().toISOString() },
        { id: 'softener', nama: 'Pewangi (Softener)', qty: 40.0, min_qty: 8.0, unit: 'liter', updated_at: new Date().toISOString() },
        { id: 'plastic', nama: 'Plastik Packaging', qty: 100.0, min_qty: 20.0, unit: 'pcs', updated_at: new Date().toISOString() }
      ],
      pagu_finansial: [],
      transaksi_keuangan: [],
      audit_reconciliation: [],
      offline_queue: []
    };
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify(initialData, null, 2), 'utf8');
  }
}

initJsonDb();

function loadJsonDb() {
  initJsonDb();
  const data = fs.readFileSync(JSON_DB_PATH, 'utf8');
  return JSON.parse(data);
}

function saveJsonDb(data: any) {
  fs.writeFileSync(JSON_DB_PATH, JSON.stringify(data, null, 2), 'utf8');
}

// PostgreSQL connection config
const pgConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'laundro_truck',
};

let pgPool: Pool | null = null;
let useFallback = false;

try {
  pgPool = new Pool(pgConfig);
  console.log('[Database] pg pool created.');
} catch (e) {
  console.log('[Database] pg pool creation failed, using JSON DB fallback.');
  useFallback = true;
}

// Emulate PostgreSQL queries using JSON database
export function emulateSqlQuery(sql: string, params: any[] = []): { rows: any[]; rowCount: number } {
  const db = loadJsonDb();
  const cleanedSql = sql.replace(/\s+/g, ' ').trim();
  const lowerSql = cleanedSql.toLowerCase();

  let rows: any[] = [];
  let rowCount = 0;

  // 0. Transaction control (no-op for JSON fallback)
  if (lowerSql === 'begin' || lowerSql === 'commit' || lowerSql === 'rollback') {
    return { rows: [], rowCount: 0 };
  }

  // 1. SELECT NOW()
  if (lowerSql.startsWith('select now()')) {
    return { rows: [{ now: new Date().toISOString() }], rowCount: 1 };
  }

  // 2. Geocoding Cache Lookup
  if (lowerSql.includes('from geocoding_cache') && lowerSql.includes('alamat = $1')) {
    const addrHash = params[0];
    const match = db.geocoding_cache.find((c: any) => c.alamat === addrHash);
    rows = match ? [match] : [];
    return { rows, rowCount: rows.length };
  }

  // 3. Geocoding Cache Insert
  if (lowerSql.includes('insert into geocoding_cache')) {
    const newEntry = {
      id: db.geocoding_cache.length + 1,
      alamat: params[0],
      latitude: params[1],
      longitude: params[2],
      created_at: new Date().toISOString()
    };
    db.geocoding_cache.push(newEntry);
    saveJsonDb(db);
    return { rows: [newEntry], rowCount: 1 };
  }

  // 4. Truncate Tables
  if (lowerSql.startsWith('truncate')) {
    const tablesToTruncate = ['kendaraan', 'kurir', 'pelanggan', 'batch', 'orders', 'geocoding_cache', 'inventaris', 'pagu_finansial', 'transaksi_keuangan', 'audit_reconciliation', 'offline_queue'];
    for (const t of tablesToTruncate) {
      if (lowerSql.includes(t)) {
        if (t === 'inventaris') {
          db.inventaris = [
            { id: 'detergent', nama: 'Deterjen', qty: 50.0, min_qty: 10.0, unit: 'kg', updated_at: new Date().toISOString() },
            { id: 'softener', nama: 'Pewangi (Softener)', qty: 40.0, min_qty: 8.0, unit: 'liter', updated_at: new Date().toISOString() },
            { id: 'plastic', nama: 'Plastik Packaging', qty: 100.0, min_qty: 20.0, unit: 'pcs', updated_at: new Date().toISOString() }
          ];
        } else {
          db[t] = [];
        }
      }
    }
    saveJsonDb(db);
    return { rows: [], rowCount: 0 };
  }

  // 5. Kendaraan Insert
  if (lowerSql.includes('insert into kendaraan')) {
    // INSERT INTO kendaraan (nopol, jenis, kapasitas_berat_maks, kapasitas_volume_maks, status) VALUES ($1, $2, $3, $4, $5) RETURNING id
    const newVeh = {
      id: crypto.randomUUID(),
      nopol: params[0],
      jenis: params[1],
      kapasitas_berat_maks: params[2],
      kapasitas_volume_maks: params[3],
      status: params[4] || 'available',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    db.kendaraan.push(newVeh);
    saveJsonDb(db);
    return { rows: [{ id: newVeh.id }], rowCount: 1 };
  }

  // 6. Kurir Insert
  if (lowerSql.includes('insert into kurir')) {
    // INSERT INTO kurir (nama, no_hp, email, password_hash, kendaraan_id) VALUES ($1, $2, $3, $4, $5)
    const newDriver = {
      id: crypto.randomUUID(),
      nama: params[0],
      no_hp: params[1],
      email: params[2],
      password_hash: params[3],
      kendaraan_id: params[4],
      status: 'available',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    db.kurir.push(newDriver);
    saveJsonDb(db);
    return { rows: [{ id: newDriver.id }], rowCount: 1 };
  }

  // 7. Pelanggan Insert
  if (lowerSql.includes('insert into pelanggan')) {
    // INSERT INTO pelanggan (nama, no_hp, alamat_lengkap, geolocation) VALUES ($1, $2, $3, point($4, $5)) RETURNING id
    // OR inserting POINT as point($4, $5)
    const newCust = {
      id: crypto.randomUUID(),
      nama: params[0],
      no_hp: params[1],
      alamat_lengkap: params[2],
      geolocation: [params[3], params[4]], // lat, lng
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    db.pelanggan.push(newCust);
    saveJsonDb(db);
    return { rows: [{ id: newCust.id }], rowCount: 1 };
  }

  // 8. Orders Insert
  if (lowerSql.includes('insert into orders')) {
    // INSERT INTO orders (pelanggan_id, status, tipe, alamat_jemput, alamat_tujuan) VALUES ($1, 'Pending', $2, $3, $4)
    const newOrder = {
      id: crypto.randomUUID(),
      pelanggan_id: params[0],
      status: 'Pending',
      tipe: params[1] || 'pickup',
      berat_input: null,
      batch_id: null,
      alamat_jemput: params[2],
      alamat_tujuan: params[3],
      route_sequence: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    db.orders.push(newOrder);
    saveJsonDb(db);
    return { rows: [{ id: newOrder.id }], rowCount: 1 };
  }

  // 9. Fetch Pending Unbatched Orders (Auto-Batching pivot finder)
  // SELECT o.id, o.pelanggan_id, o.tipe, o.alamat_jemput, o.alamat_tujuan, p.nama as pelanggan_nama, p.geolocation[0] as lat, p.geolocation[1] as lng
  if (lowerSql.includes('from orders o') && lowerSql.includes('join pelanggan p') && lowerSql.includes("status = 'pending'") && lowerSql.includes('batch_id is null')) {
    const unbatched = db.orders.filter((o: any) => o.status === 'Pending' && !o.batch_id);
    const resultRows = unbatched.map((o: any) => {
      const p = db.pelanggan.find((c: any) => c.id === o.pelanggan_id);
      return {
        id: o.id,
        pelanggan_id: o.pelanggan_id,
        tipe: o.tipe,
        alamat_jemput: o.alamat_jemput,
        alamat_tujuan: o.alamat_tujuan,
        pelanggan_nama: p ? p.nama : '',
        lat: p ? p.geolocation[0] : 0,
        lng: p ? p.geolocation[1] : 0
      };
    });
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 10. Fetch Available Vehicles & Drivers
  if (lowerSql.includes('from kendaraan k') && lowerSql.includes('join kurir r') && lowerSql.includes("status = 'available'")) {
    const avVehs = db.kendaraan.filter((k: any) => k.status === 'available');
    const resultRows = avVehs.map((k: any) => {
      const r = db.kurir.find((driver: any) => driver.kendaraan_id === k.id);
      return {
        kendaraan_id: k.id,
        nopol: k.nopol,
        jenis: k.jenis,
        kapasitas_berat_maks: k.kapasitas_berat_maks,
        kapasitas_volume_maks: k.kapasitas_volume_maks,
        kurir_id: r ? r.id : null,
        kurir_nama: r ? r.nama : null
      };
    });
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 11. Batch Insert
  if (cleanedSql.startsWith('INSERT INTO batch')) {
    const newBatch = {
      id: crypto.randomUUID(),
      kendaraan_id: params[0],
      kurir_id: params[1],
      status: 'terjadwal',
      waktu_dibuat: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    db.batch.push(newBatch);
    saveJsonDb(db);
    return { rows: [{ id: newBatch.id }], rowCount: 1 };
  }

  // 12. Update Kendaraan Status
  if (lowerSql.includes('update kendaraan set status =')) {
    const statusVal = params[0];
    const idVal = params[1];
    const veh = db.kendaraan.find((k: any) => k.id === idVal);
    if (veh) {
      veh.status = statusVal;
      veh.updated_at = new Date().toISOString();
      saveJsonDb(db);
      rowCount = 1;
    }
    return { rows: [], rowCount };
  }

  // 13. UPDATE orders — flexible handler for all logisticsService variants
  if (lowerSql.startsWith('update orders')) {
    // 13a. Cancel order: status='Cancelled', batch_id=NULL, route_sequence=0
    if (lowerSql.includes("status = 'cancelled'") && lowerSql.includes('batch_id = null')) {
      const orderId = params[0];
      const ord = db.orders.find((o: any) => o.id === orderId);
      if (ord) {
        ord.status = 'Cancelled';
        ord.batch_id = null;
        ord.route_sequence = 0;
        ord.updated_at = new Date().toISOString();
        saveJsonDb(db);
        rowCount = 1;
      }
      return { rows: [], rowCount };
    }

    // 13b. Batch assignment: batch_id=$1, route_sequence=$2, WHERE id=$3
    if (lowerSql.includes('batch_id = $1') && lowerSql.includes('route_sequence = $2') && lowerSql.includes('where id = $3')) {
      const batchId = params[0];
      const seq = params[1];
      const orderId = params[2];
      const ord = db.orders.find((o: any) => o.id === orderId);
      if (ord) {
        ord.batch_id = batchId;
        ord.route_sequence = seq;
        ord.updated_at = new Date().toISOString();
        if (lowerSql.includes("status = 'on route'")) {
          ord.status = 'On Route';
        }
        saveJsonDb(db);
        rowCount = 1;
      }
      return { rows: [], rowCount };
    }

    // 13c. Route sequence only: route_sequence=$1 WHERE id=$2
    if (lowerSql.includes('route_sequence = $1') && lowerSql.includes('where id = $2') && !lowerSql.includes('batch_id')) {
      const seq = params[0];
      const orderId = params[1];
      const ord = db.orders.find((o: any) => o.id === orderId);
      if (ord) {
        ord.route_sequence = seq;
        ord.updated_at = new Date().toISOString();
        saveJsonDb(db);
        rowCount = 1;
      }
      return { rows: [], rowCount };
    }

    // 13d. Status + updated_at: status=$1, updated_at=$2 WHERE id=$3
    if (lowerSql.includes('status = $1') && lowerSql.includes('updated_at') && lowerSql.includes('where id = $3')) {
      const statusVal = params[0];
      const orderId = params[2];
      const ord = db.orders.find((o: any) => o.id === orderId);
      if (ord) {
        ord.status = statusVal;
        ord.updated_at = params[1] instanceof Date ? params[1].toISOString() : new Date().toISOString();
        saveJsonDb(db);
        rowCount = 1;
      }
      return { rows: [], rowCount };
    }

    // 13e. Status only (forceOrderStatus): status=$1 WHERE id=$2
    if (lowerSql.includes('status = $1') && lowerSql.includes('where id = $2') && !lowerSql.includes('berat_input')) {
      const statusVal = params[0];
      const orderId = params[1];
      const ord = db.orders.find((o: any) => o.id === orderId);
      if (ord) {
        ord.status = statusVal;
        ord.updated_at = new Date().toISOString();
        saveJsonDb(db);
        rowCount = 1;
      }
      return { rows: [], rowCount };
    }
  }

  // 13f. Get Driver Manifest / Cancel-recalc JOIN (orders + pelanggan by batch_id)
  if (lowerSql.includes('from orders o') && lowerSql.includes('join pelanggan p') && lowerSql.includes('batch_id = $1')) {
    const batchId = params[0];
    const bOrders = db.orders.filter((o: any) => {
      if (o.batch_id !== batchId) return false;
      if (lowerSql.includes("status != 'cancelled'")) return o.status !== 'Cancelled';
      return true;
    });
    const resultRows = bOrders.map((o: any) => {
      const p = db.pelanggan.find((cust: any) => cust.id === o.pelanggan_id);
      return {
        id: o.id,
        status: o.status,
        tipe: o.tipe,
        alamat_jemput: o.alamat_jemput,
        alamat_tujuan: o.alamat_tujuan,
        route_sequence: o.route_sequence,
        berat_input: o.berat_input,
        pelanggan_nama: p ? p.nama : '',
        pelanggan_no_hp: p ? p.no_hp : '',
        lat: p ? p.geolocation[0] : 0,
        lng: p ? p.geolocation[1] : 0
      };
    });
    resultRows.sort((a: any, b: any) => a.route_sequence - b.route_sequence);
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 14. Driver Manifest Query
  if (lowerSql.includes('from batch b') && lowerSql.includes('kurir_id = $1') && lowerSql.includes("status != 'selesai'")) {
    const kurirId = params[0];
    const activeBatches = db.batch.filter((b: any) => b.kurir_id === kurirId && b.status !== 'selesai');
    const resultRows: any[] = [];
    activeBatches.forEach((b: any) => {
      const k = db.kendaraan.find((veh: any) => veh.id === b.kendaraan_id);
      const bOrders = db.orders.filter((o: any) => o.batch_id === b.id);
      bOrders.forEach((o: any) => {
        const p = db.pelanggan.find((cust: any) => cust.id === o.pelanggan_id);
        resultRows.push({
          batch_id: b.id,
          batch_status: b.status,
          order_id: o.id,
          order_status: o.status,
          tipe: o.tipe,
          alamat_jemput: o.alamat_jemput,
          alamat_tujuan: o.alamat_tujuan,
          route_sequence: o.route_sequence,
          berat_input: o.berat_input,
          pelanggan_nama: p ? p.nama : '',
          pelanggan_no_hp: p ? p.no_hp : '',
          kendaraan_nopol: k ? k.nopol : '',
          kapasitas_berat_maks: k ? k.kapasitas_berat_maks : 0,
          kapasitas_volume_maks: k ? k.kapasitas_volume_maks : 0
        });
      });
    });
    resultRows.sort((a, b) => a.route_sequence - b.route_sequence);
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 15. Active Payload Weight Calculation (supports both alias names)
  if (lowerSql.includes('sum(berat_input)') && lowerSql.includes('from orders') && lowerSql.includes('batch_id = $1') && !lowerSql.includes('id != $2')) {
    const batchId = params[0];
    const bOrders = db.orders.filter((o: any) => o.batch_id === batchId);
    const total = bOrders.reduce((sum: number, o: any) => sum + (parseFloat(o.berat_input) || 0), 0);
    const alias = lowerSql.includes('total_weight') ? 'total_weight' : 'current_weight';
    return { rows: [{ [alias]: total }], rowCount: 1 };
  }

  // 16. Active Payload Weight Calculation for Update (excluding target order)
  if (lowerSql.includes('select coalesce(sum(berat_input), 0) as current_weight from orders') && lowerSql.includes('id != $2')) {
    const batchId = params[0];
    const excludeOrderId = params[1];
    const bOrders = db.orders.filter((o: any) => o.batch_id === batchId && o.status === 'Done' && o.id !== excludeOrderId);
    const total = bOrders.reduce((sum: number, o: any) => sum + (o.berat_input || 0), 0);
    return { rows: [{ current_weight: total }], rowCount: 1 };
  }

  // 17. Check Order assignment for Courier
  if (lowerSql.includes('from orders o') && lowerSql.includes('b.kurir_id = $2') && lowerSql.includes('o.id = $1')) {
    const orderId = params[0];
    const kurirId = params[1];
    const o = db.orders.find((ord: any) => ord.id === orderId);
    if (o && o.batch_id) {
      const b = db.batch.find((bat: any) => bat.id === o.batch_id && bat.kurir_id === kurirId);
      if (b) {
        const k = db.kendaraan.find((veh: any) => veh.id === b.kendaraan_id);
        return {
          rows: [{
            id: o.id,
            batch_id: o.batch_id,
            status: o.status,
            batch_status: b.status,
            kapasitas_berat_maks: k ? k.kapasitas_berat_maks : 0
          }],
          rowCount: 1
        };
      }
    }
    return { rows: [], rowCount: 0 };
  }

  // 18. Update Order Status and weight (Done + berat_input)
  if (lowerSql.includes('update orders') && lowerSql.includes('berat_input =')) {
    // UPDATE orders SET status = 'Done', berat_input = $1, updated_at = NOW() WHERE id = $2
    const berat = params[0];
    const orderId = params[1];
    const ord = db.orders.find((o: any) => o.id === orderId);
    if (ord) {
      ord.status = 'Done';
      ord.berat_input = berat;
      ord.updated_at = new Date().toISOString();
      saveJsonDb(db);
      rowCount = 1;
    }
    return { rows: [], rowCount };
  }

  // 19. Remaining Active Orders in Batch
  if (lowerSql.includes('select count(*) as remaining from orders') && lowerSql.includes("status != 'done'")) {
    const batchId = params[0];
    const bOrders = db.orders.filter((o: any) => o.batch_id === batchId && o.status !== 'Done');
    return { rows: [{ remaining: bOrders.length }], rowCount: 1 };
  }

  // 20. Update Batch Status
  if (lowerSql.includes('update batch set status =') && lowerSql.includes('where id = $1')) {
    const batchId = params[0];
    const bat = db.batch.find((b: any) => b.id === batchId);
    if (bat) {
      bat.status = 'selesai';
      bat.updated_at = new Date().toISOString();
      saveJsonDb(db);
      rowCount = 1;
    }
    return { rows: [], rowCount };
  }

  // 21. Select Vehicle ID from Batch
  if (lowerSql.includes('select kendaraan_id from batch where id = $1')) {
    const batchId = params[0];
    const bat = db.batch.find((b: any) => b.id === batchId);
    return { rows: bat ? [{ kendaraan_id: bat.kendaraan_id }] : [], rowCount: bat ? 1 : 0 };
  }

  // 22b. Pelanggan lookup by nama + no_hp (createManualOrder dedup)
  if (lowerSql.includes('from pelanggan') && lowerSql.includes('nama = $1') && lowerSql.includes('no_hp = $2')) {
    const matches = db.pelanggan.filter((p: any) => p.nama === params[0] && p.no_hp === params[1]);
    return { rows: matches.map((p: any) => ({ id: p.id })), rowCount: matches.length };
  }

  // 22c. Active batch for courier
  if (lowerSql.includes('from batch') && lowerSql.includes('kurir_id = $1') && lowerSql.includes("status != 'selesai'") && !lowerSql.includes('join')) {
    const kurirId = params[0];
    const batches = db.batch.filter((b: any) => b.kurir_id === kurirId && b.status !== 'selesai');
    return { rows: batches.map((b: any) => ({ id: b.id, kendaraan_id: b.kendaraan_id, status: b.status })), rowCount: batches.length };
  }

  // 22d. Kendaraan details by id
  if (lowerSql.includes('from kendaraan') && lowerSql.includes('where id = $1') && lowerSql.includes('nopol')) {
    const veh = db.kendaraan.find((k: any) => k.id === params[0]);
    return { rows: veh ? [{ nopol: veh.nopol, jenis: veh.jenis, kapasitas_berat_maks: veh.kapasitas_berat_maks }] : [], rowCount: veh ? 1 : 0 };
  }

  // 24. Finance: SUM expenses by category and month
  if (lowerSql.includes('from transaksi_keuangan') && lowerSql.includes('sum(jumlah)') && lowerSql.includes("tipe = 'outflow'")) {
    const kategori = params[0];
    const tahunBulan = params[1];
    const total = db.transaksi_keuangan
      .filter((t: any) => t.kategori === kategori && t.tipe === 'outflow' && String(t.tanggal).substring(0, 7) === tahunBulan)
      .reduce((sum: number, t: any) => sum + Number(t.jumlah), 0);
    return { rows: [{ total_expenses: total }], rowCount: 1 };
  }

  // 25. Finance: cashflow GROUP BY tipe for month
  if (lowerSql.includes('from transaksi_keuangan') && lowerSql.includes('group by tipe') && lowerSql.includes('to_char')) {
    const tahunBulan = params[0];
    const filtered = db.transaksi_keuangan.filter((t: any) => String(t.tanggal).substring(0, 7) === tahunBulan);
    const grouped: Record<string, number> = {};
    filtered.forEach((t: any) => {
      grouped[t.tipe] = (grouped[t.tipe] || 0) + Number(t.jumlah);
    });
    const resultRows = Object.entries(grouped).map(([tipe, total]) => ({ tipe, total }));
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 26. Finance: daily chart GROUP BY tanggal, tipe
  if (lowerSql.includes('from transaksi_keuangan') && lowerSql.includes('group by tanggal')) {
    const tahunBulan = params[0];
    const filtered = db.transaksi_keuangan.filter((t: any) => String(t.tanggal).substring(0, 7) === tahunBulan);
    const grouped: Record<string, Record<string, number>> = {};
    filtered.forEach((t: any) => {
      const dateStr = String(t.tanggal).substring(0, 10);
      if (!grouped[dateStr]) grouped[dateStr] = {};
      grouped[dateStr][t.tipe] = (grouped[dateStr][t.tipe] || 0) + Number(t.jumlah);
    });
    const resultRows = Object.entries(grouped).flatMap(([tanggal, types]) =>
      Object.entries(types).map(([tipe, total]) => ({ tanggal, tipe, total }))
    );
    resultRows.sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 27. Finance: period reconciliation GROUP BY tipe (BETWEEN dates)
  if (lowerSql.includes('from transaksi_keuangan') && lowerSql.includes('group by tipe') && lowerSql.includes('between')) {
    const start = params[0];
    const end = params[1];
    const filtered = db.transaksi_keuangan.filter((t: any) => {
      const d = String(t.tanggal).substring(0, 10);
      return d >= start && d <= end;
    });
    const grouped: Record<string, number> = {};
    filtered.forEach((t: any) => {
      grouped[t.tipe] = (grouped[t.tipe] || 0) + Number(t.jumlah);
    });
    const resultRows = Object.entries(grouped).map(([tipe, total]) => ({ tipe, total }));
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 28. Finance: pagu_finansial by kategori + tahun_bulan
  if (lowerSql.includes('from pagu_finansial') && lowerSql.includes('kategori = $1') && lowerSql.includes('tahun_bulan = $2')) {
    const matches = db.pagu_finansial.filter((p: any) => p.kategori === params[0] && p.tahun_bulan === params[1]);
    return { rows: matches, rowCount: matches.length };
  }

  // 29. Finance: pagu_finansial INSERT with ON CONFLICT upsert
  if (lowerSql.includes('insert into pagu_finansial') && lowerSql.includes('on conflict')) {
    const newPagu = {
      id: params[0],
      kategori: params[1],
      tahun_bulan: params[2],
      pagu_limit: Number(params[3]),
      terpakai: Number(params[4] || 0),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const existingIdx = db.pagu_finansial.findIndex((p: any) => p.kategori === newPagu.kategori && p.tahun_bulan === newPagu.tahun_bulan);
    if (existingIdx >= 0) {
      db.pagu_finansial[existingIdx].pagu_limit = newPagu.pagu_limit;
      db.pagu_finansial[existingIdx].updated_at = new Date().toISOString();
    } else {
      db.pagu_finansial.push(newPagu);
    }
    saveJsonDb(db);
    return { rows: [newPagu], rowCount: 1 };
  }

  // 30. Finance: audit_reconciliation discrepancy count
  if (lowerSql.includes('from audit_reconciliation') && lowerSql.includes('count(*)') && lowerSql.includes('discrepancy')) {
    const count = db.audit_reconciliation.filter(
      (a: any) => a.status === 'Discrepancy / Selisih Dana Operasional' && a.locked === false
    ).length;
    return { rows: [{ count }], rowCount: 1 };
  }

  // 31. Finance: audit_reconciliation INSERT with ON CONFLICT
  if (lowerSql.includes('insert into audit_reconciliation') && lowerSql.includes('on conflict')) {
    const newAudit = {
      id: params[0],
      tanggal_mulai: params[1],
      tanggal_selesai: params[2],
      saldo_digital: Number(params[3]),
      saldo_fisik: Number(params[4]),
      selisih: Number(params[5]),
      status: params[6],
      justifikasi: params[7] || null,
      locked: params[8] === true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const existingIdx = db.audit_reconciliation.findIndex((a: any) => a.id === newAudit.id);
    if (existingIdx >= 0) {
      db.audit_reconciliation[existingIdx] = { ...db.audit_reconciliation[existingIdx], ...newAudit };
    } else {
      db.audit_reconciliation.push(newAudit);
    }
    saveJsonDb(db);
    return { rows: [newAudit], rowCount: 1 };
  }

  // 32. Finance: audit_reconciliation UPDATE justification
  if (lowerSql.includes('update audit_reconciliation') && lowerSql.includes('justifikasi = $1')) {
    const audit = db.audit_reconciliation.find((a: any) => a.id === params[1]);
    if (audit) {
      audit.justifikasi = params[0];
      audit.status = 'Audited & Reconciled';
      audit.locked = true;
      audit.updated_at = new Date().toISOString();
      saveJsonDb(db);
      return { rows: [{ id: audit.id }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // 33. Finance: audit_reconciliation full list ORDER BY created_at
  if (lowerSql.includes('from audit_reconciliation') && lowerSql.includes('order by created_at')) {
    const sorted = [...db.audit_reconciliation].sort((a: any, b: any) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return { rows: sorted, rowCount: sorted.length };
  }

  // 34. Inventaris: UPDATE min_qty (safety stock configuration)
  if (lowerSql.includes('update inventaris') && lowerSql.includes('min_qty = $1')) {
    const minQty = Number(params[0]);
    const item = db.inventaris.find((i: any) => i.id === params[1]);
    if (item) {
      item.min_qty = minQty;
      item.updated_at = new Date().toISOString();
      saveJsonDb(db);
      return { rows: [{ nama: item.nama }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // 35. Transaksi_keuangan INSERT with RETURNING
  if (lowerSql.includes('insert into transaksi_keuangan') && lowerSql.includes('returning')) {
    const tipe = lowerSql.includes("'outflow'") ? 'outflow' : (lowerSql.includes("'inflow'") ? 'inflow' : params[1]);
    const newTx = {
      id: crypto.randomUUID(),
      kategori: params[0],
      tipe: typeof tipe === 'string' ? tipe : params[1],
      jumlah: Number(lowerSql.includes("'outflow'") || lowerSql.includes("'inflow'") ? params[1] : params[2]),
      keterangan: lowerSql.includes("'outflow'") ? params[2] : (lowerSql.includes("'inflow'") ? params[2] : params[3]),
      tanggal: lowerSql.includes("'outflow'") || lowerSql.includes("'inflow'") ? params[3] : params[4],
      created_at: new Date().toISOString()
    };
    if (lowerSql.includes("'inflow'")) {
      newTx.tipe = 'inflow';
      newTx.jumlah = Number(params[1]);
      newTx.keterangan = params[2];
      newTx.tanggal = params[3];
    } else if (lowerSql.includes("'outflow'")) {
      newTx.tipe = 'outflow';
      newTx.jumlah = Number(params[1]);
      newTx.keterangan = params[2];
      newTx.tanggal = params[3];
    }
    db.transaksi_keuangan.push(newTx);
    saveJsonDb(db);
    return { rows: [newTx], rowCount: 1 };
  }

  // 22. Get Courier List
  if (lowerSql.includes('from kurir r') && lowerSql.includes('left join kendaraan k')) {
    const resultRows = db.kurir.map((r: any) => {
      const k = db.kendaraan.find((veh: any) => veh.id === r.kendaraan_id);
      return {
        id: r.id,
        nama: r.nama,
        email: r.email,
        no_hp: r.no_hp,
        nopol: k ? k.nopol : null,
        jenis: k ? k.jenis : null,
        kapasitas_berat_maks: k ? k.kapasitas_berat_maks : 0,
        kendaraan_status: k ? k.status : null
      };
    });
    resultRows.sort((a: any, b: any) => a.nama.localeCompare(b.nama));
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // 23. Get Pending Orders List
  if (lowerSql.includes('from orders o') && lowerSql.includes('join pelanggan p') && lowerSql.includes("o.status = 'pending'") && lowerSql.includes('o.batch_id is null')) {
    const pending = db.orders.filter((o: any) => o.status === 'Pending' && !o.batch_id);
    const resultRows = pending.map((o: any) => {
      const p = db.pelanggan.find((c: any) => c.id === o.pelanggan_id);
      return {
        id: o.id,
        tipe: o.tipe,
        alamat_jemput: o.alamat_jemput,
        alamat_tujuan: o.alamat_tujuan,
        status: o.status,
        pelanggan_nama: p ? p.nama : '',
        pelanggan_no_hp: p ? p.no_hp : ''
      };
    });
    return { rows: resultRows, rowCount: resultRows.length };
  }

  // Catch-all: If it's a select from a single table (e.g. inventaris, pagu_finansial, transaksi_keuangan, audit_reconciliation)
  // Support custom tables
  const tables = ['inventaris', 'pagu_finansial', 'transaksi_keuangan', 'audit_reconciliation', 'offline_queue', 'kurir', 'kendaraan', 'pelanggan', 'orders', 'batch', 'geocoding_cache'];
  for (const table of tables) {
    if (lowerSql.includes(`from ${table}`) || lowerSql.includes(`into ${table}`) || lowerSql.includes(`update ${table}`)) {
      // Basic implementation for reading the table
      if (lowerSql.startsWith('select')) {
        let tableRows = [...(db[table] || [])];
        // If there's a where clause, handle simple ID or date filter
        if (lowerSql.includes('where id = $1')) {
          tableRows = tableRows.filter((r: any) => r.id === params[0]);
        } else if (lowerSql.includes('where kategori = $1 and tahun_bulan = $2')) {
          tableRows = tableRows.filter((r: any) => r.kategori === params[0] && r.tahun_bulan === params[1]);
        } else if (lowerSql.includes('where tahun_bulan = $1')) {
          tableRows = tableRows.filter((r: any) => r.tahun_bulan === params[0]);
        } else if (lowerSql.includes('where status = $1')) {
          tableRows = tableRows.filter((r: any) => r.status === params[0]);
        }

        if (lowerSql.includes('count(*)')) {
          return { rows: [{ count: tableRows.length }], rowCount: 1 };
        }

        return { rows: tableRows, rowCount: tableRows.length };
      }
      
      // Basic insert
      if (lowerSql.startsWith('insert into')) {
        // e.g. INSERT INTO inventaris (id, nama, qty, min_qty, unit) VALUES ($1, $2, $3, $4, $5)
        // We can just construct it based on parsing fields and mapping to params
        // But for simplicity, we can do it table by table.
        if (table === 'transaksi_keuangan') {
          const newTx = {
            id: crypto.randomUUID(),
            kategori: params[0],
            tipe: params[1],
            jumlah: Number(params[2]),
            keterangan: params[3] || '',
            tanggal: params[4] || new Date().toISOString().split('T')[0],
            created_at: new Date().toISOString()
          };
          db.transaksi_keuangan.push(newTx);
          saveJsonDb(db);
          return { rows: [newTx], rowCount: 1 };
        }
        
        if (table === 'pagu_finansial') {
          const newPagu = {
            id: params[0],
            kategori: params[1],
            tahun_bulan: params[2],
            pagu_limit: Number(params[3]),
            terpakai: Number(params[4] || 0),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
          // Check uniqueness
          const existingIdx = db.pagu_finansial.findIndex((p: any) => p.id === newPagu.id);
          if (existingIdx >= 0) {
            db.pagu_finansial[existingIdx] = newPagu;
          } else {
            db.pagu_finansial.push(newPagu);
          }
          saveJsonDb(db);
          return { rows: [newPagu], rowCount: 1 };
        }
        
        if (table === 'audit_reconciliation') {
          const newAudit = {
            id: params[0],
            tanggal_mulai: params[1],
            tanggal_selesai: params[2],
            saldo_digital: Number(params[3]),
            saldo_fisik: Number(params[4]),
            selisih: Number(params[5]),
            status: params[6],
            justifikasi: params[7] || null,
            locked: params[8] === true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
          const existingIdx = db.audit_reconciliation.findIndex((a: any) => a.id === newAudit.id);
          if (existingIdx >= 0) {
            db.audit_reconciliation[existingIdx] = newAudit;
          } else {
            db.audit_reconciliation.push(newAudit);
          }
          saveJsonDb(db);
          return { rows: [newAudit], rowCount: 1 };
        }

        if (table === 'offline_queue') {
          const newQueue = {
            id: crypto.randomUUID(),
            kurir_id: params[0],
            action: params[1],
            payload: typeof params[2] === 'string' ? JSON.parse(params[2]) : params[2],
            timestamp: params[3],
            synced: params[4] === true,
            created_at: new Date().toISOString()
          };
          db.offline_queue.push(newQueue);
          saveJsonDb(db);
          return { rows: [newQueue], rowCount: 1 };
        }
      }
      
      // Basic update
      if (lowerSql.startsWith('update')) {
        if (table === 'inventaris' && lowerSql.includes('min_qty = $1')) {
          // Handled above in dedicated handler
          break;
        }
        if (table === 'inventaris') {
          // UPDATE inventaris SET qty = $1, updated_at = NOW() WHERE id = $2
          const qty = Number(params[0]);
          const item = db.inventaris.find((i: any) => i.id === params[1]);
          if (item) {
            item.qty = qty;
            item.updated_at = new Date().toISOString();
            saveJsonDb(db);
            return { rows: [item], rowCount: 1 };
          }
        }
        if (table === 'pagu_finansial') {
          // UPDATE pagu_finansial SET terpakai = terpakai + $1 WHERE id = $2
          const expense = Number(params[0]);
          const pagu = db.pagu_finansial.find((p: any) => p.id === params[1]);
          if (pagu) {
            pagu.terpakai += expense;
            pagu.updated_at = new Date().toISOString();
            saveJsonDb(db);
            return { rows: [pagu], rowCount: 1 };
          }
        }
      }
    }
  }

  // Fallback return
  console.log(`[SQL Emulator] Unhandled SQL query: "${sql}". Returning empty results.`);
  return { rows: [], rowCount: 0 };
}

// Check database connection at runtime and decide whether to run on pg or fallback
const pool = {
  query: async (text: string, params?: any[]) => {
    if (useFallback) {
      return emulateSqlQuery(text, params);
    }
    try {
      if (!pgPool) throw new Error('PG Pool not initialized');
      return await pgPool.query(text, params);
    } catch (err: any) {
      if (err.code === 'ECONNREFUSED' || err.message.includes('connect')) {
        if (!useFallback) {
          console.warn('[Database] PostgreSQL connection refused! Falling back to local JSON database.');
          useFallback = true;
        }
        return emulateSqlQuery(text, params);
      }
      throw err;
    }
  },
  
  connect: async (): Promise<any> => {
    if (useFallback) {
      // Mock pool client
      return {
        query: async (text: string, params?: any[]) => emulateSqlQuery(text, params),
        release: () => {}
      };
    }
    try {
      if (!pgPool) throw new Error('PG Pool not initialized');
      const client = await pgPool.connect();
      return client;
    } catch (err: any) {
      if (err.code === 'ECONNREFUSED' || err.message.includes('connect')) {
        if (!useFallback) {
          console.warn('[Database] PostgreSQL connection refused during connect()! Falling back to local JSON database.');
          useFallback = true;
        }
        return {
          query: async (text: string, params?: any[]) => emulateSqlQuery(text, params),
          release: () => {}
        };
      }
      throw err;
    }
  },

  end: async () => {
    if (pgPool) {
      await pgPool.end();
    }
  }
};

export const query = (text: string, params?: any[]) => pool.query(text, params);

export default pool;
