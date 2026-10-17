import { Router } from 'express';
import { authenticateToken } from '../middleware/authMiddleware';
import {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductModelPrices,
  updateModelProductPrice
} from '../controllers/productController';
import {
  getCustomers,
  getCustomerByVehicle,
  createCustomer,
  updateCustomer,
  deleteCustomer
} from '../controllers/customerController';
import {
  getVehicleModels,
  getVehicleModelById,
  createVehicleModel,
  updateVehicleModel,
  deleteVehicleModel,
  getVehicleModelProducts,
  bulkUpdateVehicleModelProducts
} from '../controllers/vehicleModelController';
import {
  getNextBillNo,
  getBills,
  getBillById,
  createBill,
  updateBill,
  deleteBill,
  markPaymentPaid,
  getDashboardStats,
  generatePdf
} from '../controllers/billController';
import {
  getExpenses,
  getExpenseById,
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenseSummary
} from '../controllers/expenseController';
import {
  getAnalyticsSummary,
  getProductWeeklyPerformance,
  getProductMonthlyPerformance,
  getCustomerReportDetail
} from '../controllers/reportController';
import { loginUser } from '../controllers/authController';

const router = Router();

// Public routes
router.post('/auth/login', loginUser);

// Server Date Util (used by frontend for synchronization)
router.get('/server-date', (req, res) => {
  res.json({ success: true, date: new Date().toISOString().split('T')[0] });
});

// Protected routes (Require JWT Token)
router.use(authenticateToken);

// Dashboard
router.get('/dashboard/stats', getDashboardStats);

// Products
router.get('/products', getProducts);
router.get('/products/:id/model-prices', getProductModelPrices);
router.post('/products/model-price', updateModelProductPrice);
router.get('/products/:id', getProductById);
router.post('/products', createProduct);
router.put('/products/:id', updateProduct);
router.delete('/products/:id', deleteProduct);

// Customers
router.get('/customers', getCustomers);
router.get('/customers/vehicle/:vehicle_number', getCustomerByVehicle);
router.post('/customers', createCustomer);
router.put('/customers/:id', updateCustomer);
router.delete('/customers/:id', deleteCustomer);

// Vehicle Models
router.get('/vehicle-models', getVehicleModels);
router.get('/vehicle-models/:id/products', getVehicleModelProducts);
router.post('/vehicle-models/:id/products', bulkUpdateVehicleModelProducts);
router.get('/vehicle-models/:id', getVehicleModelById);
router.post('/vehicle-models', createVehicleModel);
router.put('/vehicle-models/:id', updateVehicleModel);
router.delete('/vehicle-models/:id', deleteVehicleModel);

// Bills
router.get('/bills/next-no', getNextBillNo);
router.get('/bills', getBills);
router.post('/bills', createBill);
router.post('/bills/generate-pdf', generatePdf);
router.get('/bills/:id', getBillById);
router.put('/bills/:id', updateBill);
router.put('/bills/:id/mark-paid', markPaymentPaid);
router.delete('/bills/:id', deleteBill);

// Expenses
router.get('/expenses', getExpenses);
router.get('/expenses/summary', getExpenseSummary);
router.get('/expenses/:id', getExpenseById);
router.post('/expenses', createExpense);
router.put('/expenses/:id', updateExpense);
router.delete('/expenses/:id', deleteExpense);

// Reports & Analytics
router.get('/reports/analytics', getAnalyticsSummary);
router.get('/reports/product-weekly', getProductWeeklyPerformance);
router.get('/reports/product-monthly', getProductMonthlyPerformance);
router.get('/reports/customer-detail/:vehicleNumber', getCustomerReportDetail);

export default router;
