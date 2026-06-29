import pool from '../db';
import crypto from 'crypto';

export interface BudgetCeiling {
  id: string;
  kategori: string;
  tahun_bulan: string;
  pagu_limit: number;
  terpakai: number;
  sisa: number;
}

export interface FinancialTransaction {
  id: string;
  kategori: string;
  tipe: 'inflow' | 'outflow';
  jumlah: number;
  keterangan: string;
  tanggal: string;
  created_at: string;
}

export interface AuditRecord {
  id: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  saldo_digital: number;
  saldo_fisik: number;
  selisih: number;
  status: 'Audited & Reconciled' | 'Discrepancy / Selisih Dana Operasional';
  justifikasi: string | null;
  locked: boolean;
  created_at: string;
  updated_at: string;
}

export class FinanceService {
  /**
   * FR-008: Set operational budget ceilings per store account category
   */
  async setBudgetCeiling(kategori: string, tahunBulan: string, limit: number): Promise<BudgetCeiling> {
    const id = `${kategori}-${tahunBulan}`;
    
    // Fetch accumulated expenses for this category and month to initialize 'terpakai'
    const expenseRes = await pool.query(
      `SELECT COALESCE(SUM(jumlah), 0) as total_expenses 
       FROM transaksi_keuangan 
       WHERE kategori = $1 AND tipe = 'outflow' AND TO_CHAR(tanggal, 'YYYY-MM') = $2`,
      [kategori, tahunBulan]
    );
    const terpakai = parseFloat(expenseRes.rows[0].total_expenses || '0');

    await pool.query(
      `INSERT INTO pagu_finansial (id, kategori, tahun_bulan, pagu_limit, terpakai)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (kategori, tahun_bulan) 
       DO UPDATE SET pagu_limit = EXCLUDED.pagu_limit, updated_at = CURRENT_TIMESTAMP`,
      [id, kategori, tahunBulan, limit, terpakai]
    );

    return {
      id,
      kategori,
      tahun_bulan: tahunBulan,
      pagu_limit: limit,
      terpakai,
      sisa: limit - terpakai
    };
  }

  /**
   * Get all budget ceilings for a given period
   */
  async getBudgets(tahunBulan: string): Promise<BudgetCeiling[]> {
    const res = await pool.query(
      'SELECT id, kategori, tahun_bulan, pagu_limit, terpakai FROM pagu_finansial WHERE tahun_bulan = $1',
      [tahunBulan]
    );

    return res.rows.map(row => {
      const limit = parseFloat(row.pagu_limit);
      const used = parseFloat(row.terpakai);
      return {
        id: row.id,
        kategori: row.kategori,
        tahun_bulan: row.tahun_bulan,
        pagu_limit: limit,
        terpakai: used,
        sisa: limit - used
      };
    });
  }

