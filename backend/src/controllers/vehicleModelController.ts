import { Request, Response } from 'express';
import { dbAll, dbGet, dbRun, dbBatch, BatchStatement } from '../db/database';
import { readPageRequest, runPaged } from '../utils/pagination';

// Helper to normalize vehicle model names for duplicate checks
export const normalizeVehicleModelName = (name: string): string => {
  return name.trim().replace(/\s+/g, ' ').toUpperCase();
};

export const getVehicleModels = async (req: Request, res: Response) => {
  try {
    const search = (req.query.search as string) || '';
    let sql = 'SELECT * FROM vehicle_models';
    let params: any[] = [];
    if (search) {
      sql += ' WHERE name LIKE ?';
      params.push(`%${search}%`);
    }
    sql += ' ORDER BY name ASC';

    const pageReq = readPageRequest(req.query);
    if (pageReq) {
      const { rows, info } = await runPaged(sql, params, pageReq);
      return res.json({ success: true, data: rows, pagination: info });
    }

    const models = await dbAll(sql, params);
    res.json({ success: true, data: models });
  } catch (error: any) {
    console.error('Vehicle Model Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const getVehicleModelById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const model = await dbGet('SELECT * FROM vehicle_models WHERE id = ?', [id]);
    if (!model) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found' });
    }
    res.json({ success: true, data: model });
  } catch (error: any) {
    console.error('Vehicle Model Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const createVehicleModel = async (req: Request, res: Response) => {
  try {
    const { name } = req.body;
    if (!name || typeof name !== 'string' || name.trim() === '') {
      return res.status(400).json({ success: false, message: 'Vehicle Model Name is required' });
    }

    const cleanName = normalizeVehicleModelName(name);
    const existing = await dbGet('SELECT id FROM vehicle_models WHERE name = ?', [cleanName]);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Vehicle model already exists' });
    }

    const result = await dbRun(
      'INSERT INTO vehicle_models (name) VALUES (?)',
      [cleanName]
    );

    const newModel = await dbGet('SELECT * FROM vehicle_models WHERE id = ?', [result.lastID]);
    res.status(201).json({ success: true, data: newModel });
  } catch (error: any) {
    console.error('Vehicle Model Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const updateVehicleModel = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name } = req.body;

    const existing = await dbGet('SELECT * FROM vehicle_models WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found' });
    }

    if (!name || typeof name !== 'string' || name.trim() === '') {
      return res.status(400).json({ success: false, message: 'Vehicle Model Name is required' });
    }

    const cleanName = normalizeVehicleModelName(name);

    if (cleanName !== existing.name) {
      const dup = await dbGet('SELECT id FROM vehicle_models WHERE name = ? AND id != ?', [cleanName, id]);
      if (dup) {
        return res.status(400).json({ success: false, message: 'Another vehicle model with this name already exists' });
      }
    }

    await dbRun(
      'UPDATE vehicle_models SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [cleanName, id]
    );

    const updated = await dbGet('SELECT * FROM vehicle_models WHERE id = ?', [id]);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Vehicle Model Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const getVehicleModelProducts = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const model = await dbGet('SELECT * FROM vehicle_models WHERE id = ?', [id]);
    if (!model) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found' });
    }

    const products = await dbAll(`
      SELECT 
        p.id as product_id,
        p.name as product_name,
        p.stock_qty,
        COALESCE(mpp.price, p.selling_price) as price,
        p.selling_price as global_default_price,
        (mpp.price IS NOT NULL) as is_custom_price,
        mpp.updated_at as price_updated_at
      FROM products p
      LEFT JOIN model_product_prices mpp ON p.id = mpp.product_id AND mpp.vehicle_model_id = ?
      ORDER BY p.name ASC
    `, [id]);

    res.json({ success: true, data: { model, products } });
  } catch (error: any) {
    console.error('Vehicle Model Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const bulkUpdateVehicleModelProducts = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { prices } = req.body; // Array of { product_id, price }

    const model = await dbGet('SELECT id FROM vehicle_models WHERE id = ?', [id]);
    if (!model) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found' });
    }

    if (!Array.isArray(prices)) {
      return res.status(400).json({ success: false, message: 'Prices list must be an array' });
    }

    // All price upserts are sent as ONE atomic batch (previously one network round trip per product)
    const statements: BatchStatement[] = [];
    for (const item of prices) {
      const prodId = Number(item.product_id);
      const priceVal = Number(item.price);
      if (prodId && !isNaN(priceVal) && priceVal >= 0) {
        statements.push({
          sql: `
            INSERT INTO model_product_prices (vehicle_model_id, product_id, price, updated_at)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(vehicle_model_id, product_id)
            DO UPDATE SET price = excluded.price, updated_at = CURRENT_TIMESTAMP
          `,
          args: [id, prodId, priceVal]
        });
      }
    }
    await dbBatch(statements);

    res.json({ success: true, message: 'Model product prices updated successfully' });
  } catch (error: any) {
    console.error('Vehicle Model Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const deleteVehicleModel = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await dbGet('SELECT * FROM vehicle_models WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found' });
    }

    await dbRun('DELETE FROM vehicle_models WHERE id = ?', [id]);
    res.json({ success: true, message: 'Vehicle model deleted successfully' });
  } catch (error: any) {
    console.error('Vehicle Model Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};
