"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const dotenv_1 = __importDefault(require("dotenv"));
const db_1 = __importDefault(require("./db"));
const logisticsController_1 = require("./api/logisticsController");
dotenv_1.default.config();
const app = (0, express_1.default)();
const PORT = process.env.PORT || 3000;
app.use(express_1.default.json());
// Health Check
app.get('/health', async (req, res) => {
    try {
        await db_1.default.query('SELECT NOW()');
        res.json({ status: 'healthy', db: 'connected' });
    }
    catch (err) {
        res.status(500).json({ status: 'unhealthy', error: err.message });
    }
});
// Logistics API Routes
app.post('/api/logistics/batching/trigger', logisticsController_1.triggerBatching);
app.get('/api/logistics/kurir/:kurirId/manifest', logisticsController_1.getManifest);
app.post('/api/logistics/orders/:orderId/pickup', logisticsController_1.updatePickup);
// Start Server
app.listen(PORT, () => {
    console.log(`Laundro Truck Backend running on http://localhost:${PORT}`);
});
exports.default = app;
