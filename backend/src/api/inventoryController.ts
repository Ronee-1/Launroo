import { Request, Response } from 'express';
import { InventoryService } from '../services/inventoryService';

const inventoryService = new InventoryService();

export const getInventory = async (req: Request, res: Response) => {
  try {
    const list = await inventoryService.getInventory();
    res.json(list);
  } catch (err: any) {
    console.error('Get inventory error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const recordStockChange = async (req: Request, res: Response) => {
  try {
    const { itemId, changeQty } = req.body;
    if (!itemId || changeQty === undefined) {
      return res.status(400).json({ error: 'itemId and changeQty are required.' });
    }
    const result = await inventoryService.recordStockChange(itemId, parseFloat(changeQty));
    res.json(result);
  } catch (err: any) {
    console.error('Record stock change error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const configureSafetyStock = async (req: Request, res: Response) => {
  try {
    const { itemId, minQty } = req.body;
    if (!itemId || minQty === undefined) {
      return res.status(400).json({ error: 'itemId and minQty are required.' });
    }
    const result = await inventoryService.configureSafetyStock(itemId, parseFloat(minQty));
    res.json(result);
  } catch (err: any) {
    console.error('Configure safety stock error:', err);
    res.status(400).json({ error: err.message });
  }
};
