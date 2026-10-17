import axios from 'axios';
import { Product, Customer, VehicleModel, Bill, DashboardStats, Expense, ReportAnalyticsData, ProductWeeklyItem, ProductMonthlyItem, CustomerDetailReport, ModelProductPrice } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request Interceptor: Attach JWT Token automatically if present
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('vicky_garage_auth_token');
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Handle 401 Unauthorized cleanly without refreshing page
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // Clear expired or invalid credentials
      localStorage.removeItem('vicky_garage_auth_token');
      localStorage.removeItem('vicky_garage_user');
      // Emit silent custom event for React state handling; NEVER reload the browser page automatically
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    return Promise.reject(error);
  }
);

// Dashboard
export const fetchDashboardStats = async (): Promise<DashboardStats> => {
  const res = await api.get('/dashboard/stats');
  return res.data.stats;
};

// Products
export const fetchProducts = async (search = '', vehicleModel = ''): Promise<Product[]> => {
  const params: any = {};
  if (search) params.search = search;
  if (vehicleModel) params.vehicle_model = vehicleModel;
  const res = await api.get('/products', { params });
  return res.data.data;
};

export const fetchProductModelPrices = async (productId: number): Promise<ModelProductPrice[]> => {
  const res = await api.get(`/products/${productId}/model-prices`);
  return res.data.data;
};

export const updateModelProductPrice = async (productId: number, vehicleModelId: number, price: number): Promise<void> => {
  await api.post('/products/model-price', { product_id: productId, vehicle_model_id: vehicleModelId, price });
};

export const createProduct = async (productData: Partial<Product>): Promise<Product> => {
  const res = await api.post('/products', productData);
  return res.data.data;
};

export const updateProduct = async (id: number, productData: Partial<Product>): Promise<Product> => {
  const res = await api.put(`/products/${id}`, productData);
  return res.data.data;
};

export const deleteProduct = async (id: number): Promise<void> => {
  await api.delete(`/products/${id}`);
};

// Customers
export const fetchCustomers = async (search = ''): Promise<Customer[]> => {
  const res = await api.get('/customers', { params: { search } });
  return res.data.data;
};

export const fetchCustomerByVehicle = async (vehicleNo: string): Promise<Customer | null> => {
  try {
    const res = await api.get(`/customers/vehicle/${encodeURIComponent(vehicleNo)}`);
    return res.data.data;
  } catch (err: any) {
    if (err.response && err.response.status === 404) return null;
    throw err;
  }
};

export const createCustomer = async (customerData: Partial<Customer>): Promise<Customer> => {
  const res = await api.post('/customers', customerData);
  return res.data.data;
};

export const updateCustomer = async (id: number, customerData: Partial<Customer>): Promise<Customer> => {
  const res = await api.put(`/customers/${id}`, customerData);
  return res.data.data;
};

export const deleteCustomer = async (id: number): Promise<void> => {
  await api.delete(`/customers/${id}`);
};

// Vehicle Models
export const fetchVehicleModels = async (search = ''): Promise<VehicleModel[]> => {
  const res = await api.get('/vehicle-models', { params: { search } });
  return res.data.data;
};

export const fetchVehicleModelProducts = async (modelId: number): Promise<{ model: VehicleModel; products: any[] }> => {
  const res = await api.get(`/vehicle-models/${modelId}/products`);
  return res.data.data;
};

export const bulkUpdateVehicleModelProducts = async (modelId: number, prices: { product_id: number; price: number }[]): Promise<void> => {
  await api.post(`/vehicle-models/${modelId}/products`, { prices });
};

export const createVehicleModel = async (data: Partial<VehicleModel>): Promise<VehicleModel> => {
  const res = await api.post('/vehicle-models', data);
  return res.data.data;
};

export const updateVehicleModel = async (id: number, data: Partial<VehicleModel>): Promise<VehicleModel> => {
  const res = await api.put(`/vehicle-models/${id}`, data);
  return res.data.data;
};

export const deleteVehicleModel = async (id: number): Promise<void> => {
  await api.delete(`/vehicle-models/${id}`);
};

// Bills
export const fetchNextBillNo = async (): Promise<number> => {
  const res = await api.get('/bills/next-no');
  return res.data.nextBillNo;
};

export const fetchBills = async (search = '', startDate = '', endDate = ''): Promise<Bill[]> => {
  const res = await api.get('/bills', { params: { search, startDate, endDate } });
  return res.data.data;
};

export const fetchBillById = async (id: number): Promise<Bill> => {
  const res = await api.get(`/bills/${id}`);
  return res.data.data;
};

export const createBill = async (billData: Partial<Bill>): Promise<Bill> => {
  const res = await api.post('/bills', billData);
  return res.data.data;
};

export const updateBill = async (id: number, billData: Partial<Bill>): Promise<Bill> => {
  const res = await api.put(`/bills/${id}`, billData);
  return res.data.data;
};

export const deleteBill = async (id: number): Promise<void> => {
  await api.delete(`/bills/${id}`);
};

export const markPaymentPaidApi = async (id: number): Promise<Bill> => {
  const res = await api.put(`/bills/${id}/mark-paid`);
  return res.data.data;
};

// Expenses
export const fetchExpenses = async (search = '', startDate = '', endDate = ''): Promise<Expense[]> => {
  const res = await api.get('/expenses', { params: { search, startDate, endDate } });
  return res.data.data;
};

export const fetchExpenseById = async (id: number): Promise<Expense> => {
  const res = await api.get(`/expenses/${id}`);
  return res.data.data;
};

export const createExpense = async (expenseData: Partial<Expense>): Promise<Expense> => {
  const res = await api.post('/expenses', expenseData);
  return res.data.data;
};

export const updateExpense = async (id: number, expenseData: Partial<Expense>): Promise<Expense> => {
  const res = await api.put(`/expenses/${id}`, expenseData);
  return res.data.data;
};

export const deleteExpense = async (id: number): Promise<void> => {
  await api.delete(`/expenses/${id}`);
};

export const fetchServerDate = async (): Promise<string> => {
  const res = await api.get('/server-date');
  return res.data.date;
};

// PDF Generation
export const generateInvoicePdf = async (html: string): Promise<Blob> => {
  const res = await api.post('/bills/generate-pdf', { html }, {
    responseType: 'blob',
  });
  return res.data;
};

// Reports
export const fetchReportAnalytics = async (filters: {
  startDate?: string;
  endDate?: string;
  product?: string;
  customer?: string;
  vehicleModel?: string;
  paymentStatus?: string;
}): Promise<ReportAnalyticsData> => {
  const res = await api.get('/reports/analytics', { params: filters });
  return res.data.data;
};

export const fetchProductWeeklyPerformance = async (productName: string, date?: string): Promise<ProductWeeklyItem[]> => {
  const res = await api.get('/reports/product-weekly', { params: { productName, date } });
  return res.data.data;
};

export const fetchProductMonthlyPerformance = async (productName: string, year: number, month: number): Promise<ProductMonthlyItem[]> => {
  const res = await api.get('/reports/product-monthly', { params: { productName, year, month } });
  return res.data.data;
};

export const fetchCustomerReportDetail = async (vehicleNumber: string): Promise<CustomerDetailReport> => {
  const res = await api.get(`/reports/customer-detail/${encodeURIComponent(vehicleNumber)}`);
  return res.data.data;
};

// Authentication
export const loginUserApi = async (username: string, password: string): Promise<{ success: boolean; token?: string; user?: any; message?: string }> => {
  const res = await api.post('/auth/login', { username, password });
  return res.data;
};

