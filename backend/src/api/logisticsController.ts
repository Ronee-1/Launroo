import { Request, Response } from 'express';
import { LogisticsService } from '../services/logisticsService';

const logisticsService = new LogisticsService();

export const createOrder = async (req: Request, res: Response) => {
  try {
    const { nama, no_hp, alamat_lengkap, tipe } = req.body;
    if (!nama || !no_hp || !alamat_lengkap || !tipe) {
      return res.status(400).json({ error: 'nama, no_hp, alamat_lengkap, and tipe are required.' });
    }
    const result = await logisticsService.createManualOrder({ nama, no_hp, alamat_lengkap, tipe });
    res.status(201).json(result);
  } catch (err: any) {
    console.error('Create order error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const generateBatches = async (req: Request, res: Response) => {
  try {
    const result = await logisticsService.generateBatches();
    res.status(200).json(result);
  } catch (err: any) {
    console.error('Generate batches error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const getManifest = async (req: Request, res: Response) => {
  try {
    const { kurirId } = req.params;
    const manifest = await logisticsService.getDriverManifest(kurirId);
    res.json(manifest);
  } catch (err: any) {
    console.error('Get driver manifest error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const updateStatus = async (req: Request, res: Response) => {
  try {
    const { orderId } = req.params;
    const { status, timestamp } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'status is required.' });
    }
    const result = await logisticsService.updateOrderStatus(orderId, status, timestamp);
    res.json(result);
  } catch (err: any) {
    console.error('Update order status error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const cancelOrder = async (req: Request, res: Response) => {
  try {
    const { orderId } = req.params;
    const result = await logisticsService.cancelOrder(orderId);
    res.json(result);
  } catch (err: any) {
    console.error('Cancel order error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const forceStatus = async (req: Request, res: Response) => {
  try {
    const { orderId } = req.params;
    const { status, notes } = req.body;
    if (!status || !notes) {
      return res.status(400).json({ error: 'status and notes are required.' });
    }
    const result = await logisticsService.forceOrderStatus(orderId, status, notes);
    res.json(result);
  } catch (err: any) {
    console.error('Force order status error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const syncOffline = async (req: Request, res: Response) => {
  try {
    const { kurirId, queue } = req.body;
    if (!kurirId || !Array.isArray(queue)) {
      return res.status(400).json({ error: 'kurirId and queue (array) are required.' });
    }
    const result = await logisticsService.syncOfflineQueue(kurirId, queue);
    res.json(result);
  } catch (err: any) {
    console.error('Sync offline queue error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const updateWeight = async (req: Request, res: Response) => {
  try {
    const { orderId } = req.params;
    const { berat } = req.body;
    if (berat === undefined) {
      return res.status(400).json({ error: 'berat is required.' });
    }
    const result = await logisticsService.updateOutletWeight(orderId, parseFloat(berat));
    res.json(result);
  } catch (err: any) {
    console.error('Update order weight error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const getKurirList = async (req: Request, res: Response) => {
  try {
    const service = new (require('../services/logisticsService').LogisticsService)();
    const list = await service.getKurirList();
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

export const getPendingOrders = async (req: Request, res: Response) => {
  try {
    const service = new (require('../services/logisticsService').LogisticsService)();
    const list = await service.getPendingOrders();
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};
