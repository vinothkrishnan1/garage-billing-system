import { Request, Response } from 'express';
import { dbAll, dbGet } from '../db/database';

export const getAnalyticsSummary = async (req: Request, res: Response) => {
  try {
    const startDate = (req.query.startDate as string) || '';
    const endDate = (req.query.endDate as string) || '';
    const productFilter = (req.query.product as string) || '';
    const customerFilter = (req.query.customer as string) || '';
    const vehicleModelFilter = (req.query.vehicleModel as string) || '';
    const paymentStatusFilter = (req.query.paymentStatus as string) || 'all';

    // 1. Fetch products for cost price reference if present
    const allProducts = await dbAll<{ name: string; selling_price: number; cost_price?: number }>('SELECT * FROM products');
    const productCostMap = new Map<string, number>();
    let hasCostData = false;
    for (const p of allProducts) {
      if (p.cost_price && p.cost_price > 0) {
        productCostMap.set(p.name.toUpperCase(), p.cost_price);
        hasCostData = true;
      }
    }

    // 2. Build SQL query for Bills
    let billSql = 'SELECT * FROM bills WHERE 1=1';
    let billParams: any[] = [];

    if (startDate) {
      billSql += ' AND bill_date >= ?';
      billParams.push(startDate);
    }
    if (endDate) {
      billSql += ' AND bill_date <= ?';
      billParams.push(endDate);
    }
    if (customerFilter) {
      billSql += ' AND (customer_name LIKE ? OR vehicle_number LIKE ? OR mobile_number LIKE ?)';
      const term = `%${customerFilter}%`;
      billParams.push(term, term, term);
    }
    if (vehicleModelFilter) {
      billSql += ' AND vehicle_model = ?';
      billParams.push(vehicleModelFilter);
    }
    if (paymentStatusFilter === 'paid') {
      billSql += ' AND balance_amount <= 0';
    } else if (paymentStatusFilter === 'pending') {
      billSql += ' AND balance_amount > 0';
    }

    billSql += ' ORDER BY bill_date ASC, bill_no ASC';

    let bills = await dbAll(billSql, billParams);

    // If productFilter specified, filter bills to those containing that product
    let allItems: any[] = [];
    if (bills.length > 0) {
      const billIds = bills.map((b) => b.id);
      const placeholders = billIds.map(() => '?').join(',');
      allItems = await dbAll(`SELECT * FROM bill_items WHERE bill_id IN (${placeholders}) ORDER BY s_no ASC`, billIds);
    }

    if (productFilter) {
      const cleanProdFilter = productFilter.trim().toUpperCase();
      const matchingBillIds = new Set(
        allItems
          .filter((item) => item.product_name.toUpperCase().includes(cleanProdFilter))
          .map((item) => item.bill_id)
      );
      bills = bills.filter((b) => matchingBillIds.has(b.id));
      allItems = allItems.filter((item) => matchingBillIds.has(item.bill_id));
    }

    // 3. Compute Summary Statistics
    let totalSales = 0;
    let totalReceived = 0;
    let totalPending = 0;
    let totalProfitSum = 0;
    let profitCalculated = false;
    let totalProductsSold = 0;
    const uniqueVehicles = new Set<string>();

    const billMap = new Map<number, any>();
    for (const b of bills) {
      billMap.set(b.id, b);
      totalSales += b.total_amount || 0;
      totalReceived += b.advance_amount || 0;
      totalPending += b.balance_amount || 0;
      if (b.vehicle_number) {
        uniqueVehicles.add(b.vehicle_number);
      }
    }

    // Calculate product quantities & profits from items
    for (const item of allItems) {
      const qty = Number(item.qty) || 0;
      const amt = Number(item.amount) || 0;
      totalProductsSold += qty;

      const parentBill = billMap.get(item.bill_id);
      if (parentBill) {
        const prodName = (item.product_name || '').toUpperCase();
        const costPrice = productCostMap.get(prodName);
        if (costPrice !== undefined && costPrice > 0) {
          const itemCost = costPrice * qty;
          const itemProfit = amt - itemCost;
          totalProfitSum += itemProfit;
          profitCalculated = true;
        }
      }
    }

    // 4. Daily Billing Trend
    const dailyMap = new Map<string, { date: string; billsCount: number; totalAmount: number; receivedAmount: number; pendingAmount: number; profit: number | null }>();

    for (const b of bills) {
      const dateStr = b.bill_date;
      if (!dailyMap.has(dateStr)) {
        dailyMap.set(dateStr, {
          date: dateStr,
          billsCount: 0,
          totalAmount: 0,
          receivedAmount: 0,
          pendingAmount: 0,
          profit: hasCostData ? 0 : null
        });
      }
      const entry = dailyMap.get(dateStr)!;
      entry.billsCount += 1;
      entry.totalAmount += b.total_amount || 0;
      entry.receivedAmount += b.advance_amount || 0;
      entry.pendingAmount += b.balance_amount || 0;
    }

    const dailyTrend = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    // 5. Product-wise Revenue & Amount Received
    const prodMap = new Map<string, {
      productName: string;
      qtySold: number;
      billedAmount: number;
      receivedAmount: number;
      pendingAmount: number;
      profit: number | null;
      sellingPrice: number;
      costPrice: number;
    }>();

    for (const item of allItems) {
      const pName = (item.product_name || 'UNKNOWN').trim().toUpperCase();
      const parentBill = billMap.get(item.bill_id);
      if (!parentBill) continue;

      const ratio = parentBill.total_amount > 0 ? parentBill.advance_amount / parentBill.total_amount : 1;
      const itemAmt = Number(item.amount) || 0;
      const itemQty = Number(item.qty) || 0;
      const itemReceived = itemAmt * ratio;
      const itemPending = itemAmt - itemReceived;
      const costPrice = productCostMap.get(pName) || 0;
      const itemProfit = costPrice > 0 ? itemAmt - (costPrice * itemQty) : null;

      if (!prodMap.has(pName)) {
        prodMap.set(pName, {
          productName: pName,
          qtySold: 0,
          billedAmount: 0,
          receivedAmount: 0,
          pendingAmount: 0,
          profit: hasCostData ? 0 : null,
          sellingPrice: itemQty > 0 ? itemAmt / itemQty : itemAmt,
          costPrice
        });
      }

      const pEntry = prodMap.get(pName)!;
      pEntry.qtySold += itemQty;
      pEntry.billedAmount += itemAmt;
      pEntry.receivedAmount += itemReceived;
      pEntry.pendingAmount += itemPending;
      if (itemProfit !== null && pEntry.profit !== null) {
        pEntry.profit += itemProfit;
      }
    }

    const productWise = Array.from(prodMap.values()).sort((a, b) => b.receivedAmount - a.receivedAmount);

    // 6. Customer-wise Report
    const custMap = new Map<string, {
      customerName: string;
      vehicleNumber: string;
      vehicleModel: string;
      mobileNumber: string;
      billsCount: number;
      totalBilled: number;
      totalReceived: number;
      totalPending: number;
      lastBillDate: string;
      profit: number | null;
    }>();

    for (const b of bills) {
      const key = b.vehicle_number || b.customer_name || `BILL-${b.id}`;
      if (!custMap.has(key)) {
        custMap.set(key, {
          customerName: b.customer_name || 'N/A',
          vehicleNumber: b.vehicle_number || '',
          vehicleModel: b.vehicle_model || '',
          mobileNumber: b.mobile_number || '',
          billsCount: 0,
          totalBilled: 0,
          totalReceived: 0,
          totalPending: 0,
          lastBillDate: b.bill_date,
          profit: hasCostData ? 0 : null
        });
      }

      const cEntry = custMap.get(key)!;
      cEntry.billsCount += 1;
      cEntry.totalBilled += b.total_amount || 0;
      cEntry.totalReceived += b.advance_amount || 0;
      cEntry.totalPending += b.balance_amount || 0;
      if (b.bill_date > cEntry.lastBillDate) {
        cEntry.lastBillDate = b.bill_date;
      }
    }

    const customerWise = Array.from(custMap.values()).sort((a, b) => b.totalBilled - a.totalBilled);

    // 7. Payment Status Breakdown
    let fullyPaidCount = 0;
    let partiallyPaidCount = 0;
    let unpaidCount = 0;
    let fullyPaidAmount = 0;
    let partiallyPaidAmount = 0;
    let unpaidAmount = 0;

    for (const b of bills) {
      if (b.balance_amount <= 0) {
        fullyPaidCount++;
        fullyPaidAmount += b.total_amount;
      } else if (b.advance_amount > 0) {
        partiallyPaidCount++;
        partiallyPaidAmount += b.advance_amount;
      } else {
        unpaidCount++;
        unpaidAmount += b.total_amount;
      }
    }

    res.json({
      success: true,
      data: {
        summary: {
          totalSales,
          totalReceived,
          totalPending,
          totalProfit: profitCalculated ? totalProfitSum : null,
          hasProfitData: profitCalculated,
          totalBills: bills.length,
          totalCustomers: uniqueVehicles.size,
          totalProductsSold
        },
        dailyTrend,
        productWise,
        customerWise,
        paymentBreakdown: {
          fullyPaidCount,
          partiallyPaidCount,
          unpaidCount,
          fullyPaidAmount,
          partiallyPaidAmount,
          unpaidAmount
        }
      }
    });
  } catch (error: any) {
    console.error('Report Controller Analytics Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getProductWeeklyPerformance = async (req: Request, res: Response) => {
  try {
    const productName = (req.query.productName as string) || '';
    const referenceDate = (req.query.date as string) || new Date().toISOString().split('T')[0];

    if (!productName) {
      return res.status(400).json({ success: false, message: 'productName query parameter is required' });
    }

    // Find start of week (Monday) for the reference date
    const ref = new Date(referenceDate);
    const dayOfWeek = ref.getDay(); // 0 is Sun, 1 is Mon...
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(ref);
    monday.setDate(ref.getDate() + diffToMon);

    const weekDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const daysData: any[] = [];

    const cleanProdName = productName.trim().toUpperCase();

    for (let i = 0; i < 7; i++) {
      const currentDate = new Date(monday);
      currentDate.setDate(monday.getDate() + i);
      const dateStr = currentDate.toISOString().split('T')[0];

      // Query bills on dateStr
      const dayBills = await dbAll('SELECT * FROM bills WHERE bill_date = ?', [dateStr]);
      let dayBillsCount = 0;
      let dayQty = 0;
      let dayBilled = 0;
      let dayReceived = 0;
      let dayPending = 0;

      if (dayBills.length > 0) {
        const billIds = dayBills.map((b) => b.id);
        const placeholders = billIds.map(() => '?').join(',');
        const items = await dbAll(`SELECT * FROM bill_items WHERE bill_id IN (${placeholders}) AND UPPER(product_name) = ?`, [...billIds, cleanProdName]);

        const parentBillMap = new Map(dayBills.map((b) => [b.id, b]));
        const uniqueBillIdsInDay = new Set<number>();

        for (const item of items) {
          uniqueBillIdsInDay.add(item.bill_id);
          const parent = parentBillMap.get(item.bill_id);
          if (parent) {
            const ratio = parent.total_amount > 0 ? parent.advance_amount / parent.total_amount : 1;
            const amt = Number(item.amount) || 0;
            const qty = Number(item.qty) || 0;
            const itemRec = amt * ratio;

            dayQty += qty;
            dayBilled += amt;
            dayReceived += itemRec;
            dayPending += (amt - itemRec);
          }
        }
        dayBillsCount = uniqueBillIdsInDay.size;
      }

      daysData.push({
        dayName: weekDays[i],
        date: dateStr,
        billsCount: dayBillsCount,
        qtySold: dayQty,
        billedAmount: dayBilled,
        receivedAmount: dayReceived,
        pendingAmount: dayPending,
        profit: null
      });
    }

    res.json({ success: true, data: daysData });
  } catch (error: any) {
    console.error('Weekly Product Performance Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getProductMonthlyPerformance = async (req: Request, res: Response) => {
  try {
    const productName = (req.query.productName as string) || '';
    const year = parseInt((req.query.year as string) || String(new Date().getFullYear()), 10);
    const month = parseInt((req.query.month as string) || String(new Date().getMonth() + 1), 10);

    if (!productName) {
      return res.status(400).json({ success: false, message: 'productName query parameter is required' });
    }

    const cleanProdName = productName.trim().toUpperCase();
    const daysInMonth = new Date(year, month, 0).getDate();
    const daysData: any[] = [];

    const monthStr = month < 10 ? `0${month}` : `${month}`;

    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = day < 10 ? `0${day}` : `${day}`;
      const dateStr = `${year}-${monthStr}-${dayStr}`;

      const dayBills = await dbAll('SELECT * FROM bills WHERE bill_date = ?', [dateStr]);
      let dayBillsCount = 0;
      let dayQty = 0;
      let dayBilled = 0;
      let dayReceived = 0;
      let dayPending = 0;

      if (dayBills.length > 0) {
        const billIds = dayBills.map((b) => b.id);
        const placeholders = billIds.map(() => '?').join(',');
        const items = await dbAll(`SELECT * FROM bill_items WHERE bill_id IN (${placeholders}) AND UPPER(product_name) = ?`, [...billIds, cleanProdName]);

        const parentBillMap = new Map(dayBills.map((b) => [b.id, b]));
        const uniqueBillIdsInDay = new Set<number>();

        for (const item of items) {
          uniqueBillIdsInDay.add(item.bill_id);
          const parent = parentBillMap.get(item.bill_id);
          if (parent) {
            const ratio = parent.total_amount > 0 ? parent.advance_amount / parent.total_amount : 1;
            const amt = Number(item.amount) || 0;
            const qty = Number(item.qty) || 0;
            const itemRec = amt * ratio;

            dayQty += qty;
            dayBilled += amt;
            dayReceived += itemRec;
            dayPending += (amt - itemRec);
          }
        }
        dayBillsCount = uniqueBillIdsInDay.size;
      }

      daysData.push({
        dayNumber: day,
        date: dateStr,
        billsCount: dayBillsCount,
        qtySold: dayQty,
        billedAmount: dayBilled,
        receivedAmount: dayReceived,
        pendingAmount: dayPending,
        profit: null
      });
    }

    res.json({ success: true, data: daysData });
  } catch (error: any) {
    console.error('Monthly Product Performance Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getCustomerReportDetail = async (req: Request, res: Response) => {
  try {
    const { vehicleNumber } = req.params;
    if (!vehicleNumber) {
      return res.status(400).json({ success: false, message: 'Vehicle Number parameter is required' });
    }

    const decodedVehicle = decodeURIComponent(vehicleNumber).trim().toUpperCase();

    // Fetch customer details
    const customer = await dbGet('SELECT * FROM customers WHERE UPPER(vehicle_number) = ?', [decodedVehicle]);
    const bills = await dbAll('SELECT * FROM bills WHERE UPPER(vehicle_number) = ? ORDER BY bill_date DESC, bill_no DESC', [decodedVehicle]);

    let totalBilled = 0;
    let totalReceived = 0;
    let totalPending = 0;

    const billsWithItems = await Promise.all(
      bills.map(async (b) => {
        totalBilled += b.total_amount || 0;
        totalReceived += b.advance_amount || 0;
        totalPending += b.balance_amount || 0;

        const items = await dbAll('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY s_no ASC', [b.id]);
        return { ...b, items };
      })
    );

    res.json({
      success: true,
      data: {
        customer: customer || {
          customer_name: bills.length > 0 ? bills[0].customer_name : 'Customer',
          vehicle_number: decodedVehicle,
          vehicle_model: bills.length > 0 ? bills[0].vehicle_model : '',
          mobile_number: bills.length > 0 ? bills[0].mobile_number : ''
        },
        totalBilled,
        totalReceived,
        totalPending,
        totalBills: bills.length,
        bills: billsWithItems
      }
    });
  } catch (error: any) {
    console.error('Customer Report Detail Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
