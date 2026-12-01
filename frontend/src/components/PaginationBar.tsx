import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  loading?: boolean;
  itemLabel?: string; // e.g. "bills", "products"
  className?: string; // extra classes, e.g. rounded corners when used inside a padded card
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

// Shared pagination controls, shown at the TOP of a list (same look on every page).
export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  pageSize,
  total,
  totalPages,
  loading = false,
  itemLabel = 'items',
  className = '',
  onPageChange,
  onPageSizeChange
}) => (
  <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3 border-b border-slate-200 bg-slate-50 ${className}`}>
    <p className="text-xs font-semibold text-slate-600">
      {total === 0
        ? `No ${itemLabel}`
        : `Showing ${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, total)} of ${total} ${itemLabel}`}
    </p>
    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
      <label className="hidden sm:inline text-xs font-bold text-slate-600 uppercase">Rows</label>
      <select
        value={pageSize}
        onChange={(e) => onPageSizeChange(Number(e.target.value))}
        disabled={loading}
        aria-label="Rows per page"
        className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
      >
        {[25, 50, 100].map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={loading || page <= 1}
        className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
        title="Previous page"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <span className="text-xs font-bold text-slate-700 px-0.5 sm:px-1 whitespace-nowrap">Page {page} of {totalPages}</span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={loading || page >= totalPages}
        className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
        title="Next page"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  </div>
);
