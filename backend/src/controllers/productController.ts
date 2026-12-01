import { Request, Response } from 'express';
import { dbAll, dbGet, dbRun } from '../db/database';
import { readPageRequest, runPaged } from '../utils/pagination';

export const getProducts = async (req: Request, res: Response) => {
  try {
    const search = (req.query.search as string) || '';
    const vehicleModelQuery = (req.query.vehicle_model as string) || '';
    const vehicleModelIdQuery = req.query.vehicle_model_id ? Number(req.query.vehicle_model_id) : null;

    let targetModelId: number | null = vehicleModelIdQuery;

    if (!targetModelId && vehicleModelQuery.trim() !== '') {
      const cleanModelName = vehicleModelQuery.trim().replace(/\s+/g, ' ').toUpperCase();
      const modelRow = await dbGet<{ id: number }>('SELECT id FROM vehicle_models WHERE name = ?', [cleanModelName]);
      if (modelRow) {
        targetModelId = modelRow.id;
      }
    }

    let sql = '';
    let params: any[] = [];

    if (targetModelId) {
      sql = `
        SELECT 
          p.id,
          p.name,
          p.stock_qty,
          COALESCE(mpp.price, p.selling_price) as selling_price,
          p.selling_price as global_price,
          mpp.price as model_specific_price,
          p.created_at,
          p.updated_at
        FROM products p
        LEFT JOIN model_product_prices mpp 
          ON p.id = mpp.product_id AND mpp.vehicle_model_id = ?
      `;
      params.push(targetModelId);

      if (search) {
        sql += ' WHERE p.name LIKE ?';
        params.push(`%${search}%`);
      }
      sql += ' ORDER BY p.name ASC';
    } else {
      sql = 'SELECT *, selling_price as global_price FROM products';
      if (search) {
        sql += ' WHERE name LIKE ?';
        params.push(`%${search}%`);
      }
      sql += ' ORDER BY name ASC';
    }

    const pageReq = readPageRequest(req.query);
    if (pageReq) {
      const { rows, info } = await runPaged(sql, params, pageReq);
      return res.json({ success: true, data: rows, model_id: targetModelId, pagination: info });
    }

    const products = await dbAll(sql, params);
    res.json({ success: true, data: products, model_id: targetModelId });
  } catch (error: any) {
    console.error('Product Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const getProductById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const product = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    // Include model price breakdown
    const modelPrices = await dbAll(`
      SELECT 
        mpp.id as model_price_id,
        vm.id as vehicle_model_id,
        vm.name as vehicle_model_name,
        COALESCE(mpp.price, ?) as price,
        (mpp.price IS NOT NULL) as is_custom
      FROM vehicle_models vm
      LEFT JOIN model_product_prices mpp ON vm.id = mpp.vehicle_model_id AND mpp.product_id = ?
      ORDER BY vm.name ASC
    `, [product.selling_price, id]);

    res.json({ success: true, data: { ...product, model_prices: modelPrices } });
  } catch (error: any) {
    console.error('Product Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const getProductModelPrices = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const product = await dbGet<{ id: number; selling_price: number }>('SELECT id, selling_price FROM products WHERE id = ?', [id]);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const modelPrices = await dbAll(`
      SELECT 
        vm.id as vehicle_model_id,
        vm.name as vehicle_model_name,
        COALESCE(mpp.price, ?) as price,
        mpp.id as model_price_id,
        (mpp.price IS NOT NULL) as is_custom,
        mpp.updated_at
      FROM vehicle_models vm
      LEFT JOIN model_product_prices mpp ON vm.id = mpp.vehicle_model_id AND mpp.product_id = ?
      ORDER BY vm.name ASC
    `, [product.selling_price, id]);

    res.json({ success: true, data: modelPrices });
  } catch (error: any) {
    console.error('Product Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const updateModelProductPrice = async (req: Request, res: Response) => {
  try {
    const { product_id, vehicle_model_id, price } = req.body;
    if (!product_id || !vehicle_model_id || price === undefined || price < 0) {
      return res.status(400).json({ success: false, message: 'Valid product_id, vehicle_model_id, and price are required' });
    }

    const prod = await dbGet('SELECT id FROM products WHERE id = ?', [product_id]);
    if (!prod) return res.status(404).json({ success: false, message: 'Product not found' });

    const model = await dbGet('SELECT id FROM vehicle_models WHERE id = ?', [vehicle_model_id]);
    if (!model) return res.status(404).json({ success: false, message: 'Vehicle model not found' });

    const numPrice = Number(price);

    await dbRun(`
      INSERT INTO model_product_prices (vehicle_model_id, product_id, price, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(vehicle_model_id, product_id)
      DO UPDATE SET price = excluded.price, updated_at = CURRENT_TIMESTAMP
    `, [vehicle_model_id, product_id, numPrice]);

    res.json({ success: true, message: 'Vehicle model product price updated successfully' });
  } catch (error: any) {
    console.error('Product Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const createProduct = async (req: Request, res: Response) => {
  try {
    const { name, stock_qty, selling_price } = req.body;
    if (!name || name.trim() === '') {
      return res.status(400).json({ success: false, message: 'Product name is required' });
    }

    const cleanName = name.trim().toUpperCase();
    const existing = await dbGet('SELECT id FROM products WHERE name = ?', [cleanName]);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Product already exists' });
    }

    const result = await dbRun(
      'INSERT INTO products (name, stock_qty, selling_price) VALUES (?, ?, ?)',
      [cleanName, Number(stock_qty) || 0, Number(selling_price) || 0]
    );

    const newProduct = await dbGet('SELECT * FROM products WHERE id = ?', [result.lastID]);
    res.status(201).json({ success: true, data: newProduct });
  } catch (error: any) {
    console.error('Product Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const updateProduct = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, stock_qty, selling_price } = req.body;

    const existing = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const cleanName = name ? name.trim().toUpperCase() : existing.name;

    // Check duplicate if name changed
    if (cleanName !== existing.name) {
      const dup = await dbGet('SELECT id FROM products WHERE name = ? AND id != ?', [cleanName, id]);
      if (dup) {
        return res.status(400).json({ success: false, message: 'Another product with this name exists' });
      }
    }

    await dbRun(
      'UPDATE products SET name = ?, stock_qty = ?, selling_price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [cleanName, Number(stock_qty) ?? existing.stock_qty, Number(selling_price) ?? existing.selling_price, id]
    );

    const updated = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Product Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const deleteProduct = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    await dbRun('DELETE FROM products WHERE id = ?', [id]);
    res.json({ success: true, message: 'Product deleted successfully' });
  } catch (error: any) {
    console.error('Product Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};
