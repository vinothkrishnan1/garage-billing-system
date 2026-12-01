import sqlite3 from 'sqlite3';
import { createClient } from '@libsql/client';
import path from 'path';
import fs from 'fs';

// Helper function to log detailed SQLite / DB errors as required
export function logSqlError(context: string, error: any) {
  console.error(`--- SQLITE ERROR DETECTED (${context}) ---`);
  console.error('Stack Trace:', error?.stack || error);
  console.error('Database Path:', dbPath);
  console.error('Current Working Directory:', process.cwd());
  console.error('SQLite Error Code:', error?.code || 'N/A');
  console.error('-------------------------------------------');
}

const targetDir = process.cwd().endsWith('backend')
  ? process.cwd()
  : path.resolve(process.cwd(), 'backend');
const dbPath = path.resolve(targetDir, 'garage_billing.db');

// Ensure database directory exists
if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
}

// Check database file existence and write permissions
const dbExists = fs.existsSync(dbPath);
let dbWritable = false;

try {
  if (dbExists) {
    fs.accessSync(dbPath, fs.constants.W_OK);
    dbWritable = true;
  } else {
    // Check if target directory is writable to create database file
    fs.accessSync(targetDir, fs.constants.W_OK);
    dbWritable = true;
  }
} catch (permErr: any) {
  console.error(`Permission check failed for database at path: ${dbPath}`);
  console.error(`Error details:`, permErr);
  dbWritable = false;
}

console.log(`Database path: ${dbPath}`);
console.log(`Database exists: ${dbExists}`);
console.log(`Database writable: ${dbWritable}`);

const isTurso = !!process.env.TURSO_DATABASE_URL;
export let libsqlClient: any = null;
export let db: any = null;

if (isTurso) {
  console.log(`Connecting to Turso Cloud Database at: ${process.env.TURSO_DATABASE_URL}`);
  libsqlClient = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN || undefined
  });
} else {
  db = new sqlite3.Database(dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
    if (err) {
      console.error('Failed to open database connection:', err.message);
      logSqlError('Database Connection Open', err);
    } else {
      console.log('Connected successfully to local SQLite database.');
    }
  });
}

// Helper for promise-based db queries with detailed error logging
export const dbRun = async (sql: string, params: any[] = []): Promise<{ lastID: number; changes: number }> => {
  if (isTurso) {
    try {
      const res = await libsqlClient.execute({ sql, args: params });
      return { lastID: Number(res.lastInsertRowid || 0), changes: res.rowsAffected };
    } catch (err: any) {
      logSqlError(`Turso dbRun query: ${sql}`, err);
      throw err;
    }
  } else {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (this: any, err: any) {
        if (err) {
          logSqlError(`dbRun query: ${sql}`, err);
          reject(err);
        } else {
          resolve({ lastID: this.lastID, changes: this.changes });
        }
      });
    });
  }
};

export const dbGet = async <T = any>(sql: string, params: any[] = []): Promise<T | undefined> => {
  if (isTurso) {
    try {
      const res = await libsqlClient.execute({ sql, args: params });
      return res.rows[0] as unknown as T | undefined;
    } catch (err: any) {
      logSqlError(`Turso dbGet query: ${sql}`, err);
      throw err;
    }
  } else {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err: any, row: any) => {
        if (err) {
          logSqlError(`dbGet query: ${sql}`, err);
          reject(err);
        } else {
          resolve(row as T);
        }
      });
    });
  }
};

export const dbAll = async <T = any>(sql: string, params: any[] = []): Promise<T[]> => {
  if (isTurso) {
    try {
      const res = await libsqlClient.execute({ sql, args: params });
      return res.rows as unknown as T[];
    } catch (err: any) {
      logSqlError(`Turso dbAll query: ${sql}`, err);
      throw err;
    }
  } else {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err: any, rows: any[]) => {
        if (err) {
          logSqlError(`dbAll query: ${sql}`, err);
          reject(err);
        } else {
          resolve(rows as T[]);
        }
      });
    });
  }
};

export interface BatchStatement {
  sql: string;
  args?: any[];
}

// Local SQLite has one shared connection, so transactions must not interleave between concurrent requests
let localTransactionQueue: Promise<unknown> = Promise.resolve();

