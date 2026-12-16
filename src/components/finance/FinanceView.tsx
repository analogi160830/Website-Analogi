import React, { useState } from 'react';
import {
  CreditCard,
  DollarSign,
  TrendingUp,
  AlertCircle,
  Plus,
  Filter,
  CheckCircle2,
  Clock,
  Send,
  FileText,
  Download
} from 'lucide-react';
import { Transaction, ClientBooking } from '../../types';
import { formatRupiah, formatDateIndo, buildWhatsAppLink } from '../../utils/formatters';
import { findOrphanTransactions } from '../../utils/transactions';
import { CountUp } from '../common/CountUp';

import { BRAND, BANK_LINE } from '../../config/brand';

interface FinanceViewProps {
  transactions: Transaction[];
  clients: ClientBooking[];
  selectedYear: number;
  onOpenNewTransactionModal: () => void;
  onRemoveOrphanTransactions?: () => number;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  transactions,
  clients,
  selectedYear,
  onOpenNewTransactionModal,
  onRemoveOrphanTransactions
}) => {
  const [filterType, setFilterType] = useState<string>('all');
  const [confirmOrphanCleanup, setConfirmOrphanCleanup] = useState(false);
  const orphanTransactions = findOrphanTransactions(transactions, clients);
  const orphanTotal = orphanTransactions.reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const [activeTab, setActiveTab] = useState<'transactions' | 'outstanding'>('transactions');

  // Filter clients by selected year
  const yearClients = clients.filter(c => c.booking_year === selectedYear);

  // Metrics
  const bookingRevenue = yearClients.reduce(
    (sum, c) => sum + (c.total_price || c.package_price),
    0
  );

  // Cash Received: ONLY verified transactions
  const verifiedTransactions = transactions.filter(t => t.status === 'verified');
  const cashReceived = verifiedTransactions.reduce((sum, t) => sum + t.amount, 0);

  // Outstanding
  const outstandingAmount = Math.max(0, bookingRevenue - cashReceived);

  // Filtered transactions
  const filteredTransactions = transactions.filter(t => {
    if (filterType === 'all') return true;
    return t.type === filterType;
  });

  // Outstanding clients list
  const outstandingClients = yearClients.filter(
    c => c.payment_status === 'DP' && c.paid_amount < (c.total_price || c.package_price)
  );

  const handleExportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let csvContent = '';
    let filename = '';

    if (activeTab === 'transactions') {
      const headers = [
        'Date',
        'Order ID',
        'Client Name',
        'Type',
        'Payment Method',
        'Amount (IDR)',
        'Status',
        'Notes'
      ];
      const rows = filteredTransactions.map(tx => [
        tx.date,
        tx.order_id,
        tx.client_name,
        tx.type,
        tx.payment_method,
        tx.amount,
        tx.status,
        tx.admin_notes || ''
      ]);
      csvContent = [headers, ...rows].map(row => row.map(esc).join(',')).join('\n');
      filename = `analogi-transactions-${selectedYear}.csv`;
    } else {
      const headers = [
        'Order ID',
        'Client Name',
        'Campus',
        'Package',
        'Total Price (IDR)',
        'Paid (IDR)',
        'Remaining Balance (IDR)',
        'Payment Status',
        'WhatsApp'
      ];
      const rows = outstandingClients.map(c => {
        const total = c.total_price || c.package_price;
        return [
          c.order_id,
          c.client_name,
          c.campus,
          c.package_name,
          total,
          c.paid_amount,
          Math.max(0, total - c.paid_amount),
          c.payment_status,
          c.phone
        ];
      });
      csvContent = [headers, ...rows].map(row => row.map(esc).join(',')).join('\n');
      filename = `analogi-receivables-${selectedYear}.csv`;
    }

    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Header & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#1458BA]" />
            <h2 className="text-base font-bold text-[#0E2440]">
              Finance &amp; Cash Inflow ({selectedYear})
            </h2>
          </div>
          <p className="text-xs text-[#435E7E]">
            Income records for the Analogi Pict photography business. Only verified payments count as Cash Received.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#1458BA] bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl transition-all shrink-0"
          >
            <Download className="w-4 h-4 text-[#1458BA]" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={onOpenNewTransactionModal}
            className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-[#FFFFFF] bg-gradient-to-r from-[#1C73E8] to-[#4BA3F7] hover:from-[#4BA3F7] hover:to-[#1C73E8] rounded-xl transition-all shadow-md active:scale-95 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Record New Transaction</span>
          </button>
        </div>
      </div>

      {/* 2. Three Primary Financial Metric Cards (Section 15) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Metric 1: Booking Revenue */}
        <div className="p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#435E7E] uppercase font-semibold">
            <span>Booking Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#1458BA]" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-[#0E2440] font-tabular">
            <CountUp value={bookingRevenue} format="rupiah" />
          </div>
          <p className="text-xs text-[#6C86A6]">
            Total package value from {yearClients.length} official bookings
          </p>
        </div>

        {/* Metric 2: Cash Received */}
        <div className="p-5 bg-white/84 backdrop-blur-xl border border-emerald-200 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-emerald-600 uppercase font-semibold">
            <span>Cash Received</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-emerald-600 font-tabular">
            <CountUp value={cashReceived} format="rupiah" />
          </div>
          <p className="text-xs text-[#6C86A6]">
            Verified incoming funds via m-Banking / bank account
          </p>
        </div>

        {/* Metric 3: Outstanding */}
        <div className="p-5 bg-white/84 backdrop-blur-xl border border-amber-200 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-amber-600 uppercase font-semibold">
            <span>Outstanding (Receivables)</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-amber-600 font-tabular">
            <CountUp value={outstandingAmount} format="rupiah" />
          </div>
          <p className="text-xs text-[#6C86A6]">
            {outstandingClients.length} clients in the final payment process
          </p>
        </div>
      </div>

      {orphanTransactions.length > 0 && onRemoveOrphanTransactions && (
        <div className="p-4 rounded-2xl bg-amber-50/92 backdrop-blur-md border border-amber-200 text-xs text-amber-950 space-y-2.5 shadow-sm">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Ada {orphanTransactions.length} transaksi ({formatRupiah(orphanTotal)}) milik klien yang sudah dihapus.
              </p>
              <p className="text-amber-800/90">
                Transaksi ini tidak punya klien lagi tetapi masih ikut terhitung di Cash Received:{" "}
                {orphanTransactions
                  .slice(0, 6)
                  .map(t => `${t.type} ${t.client_name} (${t.order_id}) ${formatRupiah(t.amount)}`)
                  .join("; ")}
                {orphanTransactions.length > 6 ? `; dan ${orphanTransactions.length - 6} lainnya` : ""}.
              </p>
            </div>
          </div>
          {confirmOrphanCleanup ? (
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <span>Hapus permanen transaksi tersebut? Tindakan ini tercatat di log aktivitas.</span>
              <button
                type="button"
                onClick={() => {
                  onRemoveOrphanTransactions();
                  setConfirmOrphanCleanup(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold cursor-pointer"
              >
                Ya, hapus
              </button>
              <button
                type="button"
                onClick={() => setConfirmOrphanCleanup(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-200 text-amber-900 cursor-pointer"
              >
                Batal
              </button>
            </div>
          ) : (
            <div className="pl-6">
              <button
                type="button"
                onClick={() => setConfirmOrphanCleanup(true)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-semibold cursor-pointer"
              >
                Bersihkan transaksi klien terhapus
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. Sub-navigation tabs: Transactions vs Outstanding */}
      <div className="flex items-center gap-2 border-b border-[#CFE3FA] pb-2">
        <button
          onClick={() => setActiveTab('transactions')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'transactions'
              ? 'text-[#FFFFFF] bg-[#1C73E8]'
              : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-white/84 backdrop-blur-xl'
          }`}
        >
          All Transactions ({transactions.length})
        </button>

        <button
          onClick={() => setActiveTab('outstanding')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'outstanding'
              ? 'text-[#FFFFFF] bg-[#1C73E8]'
              : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-white/84 backdrop-blur-xl'
          }`}
        >
          Outstanding Invoices ({outstandingClients.length})
        </button>
      </div>

      {/* Tab 1: Transactions List */}
      {activeTab === 'transactions' && (
        <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl overflow-hidden space-y-4 p-4">
          {/* Filter row */}
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[#435E7E] font-medium">Filter Transaction Type:</span>
            <div className="flex items-center gap-1.5">
              {['all', 'DP', 'Final Payment', 'Add-on'].map(t => (
                <button
                  key={t}
                  onClick={() => setFilterType(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                    filterType === t
                      ? 'bg-[#1C73E8] text-[#FFFFFF] font-bold'
                      : 'bg-[#EAF4FF] text-[#435E7E] hover:text-[#0E2440]'
                  }`}
                >
                  {t === 'all' ? 'All' : t}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F4F9FF] border-b border-[#CFE3FA] text-[#6C86A6] uppercase tracking-wider">
                  <th className="py-3 px-4 font-mono">Date</th>
                  <th className="py-3 px-4">Client &amp; Order ID</th>
                  <th className="py-3 px-4">Transaction Type</th>
                  <th className="py-3 px-4">Payment Method</th>
                  <th className="py-3 px-4 font-tabular text-right">Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CFE3FA]/50">
                {filteredTransactions.map(tx => (
                  <tr key={tx.id} className="hover:bg-[#EAF4FF]/60 transition-colors">
                    <td className="py-3 px-4 font-mono text-[#0E2440]">
                      {formatDateIndo(tx.date)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-[#0E2440] block">{tx.client_name}</span>
                      <span className="text-[10px] font-mono text-[#1458BA]">{tx.order_id}</span>
                    </td>
                    <td className="py-3 px-4 font-medium text-[#0E2440]">{tx.type}</td>
                    <td className="py-3 px-4 text-[#435E7E]">{tx.payment_method}</td>
                    <td className="py-3 px-4 font-tabular font-bold text-emerald-600 text-right">
                      {formatRupiah(tx.amount)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200 rounded">
                        VERIFIED
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#6C86A6] text-[11px] truncate max-w-xs">
                      {tx.admin_notes || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Outstanding Payments */}
      {activeTab === 'outstanding' && (
        <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl p-4 space-y-3">
          <p className="text-xs text-[#435E7E]">
            Operational rule: the main photo results stay locked in the Client Portal until the package is fully paid (unless the Admin grants a special exception).
          </p>

          <div className="space-y-3">
            {outstandingClients.map(c => {
              const targetTotal = c.total_price || c.package_price;
              const remaining = Math.max(0, targetTotal - c.paid_amount);
              const waText = `Hi ${c.client_name}, a reminder about your graduation photo session at ${c.campus} (${c.order_id}). Your remaining package balance is ${formatRupiah(remaining)}. Payment can be transferred to ${BANK_LINE}. Thank you!`;
              const waLink = buildWhatsAppLink(c.phone, waText);

              return (
                <div
                  key={c.id}
                  className="p-4 bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#1458BA]">{c.order_id}</span>
                      <span className="font-bold text-sm text-[#0E2440]">{c.client_name}</span>
                      <span className="text-xs text-[#6C86A6]">· {c.campus}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-4 text-xs text-[#435E7E]">
                      <span>Package: {c.package_name} ({formatRupiah(targetTotal)})</span>
                      <span>Deposit Paid: {formatRupiah(c.paid_amount)}</span>
                      <span className="font-bold text-amber-600">
                        Balance: {formatRupiah(remaining)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-1.5 text-xs font-semibold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Reminder WA</span>
                    </a>

                    <button
                      onClick={onOpenNewTransactionModal}
                      className="px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] rounded-lg transition-colors"
                    >
                      Record Final Payment
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
