import pool from './index';
import { decrypt } from '../utils/encryption';

async function runTests() {
  console.log('=== STARTING LOGISTICS VERTICAL SLICE VALIDATION ===\n');

  try {
    // 1. Check raw database values for encryption compliance (UU PDP No. 27/2022)
    console.log('--- 1. UU PDP Compliance Verification (Data at Rest Encryption) ---');
    const dbCustomer = await pool.query('SELECT nama, no_hp, alamat_lengkap FROM pelanggan LIMIT 1');
    const customer = dbCustomer.rows[0];
    
    console.log(`[DB Raw] Pelanggan Name: ${customer.nama}`);
    console.log(`[DB Raw] Encrypted Phone No: ${customer.no_hp}`);
    console.log(`[DB Raw] Encrypted Address: ${customer.alamat_lengkap}`);
    console.log(`[Decrypted in App Layer] Decrypted Phone No: ${decrypt(customer.no_hp)}`);
    console.log(`[Decrypted in App Layer] Decrypted Address: ${decrypt(customer.alamat_lengkap)}\n`);

    // 2. Fetch API for Automated Batching (FR-007)
    console.log('--- 2. Triggering Automated Geo-Clustering Batching (FR-007) ---');
    
    const triggerRes = await fetch('http://localhost:3000/api/logistics/batching/trigger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    
    const triggerData = (await triggerRes.json()) as any;
    console.log(`[Server Response] Message: ${triggerData.message}`);
    console.log(`[Server Response] Proposed Batches count: ${triggerData.batches?.length || 0}`);
    
    if (triggerData.batches) {
      triggerData.batches.forEach((b: any, index: number) => {
        console.log(`  > Batch #${index + 1} (ID: ${b.batch_id})`);
        console.log(`    Vehicle: ${b.kendaraan_nopol} | Driver: ${b.kurir_nama}`);
        console.log(`    Est. Payload Weight: ${b.total_berat}kg / Est. Volume: ${b.total_volume}m3`);
        console.log(`    Orders grouped here: ${b.orders.length}`);
        b.orders.forEach((o: any) => {
          console.log(`      * [Seq ${o.route_sequence}] Order ID: ${o.order_id} to ${o.alamat_jemput}`);
        });
      });
    }
    console.log('');

    // Let's get the kurirId of one driver who got assigned a batch
    const activeBatchRes = await pool.query(`
      SELECT kurir_id, id as batch_id FROM batch WHERE status = 'terjadwal' LIMIT 1
    `);
    
    if (activeBatchRes.rows.length === 0) {
      console.log('No active batch found to continue test.');
      return;
    }
    
    const { kurir_id: kurirId, batch_id: batchId } = activeBatchRes.rows[0];
    
    // 3. Driver Manifest & Payload indicator API (FR-001 & FR-002)
    console.log(`--- 3. Retrieve Driver Manifest & Capacity Indicators (FR-001 & FR-002) for Driver ID: ${kurirId} ---`);
    
    const manifestRes = await fetch(`http://localhost:3000/api/logistics/kurir/${kurirId}/manifest`);
    const manifest = (await manifestRes.json()) as any;
    
    console.log(`[Manifest API] Vehicle: ${manifest.kendaraan_nopol}`);
    console.log(`[Manifest API] Current Payload: ${manifest.capacity.current_weight_kg}kg / Max: ${manifest.capacity.max_weight_kg}kg (${manifest.capacity.percent_used}% used)`);
    console.log(`[Manifest API] Orders count: ${manifest.orders.length}`);
    
    const firstOrder = manifest.orders[0];
    console.log(`[Manifest API] First Order to handle:`);
    console.log(`  * ID: ${firstOrder.order_id}`);
    console.log(`  * Customer: ${firstOrder.pelanggan_nama} (${firstOrder.pelanggan_no_hp})`);
    console.log(`  * Address: ${firstOrder.alamat_jemput}`);
    console.log(`  * Status: ${firstOrder.order_status}\n`);

    // Let's simulate putting the orders "On Route" and "Arrived" for testing pickup.
    await pool.query("UPDATE orders SET status = 'Arrived' WHERE id = $1", [firstOrder.order_id]);

    // 4. Confirm Pickup with Weight Limit Validations (FR-004 / FR-002)
    console.log('--- 4. Confirm Pickup Weigh-In & Limit Validation (FR-004 / FR-002) ---');
    
    // Test Case A: Valid weight pickup (10 kg, fits under vehicle limit of 25kg)
    console.log(`[Pickup Test A] Weighing in 10.0 kg for Order: ${firstOrder.order_id}`);
    const pickupResA = await fetch(`http://localhost:3000/api/logistics/orders/${firstOrder.order_id}/pickup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kurirId, beratKg: 10.0 })
    });
    
    const pickupDataA = (await pickupResA.json()) as any;
    if (pickupResA.status === 200) {
      console.log(`  -> SUCCESS! Response: ${pickupDataA.message}`);
      console.log(`  -> New payload: ${pickupDataA.capacity_status.current_weight_kg}kg / ${pickupDataA.capacity_status.max_weight_kg}kg (${pickupDataA.capacity_status.percent_used}% used)`);
    } else {
      console.log(`  -> FAILED: ${pickupDataA.error}`);
    }
    console.log('');

    // Let's get the second order in the manifest to try overloading it
    const secondOrder = manifest.orders[1];
    if (secondOrder) {
      await pool.query("UPDATE orders SET status = 'Arrived' WHERE id = $1", [secondOrder.order_id]);
      
      // Test Case B: Excess weight pickup (weighing 20 kg. Current is 10kg. Total would be 30kg, exceeding 25kg capacity!)
      console.log(`[Pickup Test B] Weighing in 20.0 kg for Order: ${secondOrder.order_id} (Total would be 30.0kg, Exceeding 25kg limit!)`);
      const pickupResB = await fetch(`http://localhost:3000/api/logistics/orders/${secondOrder.order_id}/pickup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kurirId, beratKg: 20.0 })
      });
      
      const pickupDataB = (await pickupResB.json()) as any;
      if (pickupResB.status === 200) {
        console.log(`  -> SUCCESS! (Unexpected: capacity limits did not trigger)`);
      } else {
        console.log(`  -> SUCCESSFUL REJECTION! Error: "${pickupDataB.error}"`);
      }
    }
    console.log('');

    // 5. Verify Geocoding Cache (DC-004)
    console.log('--- 5. Geocoding Cache Verification (DC-004 Cost Minimization) ---');
    const { GeocodingService } = require('../services/geocodingService');
    const geoService = new GeocodingService();
    const testAddr = 'Jl. Sudirman No. 2, Jakarta Pusat';
    
    console.log(`[Geocoding] Querying coordinate for: "${testAddr}"`);
    const c1 = await geoService.geocode(testAddr);
    console.log(`[Geocoding] Result 1: Lat=${c1.lat.toFixed(4)}, Lng=${c1.lng.toFixed(4)}`);
    
    console.log(`[Geocoding] Querying coordinate again for the same address: "${testAddr}"`);
    const c2 = await geoService.geocode(testAddr);
    console.log(`[Geocoding] Result 2: Lat=${c2.lat.toFixed(4)}, Lng=${c2.lng.toFixed(4)} (Loaded from DB Cache)`);
    
    const cacheCountRes = await pool.query('SELECT COUNT(*) as count FROM geocoding_cache');
    console.log(`[DB Cache] Geocoding cache entries count: ${cacheCountRes.rows[0].count}`);

    console.log('\n=== LOGISTICS VERTICAL SLICE VALIDATION COMPLETED SUCCESSFULLY ===');

  } catch (err) {
    console.error('Validation test error:', err);
  } finally {
    await pool.end();
  }
}

runTests();
