"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LogisticsService = void 0;
const db_1 = __importDefault(require("../db"));
const encryption_1 = require("../utils/encryption");
const geocodingService_1 = require("./geocodingService");
const geocodingService = new geocodingService_1.GeocodingService();
class LogisticsService {
    // Average weights & volumes for planning/batching before physical weigh-in
    ESTIMATED_WEIGHT_PER_ORDER = 5.0; // kg
    ESTIMATED_VOLUME_PER_ORDER = 0.02; // m3
    CLUSTERING_RADIUS_KM = 8.0; // max radius for a geographic zone batch
    /**
     * Helper function: Haversine formula to compute distance in km
     */
    getDistanceKm(lat1, lon1, lat2, lon2) {
        const R = 6371; // Earth radius in km
        const dLat = (lat2 - lat1) * (Math.PI / 180);
        const dLon = (lon2 - lon1) * (Math.PI / 180);
        const latRad1 = lat1 * (Math.PI / 180);
        const latRad2 = lat2 * (Math.PI / 180);
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(latRad1) * Math.cos(latRad2) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }
    /**
     * FR-007: Automated Route Batching Engine
     * Clusters pending orders by proximity and assigns to available vehicles without exceeding weight/volume limits.
     * If any order cannot fit into available vehicle capacities, rolls back the batching operation and throws error.
     */
    async triggerAutoBatching() {
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            // 1. Fetch all pending orders without a batch
            const pendingOrdersRes = await client.query(`
        SELECT o.id, o.pelanggan_id, o.tipe, o.alamat_jemput, o.alamat_tujuan,
               p.nama as pelanggan_nama, p.geolocation[0] as lat, p.geolocation[1] as lng
        FROM orders o
        JOIN pelanggan p ON o.pelanggan_id = p.id
        WHERE o.status = 'Pending' AND o.batch_id IS NULL
      `);
            const pendingOrders = pendingOrdersRes.rows;
            if (pendingOrders.length === 0) {
                throw new Error('No pending orders to batch');
            }
            // 2. Fetch all available vehicles with their drivers
            const availableVehiclesRes = await client.query(`
        SELECT k.id as kendaraan_id, k.nopol, k.jenis, 
               k.kapasitas_berat_maks, k.kapasitas_volume_maks,
               r.id as kurir_id, r.nama as kurir_nama
        FROM kendaraan k
        JOIN kurir r ON r.kendaraan_id = k.id
        WHERE k.status = 'available'
      `);
            const availableVehicles = availableVehiclesRes.rows.map(v => ({
                ...v,
                kapasitas_berat_maks: parseFloat(v.kapasitas_berat_maks),
                kapasitas_volume_maks: parseFloat(v.kapasitas_volume_maks),
            }));
            // Keep track of unassigned orders and available vehicles
            let unassignedOrders = [...pendingOrders];
            const vehiclesQueue = [...availableVehicles];
            const proposedBatches = [];
            while (unassignedOrders.length > 0) {
                // If there are orders but no vehicles left, then capacity is exceeded!
                if (vehiclesQueue.length === 0) {
                    throw new Error(`Kapasitas armada tidak mencukupi untuk ${unassignedOrders.length} order.`);
                }
                // Select the next vehicle
                const vehicle = vehiclesQueue.shift();
                // Pick the first unassigned order as pivot coordinate center for clustering
                const pivotOrder = unassignedOrders[0];
                const pivotLat = parseFloat(pivotOrder.lat);
                const pivotLng = parseFloat(pivotOrder.lng);
                // Sort all unassigned orders by distance from the pivot
                const ordersWithDistance = unassignedOrders.map(order => {
                    const dist = this.getDistanceKm(pivotLat, pivotLng, parseFloat(order.lat), parseFloat(order.lng));
                    return { order, dist };
                });
                // Orders within distance threshold, sorted closest first
                const nearbyOrders = ordersWithDistance
                    .filter(item => item.dist <= this.CLUSTERING_RADIUS_KM)
                    .sort((a, b) => a.dist - b.dist);
                // Greedily fill the vehicle capacity
                let currentWeight = 0;
                let currentVolume = 0;
                const assignedToThisBatch = [];
                const remainingUnassigned = [];
                // Build list of orders that fit in this vehicle
                for (const item of nearbyOrders) {
                    const fitWeight = currentWeight + this.ESTIMATED_WEIGHT_PER_ORDER <= vehicle.kapasitas_berat_maks;
                    const fitVolume = currentVolume + this.ESTIMATED_VOLUME_PER_ORDER <= vehicle.kapasitas_volume_maks;
                    if (fitWeight && fitVolume) {
                        assignedToThisBatch.push(item.order);
                        currentWeight += this.ESTIMATED_WEIGHT_PER_ORDER;
                        currentVolume += this.ESTIMATED_VOLUME_PER_ORDER;
                    }
                    else {
                        remainingUnassigned.push(item.order);
                    }
                }
                // Add back orders that did not fit in this batch
                // plus any orders that were outside the clustering radius
                const farOrders = ordersWithDistance
                    .filter(item => item.dist > this.CLUSTERING_RADIUS_KM)
                    .map(item => item.order);
                unassignedOrders = [...remainingUnassigned, ...farOrders];
                if (assignedToThisBatch.length > 0) {
                    // Optimize route using Nearest Neighbor traversal (simplest TSP heuristic)
                    const optimizedRoute = [];
                    let currentLat = pivotLat;
                    let currentLng = pivotLng;
                    const pool = [...assignedToThisBatch];
                    while (pool.length > 0) {
                        let closestIdx = 0;
                        let minDist = Infinity;
                        for (let i = 0; i < pool.length; i++) {
                            const d = this.getDistanceKm(currentLat, currentLng, parseFloat(pool[i].lat), parseFloat(pool[i].lng));
                            if (d < minDist) {
                                minDist = d;
                                closestIdx = i;
                            }
                        }
                        const nextOrder = pool.splice(closestIdx, 1)[0];
                        optimizedRoute.push(nextOrder);
                        currentLat = parseFloat(nextOrder.lat);
                        currentLng = parseFloat(nextOrder.lng);
                    }
                    // Create the batch in the database
                    const batchRes = await client.query(`INSERT INTO batch (kendaraan_id, kurir_id, status)
             VALUES ($1, $2, 'terjadwal') RETURNING id`, [vehicle.kendaraan_id, vehicle.kurir_id]);
                    const batchId = batchRes.rows[0].id;
                    // Lock the vehicle status as 'bertugas'
                    await client.query(`UPDATE kendaraan SET status = 'bertugas' WHERE id = $1`, [vehicle.kendaraan_id]);
                    // Update orders with batch_id and route_sequence
                    const batchOrdersProposed = [];
                    for (let i = 0; i < optimizedRoute.length; i++) {
                        const ord = optimizedRoute[i];
                        const seq = i + 1;
                        await client.query(`UPDATE orders SET batch_id = $1, route_sequence = $2 WHERE id = $3`, [batchId, seq, ord.id]);
                        // Decrypt address for the response proposal
                        batchOrdersProposed.push({
                            order_id: ord.id,
                            pelanggan_nama: ord.pelanggan_nama,
                            alamat_jemput: (0, encryption_1.decrypt)(ord.alamat_jemput),
                            alamat_tujuan: (0, encryption_1.decrypt)(ord.alamat_tujuan),
                            route_sequence: seq,
                        });
                    }
                    proposedBatches.push({
                        batch_id: batchId,
                        kendaraan_id: vehicle.kendaraan_id,
                        kendaraan_nopol: vehicle.nopol,
                        kurir_id: vehicle.kurir_id,
                        kurir_nama: vehicle.kurir_nama,
                        total_berat: currentWeight,
                        total_volume: currentVolume,
                        orders: batchOrdersProposed,
                    });
                }
            }
            await client.query('COMMIT');
            return {
                message: `Semua order tertampung dalam ${proposedBatches.length} batch`,
                batches: proposedBatches,
            };
        }
        catch (err) {
            await client.query('ROLLBACK');
            throw err;
        }
        finally {
            client.release();
        }
    }
    /**
     * FR-001: Display efficient sorted route lists for driver
     * strictly complies with Indonesian Privacy Law (UU PDP No. 27/2022) by decrypting details only in application layer.
     */
    async getDriverManifest(kurirId) {
        // 1. Fetch orders in active batches assigned to this driver, ordered by optimized route sequence
        const result = await db_1.default.query(`
      SELECT b.id as batch_id, b.status as batch_status,
             o.id as order_id, o.status as order_status, o.tipe, 
             o.alamat_jemput, o.alamat_tujuan, o.route_sequence, o.berat_input,
             p.nama as pelanggan_nama, p.no_hp as pelanggan_no_hp,
             k.nopol as kendaraan_nopol, k.kapasitas_berat_maks, k.kapasitas_volume_maks
      FROM batch b
      JOIN kendaraan k ON b.kendaraan_id = k.id
      JOIN orders o ON o.batch_id = b.id
      JOIN pelanggan p ON o.pelanggan_id = p.id
      WHERE b.kurir_id = $1 AND b.status != 'selesai'
      ORDER BY o.route_sequence ASC
    `, [kurirId]);
        if (result.rows.length === 0) {
            return { message: 'No active route manifest found for this driver' };
        }
        // 2. Fetch current total weight in the batch (FR-002: vehicle payload progress indicator)
        const activeBatchId = result.rows[0].batch_id;
        const currentPayloadRes = await db_1.default.query(`
      SELECT COALESCE(SUM(berat_input), 0) as current_weight
      FROM orders
      WHERE batch_id = $1 AND status = 'Done'
    `, [activeBatchId]);
        const currentWeight = parseFloat(currentPayloadRes.rows[0].current_weight);
        const kapasitasBeratMaks = parseFloat(result.rows[0].kapasitas_berat_maks);
        // Decrypt sensitive customer PII for display
        const ordersDecrypted = result.rows.map(row => ({
            order_id: row.order_id,
            order_status: row.order_status,
            tipe: row.tipe,
            route_sequence: row.route_sequence,
            berat_input: row.berat_input ? parseFloat(row.berat_input) : null,
            pelanggan_nama: row.pelanggan_nama,
            pelanggan_no_hp: (0, encryption_1.decrypt)(row.pelanggan_no_hp),
            alamat_jemput: (0, encryption_1.decrypt)(row.alamat_jemput),
            alamat_tujuan: (0, encryption_1.decrypt)(row.alamat_tujuan),
        }));
        return {
            batch_id: activeBatchId,
            batch_status: result.rows[0].batch_status,
            kendaraan_nopol: result.rows[0].kendaraan_nopol,
            capacity: {
                max_weight_kg: kapasitasBeratMaks,
                current_weight_kg: currentWeight,
                percent_used: Math.round((currentWeight / kapasitasBeratMaks) * 100),
            },
            orders: ordersDecrypted,
        };
    }
    /**
     * FR-004: Status update to "Done" (Confirm pickup) with weight validation (FR-002)
     */
    async confirmPickup(orderId, kurirId, beratKg) {
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            // 1. Fetch current order info, ensuring it belongs to this driver
            const orderCheck = await client.query(`
        SELECT o.id, o.batch_id, o.status, b.status as batch_status, k.kapasitas_berat_maks
        FROM orders o
        JOIN batch b ON o.batch_id = b.id
        JOIN kendaraan k ON b.kendaraan_id = k.id
        WHERE o.id = $1 AND b.kurir_id = $2
      `, [orderId, kurirId]);
            if (orderCheck.rows.length === 0) {
                throw new Error('Order not found or not assigned to this driver');
            }
            const order = orderCheck.rows[0];
            if (order.status !== 'Arrived' && order.status !== 'On Route' && order.status !== 'Pending') {
                throw new Error(`Cannot update pickup: Order status is currently ${order.status}`);
            }
            // 2. Calculate what the new payload weight would be (excluding this order's current weight, if any)
            const currentPayloadRes = await client.query(`
        SELECT COALESCE(SUM(berat_input), 0) as current_weight
        FROM orders
        WHERE batch_id = $1 AND status = 'Done' AND id != $2
      `, [order.batch_id, orderId]);
            const currentWeight = parseFloat(currentPayloadRes.rows[0].current_weight);
            const maxWeightCapacity = parseFloat(order.kapasitas_berat_maks);
            const newTotal = currentWeight + beratKg;
            // FR-002 payload limit check
            if (newTotal > maxWeightCapacity) {
                throw new Error(`Muatan melebihi kapasitas. Kapasitas tersisa: ${(maxWeightCapacity - currentWeight).toFixed(2)}kg. Input: ${beratKg}kg.`);
            }
            // 3. Update order status to 'Done' (Confirm pickup) and save physical weight input
            await client.query(`
        UPDATE orders
        SET status = 'Done', berat_input = $1, updated_at = NOW()
        WHERE id = $2
      `, [beratKg, orderId]);
            // 4. If all orders in the batch are Done, set batch status to 'selesai' and release vehicle status
            const remainingOrdersRes = await client.query(`
        SELECT COUNT(*) as remaining
        FROM orders
        WHERE batch_id = $1 AND status != 'Done'
      `, [order.batch_id]);
            const remaining = parseInt(remainingOrdersRes.rows[0].remaining);
            if (remaining === 0) {
                await client.query(`
          UPDATE batch SET status = 'selesai', updated_at = NOW() WHERE id = $1
        `, [order.batch_id]);
                const kendaraanIdRes = await client.query(`
          SELECT kendaraan_id FROM batch WHERE id = $1
        `, [order.batch_id]);
                const kendaraanId = kendaraanIdRes.rows[0].kendaraan_id;
                await client.query(`
          UPDATE kendaraan SET status = 'available', updated_at = NOW() WHERE id = $1
        `, [kendaraanId]);
            }
            await client.query('COMMIT');
            return {
                message: 'Order picked up successfully',
                new_payload_weight_kg: newTotal,
                capacity_status: {
                    max_weight_kg: maxWeightCapacity,
                    current_weight_kg: newTotal,
                    percent_used: Math.round((newTotal / maxWeightCapacity) * 100),
                }
            };
        }
        catch (err) {
            await client.query('ROLLBACK');
            throw err;
        }
        finally {
            client.release();
        }
    }
}
exports.LogisticsService = LogisticsService;
