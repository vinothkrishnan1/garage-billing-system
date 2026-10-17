export interface Product {
  id: number;
  name: string;
  stock_qty: number;
  selling_price: number;
  global_price?: number;
  model_specific_price?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface ModelProductPrice {
  id?: number;
  vehicle_model_id: number;
  vehicle_model_name?: string;
  product_id: number;
  product_name?: string;
  price: number;
  global_default_price?: number;
  is_custom_price?: boolean;
  updated_at?: string;
}

export interface VehicleModel {
  id: number;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export interface Customer {
  id: number;
  vehicle_number: string;
  vehicle_model: string;
  km_driven: number;
  customer_name: string;
  mobile_number: string;
  created_at?: string;
  updated_at?: string;
}

export interface BillItem {
  id?: number;
  bill_id?: number;
  s_no: number;
  product_name: string;
  qty: number | '';
  amount: number | '';
}

export interface Bill {
  id?: number;
  bill_no: number;
  customer_id?: number | null;
  vehicle_number: string;
  vehicle_model: string;
  customer_name: string;
  mobile_number: string;
  km_driven: number | '';
  bill_date: string;
  total_amount: number;
  advance_amount: number;
  balance_amount: number;
  complaint?: string;
  items?: BillItem[];
  created_at?: string;
}

export interface Expense {
  id?: number;
  remarks: string;
  amount: number;
  date: string;
  created_at?: string;
  updated_at?: string;
}

export interface DashboardStats {
  todayBillsCount: number;
  todayRevenue: number;
  todayExpenses: number;
  totalCustomers: number;
  totalProducts: number;
  totalBillsCount: number;
  paidBillsCount: number;
  dueBillsCount: number;
  recentBills: Bill[];
}

export interface ReportSummary {
  totalSales: number;
  totalReceived: number;
  totalPending: number;
  totalProfit: number | null;
  hasProfitData: boolean;
  totalBills: number;
  totalCustomers: number;
  totalProductsSold: number;
}

export interface DailyTrendItem {
  date: string;
  billsCount: number;
  totalAmount: number;
  receivedAmount: number;
  pendingAmount: number;
  profit: number | null;
}

export interface ProductReportItem {
  productName: string;
  qtySold: number;
  billedAmount: number;
  receivedAmount: number;
  pendingAmount: number;
  profit: number | null;
  sellingPrice: number;
  costPrice: number;
}

export interface CustomerReportItem {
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
}

export interface PaymentBreakdown {
  fullyPaidCount: number;
  partiallyPaidCount: number;
  unpaidCount: number;
  fullyPaidAmount: number;
  partiallyPaidAmount: number;
  unpaidAmount: number;
}

export interface ReportAnalyticsData {
  summary: ReportSummary;
  dailyTrend: DailyTrendItem[];
  productWise: ProductReportItem[];
  customerWise: CustomerReportItem[];
  paymentBreakdown: PaymentBreakdown;
}

export interface ProductWeeklyItem {
  dayName: string; // Monday, Tuesday, etc.
  date: string;
  billsCount: number;
  qtySold: number;
  billedAmount: number;
  receivedAmount: number;
  pendingAmount: number;
  profit: number | null;
}

export interface ProductMonthlyItem {
  dayNumber: number;
  date: string;
  billsCount: number;
  qtySold: number;
  billedAmount: number;
  receivedAmount: number;
  pendingAmount: number;
  profit: number | null;
}

export interface CustomerDetailReport {
  customer: {
    customer_name: string;
    vehicle_number: string;
    vehicle_model: string;
    mobile_number: string;
  };
  totalBilled: number;
  totalReceived: number;
  totalPending: number;
  totalBills: number;
  bills: Bill[];
}

