import pool from '../db';
import { encrypt, decrypt } from '../utils/encryption';
import { GeocodingService } from './geocodingService';
import crypto from 'crypto';

export interface Order {
  id: string;
  pelanggan_id: string;
  status: string;
  tipe: string;
  berat_input?: number;
  batch_id?: string;
  alamat_jemput: string;
  alamat_tujuan: string;
  route_sequence: number;
}

const geocodingService = new GeocodingService();

export class LogisticsService {
  // Clustering threshold in kilometers (regional zoning)
  private readonly CLUSTERING_RADIUS_KM = 8.0;

  /**
   * Helper function: Haversine formula to compute distance in km
   */
  private getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Earth radius in km
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    
    const latRad1 = lat1 * (Math.PI / 180);
    const latRad2 = lat2 * (Math.PI / 180);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(latRad1) * Math.cos(latRad2) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * FR-004: Manual data entry form for Admin to record Customer details
   * Automatically resolves coordinates and caches them to avoid API cost (DC-004)
   * Encrypts PII for Indonesian PDP Law No. 27/2022 compliance
   */
  async createManualOrder(data: {
    nama: string;
    no_hp: string;
    alamat_lengkap: string;
    tipe: 'pickup' | 'delivery';
  }): Promise<any> {
    const { nama, no_hp, alamat_lengkap, tipe } = data;

    // 1. Geocode the address to coordinates (caching handled in service)
    const coords = await geocodingService.geocode(alamat_lengkap);

    // 2. Encrypt sensitive information for PDP compliance
    const encryptedNoHp = encrypt(no_hp);
    const encryptedAlamat = encrypt(alamat_lengkap);
    const encryptedAlamatTujuan = encrypt(tipe === 'pickup' ? 'Laundro Truck Outlet Hub' : alamat_lengkap);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 3. Create or find Customer record
      let customerId: string;
      const existingCust = await client.query(
        'SELECT id FROM pelanggan WHERE nama = $1 AND no_hp = $2',
        [nama, encryptedNoHp]
      );

      if (existingCust.rows.length > 0) {
        customerId = existingCust.rows[0].id;
      } else {
        const newCustRes = await client.query(
          `INSERT INTO pelanggan (nama, no_hp, alamat_lengkap, geolocation)
           VALUES ($1, $2, $3, point($4, $5)) RETURNING id`,
          [nama, encryptedNoHp, encryptedAlamat, coords.lat, coords.lng]
        );
        customerId = newCustRes.rows[0].id;
      }

      // 4. Create the Order
      const orderRes = await client.query(
        `INSERT INTO orders (pelanggan_id, status, tipe, alamat_jemput, alamat_tujuan)
         VALUES ($1, 'Pending', $2, $3, $4) RETURNING id`,
        [customerId, tipe, encryptedAlamat, encryptedAlamatTujuan]
      );

      await client.query('COMMIT');
      return {
        order_id: orderRes.rows[0].id,
        customer_id: customerId,
        coords
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * FR-005: "Generate Batch/Rute" groups new manual orders into assignments
   * Groups orders by proximity (zoning) and applies the Nearest Neighbor routing algorithm.
   * Note: As per MVP requirements, there is NO weight/payload validation on vehicles during collection.
   */
  async generateBatches(): Promise<{ message: string; batch_count: number }> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Fetch pending orders
      const pendingRes = await client.query(`
        SELECT o.id, o.pelanggan_id, o.tipe, o.alamat_jemput, o.alamat_tujuan,
               p.nama as pelanggan_nama, p.geolocation[0] as lat, p.geolocation[1] as lng
        FROM orders o
        JOIN pelanggan p ON o.pelanggan_id = p.id
        WHERE o.status = 'Pending' AND o.batch_id IS NULL
      `);

      const pending = pendingRes.rows;
      if (pending.length === 0) {
        throw new Error('No pending orders available to batch');
      }

      // 2. Fetch available vehicles and drivers
      const vehiclesRes = await client.query(`
        SELECT k.id as kendaraan_id, k.nopol, k.jenis, r.id as kurir_id, r.nama as kurir_nama
        FROM kendaraan k
        JOIN kurir r ON r.kendaraan_id = k.id
        WHERE k.status = 'available'
      `);

      const vehicles = vehiclesRes.rows;
      if (vehicles.length === 0) {
        throw new Error('No available vehicles/drivers to perform collection');
      }

      let unassigned = [...pending];
      const vehicleQueue = [...vehicles];
      let batchCount = 0;

      while (unassigned.length > 0 && vehicleQueue.length > 0) {
        const vehicle = vehicleQueue.shift()!;
        
        // Pivot around the first unassigned order
        const pivot = unassigned[0];
        const pivotLat = parseFloat(pivot.lat);
        const pivotLng = parseFloat(pivot.lng);

        // Filter and sort orders within proximity threshold (zoning)
        const inZone = unassigned
          .map(o => ({
            order: o,
            dist: this.getDistanceKm(pivotLat, pivotLng, parseFloat(o.lat), parseFloat(o.lng))
          }))
          .filter(x => x.dist <= this.CLUSTERING_RADIUS_KM)
          .sort((a, b) => a.dist - b.dist);

        if (inZone.length === 0) {
          continue;
        }

        // Group these orders into a batch
        const assignedOrders = inZone.map(x => x.order);
        
        // Remove assigned orders from unassigned pool
        const assignedIds = new Set(assignedOrders.map(o => o.id));
        unassigned = unassigned.filter(o => !assignedIds.has(o.id));

        // Create Route Batch
        const batchRes = await client.query(
          `INSERT INTO batch (kendaraan_id, kurir_id, status)
           VALUES ($1, $2, 'terjadwal') RETURNING id`,
          [vehicle.kendaraan_id, vehicle.kurir_id]
        );
        const batchId = batchRes.rows[0].id;

        // Set Vehicle to bertugas
        await client.query(
          'UPDATE kendaraan SET status = \'bertugas\' WHERE id = $1',
          [vehicle.kendaraan_id]
        );

        // Sort assigned orders using Nearest Neighbor heuristic (simplest path sequence)
        const path: any[] = [];
        let currentLat = pivotLat;
        let currentLng = pivotLng;
        const tempPool = [...assignedOrders];

        while (tempPool.length > 0) {
          let closestIdx = 0;
          let minDist = Infinity;
          for (let i = 0; i < tempPool.length; i++) {
            const d = this.getDistanceKm(currentLat, currentLng, parseFloat(tempPool[i].lat), parseFloat(tempPool[i].lng));
            if (d < minDist) {
              minDist = d;
              closestIdx = i;
            }
          }
          const next = tempPool.splice(closestIdx, 1)[0];
          path.push(next);
          currentLat = parseFloat(next.lat);
          currentLng = parseFloat(next.lng);
        }

        // Update orders in batch with route sequence & status 'On Route'
        for (let i = 0; i < path.length; i++) {
          const ord = path[i];
          const seq = i + 1;
          await client.query(
            `UPDATE orders 
             SET batch_id = $1, route_sequence = $2, status = 'On Route', updated_at = CURRENT_TIMESTAMP
             WHERE id = $3`,
            [batchId, seq, ord.id]
          );
        }

        batchCount++;
      }

      await client.query('COMMIT');
      return {
        message: `Successfully generated ${batchCount} route batches.`,
        batch_count: batchCount
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * FR-001: Displays efficient sorted route lists for driver
   * FR-002: Google Maps links for native external navigation
   * Complies with Indonesian Privacy Law No. 27/2022 (decrypts only in app memory)
   */
  async getDriverManifest(kurirId: string): Promise<any> {
    // 1. Fetch active batch
    const activeBatchRes = await pool.query(
      `SELECT id, kendaraan_id, status FROM batch 
       WHERE kurir_id = $1 AND status != 'selesai'`,
      [kurirId]
    );

    if (activeBatchRes.rows.length === 0) {
      return { message: 'No active route manifest found for this courier' };
    }

    const batch = activeBatchRes.rows[0];

    // 2. Fetch vehicle details
    const vehicleRes = await pool.query(
      'SELECT nopol, jenis, kapasitas_berat_maks FROM kendaraan WHERE id = $1',
      [batch.kendaraan_id]
    );
    const vehicle = vehicleRes.rows[0];

    // 3. Fetch orders inside the batch sorted by route_sequence
    const ordersRes = await pool.query(`
      SELECT o.id, o.status, o.tipe, o.alamat_jemput, o.alamat_tujuan, o.route_sequence, o.berat_input,
             p.nama as pelanggan_nama, p.no_hp as pelanggan_no_hp, p.geolocation[0] as lat, p.geolocation[1] as lng
      FROM orders o
      JOIN pelanggan p ON o.pelanggan_id = p.id
      WHERE o.batch_id = $1
      ORDER BY o.route_sequence ASC
    `, [batch.id]);

    // Decrypt details for display in the courier dashboard
    const orders = ordersRes.rows.map(row => {
      const lat = parseFloat(row.lat);
      const lng = parseFloat(row.lng);
      return {
        id: row.id,
        status: row.status,
        tipe: row.tipe,
        route_sequence: row.route_sequence,
        berat_input: row.berat_input ? parseFloat(row.berat_input) : null,
        pelanggan_nama: row.pelanggan_nama,
        pelanggan_no_hp: decrypt(row.pelanggan_no_hp),
        alamat_jemput: decrypt(row.alamat_jemput),
        alamat_tujuan: decrypt(row.alamat_tujuan),
        lat,
        lng,
        // FR-002: Shortcut link to external Google Maps navigation
        google_maps_link: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
      };
    });

    // 4. Calculate actual outlet weight details (updated at the hub)
    const weightRes = await pool.query(
      `SELECT COALESCE(SUM(berat_input), 0) as total_weight
       FROM orders WHERE batch_id = $1`,
      [batch.id]
    );
    const totalWeight = parseFloat(weightRes.rows[0].total_weight);

    return {
      batch_id: batch.id,
      batch_status: batch.status,
      nopol: vehicle.nopol,
      jenis: vehicle.jenis,
      kapasitas_berat_maks: parseFloat(vehicle.kapasitas_berat_maks),
      total_weight_outlet: totalWeight,
      orders
    };
  }

  /**
   * FR-003: Update order status ("Arrived", "Done") by Courier instantly
   * Edge Case 3: Rollback protection for accidental "Arrived" clicks.
   */
  async updateOrderStatus(orderId: string, status: string, timestamp?: string): Promise<any> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Fetch current order status
      const ordRes = await client.query(
        'SELECT status, batch_id FROM orders WHERE id = $1',
        [orderId]
      );
      if (ordRes.rows.length === 0) {
        throw new Error('Order not found');
      }

      const ord = ordRes.rows[0];

      // Edge Case 3: If status is 'Arrived', block rollback to 'On Route' or 'Pending'
      if (ord.status === 'Arrived' && (status === 'On Route' || status === 'Pending')) {
        throw new Error('Cannot roll back status once Courier has Arrived. Contact Admin for corrections.');
      }

      // Update order status
      const updateTime = timestamp ? new Date(timestamp) : new Date();
      await client.query(
        'UPDATE orders SET status = $1, updated_at = $2 WHERE id = $3',
        [status, updateTime, orderId]
      );

      // Check if all orders in this batch are completed ('Done' or 'Cancelled')
      if (ord.batch_id) {
        const batchOrdersRes = await client.query(
          'SELECT status FROM orders WHERE batch_id = $1',
          [ord.batch_id]
        );
        const batchOrders = batchOrdersRes.rows;
        
        const allFinished = batchOrders.every((o: any) => o.status === 'Done' || o.status === 'Cancelled' || o.status === 'Bermasalah');
        
        if (allFinished) {
          // Set batch to selesai
          await client.query(
            'UPDATE batch SET status = \'selesai\', updated_at = CURRENT_TIMESTAMP WHERE id = $1',
            [ord.batch_id]
          );

          // Release vehicle
          const batchRes = await client.query(
            'SELECT kendaraan_id FROM batch WHERE id = $1',
            [ord.batch_id]
          );
          if (batchRes.rows.length > 0) {
            await client.query(
              'UPDATE kendaraan SET status = \'available\', updated_at = CURRENT_TIMESTAMP WHERE id = $1',
              [batchRes.rows[0].kendaraan_id]
            );
          }
        }
      }

      await client.query('COMMIT');
      return { success: true, message: `Status updated to ${status} successfully.` };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Edge Case 2: Order Cancellation by Admin while Courier is "On Route"
   * Removes order from batch, marks it Cancelled, and recalculates remaining batch sequences using Nearest Neighbor.
   */
  async cancelOrder(orderId: string): Promise<any> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Fetch order details
      const ordRes = await client.query(
        'SELECT batch_id, status FROM orders WHERE id = $1',
        [orderId]
      );
      if (ordRes.rows.length === 0) {
        throw new Error('Order not found');
      }

      const ord = ordRes.rows[0];
      const batchId = ord.batch_id;

      // 2. Mark order as Cancelled and unassign batch
      await client.query(
        `UPDATE orders 
         SET status = 'Cancelled', batch_id = NULL, route_sequence = 0, updated_at = CURRENT_TIMESTAMP 
         WHERE id = $1`,
        [orderId]
      );

      // 3. Recalculate remaining batch route sequence
      if (batchId) {
        // Get remaining orders in batch
        const remainingRes = await client.query(`
          SELECT o.id, p.geolocation[0] as lat, p.geolocation[1] as lng
          FROM orders o
          JOIN pelanggan p ON o.pelanggan_id = p.id
          WHERE o.batch_id = $1 AND o.status != 'Cancelled'
          ORDER BY o.route_sequence ASC
        `, [batchId]);

        const remaining = remainingRes.rows;
        if (remaining.length > 0) {
          // Let's use the first remaining coordinate as the new starting coordinate
          let currentLat = parseFloat(remaining[0].lat);
          let currentLng = parseFloat(remaining[0].lng);
          const tempPool = [...remaining];
          const path: any[] = [];

          while (tempPool.length > 0) {
            let closestIdx = 0;
            let minDist = Infinity;
            for (let i = 0; i < tempPool.length; i++) {
              const d = this.getDistanceKm(currentLat, currentLng, parseFloat(tempPool[i].lat), parseFloat(tempPool[i].lng));
              if (d < minDist) {
                minDist = d;
                closestIdx = i;
              }
            }
            const next = tempPool.splice(closestIdx, 1)[0];
            path.push(next);
            currentLat = parseFloat(next.lat);
            currentLng = parseFloat(next.lng);
          }

          // Update remaining orders with new sequences
          for (let i = 0; i < path.length; i++) {
            await client.query(
              'UPDATE orders SET route_sequence = $1 WHERE id = $2',
              [i + 1, path[i].id]
            );
          }
        } else {
          // If no orders left, mark batch completed and vehicle available
          await client.query(
            'UPDATE batch SET status = \'selesai\', updated_at = CURRENT_TIMESTAMP WHERE id = $1',
            [batchId]
          );

          const batchRes = await client.query(
            'SELECT kendaraan_id FROM batch WHERE id = $1',
            [batchId]
          );
          if (batchRes.rows.length > 0) {
            await client.query(
              'UPDATE kendaraan SET status = \'available\', updated_at = CURRENT_TIMESTAMP WHERE id = $1',
              [batchRes.rows[0].kendaraan_id]
            );
          }
        }
      }

      await client.query('COMMIT');
      return { success: true, message: 'Order cancelled, routing manifest recalculated.' };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Edge Case 3 (Accidental Click override): Admin intervenes and forces status correction.
   * Logs this event as an "Operational Anomaly".
   */
  async forceOrderStatus(orderId: string, status: string, notes: string): Promise<any> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Update status
      await client.query(
        'UPDATE orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [status, orderId]
      );

      // Log to admin audit log as anomaly
      const actionDetails = JSON.stringify({
        message: 'Accidental click correction',
        anomaly: 'Accidental click corrected by Admin',
        forced_status: status,
        notes
      });

      await client.query(
        `INSERT INTO offline_queue (kurir_id, action, payload, timestamp, synced)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP, TRUE)`,
        [crypto.randomUUID(), 'Operational Anomaly', actionDetails]
      );

      await client.query('COMMIT');
      return { success: true, message: 'Forced status updated and logged as Operational Anomaly.' };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Edge Case 1: Synchronize offline queue updates from Courier app
   */
  async syncOfflineQueue(kurirId: string, queue: any[]): Promise<any> {
    let syncCount = 0;
    const errors: string[] = [];

    // Sort queue by original timestamp to ensure chronological status transitions
    const sortedQueue = [...queue].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    for (const item of sortedQueue) {
      try {
        if (item.action === 'update_status') {
          await this.updateOrderStatus(item.payload.orderId, item.payload.status, item.timestamp);
          syncCount++;
        }
      } catch (err: any) {
        console.error(`Sync error for item: ${JSON.stringify(item)} - ${err.message}`);
        errors.push(err.message);
      }
    }

    return {
      success: true,
      synced_items_count: syncCount,
      errors
    };
  }

  /**
   * Admin: Post-processing weight update at outlet
   */
  async updateOutletWeight(orderId: string, weight: number): Promise<any> {
    const res = await pool.query(
      `UPDATE orders SET berat_input = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $2 RETURNING id`,
      [weight, orderId]
    );

    if (res.rows.length === 0) {
      throw new Error('Order not found');
    }

    return { success: true, message: 'Order weight updated at outlet.' };
  }

  /**
   * Fetches list of all drivers and their associated vehicles
   */
  async getKurirList(): Promise<any[]> {
    const res = await pool.query(`
      SELECT r.id, r.nama, r.email, r.no_hp,
             k.nopol, k.jenis, k.kapasitas_berat_maks, k.status as kendaraan_status
      FROM kurir r
      LEFT JOIN kendaraan k ON r.kendaraan_id = k.id
      ORDER BY r.nama ASC
    `);
    
    return res.rows.map(row => ({
      ...row,
      no_hp: decrypt(row.no_hp),
    }));
  }

  /**
   * Fetches all pending, unbatched orders
   */
  async getPendingOrders(): Promise<any[]> {
    const res = await pool.query(`
      SELECT o.id, o.tipe, o.alamat_jemput, o.alamat_tujuan, o.status,
             p.nama as pelanggan_nama, p.no_hp as pelanggan_no_hp
      FROM orders o
      JOIN pelanggan p ON o.pelanggan_id = p.id
      WHERE o.status = 'Pending' AND o.batch_id IS NULL
      ORDER BY o.created_at DESC
    `);
    
    return res.rows.map(row => ({
      ...row,
      alamat_jemput: decrypt(row.alamat_jemput),
      alamat_tujuan: decrypt(row.alamat_tujuan),
      pelanggan_no_hp: decrypt(row.pelanggan_no_hp),
    }));
  }

  /**
   * Re-seeds the database directly from API trigger for easy UI testing
   */
  async resetDatabase(): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      console.log('[API Reset] Clearing old data...');
      await client.query('TRUNCATE notifikasi, laporan_kendala, orders, batch, kurir, pelanggan, kendaraan, inventaris, pagu_finansial, transaksi_keuangan, audit_reconciliation, offline_queue CASCADE');

      console.log('[API Reset] Seeding kendaraan...');
      const vehicleIds: string[] = [];
      const vehicles = [
        { nopol: 'B 1234 ABC', jenis: 'motor', kapasitas_berat_maks: 25.00, kapasitas_volume_maks: 0.10, status: 'available' },
        { nopol: 'B 5678 DEF', jenis: 'motor', kapasitas_berat_maks: 25.00, kapasitas_volume_maks: 0.10, status: 'available' },
        { nopol: 'B 9012 GHI', jenis: 'motor', kapasitas_berat_maks: 25.00, kapasitas_volume_maks: 0.10, status: 'available' },
        { nopol: 'B 3456 JKL', jenis: 'mobil', kapasitas_berat_maks: 200.00, kapasitas_volume_maks: 1.50, status: 'available' },
      ];
      for (const v of vehicles) {
        const res = await client.query(
          `INSERT INTO kendaraan (nopol, jenis, kapasitas_berat_maks, kapasitas_volume_maks, status)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [v.nopol, v.jenis, v.kapasitas_berat_maks, v.kapasitas_volume_maks, v.status]
        );
        vehicleIds.push(res.rows[0].id);
      }

      console.log('[API Reset] Seeding kurir...');
      const passwordHash = '$2a$10$7vN34oYF2ZfQG6bC2v1iPeA0r9j7j8cZk3WfG5c5v6B6D1a3s2W3.'; // mock bcrypt hash
      const drivers = [
        { nama: 'Budi Santoso', no_hp: encrypt('081234567890'), email: 'budi@laundrotruck.com', kendaraan_id: vehicleIds[0] },
        { nama: 'Joko Widodo', no_hp: encrypt('082345678901'), email: 'joko@laundrotruck.com', kendaraan_id: vehicleIds[1] },
        { nama: 'Andi Wijaya', no_hp: encrypt('083456789012'), email: 'andi@laundrotruck.com', kendaraan_id: vehicleIds[2] },
        { nama: 'Siti Rahma', no_hp: encrypt('084567890123'), email: 'siti@laundrotruck.com', kendaraan_id: vehicleIds[3] },
      ];
      for (const d of drivers) {
        await client.query(
          `INSERT INTO kurir (nama, no_hp, email, password_hash, kendaraan_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [d.nama, d.no_hp, d.email, passwordHash, d.kendaraan_id]
        );
      }

      console.log('[API Reset] Seeding pelanggan...');
      const customers = [
        { nama: 'Rian Ekky', no_hp: encrypt('085678901234'), alamat: encrypt('Jl. Kemang Raya No. 10, Jakarta Selatan'), lat: -6.2738, lng: 106.8206 },
        { nama: 'Indah Permata', no_hp: encrypt('086789012345'), alamat: encrypt('Jl. Bangka Raya No. 5, Jakarta Selatan'), lat: -6.2715, lng: 106.8190 },
        { nama: 'Bambang Pamungkas', no_hp: encrypt('087890123456'), alamat: encrypt('Jl. Ampera Raya No. 12, Jakarta Selatan'), lat: -6.2801, lng: 106.8215 },
        { nama: 'Clara Shinta', no_hp: encrypt('088901234567'), alamat: encrypt('Jl. Teuku Umar No. 8, Menteng, Jakarta Pusat'), lat: -6.1915, lng: 106.8315 },
        { nama: 'Dewi Lestari', no_hp: encrypt('089012345678'), alamat: encrypt('Jl. Cikini Raya No. 24, Menteng, Jakarta Pusat'), lat: -6.1985, lng: 106.8385 },
        { nama: 'Eko Patrio', no_hp: encrypt('089123456789'), alamat: encrypt('Jl. Kebon Jeruk Raya No. 50, Jakarta Barat'), lat: -6.1906, lng: 106.7642 },
        { nama: 'Ferry Salim', no_hp: encrypt('089234567890'), alamat: encrypt('Jl. Arjuna Utara No. 15, Kebon Jeruk, Jakarta Barat'), lat: -6.1880, lng: 106.7610 },
      ];
      const customerIds: string[] = [];
      for (const c of customers) {
        const res = await client.query(
          `INSERT INTO pelanggan (nama, no_hp, alamat_lengkap, geolocation)
           VALUES ($1, $2, $3, point($4, $5)) RETURNING id`,
          [c.nama, c.no_hp, c.alamat, c.lat, c.lng]
        );
        customerIds.push(res.rows[0].id);
      }

      console.log('[API Reset] Seeding orders...');
      const orders = [
        { pelanggan_id: customerIds[0], tipe: 'pickup', alamat_jemput: encrypt('Jl. Kemang Raya No. 10, Jakarta Selatan'), alamat_tujuan: encrypt('Laundro Truck Hub South') },
        { pelanggan_id: customerIds[1], tipe: 'pickup', alamat_jemput: encrypt('Jl. Bangka Raya No. 5, Jakarta Selatan'), alamat_tujuan: encrypt('Laundro Truck Hub South') },
        { pelanggan_id: customerIds[2], tipe: 'pickup', alamat_jemput: encrypt('Jl. Ampera Raya No. 12, Jakarta Selatan'), alamat_tujuan: encrypt('Laundro Truck Hub South') },
        { pelanggan_id: customerIds[3], tipe: 'pickup', alamat_jemput: encrypt('Jl. Teuku Umar No. 8, Menteng, Jakarta Pusat'), alamat_tujuan: encrypt('Laundro Truck Hub Central') },
        { pelanggan_id: customerIds[4], tipe: 'pickup', alamat_jemput: encrypt('Jl. Cikini Raya No. 24, Menteng, Jakarta Pusat'), alamat_tujuan: encrypt('Laundro Truck Hub Central') },
        { pelanggan_id: customerIds[5], tipe: 'pickup', alamat_jemput: encrypt('Jl. Kebon Jeruk Raya No. 50, Jakarta Barat'), alamat_tujuan: encrypt('Laundro Truck Hub West') },
        { pelanggan_id: customerIds[6], tipe: 'pickup', alamat_jemput: encrypt('Jl. Arjuna Utara No. 15, Kebon Jeruk, Jakarta Barat'), alamat_tujuan: encrypt('Laundro Truck Hub West') },
      ];
      for (const o of orders) {
        await client.query(
          `INSERT INTO orders (pelanggan_id, status, tipe, alamat_jemput, alamat_tujuan)
           VALUES ($1, 'Pending', $2, $3, $4)`,
          [o.pelanggan_id, o.tipe, o.alamat_jemput, o.alamat_tujuan]
        );
      }
      
      await client.query('COMMIT');
      console.log('[API Reset] Database reset successfully!');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
