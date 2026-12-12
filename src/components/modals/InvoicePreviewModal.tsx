import React, { useState } from 'react';
import {
  X,
  Download,
  CloudUpload,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
  FileText,
  Loader2,
  Printer
} from 'lucide-react';
import { AddOnItem, ClientBooking, Transaction } from '../../types';
import { formatDateIndoLong, formatRupiah } from '../../utils/formatters';
import {
  buildInvoiceFileName,
  buildInvoiceNumber,
  downloadInvoicePdf
} from '../../utils/invoiceGenerator';
import { GoogleDriveButton } from '../common/GoogleDriveButton';

import { BRAND, BANK_LINE } from '../../config/brand';

interface InvoicePreviewModalProps {
  client: ClientBooking;
  transactions: Transaction[];
  addons: AddOnItem[];
  isDriveConnected: boolean;
  driveUserEmail?: string | null;
  isConnectingDrive?: boolean;
  onDriveSignIn: () => void;
  onDriveSignOut: () => void;
  onSendInvoiceToDrive: (clientId: string) => Promise<void>;
  onClose: () => void;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  client,
  transactions,
  addons,
  isDriveConnected,
  driveUserEmail,
  isConnectingDrive = false,
  onDriveSignIn,
  onDriveSignOut,
  onSendInvoiceToDrive,
  onClose
}) => {
  const [confirmUpload, setConfirmUpload] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const invoiceNo = buildInvoiceNumber(client);
  const fileName = buildInvoiceFileName(client);
  const issuedDate = formatDateIndoLong(
    client.invoice_issued_at || new Date().toISOString().split('T')[0]
  );
  const totalBill = client.total_price || client.package_price || 0;

  const clientTxs = transactions.filter(
    t => (t.client_id === client.id || t.order_id === client.order_id) && t.status === 'verified'
  );

  let addonRecordedTotal = 0;
  const addonRows = (client.selected_addons || []).map(addonName => {
    const matched = addons.find(a => a.name === addonName);
    const price = matched?.price ?? 0;
    addonRecordedTotal += price;
    return {
      name: addonName,
      description: matched?.description || 'Additional graduation session service',
      price
    };
  });
  const remainingDiff = totalBill - (client.package_price || 0) - addonRecordedTotal;

  const handleConfirmSendDrive = async () => {
    setIsUploading(true);
    try {
      await onSendInvoiceToDrive(client.id);
    } finally {
      setIsUploading(false);
      setConfirmUpload(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#3A2631]/42 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-[#FFF7FA] border border-[#F1DDE5] rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-6 animate-in zoom-in-95 duration-150">
        {/* Top Control Bar */}
        <div className="px-5 py-3.5 bg-[#FFF9FB] border-b border-[#F1DDE5] flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#C23F69]" />
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#2B1F27]">
                Final Payment Invoice — {client.client_name}
              </h3>
              <p className="text-[11px] font-mono text-[#6F5A66]">{fileName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <GoogleDriveButton
              isConnected={isDriveConnected}
              userEmail={driveUserEmail}
              isConnecting={isConnectingDrive}
              onSignIn={onDriveSignIn}
              onSignOut={onDriveSignOut}
              compact
            />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[#6F5A66] hover:text-[#2B1F27] bg-[#FFFFFF] border border-[#F1DDE5] rounded-lg"
              aria-label="Close Invoice Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drive Status Banner */}
        <div className="px-5 py-3 bg-[#FCEEF3] border-b border-[#F1DDE5] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs print:hidden">
          {client.invoice_drive_status === 'uploaded' ? (
            <div className="flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>The PDF invoice has been sent &amp; saved in the client's Google Drive folder.</span>
            </div>
          ) : client.invoice_drive_status === 'error' ? (
            <div className="flex items-center gap-2 text-amber-600">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {client.invoice_drive_error ||
                  'Sending to Google Drive failed. Check the Drive connection & client folder link.'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-[#A8335A]">
              <CloudUpload className="w-4 h-4 text-[#C23F69] shrink-0" />
              <span>
                {isDriveConnected
                  ? 'Ready to send directly to the client\'s Google Drive folder.'
                  : 'Connect Google Drive (Sign in with Google) to send automatically to the client folder.'}
              </span>
            </div>
          )}

          {client.invoice_drive_file_url && (
            <a
              href={client.invoice_drive_file_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 font-semibold hover:bg-emerald-50 shrink-0"
            >
              <span>Open File in Drive</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {/* Confirmation Prompt for Drive Upload */}
        {confirmUpload && (
          <div className="mx-5 mt-4 p-4 rounded-xl bg-[#FCEEF3] border border-[#D9577F]/50 space-y-3 text-xs">
            <div className="font-bold text-[#2B1F27] flex items-center gap-2">
              <CloudUpload className="w-4 h-4 text-[#C23F69]" />
              <span>Confirm Sending Invoice to Google Drive</span>
            </div>
            <p className="text-[#6F5A66] leading-relaxed">
              The app will upload the PDF file{' '}
              <strong className="text-[#2B1F27] font-mono">{fileName}</strong> to the client's Google Drive folder{' '}
              <strong className="text-[#C23F69]">{client.client_name}</strong>. Continue?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setConfirmUpload(false)}
                className="px-3 py-1.5 rounded-lg text-[#6F5A66] hover:text-[#2B1F27] bg-[#FFF7FA] border border-[#F1DDE5]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUploading}
                onClick={handleConfirmSendDrive}
                className="px-3.5 py-1.5 rounded-lg font-bold text-[#FFFFFF] bg-[#D9577F] hover:bg-[#EE89A8] flex items-center gap-1.5"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                <span>{isUploading ? 'Uploading...' : 'Yes, Send to Drive'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Invoice Paper Sheet */}
        <div className="p-5 sm:p-6 max-h-[65vh] overflow-y-auto">
          <div className="bg-[#FFFFFF] text-[#FFFFFF] rounded-xl overflow-hidden border border-[#E6E1D5] shadow-lg">
            {/* Editorial Dark Header */}
            <div className="bg-[#FCEEF3] px-6 py-5 border-b-2 border-[#D9577F] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-lg font-extrabold tracking-wide text-[#C23F69]">
                  ANALOGI PICT
                </div>
                <div className="text-[11px] text-[#A8335A]">
                  {BRAND.hashtag} · {BRAND.tagline}
                </div>
                <div className="text-[11px] text-[#6F5A66] mt-0.5">
                  Official Proof of Payment &amp; Final Settlement
                </div>
              </div>
              <div className="sm:text-right space-y-1">
                <div className="text-base font-bold text-[#2B1F27] tracking-wider">INVOICE</div>
                <div className="text-[11px] font-mono text-[#A8335A]">{invoiceNo}</div>
                <span className="inline-block px-2.5 py-0.5 rounded bg-emerald-500 text-[#FFFFFF] text-[10px] font-extrabold tracking-wider">
                  PAID
                </span>
              </div>
            </div>

            <div className="p-6 space-y-5 text-xs">
              {/* Client & Order Block */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-[#FFFFFF] border border-[#2B1F27]">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9C8792]">
                    Billed To
                  </span>
                  <div className="text-sm font-bold text-[#FFFFFF]">{client.client_name}</div>
                  <div className="text-[#9C8792]">{client.campus}</div>
                  <div className="text-[#9C8792] font-mono">WA: {client.phone}</div>
                  <div className="text-[#9C8792]">
                    Region: {client.region_id.toUpperCase()} · ID Portal: {client.client_id_display}
                  </div>
                </div>
                <div className="space-y-1 sm:text-right">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9C8792]">
                    Order &amp; Session Details
                  </span>
                  <div className="font-mono font-semibold text-[#FFFFFF]">
                    Order ID: {client.order_id}
                  </div>
                  <div className="text-[#9C8792]">Issue Date: {issuedDate}</div>
                  <div className="text-[#9C8792]">
                    Photo Session: {formatDateIndoLong(client.photo_date)} ({client.session_time} WIB)
                  </div>
                  <div className="text-[#9C8792]">
                    FG:{' '}
                    {client.photographer && client.photographer !== 'Unassigned'
                      ? client.photographer
                      : 'Analogi Pict Team'}
                  </div>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="border border-[#2B1F27] rounded-lg overflow-hidden">
                <div className="bg-[#FFFFFF] text-[#A8335A] px-4 py-2.5 grid grid-cols-12 text-[10px] font-bold uppercase tracking-wider">
                  <div className="col-span-6">Service Description</div>
                  <div className="col-span-3">Details</div>
                  <div className="col-span-3 text-right">Nominal</div>
                </div>
                <div className="divide-y divide-[#2B1F27]">
                  <div className="px-4 py-3 grid grid-cols-12 items-center">
                    <div className="col-span-6 font-bold text-[#FFFFFF]">
                      Package {client.package_name}
                    </div>
                    <div className="col-span-3 text-[#9C8792]">
                      {client.edit_quota} Edited Photos
                    </div>
                    <div className="col-span-3 text-right font-mono font-bold text-[#FFFFFF]">
                      {formatRupiah(client.package_price || totalBill)}
                    </div>
                  </div>
                  {addonRows.map((addon, idx) => (
                    <div key={idx} className="px-4 py-2.5 grid grid-cols-12 items-center bg-[#FFFFFF]">
                      <div className="col-span-6 font-semibold text-[#FFFFFF]">
                        Add-on: {addon.name}
                      </div>
                      <div className="col-span-3 text-[#9C8792] truncate">{addon.description}</div>
                      <div className="col-span-3 text-right font-mono font-semibold text-[#FFFFFF]">
                        {addon.price > 0 ? formatRupiah(addon.price) : 'Included'}
                      </div>
                    </div>
                  ))}
                  {remainingDiff > 0 && (
                    <div className="px-4 py-2.5 grid grid-cols-12 items-center">
                      <div className="col-span-6 font-semibold text-[#FFFFFF]">
                        Adjustments / Additional Add-ons
                      </div>
                      <div className="col-span-3 text-[#9C8792]">Additional service</div>
                      <div className="col-span-3 text-right font-mono font-semibold text-[#FFFFFF]">
                        {formatRupiah(remainingDiff)}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Payment History + Total Box */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#FFFFFF]">
                    Verified Payment History:
                  </div>
                  {clientTxs.length === 0 ? (
                    <p className="text-[11px] text-[#9C8792]">
                      • Full payment verified by Analogi Admin ({formatRupiah(totalBill)})
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {clientTxs.map(tx => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between text-[11px] text-[#9C8792]"
                        >
                          <span>
                            • {tx.type} ({formatDateIndoLong(tx.date)})
                          </span>
                          <span className="font-mono font-semibold text-[#FFFFFF]">
                            {formatRupiah(tx.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-lg bg-[#FFFFFF] border border-[#D9577F]/60 space-y-1.5">
                  <div className="flex justify-between text-[#9C8792]">
                    <span>Total Bill</span>
                    <span className="font-mono font-semibold">{formatRupiah(totalBill)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Total Paid</span>
                    <span className="font-mono font-bold">{formatRupiah(totalBill)}</span>
                  </div>
                  <div className="pt-1.5 border-t border-[#DED8CA] flex justify-between font-bold text-[#FFFFFF]">
                    <span>Remaining Balance</span>
                    <span className="font-mono text-emerald-700">Rp 0 (PAID)</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#2B1F27] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#6A6E77]">
                <div>
                  Official Account: {BANK_LINE}
                </div>
                <div className="font-semibold text-[#967846]">
                  Electronically Verified · Analogi Admin
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 bg-[#FFF9FB] border-t border-[#F1DDE5] flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadInvoicePdf(client, transactions, addons)}
              className="px-3.5 py-2 text-xs font-semibold text-[#2B1F27] bg-[#FFFFFF] hover:bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#C23F69]" />
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 text-xs font-semibold text-[#6F5A66] hover:text-[#2B1F27] bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!isDriveConnected || isUploading}
            onClick={() => setConfirmUpload(true)}
            className="px-4 py-2 text-xs font-bold text-[#FFFFFF] bg-[#D9577F] hover:bg-[#EE89A8] disabled:opacity-45 rounded-xl flex items-center gap-1.5 transition-colors shadow-md"
            title={
              isDriveConnected
                ? 'Upload the PDF invoice directly to the client\'s Google Drive folder'
                : 'Connect Google Drive first to send to the client folder'
            }
          >
            <CloudUpload className="w-4 h-4" />
            <span>
              {client.invoice_drive_status === 'uploaded'
                ? 'Resend to Client Drive'
                : 'Send Invoice to Client Drive'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