  /**
   * FR-011: Server-side validation that REJECTS operational cash outflow if it exceeds monthly ceiling
   */
  async recordExpense(kategori: string, jumlah: number, keterangan: string, tanggal: string): Promise<FinancialTransaction> {
    const dateObj = new Date(tanggal);
    const tahunBulan = tanggal.substring(0, 7); // YYYY-MM

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Fetch budget ceiling for this category and month
      const budgetRes = await client.query(
        'SELECT id, pagu_limit, terpakai FROM pagu_finansial WHERE kategori = $1 AND tahun_bulan = $2',
        [kategori, tahunBulan]
      );

      if (budgetRes.rows.length === 0) {
        // Strict Mode: Outflow is rejected if no budget ceiling is defined yet
        throw new Error(`Overbudget: Pengeluaran ditolak. Pagu anggaran untuk kategori '${kategori}' pada periode ${tahunBulan} belum dikonfigurasi.`);
      }

      const budget = budgetRes.rows[0];
      const limit = parseFloat(budget.pagu_limit);
      const used = parseFloat(budget.terpakai);
      const sisa = limit - used;

      // Check if transaction causes overbudget
      if (jumlah > sisa) {
        throw new Error(`Overbudget: Pengeluaran ditolak karena melebihi sisa anggaran bulanan untuk kategori '${kategori}'. Sisa: Rp ${sisa.toLocaleString('id-ID')}, Upaya Pengeluaran: Rp ${jumlah.toLocaleString('id-ID')}.`);
      }

      // 2. Insert transaction
      const txRes = await client.query(
        `INSERT INTO transaksi_keuangan (kategori, tipe, jumlah, keterangan, tanggal)
         VALUES ($1, 'outflow', $2, $3, $4) RETURNING id, kategori, tipe, jumlah, keterangan, tanggal, created_at`,
        [kategori, jumlah, keterangan, tanggal]
      );

      // 3. Update used budget
      await client.query(
        'UPDATE pagu_finansial SET terpakai = terpakai + $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [jumlah, budget.id]
      );

      await client.query('COMMIT');
      return {
        id: txRes.rows[0].id,
        kategori: txRes.rows[0].kategori,
        tipe: 'outflow',
        jumlah: parseFloat(txRes.rows[0].jumlah),
        keterangan: txRes.rows[0].keterangan,
        tanggal: txRes.rows[0].tanggal.toISOString ? txRes.rows[0].tanggal.toISOString().split('T')[0] : txRes.rows[0].tanggal,
        created_at: txRes.rows[0].created_at
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Record operational Inflows (Laundry Customer payments)
   */
  async recordInflow(kategori: string, jumlah: number, keterangan: string, tanggal: string): Promise<FinancialTransaction> {
    const res = await pool.query(
      `INSERT INTO transaksi_keuangan (kategori, tipe, jumlah, keterangan, tanggal)
       VALUES ($1, 'inflow', $2, $3, $4) RETURNING id, kategori, tipe, jumlah, keterangan, tanggal, created_at`,
      [kategori, jumlah, keterangan, tanggal]
    );

    return {
      id: res.rows[0].id,
      kategori: res.rows[0].kategori,
      tipe: 'inflow',
      jumlah: parseFloat(res.rows[0].jumlah),
      keterangan: res.rows[0].keterangan,
      tanggal: res.rows[0].tanggal.toISOString ? res.rows[0].tanggal.toISOString().split('T')[0] : res.rows[0].tanggal,
      created_at: res.rows[0].created_at
    };
  }

  /**
   * FR-009: Executive Financial Dashboard data
   */
  async getDashboard(tahunBulan: string): Promise<any> {
    // 1. Fetch total inflows & outflows for the month
    const cashflowRes = await pool.query(
      `SELECT tipe, SUM(jumlah) as total 
       FROM transaksi_keuangan 
       WHERE TO_CHAR(tanggal, 'YYYY-MM') = $1
       GROUP BY tipe`,
      [tahunBulan]
    );

    let inflow = 0;
    let outflow = 0;
    cashflowRes.rows.forEach(row => {
      if (row.tipe === 'inflow') inflow = parseFloat(row.total);
      if (row.tipe === 'outflow') outflow = parseFloat(row.total);
    });

    // 2. Fetch budget statuses
    const budgets = await this.getBudgets(tahunBulan);

    // 3. Check for any unresolved discrepancies (FR-010 Alert)
    const discrepancyRes = await pool.query(
      `SELECT COUNT(*) as count 
       FROM audit_reconciliation 
       WHERE status = 'Discrepancy / Selisih Dana Operasional' AND locked = FALSE`
    );
    const hasDiscrepancyAlert = parseInt(discrepancyRes.rows[0].count) > 0;

    // 4. Fetch daily transaction chart data
    const dailyRes = await pool.query(
      `SELECT tanggal, tipe, SUM(jumlah) as total 
       FROM transaksi_keuangan 
       WHERE TO_CHAR(tanggal, 'YYYY-MM') = $1
       GROUP BY tanggal, tipe
       ORDER BY tanggal ASC`,
      [tahunBulan]
    );

    const chartData: any = {};
    dailyRes.rows.forEach(row => {
      const dateStr = row.tanggal.toISOString ? row.tanggal.toISOString().split('T')[0] : row.tanggal;
      if (!chartData[dateStr]) {
        chartData[dateStr] = { date: dateStr, inflow: 0, outflow: 0 };
      }
      chartData[dateStr][row.tipe] = parseFloat(row.total);
    });

    return {
      period: tahunBulan,
      inflow,
      outflow,
      net_profit: inflow - outflow,
      budgets,
      has_discrepancy_alert: hasDiscrepancyAlert,
      chart_data: Object.values(chartData)
    };
  }

  /**
   * FR-010: Fetch audit periods history
   */
  async getAudits(): Promise<AuditRecord[]> {
    const res = await pool.query(
      'SELECT id, tanggal_mulai, tanggal_selesai, saldo_digital, saldo_fisik, selisih, status, justifikasi, locked, created_at, updated_at FROM audit_reconciliation ORDER BY created_at DESC'
    );

    return res.rows.map(row => ({
      id: row.id,
      tanggal_mulai: row.tanggal_mulai.toISOString ? row.tanggal_mulai.toISOString().split('T')[0] : row.tanggal_mulai,
      tanggal_selesai: row.tanggal_selesai.toISOString ? row.tanggal_selesai.toISOString().split('T')[0] : row.tanggal_selesai,
      saldo_digital: parseFloat(row.saldo_digital),
      saldo_fisik: parseFloat(row.saldo_fisik),
      selisih: parseFloat(row.selisih),
      status: row.status,
      justifikasi: row.justifikasi,
      locked: row.locked,
      created_at: row.created_at,
      updated_at: row.updated_at
    }));
  }

  /**
   * FR-010: Period-closing audits
   * physical cash vs digital balance reconciliation
   */
  async reconcilePeriod(data: {
    tanggal_mulai: string;
    tanggal_selesai: string;
    saldo_fisik: number;
  }): Promise<AuditRecord> {
    const { tanggal_mulai, tanggal_selesai, saldo_fisik } = data;
    const periodId = `${tanggal_mulai}_${tanggal_selesai}`;

    // 1. Calculate digital balance within period (Sum Inflow - Sum Outflow)
    const txRes = await pool.query(
      `SELECT tipe, SUM(jumlah) as total 
       FROM transaksi_keuangan 
       WHERE tanggal BETWEEN $1 AND $2
       GROUP BY tipe`,
      [tanggal_mulai, tanggal_selesai]
    );

    let digitalInflow = 0;
    let digitalOutflow = 0;
    txRes.rows.forEach(row => {
      if (row.tipe === 'inflow') digitalInflow = parseFloat(row.total);
      if (row.tipe === 'outflow') digitalOutflow = parseFloat(row.total);
    });

    const saldoDigital = digitalInflow - digitalOutflow;
    const selisih = saldo_fisik - saldoDigital;

    // Check discrepancy status
    let status: 'Audited & Reconciled' | 'Discrepancy / Selisih Dana Operasional';
    let locked = false;

    if (selisih === 0) {
      status = 'Audited & Reconciled';
      locked = true; // Automatically locked and closed
    } else {
      status = 'Discrepancy / Selisih Dana Operasional';
      locked = false; // Frozen until written justification is provided
    }

    await pool.query(
      `INSERT INTO audit_reconciliation (id, tanggal_mulai, tanggal_selesai, saldo_digital, saldo_fisik, selisih, status, justifikasi, locked)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)
       ON CONFLICT (id) DO UPDATE SET 
         saldo_fisik = EXCLUDED.saldo_fisik,
         saldo_digital = EXCLUDED.saldo_digital,
         selisih = EXCLUDED.selisih,
         status = EXCLUDED.status,
         locked = EXCLUDED.locked,
         updated_at = CURRENT_TIMESTAMP`,
      [periodId, tanggal_mulai, tanggal_selesai, saldoDigital, saldo_fisik, selisih, status, locked]
    );

    return {
      id: periodId,
      tanggal_mulai,
      tanggal_selesai,
      saldo_digital: saldoDigital,
      saldo_fisik,
      selisih,
      status,
      justifikasi: null,
      locked,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
  }

  /**
   * Submit written justification to resolve a discrepancy and close (lock) the period
   */
  async submitJustification(auditId: string, justifikasi: string): Promise<any> {
    if (!justifikasi || justifikasi.trim().length === 0) {
      throw new Error('Justifikasi tertulis harus disertakan untuk menutup selisih dana operasional.');
    }

    const res = await pool.query(
      `UPDATE audit_reconciliation 
       SET justifikasi = $1, status = 'Audited & Reconciled', locked = TRUE, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 RETURNING id`,
      [justifikasi, auditId]
    );

    if (res.rows.length === 0) {
      throw new Error(`Laporan audit dengan ID '${auditId}' tidak ditemukan.`);
    }

    return {
      success: true,
      message: 'Justifikasi selisih dana telah dicatat, periode audit berhasil direkonsiliasi dan dikunci.'
    };
  }
}
