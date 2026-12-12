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
}

export const NewTransactionModal: React.FC<NewTransactionModalProps> = ({
  clients,
  isOpen,
  onClose,
  onSubmit
}) => {
  const [selectedClientId, setSelectedClientId] = useState(clients[0]?.id || '');
  const [type, setType] = useState<'DP' | 'Final Payment' | 'Add-on'>('Final Payment');
  const [amount, setAmount] = useState<number>(295000);
  const [paymentMethod, setPaymentMethod] = useState(`Transfer ${BRAND.bank.name}`);
  const [adminNotes, setAdminNotes] = useState('');

  React.useEffect(() => {
    if (!selectedClientId && clients[0]?.id) {
      setSelectedClientId(clients[0].id);
    }
  }, [clients, selectedClientId]);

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
      admin_notes: adminNotes || `${type} payment via ${paymentMethod}`
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#3A2631]/40 backdrop-blur-sm p-4">
      <div className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[#F1DDE5]">
          <div className="flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-bold text-[#2B1F27]">Record Payment Transaction</h2>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#6F5A66] hover:text-[#2B1F27]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Client select */}
          <div className="space-y-1.5">
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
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
              className="w-full px-3 py-2 bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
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
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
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
                      : 'bg-[#FFF7FA] text-[#6F5A66] border-[#F1DDE5]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Amount */}
          <div className="space-y-1.5">
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
              Amount (Rupiah)
            </label>
            <input
              type="number"
              step="5000"
              value={amount}
              onChange={e => setAmount(Number(e.target.value))}
              required
              className="w-full px-3 py-2 bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl text-[#2B1F27] font-mono text-sm focus:outline-none focus:border-[#D9577F]"
            />
          </div>

          {/* Payment Method */}
          <div className="space-y-1.5">
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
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
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
              Bank Statement Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Verified in BCA account, 14:30 WIB"
              value={adminNotes}
              onChange={e => setAdminNotes(e.target.value)}
              className="w-full px-3 py-2 bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
            />
          </div>

          <div className="pt-3 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-4 text-xs font-semibold text-[#6F5A66] hover:text-[#2B1F27] bg-[#FFF7FA] hover:bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl transition-colors"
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
