import React, { useState, useRef, useEffect } from 'react';
import { X, Share2, Download, FileText, AlertTriangle, CheckCircle } from 'lucide-react';
import { Bill } from '../types';
import { InvoiceDocument } from './InvoiceDocument';
import { formatBillNo } from '../utils/format';
import { generateInvoicePdf } from '../services/api';

interface InvoicePrintModalProps {
  bill: Bill;
  onClose: () => void;
}

type ShareStatus =
  | 'idle'
  | 'generating'    // fetching PDF from backend
  | 'sharing'       // navigator.share() open
  | 'success'
  | 'cancelled'     // user dismissed share sheet
  | 'unsupported'   // device does not support file sharing
  | 'error';        // genuine technical failure

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({ bill, onClose }) => {
  const [isExporting, setIsExporting] = useState(false);

  // The invoice is a fixed A4-width sheet (190mm ~ 718px). On narrow screens, shrink the PREVIEW to fit.
  // The zoom is applied on a wrapper outside #printable-invoice, so the generated PDF is unaffected.
  const previewRef = useRef<HTMLDivElement>(null);
  const [previewZoom, setPreviewZoom] = useState(1);
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const INVOICE_WIDTH_PX = 718;
    const update = () => setPreviewZoom(Math.min(1, Math.max(0.3, (el.clientWidth - 24) / INVOICE_WIDTH_PX)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [shareStatus, setShareStatus] = useState<ShareStatus>('idle');
  const [shareError, setShareError] = useState<string>('');

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const getFileName = () =>
    `Vicky_Garage_Bill_${formatBillNo(bill.bill_no)}_${bill.vehicle_number.replace(/\s+/g, '_')}.pdf`;

  const getInvoiceHtml = (): string | null => {
    const element = document.getElementById('printable-invoice');
    if (!element) return null;
    return element.outerHTML;
  };

  const triggerDownload = (blob: Blob, fileName: string) => {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Delay revoke so browser has time to start the download
    setTimeout(() => window.URL.revokeObjectURL(url), 1500);
  };

  // ── Share Handler (PWA / Android Chrome compatible) ──────────────────────────
  //
  // KEY FIX: On Android Chrome PWA, navigator.share({ files }) requires the call
  // to happen inside an unbroken async chain originating from a user gesture
  // (click event). The user-activation token survives await microtasks on
  // Chrome 89+, so calling share() immediately after the blob is ready is safe.
  //
  // Root cause of the old bug:
  //  1. The PDF blob came back, navigator.share() was called → share sheet opened
  //  2. Some error (often DataError / InvalidStateError) fired because the blob
  //     or File object was constructed incorrectly, or because a timer / alert()
  //     invalidated the activation window before share() resolved.
  //  3. The catch block auto-downloaded the file — giving the appearance of failure.
  //
  const handleShare = async () => {
    const fileName = getFileName();

    setShareStatus('generating');
    setShareError('');

    const html = getInvoiceHtml();
    if (!html) {
      setShareStatus('error');
      setShareError('Invoice preview element not found. Please close and reopen the bill.');
      return;
    }

    let blob: Blob;
    try {
      blob = await generateInvoicePdf(html);
    } catch (err: any) {
      console.error('[SharePDF] PDF generation failed:', err);
      setShareStatus('error');
      setShareError('PDF generation failed. Please try downloading instead.');
      return;
    }

    if (!blob || blob.size === 0) {
      setShareStatus('error');
      setShareError('Received an empty PDF. Please try again.');
      return;
    }

    // Ensure correct MIME type — some Axios response interceptors can strip it
    const pdfBlob = blob.type === 'application/pdf'
      ? blob
      : new Blob([blob], { type: 'application/pdf' });

    const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

    // ── Path 1: Full Web Share API with file support ──────────────────────────
    if (
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [pdfFile] })
    ) {
      setShareStatus('sharing');
      try {
        await navigator.share({
          files: [pdfFile],
          title: `Bill #${formatBillNo(bill.bill_no)} - Vicky's Garage`,
          text: `Vehicle: ${bill.vehicle_number} | Customer: ${bill.customer_name || '-'} | Total: Rs.${bill.total_amount}`,
        });

        // navigator.share() resolved = user completed or started a share.
        // Do NOT download. Show success state briefly.
        setShareStatus('success');
        setTimeout(() => setShareStatus('idle'), 3500);
        return;

      } catch (err: any) {
        if (err.name === 'AbortError') {
          // User tapped outside / pressed Back — this is normal dismissal.
          // Do NOT download, do NOT show error.
          console.log('[SharePDF] Share sheet dismissed by user (AbortError).');
          setShareStatus('cancelled');
          setTimeout(() => setShareStatus('idle'), 2500);
          return;
        }

        // Genuine errors: NotAllowedError, DataError, etc.
        console.error('[SharePDF] navigator.share() failed:', err.name, err.message);
        setShareStatus('error');
        setShareError(
          `Sharing failed (${err.name || 'Error'}): ${err.message || 'Unknown error'}. ` +
          `You can download the PDF to share manually.`
        );
        return;
      }
    }

    // ── Path 2: navigator.share exists but does not support files ─────────────
    if (typeof navigator.share === 'function') {
      console.log('[SharePDF] navigator.share() available but canShare({ files }) is false.');
      setShareStatus('unsupported');
      triggerDownload(pdfBlob, fileName);
      return;
    }

    // ── Path 3: Web Share API not available at all (desktop / old browser) ────
    console.log('[SharePDF] Web Share API not available — downloading as fallback.');
    setShareStatus('unsupported');
    triggerDownload(pdfBlob, fileName);
  };

  // ── Download Handler ─────────────────────────────────────────────────────────

  const handleDownloadPDF = async () => {
    try {
      setIsExporting(true);
      const html = getInvoiceHtml();
      if (!html) {
        alert('Invoice preview not found. Please try again.');
        return;
      }
      const blob = await generateInvoicePdf(html);
      if (!blob || blob.size === 0) {
        alert('Received an empty PDF. Please try again.');
        return;
      }
      const pdfBlob = blob.type === 'application/pdf'
        ? blob
        : new Blob([blob], { type: 'application/pdf' });
      triggerDownload(pdfBlob, getFileName());
    } catch (err) {
      console.error('[DownloadPDF] Error:', err);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  // ── Derived UI state ─────────────────────────────────────────────────────────

  const isShareBusy = shareStatus === 'generating' || shareStatus === 'sharing';

  const shareButtonLabel =
    shareStatus === 'generating' ? 'Generating PDF...' :
    shareStatus === 'sharing'   ? 'Opening Share...' :
    shareStatus === 'success'   ? 'Shared!' :
    'Share';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">

        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 bg-slate-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-slate-800 gap-4">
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
              disabled={isShareBusy || isExporting}
              className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all shadow-sm disabled:opacity-60 ${
                shareStatus === 'success'
                  ? 'bg-green-600 hover:bg-green-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {shareStatus === 'success' ? (
                <CheckCircle className="w-4 h-4" />
              ) : (
                <Share2 className={`w-4 h-4 ${isShareBusy ? 'animate-pulse' : ''}`} />
              )}
              <span>{shareButtonLabel}</span>
            </button>

            {/* Download PDF */}
            <button
              onClick={handleDownloadPDF}
              disabled={isExporting || isShareBusy}
              className="flex items-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              <Download className={`w-4 h-4 ${isExporting ? 'animate-bounce' : ''}`} />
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

        {/* Generating Progress Banner */}
        {shareStatus === 'generating' && (
          <div className="mx-4 mt-3 flex items-center gap-3 bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded-xl text-sm">
            <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin flex-shrink-0" />
            <p className="font-medium">Generating PDF — share sheet will open automatically when ready...</p>
          </div>
        )}

        {/* Error Banner */}
        {shareStatus === 'error' && shareError && (
          <div className="mx-4 mt-3 flex items-start gap-3 bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-sm">
            <AlertTriangle className="w-5 h-5 text-rose-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold">{shareError}</p>
              <button
                onClick={handleDownloadPDF}
                disabled={isExporting}
                className="mt-2 text-xs font-bold text-rose-700 underline hover:text-rose-900"
              >
                {isExporting ? 'Generating...' : '→ Download PDF Instead'}
              </button>
            </div>
            <button onClick={() => setShareStatus('idle')} className="text-rose-400 hover:text-rose-700 flex-shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Unsupported Banner */}
        {shareStatus === 'unsupported' && (
          <div className="mx-4 mt-3 flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-xl text-sm">
            <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
            <p className="font-semibold flex-1">
              File sharing is not supported on this browser. The PDF has been downloaded — find it in your Downloads folder to share manually.
            </p>
            <button onClick={() => setShareStatus('idle')} className="text-amber-400 hover:text-amber-700 flex-shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Cancelled Banner (subtle) */}
        {shareStatus === 'cancelled' && (
          <div className="mx-4 mt-3 flex items-center gap-3 bg-slate-100 border border-slate-200 text-slate-600 px-4 py-3 rounded-xl text-sm">
            <p className="flex-1 font-medium">Share cancelled. Tap Share again or Download to save the PDF.</p>
            <button onClick={() => setShareStatus('idle')} className="text-slate-400 hover:text-slate-600 flex-shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Printable Invoice Preview */}
        <div ref={previewRef} className="flex-1 overflow-auto p-2 sm:p-4 bg-slate-100 min-w-0">
          <div className="invoice-zoom" style={{ zoom: previewZoom }}>
            <InvoiceDocument bill={bill} />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-4 sm:px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3 text-xs text-slate-500">
          <div className="hidden sm:block">
            <span>Share sends the actual PDF file to WhatsApp, Gmail, and other apps.</span>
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
