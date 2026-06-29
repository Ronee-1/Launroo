import pool from '../db';

export interface InventoryItem {
  id: string;
  nama: string;
  qty: number;
  min_qty: number;
  unit: string;
  updated_at: string;
  alert_level: 'ok' | 'warning' | 'critical'; // ok (normal), warning (yellow, close to limit), critical (red, below limit)
}

export class InventoryService {
  /**
   * FR-006 & FR-007: Get all inventory items with critical stock alerts
   */
  async getInventory(): Promise<InventoryItem[]> {
    const res = await pool.query('SELECT id, nama, qty, min_qty, unit, updated_at FROM inventaris');
    
    // If table is empty, seed defaults
    if (res.rows.length === 0) {
      await pool.query(`
        INSERT INTO inventaris (id, nama, qty, min_qty, unit) VALUES
        ('detergent', 'Deterjen', 50.00, 10.00, 'kg'),
        ('softener', 'Pewangi (Softener)', 40.00, 8.00, 'liter'),
        ('plastic', 'Plastik Packaging', 100.00, 20.00, 'pcs')
      `);
      const refetched = await pool.query('SELECT id, nama, qty, min_qty, unit, updated_at FROM inventaris');
      return this.mapAlertLevels(refetched.rows);
    }

    return this.mapAlertLevels(res.rows);
  }

  private mapAlertLevels(rows: any[]): InventoryItem[] {
    return rows.map(row => {
      const qty = parseFloat(row.qty);
      const minQty = parseFloat(row.min_qty);
      let alertLevel: 'ok' | 'warning' | 'critical' = 'ok';

      if (qty < minQty) {
        alertLevel = 'critical'; // Red blinking alert
      } else if (qty < minQty * 1.5) {
        alertLevel = 'warning'; // Yellow alert
      }

      return {
        id: row.id,
        nama: row.nama,
        qty,
        min_qty: minQty,
        unit: row.unit,
        updated_at: row.updated_at,
        alert_level: alertLevel
      };
    });
  }

  /**
   * FR-006: Input item quantity changes (stock in / stock out)
   */
  async recordStockChange(itemId: string, changeQty: number): Promise<any> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Fetch current quantity
      const itemRes = await client.query('SELECT qty, nama FROM inventaris WHERE id = $1', [itemId]);
      if (itemRes.rows.length === 0) {
        throw new Error(`Inventory item with id '${itemId}' not found.`);
      }

      const currentQty = parseFloat(itemRes.rows[0].qty);
      const newQty = currentQty + changeQty;

      if (newQty < 0) {
        throw new Error(`Cannot subtract ${Math.abs(changeQty)} units. Only ${currentQty} units available in stock.`);
      }

      // Update quantity
      await client.query(
        'UPDATE inventaris SET qty = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [newQty, itemId]
      );

      // Log this transaction inside admin_audit_log / offline_queue for compliance
      const auditDetails = JSON.stringify({
        action: 'Stock Adjustment',
        item_id: itemId,
        change: changeQty,
        previous_qty: currentQty,
        new_qty: newQty
      });
      await client.query(
        `INSERT INTO offline_queue (kurir_id, action, payload, timestamp, synced) 
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP, TRUE)`,
        [crypto.randomUUID ? crypto.randomUUID() : '00000000-0000-0000-0000-000000000000', 'Inventory Adjustment', auditDetails]
      );

      await client.query('COMMIT');
      return {
        success: true,
        message: `Updated ${itemRes.rows[0].nama} stock. New quantity: ${newQty}`,
        new_qty: newQty
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * FR-006: Configure minimum safety stock limits
   */
  async configureSafetyStock(itemId: string, minQty: number): Promise<any> {
    if (minQty < 0) {
      throw new Error('Minimum safety stock limit cannot be negative.');
    }

    const res = await pool.query(
      'UPDATE inventaris SET min_qty = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING nama',
      [minQty, itemId]
    );

    if (res.rows.length === 0) {
      throw new Error(`Inventory item with id '${itemId}' not found.`);
    }

    return {
      success: true,
      message: `Safety stock limit for ${res.rows[0].nama} updated to ${minQty}`
    };
  }
}
