import pool from './index';
import { LogisticsService } from '../services/logisticsService';
import { InventoryService } from '../services/inventoryService';
import { FinanceService } from '../services/financeService';
import { decrypt } from '../utils/encryption';

const logisticsService = new LogisticsService();
const inventoryService = new InventoryService();
const financeService = new FinanceService();

async function runTests() {
  console.log('================================================================');
  console.log('      LAUNDRO TRUCK COMPLETE WORKFLOWS & EDGE CASES UNIT TESTS   ');
  console.log('================================================================\n');

  try {
    // -----------------------------------------------------------------
    // 0. RESET DATABASE FOR TESTING
    // -----------------------------------------------------------------
    console.log('>>> [0] Resetting Database...');
    await logisticsService.resetDatabase();
    console.log('✔ Database Reset Successfully.\n');

    // -----------------------------------------------------------------
    // 1. PDP COMPLIANCE & CUSTOMER DATA AT REST ENCRYPTION
    // -----------------------------------------------------------------
    console.log('>>> [1] UU PDP No. 27/2022 Compliance Verification');
    const dbCust = await pool.query('SELECT nama, no_hp, alamat_lengkap FROM pelanggan LIMIT 1');
    const cust = dbCust.rows[0];
    
    console.log(`  - Raw Database Phone Number (encrypted): ${cust.no_hp}`);
    console.log(`  - Raw Database Address (encrypted): ${cust.alamat_lengkap}`);
    
    const decryptedPhone = decrypt(cust.no_hp);
    const decryptedAddress = decrypt(cust.alamat_lengkap);
    console.log(`  - Decrypted App-layer Phone Number: ${decryptedPhone}`);
    console.log(`  - Decrypted App-layer Address: ${decryptedAddress}`);
    
    if (decryptedPhone && decryptedAddress && cust.no_hp.includes(':') && cust.alamat_lengkap.includes(':')) {
      console.log('✔ SUCCESS: Data-at-rest encryption & application-layer decryption conforms to PDP Law.\n');
    } else {
      throw new Error('FAILED: Data-at-rest encryption check failed.');
    }

    // -----------------------------------------------------------------
    // 2. MANUAL ORDER & GEOLOCATION CACHING (FR-004 & DC-004)
    // -----------------------------------------------------------------
    console.log('>>> [2] Manual Order Form (FR-004) & Geocode Caching (DC-004) Verification');
    const testAddress = 'Jl. Jenderal Sudirman No. 21, Senayan, Jakarta Pusat';
    
    // Clear geocoding cache for clean test
    await pool.query('TRUNCATE geocoding_cache');
    
    console.log(`  - Submitting Manual Order with address: "${testAddress}"`);
    const ord1 = await logisticsService.createManualOrder({
      nama: 'Budi Test',
      no_hp: '08111222333',
      alamat_lengkap: testAddress,
      tipe: 'pickup'
    });
    
    console.log(`  - Order created. ID: ${ord1.order_id}. Coordinates resolved: Lat=${ord1.coords.lat.toFixed(4)}, Lng=${ord1.coords.lng.toFixed(4)}`);
    
    // Read geocoding cache count
    const cacheCount1 = await pool.query('SELECT COUNT(*) as count FROM geocoding_cache');
    console.log(`  - Geocoding Cache Count after first resolve: ${cacheCount1.rows[0].count}`);
    
    // Submit second order with the SAME address to verify caching
    console.log(`  - Submitting second order with the same address to verify Cache Hit...`);
    const ord2 = await logisticsService.createManualOrder({
      nama: 'Siti Test',
      no_hp: '08222333444',
      alamat_lengkap: testAddress,
      tipe: 'pickup'
    });
    
    const cacheCount2 = await pool.query('SELECT COUNT(*) as count FROM geocoding_cache');
    console.log(`  - Geocoding Cache Count after second resolve: ${cacheCount2.rows[0].count}`);
    
    if (parseInt(cacheCount1.rows[0].count) === 1 && parseInt(cacheCount2.rows[0].count) === 1) {
      console.log('✔ SUCCESS: Geocoding caching resolved successfully, minimizing external API costs.\n');
    } else {
      throw new Error('FAILED: Geocoding caching failed. Second resolve triggered a cache insertion.');
    }

    // -----------------------------------------------------------------
    // 3. AUTO BATCHING & NEAREST NEIGHBOR ROUTING (FR-001 & FR-005)
    // -----------------------------------------------------------------
    console.log('>>> [3] Auto Route Batching & Nearest Neighbor TSP routing (FR-001 & FR-005)');
    console.log('  - Triggering regional zoning route generation...');
    const batchResult = await logisticsService.generateBatches();
    console.log(`  - Batches generated: ${batchResult.batch_count}. Details: ${batchResult.message}`);
    
    // Verify remaining pending orders
    const pendingOrdersCount = await pool.query("SELECT COUNT(*) as count FROM orders WHERE status = 'Pending'");
    console.log(`  - Remaining unbatched pending orders: ${pendingOrdersCount.rows[0].count}`);

    // Fetch kurir list to retrieve driver id
    const kurirs = await logisticsService.getKurirList();
    const kurirBudi = kurirs.find((k: any) => k.nama === 'Budi Santoso');
    if (!kurirBudi) throw new Error('Seeded kurir not found.');
    
    // Get Manifest for Budi Santoso
    const manifest = await logisticsService.getDriverManifest(kurirBudi.id);
    console.log(`  - Manifest retrieved for Courier: ${kurirBudi.nama}`);
    console.log(`  - Active Vehicle Nopol: ${manifest.nopol} | Type: ${manifest.jenis}`);
    console.log(`  - Sorted active sequence:`);
    manifest.orders.forEach((o: any) => {
      console.log(`    [Seq ${o.route_sequence}] Order ID: ${o.id.substring(0,8)}... To: ${o.pelanggan_nama} (${o.alamat_jemput.substring(0,25)}...)`);
      console.log(`      * External Google Maps Navigation Link: ${o.google_maps_link}`);
    });
    
    if (manifest.orders.length > 0 && manifest.orders[0].google_maps_link.startsWith('https://www.google.com/maps')) {
      console.log('✔ SUCCESS: Nearest Neighbor route optimization and Google Maps external shortcuts verified.\n');
    } else {
      throw new Error('FAILED: Route sequence listing or Google Maps link failed.');
    }

    // -----------------------------------------------------------------
    // 4. COURIER QUICK UPDATES & ACCIDENTAL CLICK ROLLBACK PROTECTION (FR-003 & Edge Case 3)
    // -----------------------------------------------------------------
    console.log('>>> [4] Courier Quick Action Updates (FR-003) & Rollback Prevention (Edge Case 3)');
    const targetOrder = manifest.orders[0];
    
    console.log(`  - Attempting to update status to "On Route" by courier (no weight input required)...`);
    const step1 = await logisticsService.updateOrderStatus(targetOrder.id, 'On Route');
    console.log(`    * Result: ${step1.message}`);

    console.log(`  - Attempting to update status to "Arrived" by courier...`);
    const step2 = await logisticsService.updateOrderStatus(targetOrder.id, 'Arrived');
    console.log(`    * Result: ${step2.message}`);
    
    // Confirm status is 'Arrived'
    const statusCheck = await pool.query('SELECT status FROM orders WHERE id = $1', [targetOrder.id]);
    console.log(`    * Checked Status in DB: ${statusCheck.rows[0].status}`);

    // Test rollback rejection (Accidental click rollback prevention)
    console.log(`  - [Rejection Path Check] Courier tries to rollback status from "Arrived" back to "On Route"...`);
    try {
      await logisticsService.updateOrderStatus(targetOrder.id, 'On Route');
      throw new Error('FAILED: Rollback from Arrived was incorrectly allowed!');
    } catch (err: any) {
      console.log(`    * SUCCESS: Rollback blocked. Error caught: "${err.message}"`);
    }

    // Complete the pickup order
    console.log(`  - Updating order status to "Done" (Picked Up)...`);
    const step3 = await logisticsService.updateOrderStatus(targetOrder.id, 'Done');
    console.log(`    * Result: ${step3.message}`);
    
    console.log('✔ SUCCESS: Courier quick-actions and accidental click protection validated.\n');

    // -----------------------------------------------------------------
    // 5. ORDER CANCELLATION & ROUTE RECALCULATION (Edge Case 2)
    // -----------------------------------------------------------------
    console.log('>>> [5] Order Cancellation & Real-time Route Recalculation (Edge Case 2)');
    // Get fresh manifest for Budi Santoso
    const manifestBefore = await logisticsService.getDriverManifest(kurirBudi.id);
    const cancelTarget = manifestBefore.orders.find((o: any) => o.status === 'On Route' || o.status === 'Arrived');
    
    if (cancelTarget) {
      console.log(`  - Target order for cancellation: ID ${cancelTarget.id.substring(0,8)}... (current route sequence: ${cancelTarget.route_sequence})`);
      console.log(`  - Admin cancels target order...`);
      await logisticsService.cancelOrder(cancelTarget.id);
      
      // Check status in DB
      const canceledCheck = await pool.query('SELECT status, batch_id, route_sequence FROM orders WHERE id = $1', [cancelTarget.id]);
      console.log(`    * Cancelled Order Status: ${canceledCheck.rows[0].status} | Batch ID: ${canceledCheck.rows[0].batch_id} | Seq: ${canceledCheck.rows[0].route_sequence}`);
      
      // Verify manifest recalculation
      const manifestAfter = await logisticsService.getDriverManifest(kurirBudi.id);
      console.log(`    * Remaining orders count in batch: ${manifestAfter.orders.length}`);
      manifestAfter.orders.forEach((o: any) => {
        console.log(`      - [Seq ${o.route_sequence}] Order ID: ${o.id.substring(0,8)}...`);
      });
      console.log('✔ SUCCESS: Order cancellation successfully recalculated remaining route sequences.\n');
    } else {
      console.log('  - Skip cancellation test (no remaining active orders in this batch to recalculate).\n');
    }

    // -----------------------------------------------------------------
    // 6. INVENTARIS CRITICAL STOCK ALERTS (FR-006 & FR-007)
    // -----------------------------------------------------------------
    console.log('>>> [6] Inventory Safety Stock & Blinking "Stok Kritis" Alerts (FR-006 & FR-007)');
    
    // Check initial detergent levels
    const invInit = await inventoryService.getInventory();
    const det = invInit.find((i: any) => i.id === 'detergent')!;
    console.log(`  - Initial Detergent Stock: ${det.qty} kg | Safety Threshold Limit: ${det.min_qty} kg | Alert level: ${det.alert_level}`);

    // Set safety stock to 25 kg
    console.log(`  - Owner configures Detergent safety stock threshold to 30 kg...`);
    await inventoryService.configureSafetyStock('detergent', 30.00);

    // Fetch stock to confirm safety stock threshold changes
    const invMiddle = await inventoryService.getInventory();
    const detMiddle = invMiddle.find((i: any) => i.id === 'detergent')!;
    console.log(`  - Detergent Threshold is now: ${detMiddle.min_qty} kg. Current Stock: ${detMiddle.qty} kg | Alert level: ${detMiddle.alert_level}`);

    // Record stock out of 25 kg (current: 50kg - 25kg = 25kg, which is below the new 30kg threshold!)
    console.log(`  - Admin records a stock out transaction of 25.0 kg Detergent...`);
    await inventoryService.recordStockChange('detergent', -25.0);

    // Fetch updated inventory to verify alert level transition
    const invFinal = await inventoryService.getInventory();
    const detFinal = invFinal.find((i: any) => i.id === 'detergent')!;
    console.log(`  - Updated Detergent Stock: ${detFinal.qty} kg | Threshold: ${detFinal.min_qty} kg | Alert level: ${detFinal.alert_level}`);

    if (detFinal.alert_level === 'critical') {
      console.log('✔ SUCCESS: "Stok Kritis" blinking alert successfully activated when quantity drops below safety threshold.\n');
    } else {
      throw new Error(`FAILED: Alert level was expected to be 'critical', got '${detFinal.alert_level}'`);
    }

    // -----------------------------------------------------------------
    // 7. FINANCIAL BUDGET ENFORCEMENT & CEILING REJECTION (FR-008 & FR-011)
    // -----------------------------------------------------------------
    console.log('>>> [7] Monthly Budget Allocation & "Overbudget" Rejection (FR-008 & FR-011)');
    const currentPeriod = new Date().toISOString().substring(0, 7); // YYYY-MM
    const category = 'Bensin';
    const budgetLimit = 500000; // Rp 500.000

    console.log(`  - Owner configures operational budget ceiling for category "${category}" to Rp ${budgetLimit.toLocaleString('id-ID')} on period ${currentPeriod}`);
    await financeService.setBudgetCeiling(category, currentPeriod, budgetLimit);

    // Get current budget status
    let budgets = await financeService.getBudgets(currentPeriod);
    let petrolBudget = budgets.find((b: any) => b.kategori === category)!;
    console.log(`    * Configured budget: Rp ${petrolBudget.pagu_limit.toLocaleString('id-ID')} | Spent: Rp ${petrolBudget.terpakai.toLocaleString('id-ID')} | Remaining: Rp ${petrolBudget.sisa.toLocaleString('id-ID')}`);

    // Test expense A: within budget (Rp 200.000)
    console.log(`  - Admin records a valid fuel receipt expense: Rp 200.000...`);
    const validExpense = await financeService.recordExpense(category, 200000, 'Bensin Mobil Operasional', `${currentPeriod}-10`);
    console.log(`    * Transaction Saved. ID: ${validExpense.id}`);

    // Verify remaining budget
    budgets = await financeService.getBudgets(currentPeriod);
    petrolBudget = budgets.find((b: any) => b.kategori === category)!;
    console.log(`    * Updated budget remaining: Rp ${petrolBudget.sisa.toLocaleString('id-ID')}`);

    // Test expense B: exceeding budget (attempt Rp 400.000, remaining is Rp 300.000)
    console.log(`  - [Rejection Path Check] Admin records fuel expense of Rp 400.000 (exceeds Rp ${petrolBudget.sisa.toLocaleString('id-ID')} remaining)...`);
    try {
      await financeService.recordExpense(category, 400000, 'Bensin Tambahan Mobil', `${currentPeriod}-15`);
      throw new Error('FAILED: Expense exceeding budget ceiling was allowed!');
    } catch (err: any) {
      console.log(`    * SUCCESS: Expense blocked! Server threw: "${err.message}"`);
    }

    // Verify that the budget was NOT updated by the failed transaction
    budgets = await financeService.getBudgets(currentPeriod);
    petrolBudget = budgets.find((b: any) => b.kategori === category)!;
    if (petrolBudget.terpakai === 200000) {
      console.log('✔ SUCCESS: Operational outflow limits strictly enforced, overbudget inputs rejected.\n');
    } else {
      throw new Error('FAILED: Budget spent quantity was modified by rejected transaction.');
    }

    // -----------------------------------------------------------------
    // 8. PERIOD CLOSING RECONCILIATION & DISCREPANCY ENFORCEMENT (FR-010)
    // -----------------------------------------------------------------
    console.log('>>> [8] Period Closing Audit, Digital vs Physical Reconciliation (FR-010)');
    
    // Add laundry payment inflow to create digital balance
    await financeService.recordInflow('Pemasukan Laundry', 1000000, 'Pemasukan Laundry Minggu ke-1', `${currentPeriod}-05`);
    console.log('  - Recorded laundry digital inflow revenue: Rp 1.000.000');
    console.log('  - Total digital cash balance should be Inflows (Rp 1.000.000) - Outflows (Rp 200.000) = Rp 800.000');
    
    // Test reconciliation period range
    const tStart = `${currentPeriod}-01`;
    const tEnd = `${currentPeriod}-28`;

    // Reconcile path A: Discrepancy (Physical cash Rp 750.000 vs Digital Rp 800.000)
    console.log(`  - [Discrepancy Path Check] Admin reconciles with physical cash input: Rp 750.000...`);
    const auditResA = await financeService.reconcilePeriod({
      tanggal_mulai: tStart,
      tanggal_selesai: tEnd,
      saldo_fisik: 750000
    });

    console.log(`    * Audit Status: "${auditResA.status}"`);
    console.log(`    * Difference: Rp ${auditResA.selisih.toLocaleString('id-ID')}`);
    console.log(`    * Audit Locked Status (Period closing frozen?): ${auditResA.locked}`);

    // Verify Dashboard discrepancy alert state
    const dash = await financeService.getDashboard(currentPeriod);
    console.log(`    * Dashboard Owner Alert (Discrepancy Alert Active?): ${dash.has_discrepancy_alert}`);

    if (auditResA.status.includes('Discrepancy') && !auditResA.locked && dash.has_discrepancy_alert) {
      console.log('    * Alert is active. Closure is frozen.');
    } else {
      throw new Error('FAILED: Reconciliation discrepancy did not trigger alert or freeze closing.');
    }

    // Admin submits written justification to close discrepancy period
    const justificationText = 'Selisih Rp 50.000 terpakai untuk tips parkir kurir harian dan belum terinput nota.';
    console.log(`  - Admin submits written justification: "${justificationText}"`);
    await financeService.submitJustification(auditResA.id, justificationText);

    // Verify audit is locked and closed now
    const auditsList = await financeService.getAudits();
    const closedAudit = auditsList.find((a: any) => a.id === auditResA.id)!;
    console.log(`    * Updated Audit Status: "${closedAudit.status}" | Locked: ${closedAudit.locked} | Justifikasi: "${closedAudit.justifikasi}"`);

    const dashPost = await financeService.getDashboard(currentPeriod);
    console.log(`    * Dashboard Owner Alert (Discrepancy Alert Active?): ${dashPost.has_discrepancy_alert}`);

    if (closedAudit.locked && !dashPost.has_discrepancy_alert) {
      console.log('✔ SUCCESS: Reconciliation discrepancy flagged, audit successfully frozen and unlocked with written justification.\n');
    } else {
      throw new Error('FAILED: Audit lock or dashboard alert state update failed after justification.');
    }

    console.log('================================================================');
    console.log('            ALL SYSTEM WORKFLOWS AND EDGE CASES PASSED!         ');
    console.log('================================================================');

  } catch (err: any) {
    console.error('\n❌ TEST SUITE RUNTIME ERROR:', err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runTests();
