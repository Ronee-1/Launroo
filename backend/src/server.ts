import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import pool from './db';
import * as logisticsController from './api/logisticsController';
import * as inventoryController from './api/inventoryController';
import * as financeController from './api/financeController';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Zero-dependency CORS middleware to enable Next.js communication
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Health Check
app.get('/health', async (req: Request, res: Response) => {
  try {
    await pool.query('SELECT NOW()');
    res.json({ status: 'healthy', db: 'connected' });
  } catch (err: any) {
    res.status(500).json({ status: 'unhealthy', error: err.message });
  }
});

// Reset Endpoint (Helper for testing)
app.post('/api/reset', async (req: Request, res: Response) => {
  try {
    const { resetDatabase } = new (require('./services/logisticsService').LogisticsService)();
    await resetDatabase();
    res.json({ message: 'Database reset successfully!' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// MODULE 1: LOGISTICS & COURIER MANAGEMENT
// ==========================================
app.post('/api/logistics/orders', logisticsController.createOrder); // FR-004
app.post('/api/logistics/batching/generate', logisticsController.generateBatches); // FR-005
app.get('/api/logistics/kurir', logisticsController.getKurirList);
app.get('/api/logistics/orders/pending', logisticsController.getPendingOrders);
app.get('/api/logistics/kurir/:kurirId/manifest', logisticsController.getManifest); // FR-001 / FR-002
app.post('/api/logistics/orders/:orderId/status', logisticsController.updateStatus); // FR-003 / Edge Case 3
app.post('/api/logistics/orders/:orderId/cancel', logisticsController.cancelOrder); // Edge Case 2
app.post('/api/logistics/orders/:orderId/force-status', logisticsController.forceStatus); // Edge Case 3 (Override Anomaly)
app.post('/api/logistics/orders/:orderId/weight', logisticsController.updateWeight); // Admin post-processing weight
app.post('/api/logistics/sync-offline', logisticsController.syncOffline); // Edge Case 1

// ==========================================
// MODULE 2: INVENTORY & SAFETY STOCK
// ==========================================
app.get('/api/inventory', inventoryController.getInventory); // FR-006 / FR-007
app.post('/api/inventory/stock-change', inventoryController.recordStockChange); // FR-006
app.post('/api/inventory/config', inventoryController.configureSafetyStock); // FR-006

// ==========================================
// MODULE 3: FINANCIAL BUDGETS & AUDITS
// ==========================================
app.post('/api/finance/budgets', financeController.setBudgetCeiling); // FR-008
app.get('/api/finance/budgets', financeController.getBudgets); // FR-008
app.post('/api/finance/expenses', financeController.recordExpense); // FR-011 (Rejects overbudget outflow)
app.post('/api/finance/inflows', financeController.recordInflow); // Cash inflows
app.get('/api/finance/dashboard', financeController.getDashboard); // FR-009 / Owner Dashboard
app.get('/api/finance/audits', financeController.getAudits); // FR-010
app.post('/api/finance/audits/reconcile', financeController.reconcilePeriod); // FR-010
app.post('/api/finance/audits/:auditId/justify', financeController.justifyDiscrepancy); // FR-010 (Discrepancy Written Justification)

// Start Server
app.listen(PORT, () => {
  console.log(`Laundro Truck Backend running on http://localhost:${PORT}`);
});

export default app;
