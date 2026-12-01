import React, { useState, useEffect, useRef } from 'react';
import { PaginationBar } from '../components/PaginationBar';
import { useClientPagination } from '../hooks/useClientPagination';
import {
  fetchReportAnalytics,
  fetchProductWeeklyPerformance,
  fetchProductMonthlyPerformance,
  fetchCustomerReportDetail,
  fetchProducts,
  fetchVehicleModels
} from '../services/api';
import {
  ReportAnalyticsData,
  ProductWeeklyItem,
  ProductMonthlyItem,
  CustomerDetailReport,
  Bill,
  Product,
  VehicleModel
} from '../types';
import { DailyRevenueLineChart, ProductRevenueBarChart, PaymentStatusDonutChart, MonthlyTrendLineChart } from '../components/ReportCharts';
import { InvoicePrintModal } from '../components/InvoicePrintModal';
import {
  BarChart2,
  Calendar,
  Package,
  Users,
  CreditCard,
  Download,
  Search,
  ChevronRight,
  X,
  Eye,
  TrendingUp
} from 'lucide-react';
import { formatBillNo } from '../utils/format';

export const Reports: React.FC = () => {
  const todayStr = new Date().toISOString().split('T')[0];

  // Helper to calculate date presets
  const getDatePreset = (preset: 'today' | 'week' | 'month' | 'last_month') => {
    const now = new Date();
    if (preset === 'today') {
      return { start: todayStr, end: todayStr };
    } else if (preset === 'week') {
      const day = now.getDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      const mon = new Date(now);
      mon.setDate(now.getDate() + diffToMon);
      return { start: mon.toISOString().split('T')[0], end: todayStr };
    } else if (preset === 'month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      return { start: firstDay.toISOString().split('T')[0], end: todayStr };
    } else if (preset === 'last_month') {
      const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);
      return {
        start: firstDayLastMonth.toISOString().split('T')[0],
        end: lastDayLastMonth.toISOString().split('T')[0]
      };
    }
    return { start: '', end: '' };
  };

  // Filter State
  const [preset, setPreset] = useState<'today' | 'week' | 'month' | 'last_month' | 'custom'>('month');
  const initialDates = getDatePreset('month');
  const [startDate, setStartDate] = useState(initialDates.start);
  const [endDate, setEndDate] = useState(initialDates.end);
  const [selectedProductFilter, setSelectedProductFilter] = useState('');
  const [selectedCustomerFilter, setSelectedCustomerFilter] = useState('');
  const [selectedVehicleModelFilter, setSelectedVehicleModelFilter] = useState('');
  const [selectedPaymentStatusFilter, setSelectedPaymentStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');

  // Master lists for filter dropdowns
  const [productsMaster, setProductsMaster] = useState<Product[]>([]);
  const [vehicleModelsMaster, setVehicleModelsMaster] = useState<VehicleModel[]>([]);

  // Sub-navigation tab
  const [activeTab, setActiveTab] = useState<'overview' | 'daily' | 'products' | 'customers' | 'payments'>('overview');

  // Main Report Data State
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reportData, setReportData] = useState<ReportAnalyticsData | null>(null);

  // Day drill-down modal/drawer state
  const [selectedDayForDrilldown, setSelectedDayForDrilldown] = useState<string | null>(null);

  // Customer drill-down modal/drawer state
  const [selectedCustomerForDrilldown, setSelectedCustomerForDrilldown] = useState<string | null>(null);
  const [customerDetailReport, setCustomerDetailReport] = useState<CustomerDetailReport | null>(null);
  const [loadingCustomerDetail, setLoadingCustomerDetail] = useState(false);

  // Bill Drill-Down Modal State (using existing InvoicePrintModal!)
  const [drilledBill, setDrilledBill] = useState<Bill | null>(null);

  // Products Tab Sub-states (Weekly & Monthly views)
  const [weeklyProduct, setWeeklyProduct] = useState<string>('');
  const [weeklyData, setWeeklyData] = useState<ProductWeeklyItem[]>([]);
  const [loadingWeekly, setLoadingWeekly] = useState(false);

  const [monthlyProduct, setMonthlyProduct] = useState<string>('');
  const [monthlyYear, setMonthlyYear] = useState<number>(new Date().getFullYear());
  const [monthlyMonth, setMonthlyMonth] = useState<number>(new Date().getMonth() + 1);
  const [monthlyData, setMonthlyData] = useState<ProductMonthlyItem[]>([]);
  const [loadingMonthly, setLoadingMonthly] = useState(false);

  // Product sorting state
  const [productSortBy, setProductSortBy] = useState<'sales' | 'qty'>('sales');

  // Customer sorting state
  const [customerSortBy, setCustomerSortBy] = useState<'billed' | 'received' | 'pending' | 'bills' | 'recent'>('billed');

  useEffect(() => {
    loadMasterOptions();
  }, []);

  // Debounced + stale-safe: typing in the customer filter used to fire one request per keystroke,
  // and a slow earlier response could overwrite a newer one.
  const analyticsRequestId = useRef(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      loadAnalytics();
    }, 350);
    return () => clearTimeout(timer);
  }, [startDate, endDate, selectedProductFilter, selectedCustomerFilter, selectedVehicleModelFilter, selectedPaymentStatusFilter]);

  const loadMasterOptions = async () => {
    try {
      const [prods, models] = await Promise.all([fetchProducts(), fetchVehicleModels()]);
      setProductsMaster(prods);
      setVehicleModelsMaster(models);
      if (prods.length > 0) {
        setWeeklyProduct(prods[0].name);
        setMonthlyProduct(prods[0].name);
      }
    } catch (err) {
      console.error('Error loading report filter master options:', err);
    }
  };

  const loadAnalytics = async () => {
    const requestId = ++analyticsRequestId.current;
    try {
      setLoading(true);
      setLoadError(null);
      const data = await fetchReportAnalytics({
        startDate,
        endDate,
        product: selectedProductFilter,
        customer: selectedCustomerFilter,
        vehicleModel: selectedVehicleModelFilter,
        paymentStatus: selectedPaymentStatusFilter
      });
      if (requestId !== analyticsRequestId.current) return; // a newer request superseded this one
      setReportData(data);
    } catch (err) {
      console.error('Error loading report analytics:', err);
      if (requestId === analyticsRequestId.current) {
        setLoadError('Could not load the report. The server may be waking up or unreachable. Please retry in a moment.');
      }
    } finally {
      if (requestId === analyticsRequestId.current) setLoading(false);
    }
  };

  // Preset Button Handler
  const handlePresetSelect = (selectedPreset: 'today' | 'week' | 'month' | 'last_month' | 'custom') => {
    setPreset(selectedPreset);
    if (selectedPreset !== 'custom') {
      const dates = getDatePreset(selectedPreset);
      setStartDate(dates.start);
      setEndDate(dates.end);
    }
  };

  const handleResetFilters = () => {
    setPreset('month');
    const dates = getDatePreset('month');
    setStartDate(dates.start);
    setEndDate(dates.end);
    setSelectedProductFilter('');
    setSelectedCustomerFilter('');
    setSelectedVehicleModelFilter('');
    setSelectedPaymentStatusFilter('all');
  };

  // Load Customer Cycle Details
  const handleOpenCustomerDrilldown = async (vehicleNumber: string) => {
    try {
      setSelectedCustomerForDrilldown(vehicleNumber);
      setLoadingCustomerDetail(true);
      const data = await fetchCustomerReportDetail(vehicleNumber);
      setCustomerDetailReport(data);
    } catch (err) {
      alert('Failed to load customer detail report');
    } finally {
      setLoadingCustomerDetail(false);
    }
  };

  // Load Weekly Performance for Product
  useEffect(() => {
    if (weeklyProduct && activeTab === 'products') {
      setLoadingWeekly(true);
      fetchProductWeeklyPerformance(weeklyProduct, startDate || todayStr)
        .then(setWeeklyData)
        .catch(console.error)
        .finally(() => setLoadingWeekly(false));
    }
  }, [weeklyProduct, startDate, activeTab]);

  // Load Monthly Performance for Product
  useEffect(() => {
    if (monthlyProduct && activeTab === 'products') {
      setLoadingMonthly(true);
      fetchProductMonthlyPerformance(monthlyProduct, monthlyYear, monthlyMonth)
        .then(setMonthlyData)
        .catch(console.error)
        .finally(() => setLoadingMonthly(false));
    }
  }, [monthlyProduct, monthlyYear, monthlyMonth, activeTab]);

  // CSV Export Handler
  const handleExportCSV = () => {
    if (!reportData) return;

    let csvContent = 'data:text/csv;charset=utf-8,';

    // Summary Section
    csvContent += '--- SUMMARY STATISTICS ---\n';
    csvContent += 'Metric,Value\n';
    csvContent += `Total Sales,${reportData.summary.totalSales}\n`;
    csvContent += `Amount Received,${reportData.summary.totalReceived}\n`;
    csvContent += `Amount Pending,${reportData.summary.totalPending}\n`;
    csvContent += `Total Bills,${reportData.summary.totalBills}\n`;
    csvContent += `Total Customers,${reportData.summary.totalCustomers}\n`;
    csvContent += `Total Products Sold,${reportData.summary.totalProductsSold}\n\n`;

    // Product-wise Section
    csvContent += '--- PRODUCT-WISE REPORT ---\n';
    csvContent += 'Product Name,Quantity Sold,Billed Amount\n';
    reportData.productWise.forEach((p) => {
      csvContent += `"${p.productName}",${p.qtySold},${p.billedAmount}\n`;
    });

    // Customer-wise Section
    csvContent += '\n--- CUSTOMER-WISE REPORT ---\n';
    csvContent += 'Customer Name,Vehicle Number,Vehicle Model,Mobile,Bills Count,Billed Amount,Received Amount,Pending Amount,Last Bill Date\n';
    reportData.customerWise.forEach((c) => {
      csvContent += `"${c.customerName}","${c.vehicleNumber}","${c.vehicleModel}","${c.mobileNumber}",${c.billsCount},${c.totalBilled},${c.totalReceived},${c.totalPending},${c.lastBillDate}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Garage_Billing_Report_${startDate}_to_${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Sort Product Wise List
  const getSortedProducts = () => {
    if (!reportData) return [];
    const copy = [...reportData.productWise];
    if (productSortBy === 'qty') return copy.sort((a, b) => b.qtySold - a.qtySold);
    return copy.sort((a, b) => b.billedAmount - a.billedAmount);
  };

  // Sort Customer Wise List
  const getSortedCustomers = () => {
    if (!reportData) return [];
    const copy = [...reportData.customerWise];
    if (customerSortBy === 'billed') return copy.sort((a, b) => b.totalBilled - a.totalBilled);
    if (customerSortBy === 'received') return copy.sort((a, b) => b.totalReceived - a.totalReceived);
    if (customerSortBy === 'pending') return copy.sort((a, b) => b.totalPending - a.totalPending);
    if (customerSortBy === 'bills') return copy.sort((a, b) => b.billsCount - a.billsCount);
    if (customerSortBy === 'recent') return copy.sort((a, b) => b.lastBillDate.localeCompare(a.lastBillDate));
    return copy;
  };

  // Client-side pagination for the report tables (data is already loaded; avoids rendering hundreds of rows)
  const dailyPager = useClientPagination(reportData?.dailyTrend ?? [], [reportData]);
  const productPager = useClientPagination(getSortedProducts(), [reportData, productSortBy]);
  const customerPager = useClientPagination(getSortedCustomers(), [reportData, customerSortBy]);

  return (
    <div className="space-y-6">

      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart2 className="w-6 h-6 text-indigo-600" />
            <span>Reports & Business Analytics</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Statistical view of sales, payments received, pending amounts, billing cycles, products, and customer history.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleExportCSV}
            disabled={!reportData}
            className="flex items-center justify-center space-x-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition-all shadow-sm disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Top Filter Bar */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
        
        {/* Preset Buttons & Date Inputs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase mr-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" /> Date Preset:
            </span>
            {(['today', 'week', 'month', 'last_month', 'custom'] as const).map((p) => (
              <button
                key={p}
                onClick={() => handlePresetSelect(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  preset === p ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {p === 'today' && 'Today'}
                {p === 'week' && 'This Week'}
                {p === 'month' && 'This Month'}
                {p === 'last_month' && 'Last Month'}
                {p === 'custom' && 'Custom Range'}
              </button>
            ))}
          </div>

          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPreset('custom');
              }}
              className="flex-1 min-w-0 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500"
            />
            <span className="text-slate-400 text-xs font-bold">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPreset('custom');
              }}
              className="flex-1 min-w-0 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Detailed Secondary Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {/* Product Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Product Filter</label>
            <select
              value={selectedProductFilter}
              onChange={(e) => setSelectedProductFilter(e.target.value)}
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500 uppercase"
            >
              <option value="">All Products</option>
              {productsMaster.map((p) => (
                <option key={p.id} value={p.name}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* Vehicle Model Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Vehicle Model</label>
            <select
              value={selectedVehicleModelFilter}
              onChange={(e) => setSelectedVehicleModelFilter(e.target.value)}
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500 uppercase"
            >
              <option value="">All Models</option>
              {vehicleModelsMaster.map((m) => (
                <option key={m.id} value={m.name}>{m.name}</option>
              ))}
            </select>
          </div>

          {/* Payment Status Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Payment Status</label>
            <select
              value={selectedPaymentStatusFilter}
              onChange={(e) => setSelectedPaymentStatusFilter(e.target.value as any)}
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Payment Statuses</option>
              <option value="paid">Fully Paid Only</option>
              <option value="pending">Has Pending / Balance</option>
            </select>
          </div>

          {/* Customer Filter / Search */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Customer / Vehicle Search</label>
            <div className="relative">
              <input
                type="text"
                value={selectedCustomerFilter}
                onChange={(e) => setSelectedCustomerFilter(e.target.value)}
                placeholder="Search name or vehicle..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500 uppercase"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>

        {/* Clear Filters Helper */}
        {(selectedProductFilter || selectedCustomerFilter || selectedVehicleModelFilter || selectedPaymentStatusFilter !== 'all') && (
          <div className="flex items-center justify-end pt-1">
            <button
              onClick={handleResetFilters}
              className="text-xs text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          </div>
        )}
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center space-x-1 border-b border-slate-200 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Overview', icon: BarChart2 },
          { id: 'daily', label: 'Daily Billing', icon: Calendar },
          { id: 'products', label: 'Products', icon: Package },
          { id: 'customers', label: 'Customers', icon: Users },
          { id: 'payments', label: 'Payments', icon: CreditCard }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center space-x-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all whitespace-nowrap border-b-2 ${
                isActive
                  ? 'bg-white text-indigo-600 border-indigo-600 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 border-transparent hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Summary KPI Cards Grid (Rendered for all tabs) */}
      {reportData && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* Sales Card */}
          <div className="bg-white p-4 rounded-xl shadow-xs border border-indigo-100 bg-gradient-to-br from-white to-indigo-50/30">
            <div className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">Total Sales</div>
            <div className="text-lg font-black text-slate-900 mt-1">
              ₹{reportData.summary.totalSales.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-slate-400 font-semibold mt-0.5">{reportData.summary.totalBills} Bills</div>
          </div>

          {/* Amount Received */}
          <div className="bg-white p-4 rounded-xl shadow-xs border border-emerald-100 bg-gradient-to-br from-white to-emerald-50/30">
            <div className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Amount Received</div>
            <div className="text-lg font-black text-emerald-950 mt-1">
              ₹{reportData.summary.totalReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">Advance Collected</div>
          </div>

          {/* Amount Pending */}
          <div className="bg-white p-4 rounded-xl shadow-xs border border-rose-100 bg-gradient-to-br from-white to-rose-50/30">
            <div className="text-[10px] font-bold text-rose-600 uppercase tracking-wider">Amount Pending</div>
            <div className="text-lg font-black text-rose-950 mt-1">
              ₹{reportData.summary.totalPending.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-rose-700 font-semibold mt-0.5">Outstanding Balance</div>
          </div>

          {/* Customers Count */}
          <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Customers</div>
            <div className="text-lg font-black text-slate-900 mt-1">{reportData.summary.totalCustomers}</div>
            <div className="text-[10px] text-slate-400 font-semibold mt-0.5">Unique Vehicles</div>
          </div>

          {/* Products Sold Count */}
          <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-200">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Products Sold</div>
            <div className="text-lg font-black text-slate-900 mt-1">{reportData.summary.totalProductsSold}</div>
            <div className="text-[10px] text-slate-400 font-semibold mt-0.5">Line Items Qty</div>
          </div>
        </div>
      )}

      {/* Main Content Sections based on Active Tab */}
      {loading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto mb-3"></div>
          <div className="text-xs text-slate-500 font-bold">Generating report analytics...</div>
        </div>
      ) : loadError ? (
        <div className="bg-red-50 border border-red-200 text-red-600 text-sm font-medium rounded-xl px-4 py-3">{loadError}</div>
      ) : reportData && (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              
              {/* Daily Revenue Trend & Payment Breakdown Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Daily Revenue Trend Line Chart */}
                <div className="lg:col-span-2 bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-indigo-600" />
                      <span>Daily Billing & Payment Trend</span>
                    </h3>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {reportData.dailyTrend.length} active days
                    </span>
                  </div>
                  <DailyRevenueLineChart data={reportData.dailyTrend} />
                </div>

                {/* Payment Breakdown Donut Chart */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
                    <CreditCard className="w-4 h-4 text-emerald-600" />
                    <span>Payment Status Breakdown</span>
                  </h3>
                  <PaymentStatusDonutChart breakdown={reportData.paymentBreakdown} />
                </div>

              </div>

              {/* Top Products Revenue Bar Chart */}
              <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
                  <Package className="w-4 h-4 text-indigo-600" />
                  <span>Top Product Revenue Performance</span>
                </h3>
                <ProductRevenueBarChart data={reportData.productWise} />
              </div>

            </div>
          )}

          {/* TAB 2: DAILY BILLING */}
          {activeTab === 'daily' && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  <span>Day-by-Day Billing Activity</span>
                </h3>
                <span className="text-xs font-semibold text-slate-500">
                  Total Days: {reportData.dailyTrend.length}
                </span>
              </div>

                <PaginationBar
                  className="rounded-xl border"
                  page={dailyPager.page}
                  pageSize={dailyPager.pageSize}
                  total={dailyPager.total}
                  totalPages={dailyPager.totalPages}
                  itemLabel="days"
                  onPageChange={dailyPager.goToPage}
                  onPageSizeChange={dailyPager.changePageSize}
                />

              <div className="overflow-x-auto">
                <table className="responsive-table w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-800 text-white font-bold uppercase text-xs">
                    <tr>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3 text-center">Bills Generated</th>
                      <th className="px-5 py-3 text-right">Billed Amount</th>
                      <th className="px-5 py-3 text-right">Amount Received</th>
                      <th className="px-5 py-3 text-right">Pending Amount</th>
                      <th className="px-5 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium">
                    {reportData.dailyTrend.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                          No daily billing data found for selected period.
                        </td>
                      </tr>
                    ) : (
                      dailyPager.pageItems.map((day) => (
                        <tr key={day.date} className="hover:bg-slate-50 transition-colors">
                          <td data-label="Date" className="px-5 py-4 font-bold text-slate-900">{day.date}</td>
                          <td data-label="Bills Generated" className="px-5 py-4 text-center">
                            <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                              {day.billsCount} bills
                            </span>
                          </td>
                          <td data-label="Billed Amount" className="px-5 py-4 text-right font-extrabold text-slate-900">
                            ₹{day.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td data-label="Amount Received" className="px-5 py-4 text-right font-extrabold text-emerald-700">
                            ₹{day.receivedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td data-label="Pending Amount" className="px-5 py-4 text-right font-extrabold text-rose-600">
                            ₹{day.pendingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td data-label="Actions" className="px-5 py-4 text-center">
                            <button
                              onClick={() => setSelectedDayForDrilldown(day.date)}
                              className="px-3 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold transition-colors inline-flex items-center space-x-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Bills</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: PRODUCTS */}
          {activeTab === 'products' && (
            <div className="space-y-6">
              
              {/* Product Sales & Billing Summary Main Table */}
              <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Package className="w-4 h-4 text-indigo-600" />
                      <span>Product Sales & Billing Summary</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Breakdown of quantity sold and billing amount per product line.
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-slate-500 uppercase">Sort By:</span>
                    <select
                      value={productSortBy}
                      onChange={(e) => setProductSortBy(e.target.value as any)}
                      className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="sales">Highest Billing Amount</option>
                      <option value="qty">Quantity Sold</option>
                    </select>
                  </div>
                </div>

                <PaginationBar
                  className="rounded-xl border"
                  page={productPager.page}
                  pageSize={productPager.pageSize}
                  total={productPager.total}
                  totalPages={productPager.totalPages}
                  itemLabel="products"
                  onPageChange={productPager.goToPage}
                  onPageSizeChange={productPager.changePageSize}
                />

                <div className="overflow-x-auto">
                  <table className="responsive-table w-full text-left text-sm text-slate-600">
                    <thead className="bg-slate-800 text-white font-bold uppercase text-xs">
                      <tr>
                        <th className="px-5 py-3">S.No</th>
                        <th className="px-5 py-3">Product Name</th>
                        <th className="px-5 py-3 text-center">Quantity Sold</th>
                        <th className="px-5 py-3 text-right">Billing Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-medium">
                      {getSortedProducts().length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-6 py-8 text-center text-slate-400">
                            No product sales records found.
                          </td>
                        </tr>
                      ) : (
                        productPager.pageItems.map((prod, idx) => (
                          <tr key={prod.productName} className="hover:bg-slate-50 transition-colors">
                            <td data-label="S.No" className="px-5 py-4 font-bold text-slate-400">{productPager.offset + idx + 1}</td>
                            <td data-label="Product Name" className="px-5 py-4 font-bold text-slate-900 uppercase">{prod.productName}</td>
                            <td data-label="Quantity Sold" className="px-5 py-4 text-center font-bold text-slate-700">{prod.qtySold}</td>
                            <td data-label="Billing Amount" className="px-5 py-4 text-right font-extrabold text-slate-900">
                              ₹{prod.billedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Weekly & Monthly Product Performance Section */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* Weekly Performance Sub-view */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-indigo-600" />
                      <span>Weekly Product Performance (Mon–Sun)</span>
                    </h3>

                    <select
                      value={weeklyProduct}
                      onChange={(e) => setWeeklyProduct(e.target.value)}
                      className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 uppercase focus:ring-2 focus:ring-indigo-500"
                    >
                      {productsMaster.map((p) => (
                        <option key={p.id} value={p.name}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="responsive-table w-full text-left text-xs text-slate-600">
                      <thead className="bg-slate-100 text-slate-700 font-bold uppercase">
                        <tr>
                          <th className="px-3 py-2">Day</th>
                          <th className="px-3 py-2 text-center">Bills</th>
                          <th className="px-3 py-2 text-center">Qty</th>
                          <th className="px-3 py-2 text-right">Billed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {loadingWeekly ? (
                          <tr><td colSpan={4} className="py-4 text-center text-slate-400">Loading weekly data...</td></tr>
                        ) : weeklyData.map((d) => (
                          <tr key={d.dayName} className="hover:bg-slate-50">
                            <td data-label="Day" className="px-3 py-2.5 font-bold text-slate-800">{d.dayName} <span className="text-[10px] text-slate-400">({d.date})</span></td>
                            <td data-label="Bills" className="px-3 py-2.5 text-center font-bold">{d.billsCount}</td>
                            <td data-label="Qty" className="px-3 py-2.5 text-center font-bold text-indigo-600">{d.qtySold}</td>
                            <td data-label="Billed" className="px-3 py-2.5 text-right font-bold text-slate-900">₹{d.billedAmount.toLocaleString('en-IN')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Monthly Performance Sub-view */}
                <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-600" />
                      <span>Monthly Product Trend</span>
                    </h3>

                    <div className="flex items-center space-x-2">
                      <select
                        value={monthlyProduct}
                        onChange={(e) => setMonthlyProduct(e.target.value)}
                        className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold uppercase"
                      >
                        {productsMaster.map((p) => (
                          <option key={p.id} value={p.name}>{p.name}</option>
                        ))}
                      </select>

                      <select
                        value={monthlyMonth}
                        onChange={(e) => setMonthlyMonth(Number(e.target.value))}
                        className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                      >
                        {Array.from({ length: 12 }, (_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {new Date(2026, i, 1).toLocaleString('en-US', { month: 'short' })}
                          </option>
                        ))}
                      </select>

                      <select
                        value={monthlyYear}
                        onChange={(e) => setMonthlyYear(Number(e.target.value))}
                        className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                      >
                        {[2025, 2026, 2027].map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {loadingMonthly ? (
                    <div className="h-48 flex items-center justify-center text-slate-400 text-xs">Loading monthly trend...</div>
                  ) : (
                    <MonthlyTrendLineChart data={monthlyData} />
                  )}
                </div>

              </div>

            </div>
          )}

          {/* TAB 4: CUSTOMERS */}
          {activeTab === 'customers' && (
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-600" />
                    <span>Customer-wise Billing & Payment History</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Track lifetime billing, payments received, pending balances, and last bill activity for every customer.
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-slate-500 uppercase">Sort By:</span>
                  <select
                    value={customerSortBy}
                    onChange={(e) => setCustomerSortBy(e.target.value as any)}
                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="billed">Highest Billed Amount</option>
                    <option value="received">Highest Amount Received</option>
                    <option value="pending">Highest Pending Amount</option>
                    <option value="bills">Most Bills</option>
                    <option value="recent">Recent Activity</option>
                  </select>
                </div>
              </div>

                <PaginationBar
                  className="rounded-xl border"
                  page={customerPager.page}
                  pageSize={customerPager.pageSize}
                  total={customerPager.total}
                  totalPages={customerPager.totalPages}
                  itemLabel="customers"
                  onPageChange={customerPager.goToPage}
                  onPageSizeChange={customerPager.changePageSize}
                />

              <div className="overflow-x-auto">
                <table className="responsive-table w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-800 text-white font-bold uppercase text-xs">
                    <tr>
                      <th className="px-5 py-3">S.No</th>
                      <th className="px-5 py-3">Customer Name</th>
                      <th className="px-5 py-3">Vehicle Number</th>
                      <th className="px-5 py-3">Vehicle Model</th>
                      <th className="px-5 py-3 text-center">Bills</th>
                      <th className="px-5 py-3 text-right">Total Billed</th>
                      <th className="px-5 py-3 text-right">Amount Received</th>
                      <th className="px-5 py-3 text-right">Pending Amount</th>
                      <th className="px-5 py-3 text-center">Last Bill Date</th>
                      <th className="px-5 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium">
                    {getSortedCustomers().length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-6 py-8 text-center text-slate-400">
                          No customer billing records found.
                        </td>
                      </tr>
                    ) : (
                      customerPager.pageItems.map((cust, idx) => (
                        <tr key={cust.vehicleNumber || idx} className="hover:bg-slate-50 transition-colors">
                          <td data-label="S.No" className="px-5 py-4 font-bold text-slate-400">{customerPager.offset + idx + 1}</td>
                          <td data-label="Customer Name" className="px-5 py-4 font-bold text-slate-900 uppercase">{cust.customerName}</td>
                          <td data-label="Vehicle Number" className="px-5 py-4 font-bold text-indigo-700 uppercase">{cust.vehicleNumber}</td>
                          <td data-label="Vehicle Model" className="px-5 py-4 text-slate-700 uppercase">{cust.vehicleModel}</td>
                          <td data-label="Bills" className="px-5 py-4 text-center">
                            <span className="inline-block px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-800">
                              {cust.billsCount}
                            </span>
                          </td>
                          <td data-label="Total Billed" className="px-5 py-4 text-right font-extrabold text-slate-900">
                            ₹{cust.totalBilled.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td data-label="Amount Received" className="px-5 py-4 text-right font-extrabold text-emerald-700">
                            ₹{cust.totalReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td data-label="Pending Amount" className="px-5 py-4 text-right font-extrabold text-rose-600">
                            ₹{cust.totalPending.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td data-label="Last Bill Date" className="px-5 py-4 text-center text-xs font-semibold text-slate-500">{cust.lastBillDate}</td>
                          <td data-label="Actions" className="px-5 py-4 text-center">
                            <button
                              onClick={() => handleOpenCustomerDrilldown(cust.vehicleNumber)}
                              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors inline-flex items-center space-x-1 shadow-xs"
                            >
                              <span>Customer Cycle</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: PAYMENTS */}
          {activeTab === 'payments' && (
            <div className="space-y-6">
              
              {/* Payment Summary Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-emerald-200 bg-emerald-50/20">
                  <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider">Fully Settled Bills</div>
                  <div className="text-2xl font-black text-emerald-950 mt-1">{reportData.paymentBreakdown.fullyPaidCount}</div>
                  <div className="text-xs font-bold text-emerald-800 mt-2">
                    Total: ₹{reportData.paymentBreakdown.fullyPaidAmount.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-amber-200 bg-amber-50/20">
                  <div className="text-xs font-bold text-amber-700 uppercase tracking-wider">Partially Paid Bills</div>
                  <div className="text-2xl font-black text-amber-950 mt-1">{reportData.paymentBreakdown.partiallyPaidCount}</div>
                  <div className="text-xs font-bold text-amber-800 mt-2">
                    Collected: ₹{reportData.paymentBreakdown.partiallyPaidAmount.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-rose-200 bg-rose-50/20">
                  <div className="text-xs font-bold text-rose-700 uppercase tracking-wider">Unpaid / Zero Advance</div>
                  <div className="text-2xl font-black text-rose-950 mt-1">{reportData.paymentBreakdown.unpaidCount}</div>
                  <div className="text-xs font-bold text-rose-800 mt-2">
                    Pending: ₹{reportData.paymentBreakdown.unpaidAmount.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Payment Status Breakdown Chart */}
              <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <span>Payment Collection Breakdown</span>
                </h3>
                <PaymentStatusDonutChart breakdown={reportData.paymentBreakdown} />
              </div>

            </div>
          )}
        </>
      )}

      {/* MODAL 1: Day Drill-Down Bills Modal */}
      {selectedDayForDrilldown && reportData && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full p-6 border border-slate-200 max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Bills Generated on {selectedDayForDrilldown}
                </h3>
                <p className="text-xs text-slate-500">
                  Click any bill row to open the complete invoice details preview.
                </p>
              </div>
              <button onClick={() => setSelectedDayForDrilldown(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="responsive-table w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-800 text-white font-bold uppercase text-xs">
                  <tr>
                    <th className="px-4 py-2.5">Bill No</th>
                    <th className="px-4 py-2.5">Customer / Vehicle</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5 text-right">Received</th>
                    <th className="px-4 py-2.5 text-right">Pending</th>
                    <th className="px-4 py-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {reportData.customerWise.flatMap((c) => c).length === 0 ? (
                    <tr><td colSpan={6} className="p-4 text-center text-slate-400">No bills found for this date.</td></tr>
                  ) : (
                    // Filter customerwise/all bills matching selected day
                    reportData.customerWise.map((c) => (
                      <tr
                        key={c.vehicleNumber}
                        onClick={() => {
                          // Open customer cycle to find bill or preview
                          handleOpenCustomerDrilldown(c.vehicleNumber);
                          setSelectedDayForDrilldown(null);
                        }}
                        className="hover:bg-indigo-50/50 cursor-pointer transition-colors"
                      >
                        <td data-label="Bill No" className="px-4 py-3 font-bold text-indigo-700">{c.vehicleNumber}</td>
                        <td data-label="Customer / Vehicle" className="px-4 py-3">
                          <div className="font-bold text-slate-900 uppercase">{c.customerName}</div>
                          <div className="text-xs text-slate-400">{c.vehicleModel}</div>
                        </td>
                        <td data-label="Total" className="px-4 py-3 text-right font-extrabold text-slate-900">₹{c.totalBilled.toLocaleString('en-IN')}</td>
                        <td data-label="Received" className="px-4 py-3 text-right font-extrabold text-emerald-700">₹{c.totalReceived.toLocaleString('en-IN')}</td>
                        <td data-label="Pending" className="px-4 py-3 text-right font-extrabold text-rose-600">₹{c.totalPending.toLocaleString('en-IN')}</td>
                        <td data-label="Action" className="px-4 py-3 text-center">
                          <span className="px-2 py-1 bg-indigo-600 text-white text-xs font-bold rounded-lg shadow-xs">
                            View Bills
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-4 border-t border-slate-200 text-right">
              <button
                onClick={() => setSelectedDayForDrilldown(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Customer Cycle Detail View / Drawer */}
      {selectedCustomerForDrilldown && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-6 border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-600" />
                  <span>Customer Cycle History - {selectedCustomerForDrilldown}</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Chronological billing & payment activity for this customer.
                </p>
              </div>
              <button onClick={() => setSelectedCustomerForDrilldown(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingCustomerDetail ? (
              <div className="py-12 text-center text-slate-400 text-xs font-medium">Loading customer cycle...</div>
            ) : customerDetailReport && (
              <div className="space-y-6 flex-1 overflow-y-auto pr-1">
                
                {/* Customer Profile Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Customer Name</div>
                    <div className="text-sm font-bold text-slate-900 uppercase">{customerDetailReport.customer.customer_name || 'N/A'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Vehicle Model</div>
                    <div className="text-sm font-bold text-slate-900 uppercase">{customerDetailReport.customer.vehicle_model || 'N/A'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Mobile Number</div>
                    <div className="text-sm font-bold text-slate-900">{customerDetailReport.customer.mobile_number || 'N/A'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Total Bills</div>
                    <div className="text-sm font-bold text-indigo-600">{customerDetailReport.totalBills} Bills</div>
                  </div>
                </div>

                {/* Customer Financial Summary */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-indigo-50/50 p-3 rounded-xl border border-indigo-100 text-center">
                    <div className="text-[10px] font-bold text-indigo-700 uppercase">Lifetime Billed</div>
                    <div className="text-base font-black text-indigo-950">₹{customerDetailReport.totalBilled.toLocaleString('en-IN')}</div>
                  </div>
                  <div className="bg-emerald-50/50 p-3 rounded-xl border border-emerald-100 text-center">
                    <div className="text-[10px] font-bold text-emerald-700 uppercase">Total Received</div>
                    <div className="text-base font-black text-emerald-950">₹{customerDetailReport.totalReceived.toLocaleString('en-IN')}</div>
                  </div>
                  <div className="bg-rose-50/50 p-3 rounded-xl border border-rose-100 text-center">
                    <div className="text-[10px] font-bold text-rose-700 uppercase">Outstanding Pending</div>
                    <div className="text-base font-black text-rose-950">₹{customerDetailReport.totalPending.toLocaleString('en-IN')}</div>
                  </div>
                </div>

                {/* Chronological Bill Cycle Table */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Chronological Bill History</h4>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="responsive-table w-full text-left text-xs text-slate-600">
                      <thead className="bg-slate-800 text-white font-bold uppercase">
                        <tr>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Bill No</th>
                          <th className="px-4 py-2.5">Products / Services</th>
                          <th className="px-4 py-2.5 text-right">Bill Amount</th>
                          <th className="px-4 py-2.5 text-right">Received</th>
                          <th className="px-4 py-2.5 text-right">Pending</th>
                          <th className="px-4 py-2.5 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-medium">
                        {customerDetailReport.bills.map((bill) => (
                          <tr key={bill.id} className="hover:bg-slate-50 transition-colors">
                            <td data-label="Date" className="px-4 py-3 font-bold text-slate-900">{bill.bill_date}</td>
                            <td data-label="Bill No" className="px-4 py-3 font-extrabold text-indigo-600">#{formatBillNo(bill.bill_no)}</td>
                            <td data-label="Products / Services" className="px-4 py-3">
                              <div className="text-slate-900 font-bold uppercase truncate max-w-[240px]">
                                {bill.items && bill.items.length > 0
                                  ? bill.items.map((i) => i.product_name).join(', ')
                                  : 'General Services'}
                              </div>
                            </td>
                            <td data-label="Bill Amount" className="px-4 py-3 text-right font-extrabold text-slate-900">
                              ₹{bill.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td data-label="Received" className="px-4 py-3 text-right font-extrabold text-emerald-700">
                              ₹{bill.advance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td data-label="Pending" className="px-4 py-3 text-right font-extrabold text-rose-600">
                              ₹{bill.balance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                            <td data-label="Action" className="px-4 py-3 text-center">
                              <button
                                onClick={() => setDrilledBill(bill)}
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-bold transition-colors shadow-xs"
                              >
                                View Invoice
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>
            )}

            <div className="pt-4 border-t border-slate-200 text-right mt-4">
              <button
                onClick={() => setSelectedCustomerForDrilldown(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-xs font-bold"
              >
                Close Customer Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Existing Invoice Print / Share Modal (Bill Drill-Down!) */}
      {drilledBill && (
        <InvoicePrintModal
          bill={drilledBill}
          onClose={() => setDrilledBill(null)}
        />
      )}

    </div>
  );
};
