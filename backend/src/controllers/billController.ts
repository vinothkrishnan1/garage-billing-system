import { Request, Response } from 'express';
import { dbAll, dbGet, dbRun, dbBatch, BatchStatement } from '../db/database';
import { expenseService } from './expenseController';
import puppeteer from 'puppeteer';
import chromium from '@sparticuz/chromium';

export const getNextBillNo = async (req: Request, res: Response) => {
  try {
    const row = await dbGet<{ maxBillNo: number | null }>('SELECT MAX(bill_no) as maxBillNo FROM bills');
    const nextBillNo = (row && row.maxBillNo ? row.maxBillNo : 0) + 1;
    res.json({ success: true, nextBillNo });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getBills = async (req: Request, res: Response) => {
  try {
    const search = (req.query.search as string) || '';
    const startDate = (req.query.startDate as string) || '';
    const endDate = (req.query.endDate as string) || '';

    let sql = 'SELECT * FROM bills WHERE 1=1';
    let params: any[] = [];

    if (search) {
      sql += ' AND (vehicle_number LIKE ? OR customer_name LIKE ? OR mobile_number LIKE ? OR CAST(bill_no AS TEXT) LIKE ?';
      const term = `%${search}%`;
      params.push(term, term, term, term);

      const parsedNum = parseInt(search, 10);
      if (!isNaN(parsedNum)) {
        sql += ' OR bill_no = ?';
        params.push(parsedNum);
      }
      sql += ')';
    }

    if (startDate) {
      sql += ' AND bill_date >= ?';
      params.push(startDate);
    }

    if (endDate) {
      sql += ' AND bill_date <= ?';
      params.push(endDate);
    }

    // Optional pagination: only when ?page= is supplied (otherwise behaves exactly as before)
    if (req.query.page !== undefined) {
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const pageSize = Math.min(200, Math.max(1, parseInt(req.query.pageSize as string, 10) || 25));
      const where = sql.slice('SELECT * FROM bills'.length);

      const [rows, countRow] = await Promise.all([
        dbAll(`SELECT * FROM bills${where} ORDER BY bill_no DESC LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize]),
        dbGet<{ total: number }>(`SELECT COUNT(*) as total FROM bills${where}`, params)
      ]);
      const total = countRow ? Number(countRow.total) : 0;
      return res.json({
        success: true,
        data: rows,
        pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
      });
    }

    sql += ' ORDER BY bill_no DESC';

    const bills = await dbAll(sql, params);
    res.json({ success: true, data: bills });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getBillById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const bill = await dbGet('SELECT * FROM bills WHERE id = ?', [id]);
    if (!bill) {
      return res.status(404).json({ success: false, message: 'Bill not found' });
    }

    const items = await dbAll('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY s_no ASC', [id]);
    res.json({ success: true, data: { ...bill, items } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Builds the statements that store a bill's line items, auto-create missing products and keep the
// per-vehicle-model product prices up to date. Everything is expressed with sub-selects so the whole
// bill can be written in ONE atomic batch (previously ~3 sequential database round trips per line item).
function buildItemStatements(items: any[], billIdSql: string, billIdArgs: any[], cleanModel: string | null): BatchStatement[] {
  const statements: BatchStatement[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const prodName = (item.product_name || '').trim().toUpperCase();
    const qty = Number(item.qty) || 1;
    const amount = Number(item.amount) || 0;

    if (prodName !== '' && amount >= 0) {
      const unitPrice = qty > 0 ? amount / qty : amount;

      // Create the product in the master only if it does not exist yet (name is UNIQUE)
      statements.push({
        sql: `INSERT INTO products (name, stock_qty, selling_price)
              SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = ?)`,
        args: [prodName, 100, unitPrice, prodName]
      });

      statements.push({
        sql: `INSERT INTO bill_items (bill_id, s_no, product_name, qty, amount) VALUES (${billIdSql}, ?, ?, ?, ?)`,
        args: [...billIdArgs, item.s_no || (i + 1), prodName, qty, amount]
      });

      // Auto-update master price for this (vehicle model + product)
      if (cleanModel) {
        statements.push({
          sql: `INSERT INTO model_product_prices (vehicle_model_id, product_id, price, updated_at)
                SELECT m.id, p.id, ?, CURRENT_TIMESTAMP FROM vehicle_models m, products p
                WHERE m.name = ? AND p.name = ?
                ON CONFLICT(vehicle_model_id, product_id)
                DO UPDATE SET price = excluded.price, updated_at = CURRENT_TIMESTAMP`,
          args: [unitPrice, cleanModel, prodName]
        });
      }
    }
  }
  return statements;
}

export const createBill = async (req: Request, res: Response) => {
  try {
    const {
      bill_no,
      vehicle_number,
      vehicle_model,
      customer_name,
      mobile_number,
      km_driven,
      bill_date,
      total_amount,
      advance_amount,
      complaint,
      items
    } = req.body;

    if (!vehicle_number || !bill_date || !items || !Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Vehicle number, date, and items are required' });
    }

    const cleanVehicle = vehicle_number.trim().toUpperCase();
    const cleanModel = (vehicle_model || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const cleanName = (customer_name || '').trim();
    const cleanMobile = (mobile_number || '').trim();
    const kmNum = Number(km_driven) || 0;
    const totalNum = Number(total_amount) || 0;
    const advanceNum = Number(advance_amount) || 0;
    const balanceNum = totalNum - advanceNum;

    // Determine bill number (only needs a lookup when the client did not send one)
    let finalBillNo = bill_no;
    if (!finalBillNo) {
      const maxRow = await dbGet<{ maxBillNo: number | null }>('SELECT MAX(bill_no) as maxBillNo FROM bills');
      finalBillNo = (maxRow && maxRow.maxBillNo ? maxRow.maxBillNo : 0) + 1;
    }

    // Everything below is written in ONE atomic batch: either the whole bill is saved or nothing is.
    const statements: BatchStatement[] = [];

    // 0. Auto-create Vehicle Model in Master if non-empty and not already present
    if (cleanModel !== '') {
      statements.push({
        sql: 'INSERT INTO vehicle_models (name) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM vehicle_models WHERE name = ?)',
        args: [cleanModel, cleanModel]
      });
    }

    // 1. Auto-update or auto-create Customer Master (vehicle_number is UNIQUE)
    statements.push({
      sql: `UPDATE customers SET vehicle_model = ?, customer_name = ?, mobile_number = ?, km_driven = ?, updated_at = CURRENT_TIMESTAMP
            WHERE vehicle_number = ?`,
      args: [cleanModel || '', cleanName, cleanMobile, kmNum, cleanVehicle]
    });
    statements.push({
      sql: `INSERT INTO customers (vehicle_number, vehicle_model, km_driven, customer_name, mobile_number)
            SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM customers WHERE vehicle_number = ?)`,
      args: [cleanVehicle, cleanModel || '', kmNum, cleanName, cleanMobile, cleanVehicle]
    });

    // 2. Insert Bill
    statements.push({
      sql: `INSERT INTO bills (bill_no, customer_id, vehicle_number, vehicle_model, customer_name, mobile_number, km_driven, bill_date, total_amount, advance_amount, balance_amount, complaint)
            VALUES (?, (SELECT id FROM customers WHERE vehicle_number = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        finalBillNo,
        cleanVehicle,
        cleanVehicle,
        cleanModel,
        cleanName,
        cleanMobile,
        kmNum,
        bill_date,
        totalNum,
        advanceNum,
        balanceNum,
        complaint || ''
      ]
    });

    // 3. Items, product auto-creation and model price updates
    statements.push(...buildItemStatements(items, '(SELECT id FROM bills WHERE bill_no = ?)', [finalBillNo], cleanModel));

    // 4. Read the saved bill back inside the same round trip
    statements.push({ sql: 'SELECT * FROM bills WHERE bill_no = ?', args: [finalBillNo] });
    statements.push({
      sql: 'SELECT * FROM bill_items WHERE bill_id = (SELECT id FROM bills WHERE bill_no = ?) ORDER BY s_no ASC',
      args: [finalBillNo]
    });

    const results = await dbBatch(statements);
    const createdBill = results[results.length - 2][0];
    const insertedItems = results[results.length - 1];

    res.status(201).json({ success: true, data: { ...createdBill, items: insertedItems } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateBill = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const {
      vehicle_number,
      vehicle_model,
      customer_name,
      mobile_number,
      km_driven,
      bill_date,
      total_amount,
      advance_amount,
      complaint,
      items
    } = req.body;

    const existingBill = await dbGet('SELECT * FROM bills WHERE id = ?', [id]);
    if (!existingBill) {
      return res.status(404).json({ success: false, message: 'Bill not found' });
    }

    const cleanVehicle = vehicle_number ? vehicle_number.trim().toUpperCase() : existingBill.vehicle_number;
    const cleanModel = vehicle_model !== undefined ? vehicle_model.trim().replace(/\s+/g, ' ').toUpperCase() : existingBill.vehicle_model;
    const cleanName = customer_name !== undefined ? customer_name.trim() : existingBill.customer_name;
    const cleanMobile = mobile_number !== undefined ? mobile_number.trim() : existingBill.mobile_number;
    const kmNum = km_driven !== undefined ? Number(km_driven) : existingBill.km_driven;
    const totalNum = total_amount !== undefined ? Number(total_amount) : existingBill.total_amount;
    const advanceNum = advance_amount !== undefined ? Number(advance_amount) : existingBill.advance_amount;
    const balanceNum = totalNum - advanceNum;

    // The whole edit is written in ONE atomic batch (previously dozens of sequential round trips)
    const statements: BatchStatement[] = [];

    if (cleanModel) {
      statements.push({
        sql: 'INSERT INTO vehicle_models (name) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM vehicle_models WHERE name = ?)',
        args: [cleanModel, cleanModel]
      });
    }

    statements.push({
      sql: `UPDATE bills SET vehicle_number = ?, vehicle_model = ?, customer_name = ?, mobile_number = ?, km_driven = ?, bill_date = ?, total_amount = ?, advance_amount = ?, balance_amount = ?, complaint = ? WHERE id = ?`,
      args: [
        cleanVehicle,
        cleanModel,
        cleanName,
        cleanMobile,
        kmNum,
        bill_date || existingBill.bill_date,
        totalNum,
        advanceNum,
        balanceNum,
        complaint !== undefined ? complaint : existingBill.complaint,
        id
      ]
    });

    if (items && Array.isArray(items)) {
      // Re-create items
      statements.push({ sql: 'DELETE FROM bill_items WHERE bill_id = ?', args: [id] });
      statements.push(...buildItemStatements(items, '?', [id], cleanModel));
    }

    statements.push({ sql: 'SELECT * FROM bills WHERE id = ?', args: [id] });
    statements.push({ sql: 'SELECT * FROM bill_items WHERE bill_id = ? ORDER BY s_no ASC', args: [id] });

    const results = await dbBatch(statements);
    const updatedBill = results[results.length - 2][0];
    const updatedItems = results[results.length - 1];

    res.json({ success: true, data: { ...updatedBill, items: updatedItems } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteBill = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await dbGet('SELECT * FROM bills WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Bill not found' });
    }

    await dbRun('DELETE FROM bill_items WHERE bill_id = ?', [id]);
    await dbRun('DELETE FROM bills WHERE id = ?', [id]);

    res.json({ success: true, message: 'Bill deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const markPaymentPaid = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await dbGet('SELECT * FROM bills WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Bill not found' });
    }

    const totalAmt = Number(existing.total_amount) || 0;
    await dbRun(
      'UPDATE bills SET advance_amount = ?, balance_amount = 0 WHERE id = ?',
      [totalAmt, id]
    );

    const updated = await dbGet('SELECT * FROM bills WHERE id = ?', [id]);
    const items = await dbAll('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY s_no ASC', [id]);

    res.json({ success: true, message: 'Payment marked as received successfully', data: { ...updated, items } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getDashboardStats = async (req: Request, res: Response) => {
  try {
    const today = new Date().toISOString().split('T')[0];

    // Independent queries run in parallel (each is a network round trip to Turso)
    const [
      recentBillsRows,
      custCountRow,
      prodCountRow,
      billCountsRow,
      todayExpenses
    ] = await Promise.all([
      dbAll('SELECT * FROM bills WHERE bill_date = ? ORDER BY bill_no DESC', [today]),
      dbGet<{ count: number }>('SELECT COUNT(*) as count FROM customers'),
      dbGet<{ count: number }>('SELECT COUNT(*) as count FROM products'),
      dbGet<{ total: number; paid: number | null; due: number | null }>(
        'SELECT COUNT(*) as total, SUM(CASE WHEN balance_amount <= 0 THEN 1 ELSE 0 END) as paid, SUM(CASE WHEN balance_amount > 0 THEN 1 ELSE 0 END) as due FROM bills'
      ),
      expenseService.getTodayExpenses(today)
    ]);

    const todayCount = recentBillsRows.length;
    const todayRevenue = recentBillsRows.reduce((acc, b) => acc + (b.total_amount || 0), 0);
    const totalBillsRow = { count: billCountsRow ? Number(billCountsRow.total) : 0 };
    const paidBillsRow = { count: billCountsRow ? Number(billCountsRow.paid || 0) : 0 };
    const dueBillsRow = { count: billCountsRow ? Number(billCountsRow.due || 0) : 0 };

    // One query for all of today's bill items instead of one per bill
    const itemsByBill = new Map<number, any[]>();
    if (recentBillsRows.length > 0) {
      const ids = recentBillsRows.map((b) => b.id);
      const allItems = await dbAll(
        `SELECT * FROM bill_items WHERE bill_id IN (${ids.map(() => '?').join(',')}) ORDER BY bill_id, s_no ASC`,
        ids
      );
      for (const it of allItems) {
        const key = Number(it.bill_id);
        if (!itemsByBill.has(key)) itemsByBill.set(key, []);
        itemsByBill.get(key)!.push(it);
      }
    }
    const recentBills = recentBillsRows.map((b) => ({ ...b, items: itemsByBill.get(Number(b.id)) || [] }));

    res.json({
      success: true,
      stats: {
        todayBillsCount: todayCount,
        todayRevenue: todayRevenue,
        todayExpenses: todayExpenses,
        totalCustomers: custCountRow ? custCountRow.count : 0,
        totalProducts: prodCountRow ? prodCountRow.count : 0,
        totalBillsCount: totalBillsRow ? totalBillsRow.count : 0,
        paidBillsCount: paidBillsRow ? paidBillsRow.count : 0,
        dueBillsCount: dueBillsRow ? dueBillsRow.count : 0,
        recentBills
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const generatePdf = async (req: Request, res: Response) => {
  try {
    const { html } = req.body;
    if (!html) {
      return res.status(400).json({ success: false, message: 'HTML content is required' });
    }

    let executablePath: string | undefined = undefined;
    try {
      if (process.env.NODE_ENV === 'production' || process.env.RENDER) {
        executablePath = await chromium.executablePath();
      }
    } catch (err) {
      console.log('Falling back to default local Chromium executable path:', err);
    }

    const browser = await puppeteer.launch({
      headless: true,
      executablePath,
      args: [
        ...chromium.args,
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--single-process',
        '--no-zygote',
        '--font-render-hinting=none'
      ],
    });

    const page = await browser.newPage();
    
    // Set viewport to exact A4 size at standard 96 DPI (794px x 1123px)
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });

    const fullHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <link href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet">
          <style>
            @page {
              size: A4 portrait;
              margin: 10mm 8mm 10mm 8mm;
            }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            html, body { 
              margin: 0; 
              padding: 0; 
              background-color: white;
              width: 100%;
              height: 100%;
            }
            .invoice-document {
              margin: 0 auto !important;
              border: 2px solid #1a237e !important;
              box-shadow: none !important;
            }
            .font-text { font-family: 'Bookman Old Style', 'Bookman', 'URW Bookman L', 'Lora', Georgia, serif !important; }
            .font-numeric { font-family: 'Arial', sans-serif !important; }
            .bill-table-grid td, .bill-table-grid th {
              border-right: 1.5px solid #1a237e !important;
              border-bottom: 1px solid #1a237e !important;
              padding: 4px 6px !important;
            }
            .bill-table-grid tr td:last-child, .bill-table-grid tr th:last-child {
              border-right: none !important;
            }
          </style>
        </head>
        <body style="display: flex; justify-content: center; align-items: flex-start;">
          ${html}
        </body>
      </html>
    `;

    await page.setContent(fullHtml, { waitUntil: 'load' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: {
        top: '10mm',
        right: '8mm',
        bottom: '10mm',
        left: '8mm'
      }
    });

    await browser.close();

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename=invoice.pdf');
    res.send(Buffer.from(pdfBuffer));
  } catch (error: any) {
    console.error('PDF Generation Error:', error);
    res.status(500).json({ success: false, message: 'Failed to generate PDF' });
  }
};
