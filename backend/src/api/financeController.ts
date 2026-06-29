import { Request, Response } from 'express';
import { FinanceService } from '../services/financeService';

const financeService = new FinanceService();

export const setBudgetCeiling = async (req: Request, res: Response) => {
  try {
    const { kategori, tahunBulan, limit } = req.body;
    if (!kategori || !tahunBulan || limit === undefined) {
      return res.status(400).json({ error: 'kategori, tahunBulan, and limit are required.' });
    }
    const result = await financeService.setBudgetCeiling(kategori, tahunBulan, parseFloat(limit));
    res.json(result);
  } catch (err: any) {
    console.error('Set budget ceiling error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const getBudgets = async (req: Request, res: Response) => {
  try {
    const { period } = req.query;
    if (!period) {
      return res.status(400).json({ error: 'period (YYYY-MM) query param is required.' });
    }
    const list = await financeService.getBudgets(period as string);
    res.json(list);
  } catch (err: any) {
    console.error('Get budgets error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const recordExpense = async (req: Request, res: Response) => {
  try {
    const { kategori, jumlah, keterangan, tanggal } = req.body;
    if (!kategori || jumlah === undefined || !tanggal) {
      return res.status(400).json({ error: 'kategori, jumlah, and tanggal are required.' });
    }
    const result = await financeService.recordExpense(kategori, parseFloat(jumlah), keterangan || '', tanggal);
    res.json(result);
  } catch (err: any) {
    console.error('Record expense error:', err);
    // FR-011: Overbudget throws specific error, we return 400 with the error message
    res.status(400).json({ error: err.message });
  }
};

export const recordInflow = async (req: Request, res: Response) => {
  try {
    const { kategori, jumlah, keterangan, tanggal } = req.body;
    if (!kategori || jumlah === undefined || !tanggal) {
      return res.status(400).json({ error: 'kategori, jumlah, and tanggal are required.' });
    }
    const result = await financeService.recordInflow(kategori, parseFloat(jumlah), keterangan || '', tanggal);
    res.json(result);
  } catch (err: any) {
    console.error('Record inflow error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const getDashboard = async (req: Request, res: Response) => {
  try {
    const { period } = req.query;
    if (!period) {
      return res.status(400).json({ error: 'period (YYYY-MM) query param is required.' });
    }
    const data = await financeService.getDashboard(period as string);
    res.json(data);
  } catch (err: any) {
    console.error('Get finance dashboard error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const getAudits = async (req: Request, res: Response) => {
  try {
    const list = await financeService.getAudits();
    res.json(list);
  } catch (err: any) {
    console.error('Get audits error:', err);
    res.status(500).json({ error: err.message });
  }
};

export const reconcilePeriod = async (req: Request, res: Response) => {
  try {
    const { tanggal_mulai, tanggal_selesai, saldo_fisik } = req.body;
    if (!tanggal_mulai || !tanggal_selesai || saldo_fisik === undefined) {
      return res.status(400).json({ error: 'tanggal_mulai, tanggal_selesai, and saldo_fisik are required.' });
    }
    const result = await financeService.reconcilePeriod({
      tanggal_mulai,
      tanggal_selesai,
      saldo_fisik: parseFloat(saldo_fisik)
    });
    res.json(result);
  } catch (err: any) {
    console.error('Reconcile period error:', err);
    res.status(400).json({ error: err.message });
  }
};

export const justifyDiscrepancy = async (req: Request, res: Response) => {
  try {
    const { auditId } = req.params;
    const { justifikasi } = req.body;
    if (!justifikasi) {
      return res.status(400).json({ error: 'justifikasi is required.' });
    }
    const result = await financeService.submitJustification(auditId, justifikasi);
    res.json(result);
  } catch (err: any) {
    console.error('Justify discrepancy error:', err);
    res.status(400).json({ error: err.message });
  }
};
