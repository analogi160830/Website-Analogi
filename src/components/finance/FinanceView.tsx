import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  TrendingUp,
  AlertCircle,
  Plus,
  CheckCircle2,
  Send,
  Download,
  Users,
  Wallet,
  ChevronDown,
  ChevronUp,
  Trash2,
  X,
  Clock
} from 'lucide-react';
import {
  Transaction,
  ClientBooking,
  PhotographerProfiles,
  FreelancePayoutItem,
  BookingStatus
} from '../../types';
import { formatRupiah, formatDateIndo, buildWhatsAppLink } from '../../utils/formatters';
import { downloadBestariExcelReport } from '../../utils/excelExport';
import { CountUp } from '../common/CountUp';
import { findOrphanTransactions } from '../../utils/transactions';
import {
  buildFreelanceFinanceSummary,
  formatDurationIndo,
  type FreelanceFgLedger
} from '../../utils/freelanceFinance';

import { BRAND, BANK_LINE } from '../../config/brand';

interface FinanceViewProps {
  transactions: Transaction[];
  clients: ClientBooking[];
  photographers?: string[];
  photographerProfiles?: PhotographerProfiles;
  selectedYear: number;
  onOpenNewTransactionModal: () => void;
  onRemoveOrphanTransactions?: () => number;
  onAddFreelancePayout?: (
    fgName: string,
    payout: Omit<FreelancePayoutItem, 'id' | 'created_at'>
  ) => void;
  onDeleteFreelancePayout?: (fgName: string, payoutId: string) => void;
}

const STATUS_SHORT_LABEL: Record<BookingStatus, string> = {
  confirmed: '01 Confirmed',
  photo_session: '02 Photo Session',
  file_uploaded: '03 Photo Gallery',
  selection_pending: '03 Photo Gallery',
  selection_submitted: '04 Selection',
  editing: '05 Editing',
  final_access: '06 Final Access',
  completed: '07 Completed',
  cancelled: 'Cancelled'
};

