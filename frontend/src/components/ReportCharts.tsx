import React, { useState } from 'react';
import { DailyTrendItem, ProductReportItem, PaymentBreakdown, ProductMonthlyItem } from '../types';

interface DailyRevenueLineChartProps {
  data: DailyTrendItem[];
}

export const DailyRevenueLineChart: React.FC<DailyRevenueLineChartProps> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-400 text-xs font-medium">
        No daily trend data available for selected period.
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => Math.max(d.totalAmount, d.receivedAmount)), 1000);
  const width = 700;
  const height = 220;
  const padding = 35;

  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  const pointsTotal = data.map((d, idx) => {
    const x = padding + (idx / Math.max(1, data.length - 1)) * chartWidth;
    const y = height - padding - (d.totalAmount / maxVal) * chartHeight;
    return { x, y, date: d.date, total: d.totalAmount, received: d.receivedAmount, count: d.billsCount };
  });

  const pointsReceived = data.map((d, idx) => {
    const x = padding + (idx / Math.max(1, data.length - 1)) * chartWidth;
    const y = height - padding - (d.receivedAmount / maxVal) * chartHeight;
    return { x, y };
  });

  const pathTotalStr = pointsTotal.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const pathReceivedStr = pointsReceived.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  return (
    <div className="w-full relative">
      <div className="flex items-center justify-end space-x-4 mb-2 text-xs font-bold">
        <div className="flex items-center space-x-1.5">
          <span className="w-3 h-3 rounded-full bg-indigo-600 inline-block"></span>
          <span className="text-slate-700">Total Billed</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block"></span>
          <span className="text-slate-700">Amount Received</span>
        </div>
      </div>

      {/* On phones the chart keeps a readable minimum width and scrolls sideways instead of shrinking */}
      <div className="overflow-x-auto">
      <div className="relative min-w-[560px]">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {/* Horizontal Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = height - padding - ratio * chartHeight;
          const val = Math.round(maxVal * ratio);
          return (
            <g key={i}>
              <line x1={padding} y1={y} x2={width - padding} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={padding - 6} y={y + 3} textAnchor="end" className="text-[10px] fill-slate-400 font-semibold">
                ₹{val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
              </text>
            </g>
          );
        })}

        {/* Total Billed Line */}
        <path d={pathTotalStr} fill="none" stroke="#4f46e5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

        {/* Amount Received Line */}
        <path d={pathReceivedStr} fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

        {/* Data points & Interactive Hover */}
        {pointsTotal.map((pt, i) => (
          <g key={i} onMouseEnter={() => setHoveredIdx(i)} onMouseLeave={() => setHoveredIdx(null)} className="cursor-pointer">
            <circle cx={pt.x} cy={pt.y} r={hoveredIdx === i ? 6 : 4} className="fill-indigo-600 stroke-white stroke-2 transition-all" />
            <circle cx={pt.x} cy={pointsReceived[i].y} r={hoveredIdx === i ? 6 : 4} className="fill-emerald-500 stroke-white stroke-2 transition-all" />
          </g>
        ))}
      </svg>

      {/* Hover Tooltip Popup */}
      {hoveredIdx !== null && pointsTotal[hoveredIdx] && (
        <div
          className="absolute z-10 bg-slate-900 text-white text-xs p-2.5 rounded-lg shadow-xl pointer-events-none border border-slate-700 -translate-x-1/2 -translate-y-full mb-2"
          style={{
            left: `${(pointsTotal[hoveredIdx].x / width) * 100}%`,
            top: `${(pointsTotal[hoveredIdx].y / height) * 100}%`
          }}
        >
          <div className="font-bold text-indigo-300 border-b border-slate-700 pb-1 mb-1">{pointsTotal[hoveredIdx].date}</div>
          <div>Bills: <span className="font-bold text-white">{pointsTotal[hoveredIdx].count}</span></div>
          <div>Billed: <span className="font-bold text-indigo-400">₹{pointsTotal[hoveredIdx].total.toLocaleString('en-IN')}</span></div>
          <div>Received: <span className="font-bold text-emerald-400">₹{pointsTotal[hoveredIdx].received.toLocaleString('en-IN')}</span></div>
        </div>
      )}
      </div>
      </div>
    </div>
  );
};

interface ProductRevenueBarChartProps {
  data: ProductReportItem[];
}