// Runs several statements as ONE atomic transaction (all succeed or all roll back).
// On Turso this is a single network round trip. Returns the rows produced by each statement
// (only SELECT statements produce rows). Statements can reference each other with sub-selects,
// so no per-statement round trip is needed to learn generated IDs.
export const dbBatch = async (statements: BatchStatement[]): Promise<any[][]> => {
  if (statements.length === 0) return [];

  if (isTurso) {
    try {
      const results = await libsqlClient.batch(
        statements.map((st) => ({ sql: st.sql, args: st.args || [] })),
        'write'
      );
      return results.map((r: any) => r.rows as any[]);
    } catch (err: any) {
      logSqlError('Turso dbBatch', err);
      throw err;
    }
  }

  const run = async (): Promise<any[][]> => {
    await dbRun('BEGIN IMMEDIATE');
    try {
      const out: any[][] = [];
      for (const st of statements) {
        if (/^\s*SELECT\b/i.test(st.sql)) out.push(await dbAll(st.sql, st.args || []));
        else {
          await dbRun(st.sql, st.args || []);
          out.push([]);
        }
      }
      await dbRun('COMMIT');
      return out;
    } catch (err) {
      try {
        await dbRun('ROLLBACK');
      } catch {
        /* nothing to roll back */
      }
      throw err;
    }
  };

  const result = localTransactionQueue.then(run, run);
  localTransactionQueue = result.catch(() => undefined);
  return result;
};

// Runs many schema statements in a single network round trip on Turso (sequential locally)
async function runDdl(statements: string[]): Promise<void> {
  if (isTurso) {
    try {
      await libsqlClient.batch(statements.map((sql) => ({ sql, args: [] })), 'write');
    } catch (err: any) {
      logSqlError('Turso schema batch', err);
      throw err;
    }
  } else {
    for (const sql of statements) await dbRun(sql);
  }
}