const PAYOUT_METHODS = [
  `Transfer ${BRAND.bank.name}`,
  'Bank Transfer',
  'Transfer Mandiri',
  'Transfer BRI',
  'Transfer BNI',
  'QRIS / E-Wallet',
  'Cash'
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  transactions,
  clients,
  photographers = [],
  photographerProfiles = {},
  selectedYear,
  onOpenNewTransactionModal,
  onRemoveOrphanTransactions,
  onAddFreelancePayout,
  onDeleteFreelancePayout
}) => {
  const [filterType, setFilterType] = useState<string>('all');
  const [confirmOrphanCleanup, setConfirmOrphanCleanup] = useState(false);
  const orphanTransactions = findOrphanTransactions(transactions, clients);
  const orphanTotal = orphanTransactions.reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const [activeTab, setActiveTab] = useState<'transactions' | 'outstanding' | 'freelance'>(
    'transactions'
  );
  const [expandedFgKey, setExpandedFgKey] = useState<string | null>(null);
  const [payoutTarget, setPayoutTarget] = useState<FreelanceFgLedger | null>(null);
  const [payoutAmount, setPayoutAmount] = useState<string>('');
  const [payoutDate, setPayoutDate] = useState<string>(getTodayIso());
  const [payoutMethod, setPayoutMethod] = useState<string>(PAYOUT_METHODS[0]);
  const [payoutNotes, setPayoutNotes] = useState<string>('');
  const [payoutError, setPayoutError] = useState<string | null>(null);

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

  // Freelance Finance Summary (sesi mulai status 03 Photo Gallery ke atas)
  const freelanceSummary = useMemo(
    () => buildFreelanceFinanceSummary(clients, photographers, photographerProfiles, selectedYear),
    [clients, photographers, photographerProfiles, selectedYear]
  );

  // Profit Vendor (Uang Bersih setelah seluruh hak fee freelance)
  const vendorNetProfit = cashReceived - freelanceSummary.totalFreelanceFee;
  // Kas riil di rekening setelah nominal freelance yang sudah dibayarkan
  const cashAfterPaidFreelance = cashReceived - freelanceSummary.totalFreelancePaid;

  // Filtered transactions
  const filteredTransactions = transactions.filter(t => {
    if (filterType === 'all') return true;
    return t.type === filterType;
  });

  // Outstanding clients list
  const outstandingClients = yearClients.filter(
    c => c.payment_status === 'DP' && c.paid_amount < (c.total_price || c.package_price)
  );

  const openPayoutModal = (ledger: FreelanceFgLedger) => {
    setPayoutTarget(ledger);
    setPayoutAmount(ledger.remainingDue > 0 ? String(ledger.remainingDue) : '');
    setPayoutDate(getTodayIso());
    setPayoutMethod(PAYOUT_METHODS[0]);
    setPayoutNotes('');
    setPayoutError(null);
  };

  const handleSubmitPayout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutTarget || !onAddFreelancePayout) return;
    const numericAmount = Number(String(payoutAmount).replace(/[^0-9]/g, ''));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setPayoutError('The payment amount must be more than Rp 0.');
      return;
    }
    onAddFreelancePayout(payoutTarget.profileKey, {
      year: selectedYear,
      date: payoutDate || getTodayIso(),
      amount: numericAmount,
      payment_method: payoutMethod,
      notes: payoutNotes.trim() || undefined
    });
    setPayoutTarget(null);
    setPayoutError(null);
  };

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
    } else if (activeTab === 'outstanding') {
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
    } else {
      const headers = [
        'Photographer',
        'Fee / Hour (IDR)',
        '30-Minute Rule',
        'Sessions (stage 03+)',
        'Total Duration',
        'Total Fee (IDR)',
        'Paid (IDR)',
        'Remaining Owed (IDR)'
      ];
      const rows = freelanceSummary.ledgers.map(l => [
        l.fgName,
        l.feePerHour,
        l.halfHourMode === 'fixed' && l.feeHalfHourFixed > 0
          ? `Fixed amount (${formatRupiah(l.feeHalfHourFixed)})`
          : '50% of the 1-hour rate',
        l.sessions.length,
        formatDurationIndo(l.totalMinutes),
        l.totalFee,
        l.totalPaid,
        l.remainingDue
      ]);
      csvContent = [headers, ...rows].map(row => row.map(esc).join(',')).join('\n');
      filename = `analogi-freelance-${selectedYear}.csv`;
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
              Finance &amp; Cash Flow ({selectedYear})
            </h2>
          </div>
          <p className="text-xs text-[#435E7E]">
            Client income, freelance photographer fees owed, and the studio's net profit.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => downloadBestariExcelReport(clients, selectedYear, transactions)}
            className="min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-500/40 rounded-xl transition-all shrink-0 cursor-pointer"
            title="Download a colour Excel report (.xlsx) with SUMMARY, DATA_ORDER, and DASHBOARD tabs"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Export Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#1458BA] bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl transition-all shrink-0"
          >
            <Download className="w-4 h-4 text-[#1458BA]" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewTransactionModal}
            className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-[#FFFFFF] bg-gradient-to-r from-[#1C73E8] to-[#435E7E] hover:from-[#435E7E] hover:to-[#1C73E8] rounded-xl transition-all shadow-md active:scale-95 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Record Transaction</span>
          </button>
        </div>
      </div>

      {/* 2A. Row 1: Primary Revenue & Cash Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {/* Metric 1: Booking Revenue */}
        <div className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#435E7E] uppercase font-semibold">
            <span>Booking Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#1458BA]" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-[#0E2440] font-tabular">
            <CountUp value={bookingRevenue} format="rupiah" />
          </div>
          <p className="text-xs text-[#435E7E]">
            Total package value from {yearClients.length} official bookings
          </p>
        </div>

        {/* Metric 2: Cash Received */}
        <div className="p-4 sm:p-5 bg-white border border-emerald-200 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-emerald-600 uppercase font-semibold">
            <span>Cash Received</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-emerald-600 font-tabular">
            <CountUp value={cashReceived} format="rupiah" />
          </div>
          <p className="text-xs text-[#435E7E]">
            Verified incoming funds via m-Banking / bank account
          </p>
        </div>

        {/* Metric 3: Outstanding */}
        <div className="p-4 sm:p-5 bg-white border border-amber-200 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-amber-600 uppercase font-semibold">
            <span>Outstanding (Receivables)</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl lg:text-3xl font-extrabold text-amber-600 font-tabular">
            <CountUp value={outstandingAmount} format="rupiah" />
          </div>
          <p className="text-xs text-[#435E7E]">
            {outstandingClients.length} clients in the final payment process
          </p>
        </div>
      </div>

      {/* 2B. Row 2: Freelance Payable & Net Vendor Profit */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {/* Metric 4: Tanggungan Freelance */}
        <div
          className={`p-4 sm:p-5 bg-white rounded-2xl space-y-2 border ${
            freelanceSummary.totalFreelanceDue > 0
              ? 'border-rose-200'
              : 'border-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between text-xs uppercase font-semibold">
            <span
              className={
                freelanceSummary.totalFreelanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'
              }
            >
              Freelance Fees Owed
            </span>
            <Users
              className={`w-4 h-4 ${
                freelanceSummary.totalFreelanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            />
          </div>
          <div
            className={`text-2xl lg:text-3xl font-extrabold font-tabular ${
              freelanceSummary.totalFreelanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'
            }`}
          >
            <CountUp value={freelanceSummary.totalFreelanceDue} format="rupiah" />
          </div>
          <div className="text-xs text-[#435E7E] space-y-0.5">
            <p>
              Paid{' '}
              <span className="text-[#0E2440] font-semibold">
                {formatRupiah(freelanceSummary.totalFreelancePaid)}
              </span>{' '}
              · {freelanceSummary.unpaidFgCount} Photographers not fully paid
            </p>
            <p className="text-[11px] text-[#435E7E]">
              Total fees earned {formatRupiah(freelanceSummary.totalFreelanceFee)} from sessions at stage 03 Photo Gallery and later
            </p>
          </div>
        </div>

        {/* Metric 5: Profit Vendor (Uang Bersih) */}
        <div className="p-4 sm:p-5 bg-white border border-[#1C73E8]/40 rounded-2xl space-y-2">
          <div className="flex items-center justify-between text-xs text-[#1458BA] uppercase font-semibold">
            <span>Studio Net Profit</span>
            <Wallet className="w-4 h-4 text-[#1458BA]" />
          </div>
          <div
            className={`text-2xl lg:text-3xl font-extrabold font-tabular ${
              vendorNetProfit < 0 ? 'text-rose-600' : 'text-[#1458BA]'
            }`}
          >
            {vendorNetProfit < 0 ? (
              <span>-{formatRupiah(Math.abs(vendorNetProfit))}</span>
            ) : (
              <CountUp value={vendorNetProfit} format="rupiah" />
            )}
          </div>
          <div className="text-xs text-[#435E7E] space-y-0.5">
            <p>
              Cash Received minus total freelance fees (
              <span className="text-[#0E2440] font-semibold">
                {formatRupiah(freelanceSummary.totalFreelanceFee)}
              </span>
              )
            </p>
            <p className="text-[11px] text-[#435E7E]">
              Actual cash now (after freelancers are paid):{' '}
              <span className="text-emerald-600 font-semibold">
                {cashAfterPaidFreelance < 0
                  ? `-${formatRupiah(Math.abs(cashAfterPaidFreelance))}`
                  : formatRupiah(cashAfterPaidFreelance)}
              </span>
            </p>
          </div>
        </div>
      </div>

      {orphanTransactions.length > 0 && onRemoveOrphanTransactions && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-700 space-y-2.5">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                There are {orphanTransactions.length} transactions ({formatRupiah(orphanTotal)}) belong to deleted clients.
              </p>
              <p className="text-amber-700/80">
                These transactions no longer have a client but still count toward Cash Received:{' '}
                {orphanTransactions
                  .slice(0, 6)
                  .map(t => `${t.type} ${t.client_name} (${t.order_id}) ${formatRupiah(t.amount)}`)
                  .join('; ')}
                {orphanTransactions.length > 6 ? `; and ${orphanTransactions.length - 6} more` : ''}.
              </p>
            </div>
          </div>
          {confirmOrphanCleanup ? (
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <span>Permanently delete these transactions? This is recorded in the activity log.</span>
              <button
                type="button"
                onClick={() => {
                  onRemoveOrphanTransactions();
                  setConfirmOrphanCleanup(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold cursor-pointer"
              >
                Yes, delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmOrphanCleanup(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#CFE3FA] text-[#435E7E]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="pl-6">
              <button
                type="button"
                onClick={() => setConfirmOrphanCleanup(true)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] border border-amber-200 text-amber-700 font-semibold"
              >
                Clean up transactions of deleted clients
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. Sub-navigation tabs: Transactions vs Outstanding vs Freelance */}
      <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 border-b border-[#CFE3FA] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors text-center ${
            activeTab === 'transactions'
              ? 'text-white bg-[#1C73E8]'
              : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-[#EAF4FF]'
          }`}
        >
          Transactions ({transactions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('outstanding')}
          className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors text-center ${
            activeTab === 'outstanding'
              ? 'text-white bg-[#1C73E8]'
              : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-[#EAF4FF]'
          }`}
        >
          Outstanding ({outstandingClients.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('freelance')}
          className={`min-h-[44px] sm:min-h-0 px-2.5 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors text-center flex items-center justify-center gap-1.5 ${
            activeTab === 'freelance'
              ? 'text-white bg-[#1C73E8]'
              : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-[#EAF4FF]'
          }`}
        >
          <span>Freelance Payments ({freelanceSummary.ledgers.length})</span>
          {freelanceSummary.unpaidFgCount > 0 && activeTab !== 'freelance' && (
            <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
          )}
        </button>
      </div>

      {/* Tab 1: Transactions List */}
      {activeTab === 'transactions' && (
        <div className="bg-white border border-[#CFE3FA] rounded-xl overflow-hidden space-y-4 p-3.5 sm:p-4">
          {/* Filter row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <span className="text-[#435E7E] font-medium">Filter Transaction Type:</span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
              {['all', 'DP', 'Final Payment', 'Add-on'].map(t => (
                <button
                  type="button"
                  key={t}
                  onClick={() => setFilterType(t)}
                  className={`shrink-0 min-h-[44px] sm:min-h-0 px-3.5 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium transition-colors ${
                    filterType === t
                      ? 'bg-[#1C73E8] text-white font-bold'
                      : 'bg-white text-[#435E7E] hover:text-[#0E2440]'
                  }`}
                >
                  {t === 'all' ? 'All Topics' : t}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Vertical Cards (iPhone 14 Pro, zero sideways scroll) */}
          <div className="md:hidden space-y-2.5">
            {filteredTransactions.length === 0 ? (
              <p className="text-xs text-[#435E7E] text-center py-6">
                No transactions for this filter yet.
              </p>
            ) : (
              filteredTransactions.map(tx => (
                <div
                  key={tx.id}
                  className="p-3.5 bg-white border border-[#CFE3FA] rounded-xl space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-[#0E2440] block truncate">
                        {tx.client_name}
                      </span>
                      <span className="text-[11px] font-mono text-[#1458BA]">
                        {tx.order_id} · {formatDateIndo(tx.date)}
                      </span>
                    </div>
                    <span className="font-tabular text-sm font-bold text-emerald-600 shrink-0">
                      {formatRupiah(tx.amount)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#435E7E]">
                      {tx.type} · {tx.payment_method}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200 rounded">
                      VERIFIED
                    </span>
                  </div>
                  {tx.admin_notes && (
                    <p className="text-[11px] text-[#435E7E] border-t border-[#CFE3FA]/60 pt-1.5">
                      {tx.admin_notes}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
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
        <div className="bg-white border border-[#CFE3FA] rounded-xl p-3.5 sm:p-4 space-y-3">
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
                  className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs font-bold text-[#1458BA]">{c.order_id}</span>
                      <span className="font-bold text-sm text-[#0E2440]">{c.client_name}</span>
                      <span className="text-xs text-[#435E7E]">· {c.campus}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#435E7E]">
                      <span>Package: {c.package_name} ({formatRupiah(targetTotal)})</span>
                      <span>DP: {formatRupiah(c.paid_amount)}</span>
                      <span className="font-bold text-amber-600">
                        Balance: {formatRupiah(remaining)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[44px] sm:min-h-0 px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-emerald-600 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Reminder WA</span>
                    </a>

                    <button
                      type="button"
                      onClick={onOpenNewTransactionModal}
                      className="min-h-[44px] sm:min-h-0 px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white bg-[#1C73E8] hover:bg-[#1458BA] rounded-lg transition-colors text-center"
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

      {/* Tab 3: Pembayaran Freelance */}
      {activeTab === 'freelance' && (
        <div className="bg-white border border-[#CFE3FA] rounded-xl p-3.5 sm:p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-white border border-[#CFE3FA] text-xs text-[#435E7E]">
            <span>
              A session counts toward fees owed from stage <strong className="text-[#0E2440]">03 Photo Gallery</strong> onward. The hourly rate and 30-minute session rule are set in <strong className="text-[#1458BA]">Settings &gt; Photographer Team</strong>.
            </span>
            <span className="font-mono text-[11px] text-[#1458BA] shrink-0">
              Year {selectedYear}
            </span>
          </div>

          {freelanceSummary.ledgers.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <Users className="w-8 h-8 text-[#6C86A6] mx-auto" />
              <p className="text-sm font-semibold text-[#0E2440]">
                No freelance photographer has a rate set yet
              </p>
              <p className="text-xs text-[#6C86A6] max-w-md mx-auto">
                Open <strong className="text-[#1458BA]">Settings &gt; Photographer Team</strong> then fill in{' '}
                <strong>Fee / Hour (Rp)</strong> for freelance photographers. Photographers with a Rp 0 fee count as owner/in-house and are not owed fees.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {freelanceSummary.ledgers.map(ledger => {
                const isExpanded = expandedFgKey === ledger.profileKey;
                const halfHourDesc =
                  ledger.halfHourMode === 'fixed' && ledger.feeHalfHourFixed > 0
                    ? `30 mnt: ${formatRupiah(ledger.feeHalfHourFixed)}`
                    : '30 mnt: 50%';

                return (
                  <div
                    key={ledger.profileKey}
                    className="bg-white border border-[#CFE3FA] rounded-xl overflow-hidden"
                  >
                    {/* Summary Row */}
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedFgKey(prev =>
                          prev === ledger.profileKey ? null : ledger.profileKey
                        )
                      }
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setExpandedFgKey(prev =>
                            prev === ledger.profileKey ? null : ledger.profileKey
                          );
                        }
                      }}
                      className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 cursor-pointer hover:bg-[#DCEEFF] transition-colors select-none"
                    >
                      <div className="flex items-start sm:items-center gap-2.5 text-left min-w-0 flex-1">
                        <span
                          className={`mt-0.5 sm:mt-0 p-1.5 rounded-lg border transition-colors shrink-0 ${
                            isExpanded
                              ? 'bg-[#1C73E8]/20 border-[#1C73E8]/50 text-[#1458BA]'
                              : 'bg-white border-[#CFE3FA] text-[#1458BA]'
                          }`}
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-[#0E2440]">
                              {ledger.fgName}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-white border border-[#CFE3FA] text-[#1458BA]">
                              {formatRupiah(ledger.feePerHour)}/hour
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] bg-white border border-[#CFE3FA] text-[#435E7E]">
                              {halfHourDesc}
                            </span>
                          </div>
                          <div className="text-xs text-[#435E7E] flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>
                              Handle: <strong className="text-[#0E2440]">{ledger.sessions.length} sessions</strong>{' '}
                              ({formatDurationIndo(ledger.totalMinutes)})
                            </span>
                            <span>
                              Transfer history: <strong className="text-[#0E2440]">{ledger.payouts.length}x</strong>
                            </span>
                            <span className="text-[11px] text-[#1458BA]">
                              {isExpanded ? 'Hide details' : 'Click for details'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Financial numbers + Pay CTA */}
                      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 sm:gap-5 border-t lg:border-t-0 border-[#CFE3FA]/70 pt-3 lg:pt-0">
                        <div className="grid grid-cols-3 gap-3 sm:gap-5 text-left sm:text-right flex-1 sm:flex-initial">
                          <div>
                            <span className="block text-[10px] uppercase text-[#435E7E]">Total Fee</span>
                            <span className="font-tabular text-xs sm:text-sm font-bold text-[#0E2440]">
                              {formatRupiah(ledger.totalFee)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase text-[#435E7E]">Paid</span>
                            <span className="font-tabular text-xs sm:text-sm font-bold text-emerald-600">
                              {formatRupiah(ledger.totalPaid)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase text-[#435E7E]">Remaining</span>
                            <span
                              className={`font-tabular text-xs sm:text-sm font-extrabold ${
                                ledger.remainingDue > 0 ? 'text-rose-600' : 'text-emerald-600'
                              }`}
                            >
                              {formatRupiah(ledger.remainingDue)}
                            </span>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2 shrink-0"
                          onClick={e => e.stopPropagation()}
                        >
                          {ledger.remainingDue === 0 && ledger.totalFee > 0 && (
                            <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200">
                              PAID
                            </span>
                          )}
                          {onAddFreelancePayout && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                openPayoutModal(ledger);
                              }}
                              className={`min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 ${
                                ledger.remainingDue > 0
                                  ? 'bg-[#1C73E8] hover:bg-[#1458BA] text-white'
                                  : 'bg-white hover:bg-[#EAF4FF] text-[#1458BA] border border-[#CFE3FA]'
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Pay</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Expanded Details: Eligible Sessions + Payout History */}
                    {isExpanded && (
                      <div className="border-t border-[#CFE3FA] bg-white p-3.5 sm:p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Left: Sessions Handled (>= 03) */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#1458BA]">
                              Sessions Handled ({ledger.sessions.length})
                            </h4>
                            <span className="text-[11px] text-[#435E7E]">Status &ge; 03 Photo Gallery</span>
                          </div>

                          {ledger.sessions.length === 0 ? (
                            <p className="text-xs text-[#435E7E] py-3">
                              No sessions at stage 03 Photo Gallery or later in {selectedYear}.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                              {ledger.sessions.map(s => (
                                <div
                                  key={s.key}
                                  className="p-2.5 rounded-lg bg-white border border-[#CFE3FA] flex items-start justify-between gap-2.5 text-xs"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-[#0E2440] truncate">
                                        {s.clientName}
                                      </span>
                                      <span className="text-[10px] font-mono text-[#1458BA]">
                                        {s.orderId}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-[#435E7E] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span>{formatDateIndo(s.photoDate)}</span>
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="w-3 h-3 text-[#435E7E]" />
                                        {s.sessionTime} ({s.durationLabel})
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                      <span className="text-[10px] text-[#435E7E]">{s.packageName}</span>
                                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-white border border-[#CFE3FA] text-[#1458BA]">
                                        {STATUS_SHORT_LABEL[s.status] || s.status}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="font-tabular font-bold text-[#0E2440] shrink-0">
                                    {formatRupiah(s.fee)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Right: Payout Transfer History */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600">
                              Payment History ({ledger.payouts.length})
                            </h4>
                            <span className="text-[11px] text-[#435E7E]">
                              Total {formatRupiah(ledger.totalPaid)}
                            </span>
                          </div>

                          {ledger.payouts.length === 0 ? (
                            <p className="text-xs text-[#435E7E] py-3">
                              No payments recorded for {ledger.fgName} in {selectedYear}.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                              {ledger.payouts.map(p => (
                                <div
                                  key={p.id}
                                  className="p-2.5 rounded-lg bg-white border border-[#CFE3FA] flex items-center justify-between gap-2.5 text-xs"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono text-[#0E2440]">
                                        {formatDateIndo(p.date)}
                                      </span>
                                      <span className="text-[11px] text-[#435E7E]">· {p.payment_method}</span>
                                    </div>
                                    {p.notes && (
                                      <p className="text-[11px] text-[#435E7E] truncate">{p.notes}</p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-tabular font-bold text-emerald-600">
                                      {formatRupiah(p.amount)}
                                    </span>
                                    {onDeleteFreelancePayout && (
                                      <button
                                        type="button"
                                        title="Delete this payment record"
                                        onClick={() => {
                                          if (
                                            window.confirm(
                                              `Delete payment record ${formatRupiah(p.amount)} to ${ledger.fgName}?`
                                            )
                                          ) {
                                            onDeleteFreelancePayout(ledger.profileKey, p.id);
                                          }
                                        }}
                                        className="p-1.5 rounded-lg text-[#435E7E] hover:text-rose-600 hover:bg-rose-100 transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {freelanceSummary.unconfiguredFgs.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white border border-amber-200 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-amber-700">
                  Photographers with sessions at stage 03+ whose fee is still Rp 0 (counted as owner/in-house)
                </span>
                <span className="text-[11px] text-[#435E7E]">
                  Set it in Settings &gt; Photographer Team
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {freelanceSummary.unconfiguredFgs.map(item => (
                  <span
                    key={item.fgName}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#CFE3FA] text-[11px] text-[#0E2440]"
                  >
                    <strong>{item.fgName}</strong> · {item.sessionCount} sessions (
                    {formatDurationIndo(item.totalMinutes)})
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-[#435E7E]">
                If a photographer above is a freelancer (not owner/in-house), fill in{' '}
                <strong className="text-[#1458BA]">Fee / Hour (Rp)</strong> in{' '}
                <strong className="text-[#1458BA]">Settings &gt; Photographer Team</strong> so they appear in the fees owed list above.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Modal: Catat Pembayaran Freelance */}
      {payoutTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#CFE3FA] rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#CFE3FA]">
              <div>
                <h3 className="text-sm font-bold text-[#0E2440]">
                  Record Freelance Payment
                </h3>
                <p className="text-xs text-[#435E7E] mt-0.5">
                  Photographer: <strong className="text-[#1458BA]">{payoutTarget.fgName}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayoutTarget(null)}
                className="p-1.5 rounded-lg text-[#435E7E] hover:text-[#0E2440] hover:bg-[#EAF4FF]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPayout} className="p-5 space-y-4 text-xs">
              {/* Mini summary */}
              <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-white border border-[#CFE3FA]">
                <div>
                  <span className="block text-[10px] text-[#435E7E]">Total Fee</span>
                  <span className="font-tabular font-bold text-[#0E2440]">
                    {formatRupiah(payoutTarget.totalFee)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#435E7E]">Paid</span>
                  <span className="font-tabular font-bold text-emerald-600">
                    {formatRupiah(payoutTarget.totalPaid)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-[#435E7E]">Remaining</span>
                  <span className="font-tabular font-bold text-rose-600">
                    {formatRupiah(payoutTarget.remainingDue)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[#1458BA] font-semibold">Amount Paid (Rp)</label>
                  {payoutTarget.remainingDue > 0 && (
                    <button
                      type="button"
                      onClick={() => setPayoutAmount(String(payoutTarget.remainingDue))}
                      className="text-[11px] text-[#1458BA] hover:underline"
                    >
                      Pay in full ({formatRupiah(payoutTarget.remainingDue)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={payoutAmount}
                  onChange={e => {
                    setPayoutAmount(e.target.value);
                    setPayoutError(null);
                  }}
                  placeholder="e.g. 250000"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#CFE3FA] text-sm font-tabular font-bold text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                />
                <p className="text-[11px] text-[#435E7E]">
                  Enter the full amount, or part of it as an installment.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[#1458BA] font-semibold">Transfer Date</label>
                  <input
                    type="date"
                    required
                    value={payoutDate}
                    onChange={e => setPayoutDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#CFE3FA] text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[#1458BA] font-semibold">Payment Method</label>
                  <select
                    value={payoutMethod}
                    onChange={e => setPayoutMethod(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#CFE3FA] text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                  >
                    {PAYOUT_METHODS.map(m => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[#1458BA] font-semibold">Notes (optional)</label>
                <input
                  type="text"
                  value={payoutNotes}
                  onChange={e => setPayoutNotes(e.target.value)}
                  placeholder="E.g. Graduation session fees, week 2"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#CFE3FA] text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              {payoutError && (
                <p className="text-xs text-rose-600 font-medium">{payoutError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayoutTarget(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-[#CFE3FA] text-[#435E7E] hover:text-[#0E2440] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#4BA3F7] to-[#1C73E8] hover:from-[#4BA3F7] hover:to-[#1C73E8] text-[#0E2440] font-bold shadow-md"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
