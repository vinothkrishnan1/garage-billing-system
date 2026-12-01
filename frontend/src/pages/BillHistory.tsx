import React, { useState, useEffect } from 'react';
import { fetchBillsPage, deleteBill, fetchBillById, markPaymentPaidApi } from '../services/api';
import { Bill } from '../types';
import { InvoicePrintModal } from '../components/InvoicePrintModal';
import { Search, Edit, Trash2, Printer, RefreshCw, CheckCircle, AlertCircle } from 'lucide-react';
import { PaginationBar } from '../components/PaginationBar';
import { formatBillNo } from '../utils/format';

interface BillHistoryProps {
  onEditBill: (billId: number) => void;
}

export const BillHistory: React.FC<BillHistoryProps> = ({ onEditBill }) => {
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Pagination (server-side)
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Filters
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Selected bill for print modal
  const [selectedBillForPrint, setSelectedBillForPrint] = useState<Bill | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [markPaidConfirmBill, setMarkPaidConfirmBill] = useState<Bill | null>(null);
  const [markingPaid, setMarkingPaid] = useState(false);

  useEffect(() => {
    loadBills();
  }, []);

  const loadBills = async (
    targetPage: number = page,
    overrides?: { search?: string; startDate?: string; endDate?: string; pageSize?: number }
  ) => {
    try {
      setLoading(true);
      setLoadError(null);
      const result = await fetchBillsPage(
        overrides?.search ?? search,
        overrides?.startDate ?? startDate,
        overrides?.endDate ?? endDate,
        targetPage,
        overrides?.pageSize ?? pageSize
      );
      setBills(result.data);
      setPage(result.page);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (err) {
      console.error('Error fetching bills history:', err);
      setLoadError('Could not load bills. The server may be waking up or unreachable. Press Refresh to retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadBills(1);
  };

  const handleResetFilters = () => {
    setSearch('');
    setStartDate('');
    setEndDate('');
    loadBills(1, { search: '', startDate: '', endDate: '' });
  };

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    loadBills(1, { pageSize: size });
  };

  const handleOpenPrintModal = async (id: number) => {
    try {
      const bill = await fetchBillById(id);
      setSelectedBillForPrint(bill);
    } catch (err) {
      alert('Failed to load bill details');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteBill(id);
      setDeleteConfirmId(null);
      // Reload the current page (step back a page if the last row on it was deleted)
      await loadBills(bills.length === 1 && page > 1 ? page - 1 : page);
    } catch (err) {
      alert('Failed to delete bill');
    }
  };

  const handleConfirmMarkPaid = async () => {
    if (!markPaidConfirmBill || !markPaidConfirmBill.id) return;
    try {
      setMarkingPaid(true);
      await markPaymentPaidApi(markPaidConfirmBill.id);
      setMarkPaidConfirmBill(null);
      await loadBills(page);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to mark payment as received');
    } finally {
      setMarkingPaid(false);
    }
  };

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Billing History & Invoice Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Search, filter, view, edit, print, or mark payments received for bills in Vicky's Garage.
          </p>
        </div>

        <button
          onClick={() => loadBills(page)}
          className="flex items-center justify-center space-x-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors w-full sm:w-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Bar */}
      <form onSubmit={handleSearchSubmit} className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

        {/* Search Input */}
        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Search</label>
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Bill No / Vehicle / Customer"
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          </div>
        </div>

        {/* Start Date */}
        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase mb-1">From Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* End Date */}
        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase mb-1">To Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Filter Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-end space-y-2 sm:space-y-0 sm:space-x-2">
          <button
            type="submit"
            className="flex-1 w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-lg text-sm transition-colors shadow-sm"
          >
            Apply Filters
          </button>
          <button
            type="button"
            onClick={handleResetFilters}
            className="w-full sm:w-auto px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-xs transition-colors"
          >
            Reset
          </button>
        </div>

      </form>

      {/* History Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          loading={loading}
          itemLabel="bills"
          onPageChange={(p) => loadBills(p)}
          onPageSizeChange={handlePageSizeChange}
        />
        <div className="overflow-x-auto">
          <table className="responsive-table w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-800 text-white font-bold uppercase text-xs">
              <tr>
                <th className="px-5 py-3">Bill No</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Vehicle No</th>
                <th className="px-5 py-3">Model</th>
                <th className="px-5 py-3">Customer Name</th>
                <th className="px-5 py-3 text-right">Bill Amount</th>
                <th className="px-5 py-3 text-center">Payment Status</th>
                <th className="px-5 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-slate-400">Loading bills history...</td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-red-500">{loadError}</td>
                </tr>
              ) : bills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-slate-400">No invoices match your search criteria.</td>
                </tr>
              ) : (
                bills.map((bill) => {
                  const isPaid = bill.balance_amount <= 0;

                  return (
                    <tr key={bill.id} className="hover:bg-slate-50 transition-colors">
                      <td data-label="Bill No" className="px-5 py-4 font-bold text-indigo-900">#{formatBillNo(bill.bill_no)}</td>
                      <td data-label="Date" className="px-5 py-4 text-xs">{bill.bill_date}</td>
                      <td data-label="Vehicle No" className="px-5 py-4 font-bold text-slate-900 uppercase">{bill.vehicle_number}</td>
                      <td data-label="Model" className="px-5 py-4 uppercase text-xs">{bill.vehicle_model || '-'}</td>
                      <td data-label="Customer Name" className="px-5 py-4 uppercase">{bill.customer_name}</td>
                      <td data-label="Bill Amount" className="px-5 py-4 text-right font-extrabold text-slate-900">
                        ₹ {bill.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Payment Status Badge */}
                      <td data-label="Payment Status" className="px-5 py-4 text-center">
                        {isPaid ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                            Paid
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 border border-amber-200">
                            <AlertCircle className="w-3.5 h-3.5 mr-1 text-amber-600" />
                            Due (₹{bill.balance_amount.toLocaleString('en-IN')})
                          </span>
                        )}
                      </td>

                      {/* Row Actions */}
                      <td data-label="Actions" className="px-5 py-4 text-center">
                        <div className="flex items-center justify-center space-x-1.5">

                          {/* Mark Payment Received Button for Due Bills */}
                          {!isPaid && (
                            <button
                              onClick={() => setMarkPaidConfirmBill(bill)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs inline-flex items-center space-x-1"
                              title="Mark Payment Received"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>Mark Payment Received</span>
                            </button>
                          )}

                          {/* View & Share PDF Modal */}
                          <button
                            onClick={() => handleOpenPrintModal(bill.id!)}
                            className="p-1.5 text-indigo-600 hover:text-indigo-900 hover:bg-indigo-50 rounded-lg transition-colors"
                            title="View / Share PDF"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {/* Edit Bill */}
                          <button
                            onClick={() => onEditBill(bill.id!)}
                            className="p-1.5 text-amber-600 hover:text-amber-900 hover:bg-amber-50 rounded-lg transition-colors"
                            title="Edit Bill"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          {/* Delete Bill */}
                          <button
                            onClick={() => setDeleteConfirmId(bill.id!)}
                            className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete Bill"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>

                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable / Share Invoice Modal */}
      {selectedBillForPrint && (
        <InvoicePrintModal
          bill={selectedBillForPrint}
          onClose={() => setSelectedBillForPrint(null)}
        />
      )}

      {/* Payment Confirmation Modal */}
      {markPaidConfirmBill && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-md w-full border border-slate-200">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <CheckCircle className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 text-center">Confirm Payment Received</h3>
            <p className="text-sm text-slate-600 text-center mt-2">
              Mark payment of <span className="font-extrabold text-emerald-700">₹{markPaidConfirmBill.balance_amount.toLocaleString('en-IN')}</span> as received for <span className="font-bold">Bill #{formatBillNo(markPaidConfirmBill.bill_no)}</span> ({markPaidConfirmBill.vehicle_number})?
            </p>
            <p className="text-xs text-slate-400 text-center mt-1">
              This will update the status to Paid and adjust all system reports automatically.
            </p>

            <div className="flex flex-col sm:flex-row justify-end space-y-2 sm:space-y-0 sm:space-x-3 mt-6">
              <button
                type="button"
                onClick={() => setMarkPaidConfirmBill(null)}
                disabled={markingPaid}
                className="w-full sm:w-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmMarkPaid}
                disabled={markingPaid}
                className="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm disabled:opacity-50"
              >
                {markingPaid ? 'Updating...' : 'Confirm Payment Received'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl p-6 max-w-md w-full border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">Confirm Bill Deletion</h3>
            <p className="text-sm text-slate-600 mt-2">
              Are you sure you want to permanently delete this invoice? This action cannot be undone.
            </p>
            <div className="flex flex-col sm:flex-row justify-end space-y-2 sm:space-y-0 sm:space-x-3 mt-6">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="w-full sm:w-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirmId)}
                className="w-full sm:w-auto px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm"
              >
                Delete Invoice
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