export async function initDatabase() {
  await dbRun('PRAGMA foreign_keys = ON;');

  // Schema statements are collected and sent in ONE round trip (all are idempotent: IF NOT EXISTS)
  const ddl: string[] = [];

  // Products Table
  ddl.push(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      stock_qty INTEGER DEFAULT 0,
      selling_price REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Customers Table
  ddl.push(`
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_number TEXT UNIQUE NOT NULL,
      vehicle_model TEXT NOT NULL,
      km_driven INTEGER DEFAULT 0,
      customer_name TEXT DEFAULT '',
      mobile_number TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Bills Table
  ddl.push(`
    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_no INTEGER UNIQUE NOT NULL,
      customer_id INTEGER,
      vehicle_number TEXT NOT NULL,
      vehicle_model TEXT,
      customer_name TEXT,
      mobile_number TEXT,
      km_driven INTEGER,
      bill_date TEXT NOT NULL,
      total_amount REAL NOT NULL,
      advance_amount REAL DEFAULT 0,
      balance_amount REAL NOT NULL,
      complaint TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
    );
  `);

  // Bill Items Table
  ddl.push(`
    CREATE TABLE IF NOT EXISTS bill_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL,
      s_no INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      qty REAL DEFAULT 1,
      amount REAL NOT NULL,
      FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE
    );
  `);

  // Expenses Table
  ddl.push(`
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      remarks TEXT,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Vehicle Models Table
  ddl.push(`
    CREATE TABLE IF NOT EXISTS vehicle_models (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Model-Product Prices Table (Vehicle Model + Product Pricing Relationship)
  ddl.push(`
    CREATE TABLE IF NOT EXISTS model_product_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_model_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      price REAL NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (vehicle_model_id) REFERENCES vehicle_models(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      UNIQUE(vehicle_model_id, product_id)
    );
  `);

  // Create Indexes for High Performance Querying
  ddl.push('CREATE INDEX IF NOT EXISTS idx_bills_date ON bills(bill_date);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_bills_vehicle ON bills(vehicle_number);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_bills_bill_no ON bills(bill_no);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_customers_vehicle ON customers(vehicle_number);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile_number);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_vehicle_models_name ON vehicle_models(name);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_bill_items_bill_id ON bill_items(bill_id);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);');
  ddl.push('CREATE INDEX IF NOT EXISTS idx_model_product_prices_lookup ON model_product_prices(vehicle_model_id, product_id);');

  await runDdl(ddl);

  // Existence checks are independent: run them concurrently
  const [modelCount, productCount, customerCount] = await Promise.all([
    dbGet<{ count: number }>('SELECT COUNT(*) as count FROM vehicle_models'),
    dbGet<{ count: number }>('SELECT COUNT(*) as count FROM products'),
    dbGet<{ count: number }>('SELECT COUNT(*) as count FROM customers')
  ]);

  // Seed initial vehicle models if empty
  if (modelCount && modelCount.count === 0) {
    const sampleModels = [
      'HIMALAYAN',
      'CLASSIC 350',
      'METEOR 350',
      'HUNTER 350',
      'BULLET 350',
      'CONTINENTAL GT 650',
      'INTERCEPTOR 650',
      'HERO SPLENDOR',
      'HONDA ACTIVA',
      'TVS APACHE',
      'PULSAR 150'
    ];

    for (const modelName of sampleModels) {
      await dbRun(
        'INSERT OR IGNORE INTO vehicle_models (name) VALUES (?)',
        [modelName]
      );
    }
  }

  // Seed sample products & customers if empty
  if (productCount && productCount.count === 0) {
    console.log('Seeding initial products & sample bill data...');

    const sampleProducts = [
      { name: 'OIL & OIL FILTER', stock_qty: 25, selling_price: 1650.00 },
      { name: 'CLUTCH CABLE', stock_qty: 15, selling_price: 220.00 },
      { name: 'FRONT DISC PAD', stock_qty: 12, selling_price: 250.00 },
      { name: 'GRIP SET', stock_qty: 20, selling_price: 140.00 },
      { name: 'REAR DISC PAD', stock_qty: 10, selling_price: 250.00 },
      { name: 'REAR SHOCKHOSPER', stock_qty: 5, selling_price: 4200.00 },
      { name: 'SHOCKHOSPER HARM', stock_qty: 8, selling_price: 1850.00 },
      { name: 'DROP LINK SUB ASSEMBLY', stock_qty: 6, selling_price: 1253.00 },
      { name: 'COURIER CHARGE', stock_qty: 999, selling_price: 350.00 },
      { name: 'WATER WASH', stock_qty: 999, selling_price: 250.00 },
      { name: 'DISC OIL', stock_qty: 30, selling_price: 120.00 },
      { name: 'CHAIN LUBE', stock_qty: 40, selling_price: 100.00 },
      { name: 'LABOUR', stock_qty: 999, selling_price: 2850.00 },
      { name: 'SPARK PLUG TWIN', stock_qty: 18, selling_price: 450.00 },
      { name: 'AIR FILTER ELEMENT', stock_qty: 14, selling_price: 380.00 }
    ];

    for (const prod of sampleProducts) {
      await dbRun(
        'INSERT INTO products (name, stock_qty, selling_price) VALUES (?, ?, ?)',
        [prod.name, prod.stock_qty, prod.selling_price]
      );
    }
  }

  if (customerCount && customerCount.count === 0) {
    const sampleCustomers = [
      {
        vehicle_number: 'TN 02 BV 7500',
        vehicle_model: 'HIMALAYAN',
        km_driven: 8047,
        customer_name: 'U.Vignesh Kumar',
        mobile_number: '+91 98400 12345'
      },
      {
        vehicle_number: 'TN 09 CB 4411',
        vehicle_model: 'CLASSIC 350',
        km_driven: 14200,
        customer_name: 'Rajesh R.',
        mobile_number: '+91 98841 99882'
      },
      {
        vehicle_number: 'TN 07 DC 1289',
        vehicle_model: 'METEOR 350',
        km_driven: 6200,
        customer_name: 'Karthik S.',
        mobile_number: '+91 97910 44321'
      }
    ];

    for (const cust of sampleCustomers) {
      await dbRun(
        'INSERT INTO customers (vehicle_number, vehicle_model, km_driven, customer_name, mobile_number) VALUES (?, ?, ?, ?, ?)',
        [cust.vehicle_number, cust.vehicle_model, cust.km_driven, cust.customer_name, cust.mobile_number]
      );
    }

    // Seed Sample Bill 001 matching sample image
    const sampleBill = {
      bill_no: 1,
      vehicle_number: 'TN 02 BV 7500',
      vehicle_model: 'HIMALAYAN',
      customer_name: 'U.Vignesh Kumar',
      mobile_number: '+91 98400 12345',
      km_driven: 8047,
      bill_date: '2026-07-23',
      total_amount: 13483.00,
      advance_amount: 0,
      balance_amount: 13483.00,
      complaint: 'General Service, Front & Rear brake noise check, Chain adjustment.'
    };

    const cust = await dbGet<{ id: number }>('SELECT id FROM customers WHERE vehicle_number = ?', [sampleBill.vehicle_number]);

    const res = await dbRun(
      `INSERT INTO bills (bill_no, customer_id, vehicle_number, vehicle_model, customer_name, mobile_number, km_driven, bill_date, total_amount, advance_amount, balance_amount, complaint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sampleBill.bill_no,
        cust ? cust.id : null,
        sampleBill.vehicle_number,
        sampleBill.vehicle_model,
        sampleBill.customer_name,
        sampleBill.mobile_number,
        sampleBill.km_driven,
        sampleBill.bill_date,
        sampleBill.total_amount,
        sampleBill.advance_amount,
        sampleBill.balance_amount,
        sampleBill.complaint
      ]
    );

    const billId = res.lastID;

    const items = [
      { s_no: 1, product_name: 'OIL & OIL FILTER', qty: 1, amount: 1650.00 },
      { s_no: 2, product_name: 'CLUTCH CABLE', qty: 1, amount: 220.00 },
      { s_no: 3, product_name: 'FRONT DISC PAD', qty: 1, amount: 250.00 },
      { s_no: 4, product_name: 'GRIP SET', qty: 1, amount: 140.00 },
      { s_no: 5, product_name: 'REAR DISC PAD', qty: 1, amount: 250.00 },
      { s_no: 6, product_name: 'REAR SHOCKHOSPER', qty: 1, amount: 4200.00 },
      { s_no: 7, product_name: 'SHOCKHOSPER HARM', qty: 1, amount: 1850.00 },
      { s_no: 8, product_name: 'DROP LINK SUB ASSEMBLY', qty: 1, amount: 1253.00 },
      { s_no: 9, product_name: 'COURIER CHARGE', qty: 1, amount: 350.00 },
      { s_no: 10, product_name: 'WATER WASH', qty: 1, amount: 250.00 },
      { s_no: 11, product_name: 'DISC OIL', qty: 1, amount: 120.00 },
      { s_no: 12, product_name: 'CHAIN LUBE', qty: 1, amount: 100.00 },
      { s_no: 13, product_name: 'LABOUR', qty: 1, amount: 2850.00 }
    ];

    for (const item of items) {
      await dbRun(
        'INSERT INTO bill_items (bill_id, s_no, product_name, qty, amount) VALUES (?, ?, ?, ?, ?)',
        [billId, item.s_no, item.product_name, item.qty, item.amount]
      );
    }
  }

  // Auto-migrate historical bill records into model_product_prices table
  await migrateModelProductPrices();
}

