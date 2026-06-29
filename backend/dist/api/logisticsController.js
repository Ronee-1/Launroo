"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updatePickup = exports.getManifest = exports.triggerBatching = void 0;
const logisticsService_1 = require("../services/logisticsService");
const logisticsService = new logisticsService_1.LogisticsService();
/**
   * FR-007: Automated Batching Engine Trigger
   */
const triggerBatching = async (req, res) => {
    try {
        const result = await logisticsService.triggerAutoBatching();
        res.status(200).json(result);
    }
    catch (err) {
        console.error('Batching trigger error:', err);
        res.status(400).json({ error: err.message });
    }
};
exports.triggerBatching = triggerBatching;
/**
   * FR-001 / FR-002: Fetch driver manifest and capacity indicator
   */
const getManifest = async (req, res) => {
    try {
        const { kurirId } = req.params;
        const manifest = await logisticsService.getDriverManifest(kurirId);
        res.json(manifest);
    }
    catch (err) {
        console.error('Get driver manifest error:', err);
        res.status(500).json({ error: err.message });
    }
};
exports.getManifest = getManifest;
/**
   * FR-004: Confirm pickup and validate payload limits
   */
const updatePickup = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { kurirId, beratKg } = req.body;
        if (!kurirId || beratKg === undefined) {
            return res.status(400).json({ error: 'kurirId and beratKg are required' });
        }
        const result = await logisticsService.confirmPickup(orderId, kurirId, parseFloat(beratKg));
        res.json(result);
    }
    catch (err) {
        console.error('Confirm pickup error:', err);
        res.status(400).json({ error: err.message });
    }
};
exports.updatePickup = updatePickup;