export const ProductRevenueBarChart: React.FC<ProductRevenueBarChartProps> = ({ data }) => {
  const topProducts = data.slice(0, 6);

  if (topProducts.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-400 text-xs font-medium">
        No product data available for selected period.
      </div>
    );
  }

  const maxAmt = Math.max(...topProducts.map((p) => p.billedAmount), 100);

  return (
    <div className="space-y-3">
      {topProducts.map((prod, idx) => {
        const billedWidth = Math.min(100, Math.max(5, (prod.billedAmount / maxAmt) * 100));
        const receivedWidth = Math.min(100, Math.max(5, (prod.receivedAmount / maxAmt) * 100));

        return (
          <div key={idx} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 uppercase truncate max-w-[200px]" title={prod.productName}>
                {prod.productName}
              </span>
              <span className="text-slate-500 font-semibold">
                Qty: {prod.qtySold} | Rec: ₹{prod.receivedAmount.toLocaleString('en-IN')}
              </span>
            </div>

            <div className="w-full bg-slate-100 rounded-full h-3.5 relative overflow-hidden flex">
              <div
                className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                style={{ width: `${billedWidth}%` }}
                title={`Billed: ₹${prod.billedAmount.toLocaleString('en-IN')}`}
              />
              <div
                className="bg-emerald-500 h-full rounded-full absolute top-0 left-0 transition-all duration-500 opacity-90"
                style={{ width: `${receivedWidth}%` }}
                title={`Received: ₹${prod.receivedAmount.toLocaleString('en-IN')}`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface PaymentStatusDonutChartProps {
  breakdown: PaymentBreakdown;
}

export const PaymentStatusDonutChart: React.FC<PaymentStatusDonutChartProps> = ({ breakdown }) => {
  const { fullyPaidCount, partiallyPaidCount, unpaidCount, fullyPaidAmount, partiallyPaidAmount, unpaidAmount } = breakdown;
  const totalBills = fullyPaidCount + partiallyPaidCount + unpaidCount;

  if (totalBills === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-400 text-xs font-medium">
        No payment breakdown available.
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row items-center justify-around gap-6 py-2">
      {/* SVG Donut Visual */}
      <div className="relative w-40 h-40 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 36 36" className="w-full h-full transform -rotate-90">
          {/* Background circle */}
          <path
            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            fill="none"
            stroke="#f1f5f9"
            strokeWidth="3.8"
          />

          {/* Fully Paid Segment (Emerald) */}
          {fullyPaidCount > 0 && (
            <path
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              fill="none"
              stroke="#10b981"
              strokeWidth="3.8"
              strokeDasharray={`${(fullyPaidCount / totalBills) * 100}, 100`}
            />
          )}

          {/* Partially Paid Segment (Amber) */}
          {partiallyPaidCount > 0 && (
            <path
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="3.8"
              strokeDasharray={`${(partiallyPaidCount / totalBills) * 100}, 100`}
              strokeDashoffset={`-${(fullyPaidCount / totalBills) * 100}`}
            />
          )}

          {/* Unpaid Segment (Rose) */}
          {unpaidCount > 0 && (
            <path
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              fill="none"
              stroke="#f43f5e"
              strokeWidth="3.8"
              strokeDasharray={`${(unpaidCount / totalBills) * 100}, 100`}
              strokeDashoffset={`-${((fullyPaidCount + partiallyPaidCount) / totalBills) * 100}`}
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-black text-slate-900">{totalBills}</span>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Bills</span>
        </div>
      </div>

      {/* Legend & Breakdown Details */}
      <div className="space-y-3 w-full max-w-xs text-xs">
        <div className="flex items-center justify-between p-2 rounded-lg bg-emerald-50 border border-emerald-100">
          <div className="flex items-center space-x-2">
            <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
            <span className="font-bold text-emerald-950">Fully Paid</span>
          </div>
          <div className="text-right">
            <div className="font-extrabold text-emerald-700">{fullyPaidCount} bills</div>
            <div className="text-[10px] text-emerald-800 font-semibold">₹{fullyPaidAmount.toLocaleString('en-IN')}</div>
          </div>
        </div>

        <div className="flex items-center justify-between p-2 rounded-lg bg-amber-50 border border-amber-100">
          <div className="flex items-center space-x-2">
            <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
            <span className="font-bold text-amber-950">Partially Paid</span>
          </div>
          <div className="text-right">
            <div className="font-extrabold text-amber-700">{partiallyPaidCount} bills</div>
            <div className="text-[10px] text-amber-800 font-semibold">₹{partiallyPaidAmount.toLocaleString('en-IN')}</div>
          </div>
        </div>

        <div className="flex items-center justify-between p-2 rounded-lg bg-rose-50 border border-rose-100">
          <div className="flex items-center space-x-2">
            <span className="w-3 h-3 rounded-full bg-rose-500 shrink-0" />
            <span className="font-bold text-rose-950">Unpaid / Pending</span>
          </div>
          <div className="text-right">
            <div className="font-extrabold text-rose-700">{unpaidCount} bills</div>
            <div className="text-[10px] text-rose-800 font-semibold">₹{unpaidAmount.toLocaleString('en-IN')}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MonthlyTrendLineChartProps {
  data: ProductMonthlyItem[];
}

export const MonthlyTrendLineChart: React.FC<MonthlyTrendLineChartProps> = ({ data }) => {
  if (!data || data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-slate-400 text-xs font-medium">
        No monthly performance data.
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => Math.max(d.billedAmount, d.receivedAmount)), 500);
  const width = 750;
  const height = 200;
  const padding = 30;

  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  const pointsBilled = data.map((d, idx) => {
    const x = padding + (idx / Math.max(1, data.length - 1)) * chartWidth;
    const y = height - padding - (d.billedAmount / maxVal) * chartHeight;
    return { x, y, day: d.dayNumber, date: d.date, amt: d.billedAmount, rec: d.receivedAmount, qty: d.qtySold };
  });

  const pathStr = pointsBilled.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible min-w-[500px]">
        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((ratio, i) => {
          const y = height - padding - ratio * chartHeight;
          const val = Math.round(maxVal * ratio);
          return (
            <g key={i}>
              <line x1={padding} y1={y} x2={width - padding} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={padding - 5} y={y + 3} textAnchor="end" className="text-[9px] fill-slate-400 font-semibold">
                ₹{val}
              </text>
            </g>
          );
        })}

        {/* Path Line */}
        <path d={pathStr} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Point circles */}
        {pointsBilled.map((pt, i) => (
          <circle
            key={i}
            cx={pt.x}
            cy={pt.y}
            r={pt.amt > 0 ? 3.5 : 2}
            className={pt.amt > 0 ? 'fill-indigo-600 stroke-white stroke-2' : 'fill-slate-300'}
          >
            <title>{`Day ${pt.day} (${pt.date}): Billed ₹${pt.amt.toLocaleString('en-IN')} | Qty ${pt.qty}`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
};