export async function migrateModelProductPrices() {
  try {
    const existingCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM model_product_prices');
    if (existingCount && existingCount.count > 0) {
      return; // Migration already run
    }

    console.log('Migrating historical billing data into vehicle-model-specific product prices...');

    const historicalItems = await dbAll<{
      vehicle_model: string;
      product_name: string;
      qty: number;
      amount: number;
      bill_date: string;
      bill_no: number;
      bill_id: number;
    }>(`
      SELECT 
        b.vehicle_model,
        bi.product_name,
        bi.qty,
        bi.amount,
        b.bill_date,
        b.bill_no,
        bi.bill_id
      FROM bill_items bi
      JOIN bills b ON bi.bill_id = b.id
      WHERE b.vehicle_model IS NOT NULL AND b.vehicle_model != ''
        AND bi.product_name IS NOT NULL AND bi.product_name != ''
      ORDER BY b.bill_date DESC, b.bill_no DESC, bi.id DESC
    `);

    const latestPrices = new Map<string, { modelName: string; productName: string; unitPrice: number }>();

    for (const item of historicalItems) {
      const normModel = item.vehicle_model.trim().replace(/\s+/g, ' ').toUpperCase();
      const normProd = item.product_name.trim().toUpperCase();
      if (!normModel || !normProd) continue;

      const key = `${normModel}|||${normProd}`;
      if (!latestPrices.has(key)) {
        const qtyNum = Number(item.qty) || 1;
        const amtNum = Number(item.amount) || 0;
        const unitPrice = qtyNum > 0 ? amtNum / qtyNum : amtNum;
        latestPrices.set(key, { modelName: normModel, productName: normProd, unitPrice });
      }
    }

    for (const { modelName, productName, unitPrice } of latestPrices.values()) {
      let model = await dbGet<{ id: number }>('SELECT id FROM vehicle_models WHERE name = ?', [modelName]);
      if (!model) {
        const res = await dbRun('INSERT INTO vehicle_models (name) VALUES (?)', [modelName]);
        model = { id: res.lastID };
      }

      let prod = await dbGet<{ id: number }>('SELECT id FROM products WHERE name = ?', [productName]);
      if (!prod) {
        const res = await dbRun(
          'INSERT INTO products (name, stock_qty, selling_price) VALUES (?, ?, ?)',
          [productName, 100, unitPrice]
        );
        prod = { id: res.lastID };
      }

      await dbRun(
        `INSERT OR IGNORE INTO model_product_prices (vehicle_model_id, product_id, price) VALUES (?, ?, ?)`,
        [model.id, prod.id, unitPrice]
      );
    }

    console.log(`Successfully migrated ${latestPrices.size} model-product pricing entries from historical billing records.`);
  } catch (err) {
    console.error('Error migrating model product prices:', err);
  }
}
