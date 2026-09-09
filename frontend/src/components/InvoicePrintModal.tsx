import React, { useState } from 'react';
import { X, Share2, Download, FileText } from 'lucide-react';
import { Bill } from '../types';
import { InvoiceDocument } from './InvoiceDocument';
import { formatBillNo } from '../utils/format';
import { generateInvoicePdf } from '../services/api';

interface InvoicePrintModalProps {
  bill: Bill;
  onClose: () => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({ bill, onClose }) => {
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const getPdfBlob = async (): Promise<Blob | null> => {
    const element = document.getElementById('printable-invoice');
    if (!element) {
      alert('Invoice element not found. Please try again.');
      return null;
    }
    const html = element.outerHTML;
    return await generateInvoicePdf(html);
  };

  const triggerDownload = (blob: Blob, fileName: string) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const handleShare = async () => {
    const fileName = `Bill_${bill.vehicle_number.replace(/\s+/g, '_')}.pdf`;
    let blob: Blob | null = null;
    try {
      setIsSharing(true);
      blob = await getPdfBlob();
      if (!blob) return;

      const file = new File([blob], fileName, { type: 'application/pdf' });

      // Check if navigator.canShare with files is supported
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Bill #${formatBillNo(bill.bill_no)}`
        });
      } else {
        alert('Native file sharing is not supported by your browser/device. The PDF file will be downloaded so you can share it manually.');
        triggerDownload(blob, fileName);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        // User closed or cancelled the share sheet
        return;
      }
      console.error('File share error:', err);
      alert('Failed to share PDF file. Downloading PDF instead.');
      if (blob) {
        triggerDownload(blob, fileName);
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadPDF = async () => {
    try {
      setIsExporting(true);
      const fileName = `Bill_${bill.vehicle_number.replace(/\s+/g, '_')}.pdf`;
      const blob = await getPdfBlob();
      if (!blob) return;

      triggerDownload(blob, fileName);
    } catch (err) {
      console.error('PDF export error:', err);
      alert('Failed to generate PDF. Please try downloading again.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">

        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-800 gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Invoice Preview - Bill #{formatBillNo(bill.bill_no)}</h2>
              <p className="text-xs text-slate-400">Vehicle: {bill.vehicle_number} | Customer: {bill.customer_name}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:space-x-3 w-full sm:w-auto mt-2 sm:mt-0">
            {/* Share Button */}
            <button
              onClick={handleShare}
              disabled={isSharing || isExporting}
              className="flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              <Share2 className="w-4 h-4" />
              <span>{isSharing ? 'Sharing PDF...' : 'Share'}</span>
            </button>

            {/* Download PDF */}
            <button
              onClick={handleDownloadPDF}
              disabled={isExporting || isSharing}
              className="flex items-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Area Scroll View */}
        <div className="flex-1 overflow-auto p-4 bg-slate-100 min-w-0">
          <InvoiceDocument bill={bill} />
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <div>
            <span>PDF invoice document ready for sharing</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-md font-medium transition-colors"
          >
            Close Preview
          </button>
        </div>

      </div>
    </div>
  );
};

