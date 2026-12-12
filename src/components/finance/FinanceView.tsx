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
import { CountUp } from '../common/CountUp';

import { BRAND, BANK_LINE } from '../../config/brand';

interface FinanceViewProps {
  transactions: Transaction[];
  clients: ClientBooking[];
  selectedYear: number;
  onOpenNewTransactionModal: () => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  transactions,
  clients,
  selectedYear,
  onOpenNewTransactionModal
}) => {
  const [filterType, setFilterType] = useState<string>('all');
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#C23F69]" />
            <h2 className="text-base font-bold text-[#2B1F27]">
              Finance &amp; Cash Inflow ({selectedYear})
            </h2>
          </div>
          <p className="text-xs text-[#6F5A66]">
            Income records for the Analogi Pict photography business. Only verified payments count as Cash Received.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#A8335A] bg-[#FFF7FA] hover:bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl transition-all shrink-0"
          >
            <Download className="w-4 h-4 text-[#C23F69]" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={onOpenNewTransactionModal}
            className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-[#FFFFFF] bg-gradient-to-r from-[#D9577F] to-[#EE89A8] hover:from-[#EE89A8] hover:to-[#D9577F] rounded-xl transition-all shadow-md active:scale-95 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Record New Transaction</span>
          </button>
        </div>
      </div>

      {/* 2. Three Primary Financial Metric Cards (Section 15) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Metric 1: Booking Revenue */}
        <div className="p-5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#6F5A66] uppercase font-semibold">
            <span>Booking Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#C23F69]" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-[#2B1F27] font-tabular">
            <CountUp value={bookingRevenue} format="rupiah" />
          </div>
          <p className="text-xs text-[#9C8792]">
            Total package value from {yearClients.length} official bookings
          </p>
        </div>

        {/* Metric 2: Cash Received */}
        <div className="p-5 bg-[#FFFFFF] border border-emerald-200 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-emerald-600 uppercase font-semibold">
            <span>Cash Received</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-emerald-600 font-tabular">
            <CountUp value={cashReceived} format="rupiah" />
          </div>
          <p className="text-xs text-[#9C8792]">
            Verified incoming funds via m-Banking / bank account
          </p>
        </div>

        {/* Metric 3: Outstanding */}
        <div className="p-5 bg-[#FFFFFF] border border-amber-200 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-amber-600 uppercase font-semibold">
            <span>Outstanding (Receivables)</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-amber-600 font-tabular">
            <CountUp value={outstandingAmount} format="rupiah" />
          </div>
          <p className="text-xs text-[#9C8792]">
            {outstandingClients.length} clients in the final payment process
          </p>
        </div>
      </div>

      {/* 3. Sub-navigation tabs: Transactions vs Outstanding */}
      <div className="flex items-center gap-2 border-b border-[#F1DDE5] pb-2">
        <button
          onClick={() => setActiveTab('transactions')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'transactions'
              ? 'text-[#FFFFFF] bg-[#D9577F]'
              : 'text-[#6F5A66] hover:text-[#2B1F27] hover:bg-[#FFFFFF]'
          }`}
        >
          All Transactions ({transactions.length})
        </button>

        <button
          onClick={() => setActiveTab('outstanding')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'outstanding'
              ? 'text-[#FFFFFF] bg-[#D9577F]'
              : 'text-[#6F5A66] hover:text-[#2B1F27] hover:bg-[#FFFFFF]'
          }`}
        >
          Outstanding Invoices ({outstandingClients.length})
        </button>
      </div>

      {/* Tab 1: Transactions List */}
      {activeTab === 'transactions' && (
        <div className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl overflow-hidden space-y-4 p-4">
          {/* Filter row */}
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[#6F5A66] font-medium">Filter Transaction Type:</span>
            <div className="flex items-center gap-1.5">
              {['all', 'DP', 'Final Payment', 'Add-on'].map(t => (
                <button
                  key={t}
                  onClick={() => setFilterType(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                    filterType === t
                      ? 'bg-[#D9577F] text-[#FFFFFF] font-bold'
                      : 'bg-[#FCEEF3] text-[#6F5A66] hover:text-[#2B1F27]'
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
                <tr className="bg-[#FFF7FA] border-b border-[#F1DDE5] text-[#9C8792] uppercase tracking-wider">
                  <th className="py-3 px-4 font-mono">Date</th>
                  <th className="py-3 px-4">Client &amp; Order ID</th>
                  <th className="py-3 px-4">Transaction Type</th>
                  <th className="py-3 px-4">Payment Method</th>
                  <th className="py-3 px-4 font-tabular text-right">Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1DDE5]/50">
                {filteredTransactions.map(tx => (
                  <tr key={tx.id} className="hover:bg-[#FCEEF3]/60 transition-colors">
                    <td className="py-3 px-4 font-mono text-[#2B1F27]">
                      {formatDateIndo(tx.date)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-[#2B1F27] block">{tx.client_name}</span>
                      <span className="text-[10px] font-mono text-[#C23F69]">{tx.order_id}</span>
                    </td>
                    <td className="py-3 px-4 font-medium text-[#2B1F27]">{tx.type}</td>
                    <td className="py-3 px-4 text-[#6F5A66]">{tx.payment_method}</td>
                    <td className="py-3 px-4 font-tabular font-bold text-emerald-600 text-right">
                      {formatRupiah(tx.amount)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200 rounded">
                        VERIFIED
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#9C8792] text-[11px] truncate max-w-xs">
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
        <div className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl p-4 space-y-3">
          <p className="text-xs text-[#6F5A66]">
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
                  className="p-4 bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#C23F69]">{c.order_id}</span>
                      <span className="font-bold text-sm text-[#2B1F27]">{c.client_name}</span>
                      <span className="text-xs text-[#9C8792]">· {c.campus}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-4 text-xs text-[#6F5A66]">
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
                      className="px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-[#D9577F] hover:bg-[#EE89A8] rounded-lg transition-colors"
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
