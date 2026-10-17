import { Request, Response } from 'express';
import { dbAll, dbGet, dbRun } from '../db/database';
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

    // 0. Auto-create Vehicle Model in Master if non-empty and not already present
    if (cleanModel !== '') {
      const existingModel = await dbGet('SELECT id FROM vehicle_models WHERE name = ?', [cleanModel]);
      if (!existingModel) {
        await dbRun('INSERT OR IGNORE INTO vehicle_models (name) VALUES (?)', [cleanModel]);
      }
    }

    // 1. Auto-update or auto-create Customer Master
    let customerId: number | null = null;
    const existingCust = await dbGet<{ id: number }>('SELECT id FROM customers WHERE vehicle_number = ?', [cleanVehicle]);
    if (existingCust) {
      customerId = existingCust.id;
      await dbRun(
        'UPDATE customers SET vehicle_model = ?, customer_name = ?, mobile_number = ?, km_driven = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [cleanModel || '', cleanName, cleanMobile, kmNum, customerId]
      );
    } else {
      const custRes = await dbRun(
        'INSERT INTO customers (vehicle_number, vehicle_model, km_driven, customer_name, mobile_number) VALUES (?, ?, ?, ?, ?)',
        [cleanVehicle, cleanModel || '', kmNum, cleanName, cleanMobile]
      );
      customerId = custRes.lastID;
    }

    // Determine bill number
    let finalBillNo = bill_no;
    if (!finalBillNo) {
      const maxRow = await dbGet<{ maxBillNo: number | null }>('SELECT MAX(bill_no) as maxBillNo FROM bills');
      finalBillNo = (maxRow && maxRow.maxBillNo ? maxRow.maxBillNo : 0) + 1;
    }

    // 2. Insert Bill
    const billRes = await dbRun(
      `INSERT INTO bills (bill_no, customer_id, vehicle_number, vehicle_model, customer_name, mobile_number, km_driven, bill_date, total_amount, advance_amount, balance_amount, complaint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        finalBillNo,
        customerId,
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
    );

    const newBillId = billRes.lastID;

    // 3. Process items & Auto-create Products into Product Master & Auto-update Vehicle Model Price
    let modelIdForPrices: number | null = null;
    if (cleanModel !== '') {
      const modelObj = await dbGet<{ id: number }>('SELECT id FROM vehicle_models WHERE name = ?', [cleanModel]);
      if (modelObj) modelIdForPrices = modelObj.id;
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const prodName = (item.product_name || '').trim().toUpperCase();
      const qty = Number(item.qty) || 1;
      const amount = Number(item.amount) || 0;

      if (prodName !== '' && amount >= 0) {
        const unitPrice = qty > 0 ? amount / qty : amount;

        // Check Product Master auto-update/create
        let existingProd = await dbGet<{ id: number }>('SELECT id FROM products WHERE name = ?', [prodName]);
        let prodId: number;
        if (!existingProd) {
          const prodRes = await dbRun(
            'INSERT INTO products (name, stock_qty, selling_price) VALUES (?, ?, ?)',
            [prodName, 100, unitPrice]
          );
          prodId = prodRes.lastID;
        } else {
          prodId = existingProd.id;
        }

        // Insert item line
        await dbRun(
          'INSERT INTO bill_items (bill_id, s_no, product_name, qty, amount) VALUES (?, ?, ?, ?, ?)',
          [newBillId, item.s_no || (i + 1), prodName, qty, amount]
        );

        // Auto-update master price for this (vehicle_model + product)
        if (modelIdForPrices && prodId) {
          await dbRun(
            `INSERT INTO model_product_prices (vehicle_model_id, product_id, price, updated_at)
             VALUES (?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(vehicle_model_id, product_id)
             DO UPDATE SET price = excluded.price, updated_at = CURRENT_TIMESTAMP`,
            [modelIdForPrices, prodId, unitPrice]
          );
        }
      }
    }

    const createdBill = await dbGet('SELECT * FROM bills WHERE id = ?', [newBillId]);
    const insertedItems = await dbAll('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY s_no ASC', [newBillId]);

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

    if (cleanModel) {
      const existingModel = await dbGet('SELECT id FROM vehicle_models WHERE name = ?', [cleanModel]);
      if (!existingModel) {
        await dbRun('INSERT OR IGNORE INTO vehicle_models (name) VALUES (?)', [cleanModel]);
      }
    }

    await dbRun(
      `UPDATE bills SET vehicle_number = ?, vehicle_model = ?, customer_name = ?, mobile_number = ?, km_driven = ?, bill_date = ?, total_amount = ?, advance_amount = ?, balance_amount = ?, complaint = ? WHERE id = ?`,
      [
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
    );

    if (items && Array.isArray(items)) {
      // Re-create items
      await dbRun('DELETE FROM bill_items WHERE bill_id = ?', [id]);

      let modelIdForPrices: number | null = null;
      if (cleanModel !== '') {
        const modelObj = await dbGet<{ id: number }>('SELECT id FROM vehicle_models WHERE name = ?', [cleanModel]);
        if (modelObj) modelIdForPrices = modelObj.id;
      }

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const prodName = (item.product_name || '').trim().toUpperCase();
        const qty = Number(item.qty) || 1;
        const amount = Number(item.amount) || 0;

        if (prodName !== '' && amount >= 0) {
          const unitPrice = qty > 0 ? amount / qty : amount;

          // Check Product Master
          let existingProd = await dbGet<{ id: number }>('SELECT id FROM products WHERE name = ?', [prodName]);
          let prodId: number;
          if (!existingProd) {
            const prodRes = await dbRun(
              'INSERT INTO products (name, stock_qty, selling_price) VALUES (?, ?, ?)',
              [prodName, 100, unitPrice]
            );
            prodId = prodRes.lastID;
          } else {
            prodId = existingProd.id;
          }

          await dbRun(
            'INSERT INTO bill_items (bill_id, s_no, product_name, qty, amount) VALUES (?, ?, ?, ?, ?)',
            [id, item.s_no || (i + 1), prodName, qty, amount]
          );

          if (modelIdForPrices && prodId) {
            await dbRun(
              `INSERT INTO model_product_prices (vehicle_model_id, product_id, price, updated_at)
               VALUES (?, ?, ?, CURRENT_TIMESTAMP)
               ON CONFLICT(vehicle_model_id, product_id)
               DO UPDATE SET price = excluded.price, updated_at = CURRENT_TIMESTAMP`,
              [modelIdForPrices, prodId, unitPrice]
            );
          }
        }
      }
    }

    const updatedBill = await dbGet('SELECT * FROM bills WHERE id = ?', [id]);
    const updatedItems = await dbAll('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY s_no ASC', [id]);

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

    const todayBills = await dbAll('SELECT * FROM bills WHERE bill_date = ?', [today]);
    const todayCount = todayBills.length;
    const todayRevenue = todayBills.reduce((acc, b) => acc + (b.total_amount || 0), 0);

    const custCountRow = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM customers');
    const prodCountRow = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM products');
    const totalBillsRow = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM bills');
    const paidBillsRow = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM bills WHERE balance_amount <= 0');
    const dueBillsRow = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM bills WHERE balance_amount > 0');

    const recentBillsRows = await dbAll('SELECT * FROM bills WHERE bill_date = ? ORDER BY bill_no DESC', [today]);
    const recentBills = await Promise.all(
      recentBillsRows.map(async (b) => {
        const items = await dbAll('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY s_no ASC', [b.id]);
        return { ...b, items };
      })
    );

    const todayExpenses = await expenseService.getTodayExpenses(today);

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
