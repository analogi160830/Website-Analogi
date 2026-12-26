import React, { useState } from 'react';
import { X, DollarSign, Calendar, User, CheckCircle2 } from 'lucide-react';
import { ClientBooking, Transaction } from '../../types';
import { formatRupiah } from '../../utils/formatters';

import { BRAND, BANK_LINE } from '../../config/brand';

interface NewTransactionModalProps {
  clients: ClientBooking[];
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (transaction: Omit<Transaction, 'id' | 'created_at'>) => void;
  preselectedClientId?: string;
  preselectedAmount?: number;
}

export const NewTransactionModal: React.FC<NewTransactionModalProps> = ({
  clients,
  isOpen,
  onClose,
  onSubmit,
  preselectedClientId,
  preselectedAmount
}) => {
  const [selectedClientId, setSelectedClientId] = useState(preselectedClientId || clients[0]?.id || '');
  const [type, setType] = useState<'DP' | 'Final Payment' | 'Add-on'>('Final Payment');
  const [amount, setAmount] = useState<number>(preselectedAmount || 295000);
  const [paymentMethod, setPaymentMethod] = useState(`Transfer ${BRAND.bank.name}`);
  const [adminNotes, setAdminNotes] = useState('');

  React.useEffect(() => {
    if (!isOpen) return;
    if (preselectedClientId) {
      setSelectedClientId(preselectedClientId);
      const found = clients.find(c => c.id === preselectedClientId);
      if (preselectedAmount !== undefined) {
        setAmount(preselectedAmount);
      } else if (found) {
        const rem = Math.max(0, (found.total_price || found.package_price) - found.paid_amount);
        if (rem > 0) setAmount(rem);
      }
      return;
    }
    if (!selectedClientId && clients[0]?.id) {
      setSelectedClientId(clients[0].id);
      const rem = Math.max(
        0,
        (clients[0].total_price || clients[0].package_price) - clients[0].paid_amount
      );
      if (rem > 0) setAmount(rem);
    }
  }, [isOpen, clients, selectedClientId, preselectedClientId, preselectedAmount]);

  if (!isOpen) return null;

  const selectedClient = clients.find(c => c.id === selectedClientId) || clients[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;

    onSubmit({
      date: new Date().toISOString().split('T')[0],
      client_id: selectedClient.id,
      client_name: selectedClient.client_name,
      order_id: selectedClient.order_id,
      type,
      amount: Number(amount),
      payment_method: paymentMethod,
      status: 'verified',
      admin_notes: adminNotes || `Payment ${type} via ${paymentMethod}`
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/40 backdrop-blur-sm p-4">
      <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[#CFE3FA]">
          <div className="flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-bold text-[#0E2440]">Record Payment Transaction</h2>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#435E7E] hover:text-[#0E2440]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Client select */}
          <div className="space-y-1.5">
            <label className="text-[#6C86A6] font-semibold uppercase tracking-wider block">
              Choose Client / Booking
            </label>
            <select
              value={selectedClient?.id || selectedClientId}
              onChange={e => {
                const nextId = e.target.value;
                setSelectedClientId(nextId);
                const c = clients.find(item => item.id === nextId);
                if (c && type === 'Final Payment') {
                  const targetTotal = c.total_price || c.package_price;
                  const rem = Math.max(0, targetTotal - c.paid_amount);
                  if (rem > 0) setAmount(rem);
                }
              }}
              className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
            >
              {clients.map(c => (
                <option key={c.id} value={c.id}>
                  {c.order_id} — {c.client_name} ({c.package_name} · {c.payment_status})
                </option>
              ))}
            </select>
          </div>

          {/* Type */}
          <div className="space-y-1.5">
            <label className="text-[#6C86A6] font-semibold uppercase tracking-wider block">
              Transaction Type
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['DP', 'Final Payment', 'Add-on'] as const).map(t => (
                <button
                  type="button"
                  key={t}
                  onClick={() => setType(t)}
                  className={`py-2 px-3 rounded-xl font-bold transition-colors border ${
                    type === t
                      ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                      : 'bg-white text-[#435E7E] border-[#CFE3FA]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Amount */}
          <div className="space-y-1.5">
            <label className="text-[#6C86A6] font-semibold uppercase tracking-wider block">
              Amount (Rupiah)
            </label>
            <input
              type="number"
              step="5000"
              value={amount}
              onChange={e => setAmount(Number(e.target.value))}
              required
              className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] font-mono text-sm focus:outline-none focus:border-[#1C73E8]"
            />
          </div>

          {/* Payment Method */}
          <div className="space-y-1.5">
            <label className="text-[#6C86A6] font-semibold uppercase tracking-wider block">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
            >
              <option value={`Transfer ${BRAND.bank.name}`}>`Transfer ${BRAND.bank.name} (${BRAND.bank.accountNumber})`</option>
              <option value="Transfer BCA">Transfer to Bank BCA</option>
              <option value="Transfer Mandiri">Transfer to Bank Mandiri</option>
              <option value="Transfer BRI">Transfer to Bank BRI</option>
              <option value="QRIS / Other">QRIS / Other Payment</option>
            </select>
          </div>

          {/* Admin Notes */}
          <div className="space-y-1.5">
            <label className="text-[#6C86A6] font-semibold uppercase tracking-wider block">
              Bank Statement Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Verified in BCA account, 14:30 WIB"
              value={adminNotes}
              onChange={e => setAdminNotes(e.target.value)}
              className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
            />
          </div>

          <div className="pt-3 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-4 text-xs font-semibold text-[#435E7E] hover:text-[#0E2440] bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 px-4 text-xs font-bold text-[#FFFFFF] bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-all shadow-md"
            >
              Verify &amp; Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
