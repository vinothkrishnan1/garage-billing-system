import axios, { AxiosError } from 'axios';
import { trackRequestStart, beginRetryWait, markServerAlive, warmUp } from './serverStatus';
import { Product, Customer, VehicleModel, Bill, DashboardStats, Expense, ReportAnalyticsData, ProductWeeklyItem, ProductMonthlyItem, CustomerDetailReport, ModelProductPrice } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Extra per-request flags used by the retry / status logic below
declare module 'axios' {
  interface AxiosRequestConfig {
    __retrySafe?: boolean; // POSTs that are safe to repeat (e.g. login). Writes are NEVER retried automatically.
    __retryCount?: number;
    __stopTracking?: () => void;
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
  // Render free tier can take ~50s+ to wake from sleep; fail after 90s instead of hanging forever
  timeout: 90000,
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
    config.__stopTracking = trackRequestStart(); // lets the UI notice slow requests (server waking up)
    return config;
  },
  (error) => Promise.reject(error)
);

// Small in-memory cache for rarely-changing master data (products, vehicle models).
// - Identical requests made within the TTL (or while in flight) share one network call.
// - ANY successful write (POST/PUT/DELETE) clears the whole cache, so edits made in this app show up immediately.
const CACHE_TTL_MS = 60_000;
const responseCache = new Map<string, { time: number; promise: Promise<any> }>();

function cachedRequest<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const hit = responseCache.get(key);
  if (hit && Date.now() - hit.time < CACHE_TTL_MS) return hit.promise as Promise<T>;
  const promise = fetcher().catch((err) => {
    responseCache.delete(key); // never cache failures
    throw err;
  });
  responseCache.set(key, { time: Date.now(), promise });
  return promise;
}

api.interceptors.response.use((response) => {
  response.config.__stopTracking?.();
  markServerAlive();
  const method = (response.config.method || 'get').toLowerCase();
  if (method !== 'get') responseCache.clear();
  return response;
});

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

// Automatic retry while the server is waking up (Render free tier) or the connection drops.
// Only requests that are safe to repeat are retried: every GET, plus POSTs explicitly flagged __retrySafe.
// Saves/edits/deletes are never repeated automatically, so a bill can never be saved twice.
const RETRY_DELAYS_MS = [2000, 5000, 10000];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config;
    if (config) config.__stopTracking?.();

    // The server answered with a real error (4xx / 5xx other than a gateway error): it is awake
    const status = error.response?.status;
    if (status && ![502, 503, 504].includes(status)) markServerAlive();

    if (!config || axios.isCancel(error)) return Promise.reject(error);

    const isSafe = (config.method || 'get').toLowerCase() === 'get' || config.__retrySafe === true;
    const gatewayError = status !== undefined && [502, 503, 504].includes(status);
    const noResponse = status === undefined; // network error, CORS-blocked gateway page, or timeout
    const attempt = config.__retryCount || 0;
    const maxAttempts = error.code === 'ECONNABORTED' ? 1 : RETRY_DELAYS_MS.length; // a 90s timeout is only retried once

    if (!isSafe || !(gatewayError || noResponse) || attempt >= maxAttempts) return Promise.reject(error);

    config.__retryCount = attempt + 1;
    const endWait = beginRetryWait(); // UI shows "retrying…"
    await sleep(RETRY_DELAYS_MS[attempt]);
    endWait();
    return api.request(config);
  }
);

export interface Paged<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

// Dashboard
export const fetchDashboardStats = async (): Promise<DashboardStats> => {
  const res = await api.get('/dashboard/stats');
  return res.data.stats;
};

// Products
export const fetchProducts = (search = '', vehicleModel = ''): Promise<Product[]> =>
  cachedRequest(`products|${search}|${vehicleModel}`, async () => {
    const params: any = {};
    if (search) params.search = search;
    if (vehicleModel) params.vehicle_model = vehicleModel;
    const res = await api.get('/products', { params });
    return res.data.data;
  });

export const fetchProductsPage = async (search = '', page = 1, pageSize = 25): Promise<Paged<Product>> => {
  const res = await api.get('/products', { params: { search: search || undefined, page, pageSize } });
  return { data: res.data.data, ...res.data.pagination };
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

export const fetchCustomersPage = async (search = '', page = 1, pageSize = 25): Promise<Paged<Customer>> => {
  const res = await api.get('/customers', { params: { search, page, pageSize } });
  return { data: res.data.data, ...res.data.pagination };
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
export const fetchVehicleModels = (search = ''): Promise<VehicleModel[]> =>
  cachedRequest(`vehicle-models|${search}`, async () => {
    const res = await api.get('/vehicle-models', { params: { search } });
    return res.data.data;
  });

export const fetchVehicleModelsPage = async (search = '', page = 1, pageSize = 25): Promise<Paged<VehicleModel>> => {
  const res = await api.get('/vehicle-models', { params: { search, page, pageSize } });
  return { data: res.data.data, ...res.data.pagination };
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

export interface BillsPage {
  data: Bill[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const fetchBillsPage = async (
  search = '',
  startDate = '',
  endDate = '',
  page = 1,
  pageSize = 25
): Promise<BillsPage> => {
  const res = await api.get('/bills', { params: { search, startDate, endDate, page, pageSize } });
  return { data: res.data.data, ...res.data.pagination };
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

export const fetchExpensesPage = async (
  search = '',
  startDate = '',
  endDate = '',
  page = 1,
  pageSize = 25
): Promise<Paged<Expense> & { totalAmount: number }> => {
  const res = await api.get('/expenses', { params: { search, startDate, endDate, page, pageSize } });
  return { data: res.data.data, ...res.data.pagination, totalAmount: res.data.summary?.totalAmount ?? 0 };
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
  // Login has no side effects, so it is safe to retry while the server wakes up
  const res = await api.post('/auth/login', { username, password }, { __retrySafe: true });
  return res.data;
};


// Wakes the backend early (cheap /health request). Safe to call often: it is a no-op for the UI.
const HEALTH_URL = `${new URL(API_BASE_URL, window.location.href).origin}/health`;
export const warmUpServer = () => warmUp(HEALTH_URL);
