import { Request, Response } from 'express';
import { dbAll, dbGet, dbRun } from '../db/database';
import { readPageRequest, runPaged } from '../utils/pagination';

export const getCustomers = async (req: Request, res: Response) => {
  try {
    const search = (req.query.search as string) || '';
    let sql = 'SELECT * FROM customers';
    let params: any[] = [];
    if (search) {
      sql += ' WHERE vehicle_number LIKE ? OR customer_name LIKE ? OR mobile_number LIKE ? OR vehicle_model LIKE ?';
      const term = `%${search}%`;
      params.push(term, term, term, term);
    }
    const pageReq = readPageRequest(req.query);
    if (pageReq) {
      // id tiebreaker keeps page boundaries stable when created_at values are equal
      const { rows, info } = await runPaged(sql + ' ORDER BY created_at DESC, id DESC', params, pageReq);
      return res.json({ success: true, data: rows, pagination: info });
    }

    sql += ' ORDER BY created_at DESC';
    const customers = await dbAll(sql, params);
    res.json({ success: true, data: customers });
  } catch (error: any) {
    console.error('Customer Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const getCustomerByVehicle = async (req: Request, res: Response) => {
  try {
    const { vehicle_number } = req.params;
    const customer = await dbGet('SELECT * FROM customers WHERE vehicle_number = ?', [vehicle_number.toUpperCase().trim()]);
    if (!customer) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' });
    }
    res.json({ success: true, data: customer });
  } catch (error: any) {
    console.error('Customer Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const createCustomer = async (req: Request, res: Response) => {
  try {
    const { vehicle_number, vehicle_model, km_driven, customer_name, mobile_number } = req.body;
    if (!vehicle_number || !vehicle_model || !customer_name || !mobile_number) {
      return res.status(400).json({ success: false, message: 'Vehicle Number, Model, Customer Name, and Mobile are required' });
    }

    const cleanVehicle = vehicle_number.trim().toUpperCase();
    const existing = await dbGet('SELECT id FROM customers WHERE vehicle_number = ?', [cleanVehicle]);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Customer vehicle number already exists' });
    }

    const result = await dbRun(
      'INSERT INTO customers (vehicle_number, vehicle_model, km_driven, customer_name, mobile_number) VALUES (?, ?, ?, ?, ?)',
      [cleanVehicle, vehicle_model.trim(), Number(km_driven) || 0, customer_name.trim(), mobile_number.trim()]
    );

    const newCust = await dbGet('SELECT * FROM customers WHERE id = ?', [result.lastID]);
    res.status(201).json({ success: true, data: newCust });
  } catch (error: any) {
    console.error('Customer Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const updateCustomer = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { vehicle_number, vehicle_model, km_driven, customer_name, mobile_number } = req.body;

    const existing = await dbGet('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
    }

    const cleanVehicle = vehicle_number ? vehicle_number.trim().toUpperCase() : existing.vehicle_number;

    if (cleanVehicle !== existing.vehicle_number) {
      const dup = await dbGet('SELECT id FROM customers WHERE vehicle_number = ? AND id != ?', [cleanVehicle, id]);
      if (dup) {
        return res.status(400).json({ success: false, message: 'Another customer with this vehicle number exists' });
      }
    }

    await dbRun(
      `UPDATE customers SET vehicle_number = ?, vehicle_model = ?, km_driven = ?, customer_name = ?, mobile_number = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [
        cleanVehicle,
        vehicle_model ? vehicle_model.trim() : existing.vehicle_model,
        km_driven !== undefined ? Number(km_driven) : existing.km_driven,
        customer_name ? customer_name.trim() : existing.customer_name,
        mobile_number ? mobile_number.trim() : existing.mobile_number,
        id
      ]
    );

    const updated = await dbGet('SELECT * FROM customers WHERE id = ?', [id]);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Customer Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};

export const deleteCustomer = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await dbGet('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Customer not found' });
    }

    await dbRun('DELETE FROM customers WHERE id = ?', [id]);
    res.json({ success: true, message: 'Customer deleted successfully' });
  } catch (error: any) {
    console.error('Customer Controller Error:', error);
    res.status(500).json({ success: false, message: 'An error occurred while processing your request.' });
  }
};
