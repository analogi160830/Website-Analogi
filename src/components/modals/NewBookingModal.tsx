import React, { useState } from 'react';
import {
  X,
  Calendar,
  Clock,
  Sparkles,
  CreditCard,
  CheckCircle2,
  Info,
  ChevronRight,
  Send,
  Plus,
  RotateCcw,
  Copy,
  Check
} from 'lucide-react';
import { PackagePlan, AddOnItem, Region } from '../../types';
import { formatRupiah, formatDateIndo, buildWhatsAppLink } from '../../utils/formatters';
import { useAdminWhatsapp } from '../../utils/adminContact';

import { BRAND, BANK_LINE } from '../../config/brand';

interface NewBookingModalProps {
  packages: PackagePlan[];
  addons: AddOnItem[];
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: {
    client_name: string;
    phone: string;
    instagram?: string;
    campus: string;
    region: Region;
    package_id: string;
    package_name: string;
    package_price: number;
    total_price: number;
    selected_addons: string[];
    photo_date?: string;
    session_time?: string;
    photo_location?: string;
    notes?: string;
  }) => void;
}

export const NewBookingModal: React.FC<NewBookingModalProps> = ({
  packages,
  addons,
  isOpen,
  onClose,
  onSubmit
}) => {
  const adminWaNumber = useAdminWhatsapp();
  const [region, setRegion] = useState<Region>('malang');
  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [campus, setCampus] = useState('');
  const [packageId, setPackageId] = useState('');
  const [photoDate, setPhotoDate] = useState('2027-02-12');
  const [sessionTime, setSessionTime] = useState('15:30 - 17:00 WIB (Golden Hour)');
  const [photoLocation, setPhotoLocation] = useState('');
  const [notes, setNotes] = useState('');

  // Selected add-ons state (Evaluasi poin 3)
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [copiedRekening, setCopiedRekening] = useState(false);

  // Submitted success state (Evaluasi poin 4 & 5 matching Screenshot 2)
  const [submittedData, setSubmittedData] = useState<{
    reqId: string;
    clientName: string;
    packageName: string;
    regionName: string;
    photoDate: string;
    sessionTime: string;
    totalPrice: number;
    phone: string;
    addonsList: string[];
  } | null>(null);

  if (!isOpen) return null;

  // Filter packages by region
  const availablePackages = packages.filter(p => p.region === region);
  const selectedPackage = availablePackages.find(p => p.id === packageId) || availablePackages[0] || {
    id: 'mlg-bluemoon',
    name: 'Blue Moon',
    price: 325000,
    edit_quota: 30
  };

  // Dynamic add-on options from Settings, smartly matching region-tagged add-ons while keeping custom add-ons visible everywhere
  const addonOptions = addons
    .filter(a => {
      const lower = a.name.toLowerCase();
      if (region === 'malang' && lower.includes('surabaya')) return false;
      if (region === 'surabaya' && lower.includes('malang')) return false;
      return true;
    })
    .map(a => ({
      id: a.id,
      name: a.name,
      price: a.price,
      edit_quota_addition: a.edit_quota_addition || 0,
      desc: a.description
    }));

  // Calculate dynamic total price
  const packagePrice = selectedPackage.price;
  const addonsTotal = selectedAddons.reduce((sum, addonName) => {
    const item = addonOptions.find(a => a.name === addonName);
    return sum + (item ? item.price : 0);
  }, 0);
  const estimatedTotal = packagePrice + addonsTotal;

  const handleToggleAddon = (addonName: string) => {
    setSelectedAddons(prev =>
      prev.includes(addonName) ? prev.filter(name => name !== addonName) : [...prev, addonName]
    );
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!clientName.trim() || !phone.trim() || !campus.trim()) {
      setFormError('Client name, WhatsApp number, and campus name are required.');
      return;
    }

    const generatedReqId = `req-${Date.now()}`;

    onSubmit({
      client_name: clientName,
      phone,
      instagram,
      campus,
      region,
      package_id: selectedPackage.id,
      package_name: selectedPackage.name,
      package_price: packagePrice,
      total_price: estimatedTotal,
      selected_addons: selectedAddons,
      photo_date: photoDate,
      session_time: sessionTime,
      photo_location: photoLocation || `Rectorate Building & Landmark ${campus}`,
      notes
    });

    // Show exact success screen from Screenshot 2 (Evaluasi poin 5)
    setSubmittedData({
      reqId: generatedReqId,
      clientName,
      packageName: selectedPackage.name,
      regionName: region === 'malang' ? 'Malang' : 'Surabaya',
      photoDate,
      sessionTime,
      totalPrice: estimatedTotal,
      phone,
      addonsList: selectedAddons
    });
  };

  const handleCopyRekening = async () => {
    const rekening = BRAND.bank.accountNumber;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(rekening);
      } else {
        throw new Error('Clipboard fallback');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = rekening;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedRekening(true);
    setTimeout(() => setCopiedRekening(false), 2000);
  };

  const handleResetForm = () => {
    setSubmittedData(null);
    setClientName('');
    setPhone('');
    setInstagram('');
    setCampus('');
    setSelectedAddons([]);
    setNotes('');
    setCopiedRekening(false);
  };

  // SUCCESS SCREEN: Matches Screenshot 2 (Screenshot_2026-11-12_at_23.58.30_31abefe7.png)
  if (submittedData) {
    const waText = `Hello Analogi Pict Admin, I am ${submittedData.clientName} has submitted a graduation reservation with ID ${submittedData.reqId}.\n\nReservation Details:\n- Package: ${submittedData.packageName} (${submittedData.regionName})\n- Date & Session: ${submittedData.photoDate} · ${submittedData.sessionTime}\n- Estimated Total: ${formatRupiah(submittedData.totalPrice)}\n\nI will transfer the Rp 100.000 deposit to ${BANK_LINE} shortly. Please verify it. Thank you! ✨ #YouDidItLetsFrameIt`;
    const waLink = buildWhatsAppLink(adminWaNumber, waText);

    return (
      <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#3A2631]/42 backdrop-blur-md p-4 sm:p-6 overflow-y-auto">
        <div className="bg-[#FFF9FB] border border-[#F1DDE5] rounded-3xl max-w-xl w-full p-6 sm:p-8 space-y-6 shadow-2xl relative my-auto animate-in zoom-in-95 duration-200">
          {/* Close button */}
          <button
            onClick={onClose}
            className="absolute top-6 right-6 p-1.5 text-[#6F5A66] hover:text-[#2B1F27] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Green Checkmark Circle */}
          <div className="flex justify-center">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-300 flex items-center justify-center text-emerald-600 shadow-lg shadow-emerald-200/40">
              <CheckCircle2 className="w-9 h-9" />
            </div>
          </div>

          {/* Heading */}
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold text-[#2B1F27] tracking-tight">
              Reservation Submitted!
            </h2>
            <p className="text-xs text-[#6F5A66] leading-relaxed">
              Thank you, <strong className="text-[#2B1F27]">{submittedData.clientName}</strong>! Your schedule has been recorded in our system with a 3-business-day confirmation window.
            </p>
          </div>

          {/* Summary Card */}
          <div className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[#F1DDE5]/50">
              <span className="text-[#6F5A66]">Request ID:</span>
              <span className="font-mono font-bold text-[#C23F69]">{submittedData.reqId}</span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-[#F1DDE5]/50">
              <span className="text-[#6F5A66]">Package:</span>
              <span className="font-semibold text-[#2B1F27]">
                {submittedData.packageName} ({submittedData.regionName})
              </span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-[#F1DDE5]/50">
              <span className="text-[#6F5A66]">Date &amp; Session:</span>
              <span className="font-mono text-[#2B1F27] text-right">
                {submittedData.photoDate} · {submittedData.sessionTime}
              </span>
            </div>

            {submittedData.addonsList.length > 0 && (
              <div className="flex items-center justify-between pb-2 border-b border-[#F1DDE5]/50">
                <span className="text-[#6F5A66]">Selected Add-ons:</span>
                <span className="text-[#A8335A] font-medium text-right">
                  {submittedData.addonsList.join(', ')}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pb-2 border-b border-[#F1DDE5]/50">
              <span className="text-[#6F5A66]">Estimated Total:</span>
              <span className="font-mono font-bold text-base text-[#C23F69]">
                {formatRupiah(submittedData.totalPrice)}
              </span>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[#6F5A66]">Status DP:</span>
              <span className="font-medium text-[#C23F69]">
                Please Transfer the Rp 100.000 Deposit to {BRAND.bank.name}
              </span>
            </div>
          </div>

          {/* Persistent SeaBank Account Info so clients can still copy it after submitting */}
          <div className="bg-[#FFF7FA] border border-[#D9577F]/35 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-emerald-600">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>Official Deposit Payment Account ({BRAND.bank.name})</span>
              </div>
              <button
                type="button"
                onClick={handleCopyRekening}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1.5 shrink-0 ${
                  copiedRekening
                    ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                    : 'bg-[#FFFFFF] hover:bg-[#FCEEF3] text-[#A8335A] border-[#D9577F]/40'
                }`}
              >
                {copiedRekening ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3 text-[#C23F69]" />
                )}
                <span>{copiedRekening ? 'Copied!' : 'Copy Account No.'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-[#F1DDE5]/70">
              <div>
                <span className="text-[#9C8792] block text-[10px]">Account Number:</span>
                <span className="font-mono text-base font-bold text-[#C23F69] select-all">
                  {BRAND.bank.accountNumber}
                </span>
              </div>
              <div>
                <span className="text-[#9C8792] block text-[10px]">Account Holder:</span>
                <span className="font-semibold text-[#2B1F27]">
                  {BRAND.bank.accountHolder}
                </span>
              </div>
              <div>
                <span className="text-[#9C8792] block text-[10px]">Deposit Amount:</span>
                <span className="font-mono font-bold text-emerald-600 text-sm">
                  Rp 100.000
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
            <a
              href={waLink}
              target="_blank"
              rel="noreferrer"
              className="w-full sm:flex-1 py-3 px-5 text-xs font-bold text-[#FFFFFF] bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>Confirm via WhatsApp Now</span>
            </a>

            <button
              onClick={handleResetForm}
              className="w-full sm:w-auto py-3 px-5 text-xs font-semibold text-[#6F5A66] hover:text-[#2B1F27] bg-[#FFFFFF] hover:bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl transition-colors"
            >
              Fill In New Form
            </button>
          </div>
        </div>
      </div>
    );
  }

  // BOOKING FORM: Matches Screenshot 1 (Screenshot_2026-11-12_at_23.57.38_911601ce.png)
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#3A2631]/42 backdrop-blur-md p-4 sm:p-6 overflow-y-auto">
      <div className="bg-[#FFF9FB] border border-[#F1DDE5] rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-6 shadow-2xl relative my-auto animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#F1DDE5]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#C23F69]" />
              <h2 className="text-lg font-bold text-[#2B1F27] tracking-tight">
                Analogi Pict Graduation Reservation Form
              </h2>
            </div>
            <p className="text-xs text-[#6F5A66]">
              Complete your graduation photo session booking details in Malang or Surabaya.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#6F5A66] hover:text-[#2B1F27]"
            aria-label="Close Form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warm Welcome Banner from Analogi Pict (#YouDidItLetsFrameIt) */}
        <div className="bg-gradient-to-br from-[#FFFFFF] via-[#FFF7FA] to-[#FFFFFF] border border-[#D9577F]/35 rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#C23F69]">
              Analogi Pict
            </span>
            <span className="text-[11px] font-mono font-semibold text-[#A8335A] bg-[#D9577F]/15 border border-[#D9577F]/30 px-2.5 py-0.5 rounded-full">
              #YouDidItLetsFrameIt
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#2B1F27] tracking-tight">
            Welcome to Analogi Pict!
          </h3>
          <p className="text-xs text-[#6F5A66] leading-relaxed">
            It's an honor for us to capture your meaningful graduation moment. Please complete the reservation details below so our team can lock in your graduation photo session.
          </p>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-5 text-xs">
          {formError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-600 rounded-xl text-xs">
              {formError}
            </div>
          )}

          {/* 1. Region Selector */}
          <div className="space-y-2">
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
              1. Operational Region (Required)
            </label>
            <div className="grid grid-cols-2 gap-3">
              {(['malang', 'surabaya'] as Region[]).map(r => (
                <button
                  type="button"
                  key={r}
                  onClick={() => {
                    setRegion(r);
                    setPackageId('');
                    setSelectedAddons([]);
                  }}
                  className={`py-2.5 px-4 rounded-xl font-bold uppercase transition-all border ${
                    region === r
                      ? 'bg-[#D9577F] text-[#FFFFFF] border-[#D9577F] shadow-md'
                      : 'bg-[#FFFFFF] text-[#6F5A66] border-[#F1DDE5] hover:text-[#2B1F27]'
                  }`}
                >
                  Region {r}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Client Profile: Name & WhatsApp */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
                Client's Full Name (Required)
              </label>
              <input
                type="text"
                placeholder="e.g. Alya Putri Rahmadani"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F] transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
                Active WhatsApp Number (Required)
              </label>
              <input
                type="tel"
                placeholder="081234567890"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] font-mono focus:outline-none focus:border-[#D9577F] transition-colors"
              />
            </div>
          </div>

          {/* 3. Campus (Input Text Freeform - Evaluasi poin 1) & Instagram */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
                Campus Name (Required - Free Text)
              </label>
              <input
                type="text"
                placeholder="e.g. Universitas Brawijaya / ITS / UM / UNAIR..."
                value={campus}
                onChange={e => setCampus(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F] transition-colors"
              />
              <span className="text-[10px] text-[#9C8792]">
                Type the name of your university, institute, or polytechnic.
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
                Instagram (Optional)
              </label>
              <input
                type="text"
                placeholder="@username"
                value={instagram}
                onChange={e => setInstagram(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F] transition-colors"
              />
            </div>
          </div>

          {/* 4. Package Selection */}
          <div className="space-y-1.5">
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
              Choose Photography Package ({region.toUpperCase()})
            </label>
            <select
              value={packageId || selectedPackage.id}
              onChange={e => setPackageId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
            >
              {availablePackages.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatRupiah(p.price)} ({p.edit_quota} Edited Photos)
                </option>
              ))}
            </select>
          </div>

          {/* 5. Date & Session Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
                Photo Session Date
              </label>
              <input
                type="date"
                value={photoDate}
                onChange={e => setPhotoDate(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] font-mono focus:outline-none focus:border-[#D9577F]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
                Session Time
              </label>
              <input
                type="text"
                value={sessionTime}
                onChange={e => setSessionTime(e.target.value)}
                placeholder="15:30 - 17:00 WIB (Golden Hour)"
                className="w-full px-3.5 py-2 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
              />
            </div>
          </div>

          {/* 6. Add-on Checkboxes (Evaluasi poin 3) */}
          <div className="space-y-2 pt-1">
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
              Additional Add-on Services (Optional)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {addonOptions.map(addon => {
                const isChecked = selectedAddons.includes(addon.name);
                return (
                  <label
                    key={addon.id}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                      isChecked
                        ? 'bg-[#D9577F]/15 border-[#D9577F] text-[#2B1F27]'
                        : 'bg-[#FFFFFF] border-[#F1DDE5] text-[#6F5A66] hover:border-[#D9577F]/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleAddon(addon.name)}
                      className="mt-0.5 rounded bg-[#FFF9FB] border-[#F1DDE5] text-[#C23F69] focus:ring-0"
                    />
                    <div className="space-y-0.5">
                      <span className="font-bold text-xs text-[#2B1F27] block">
                        {addon.name}
                      </span>
                      <span className="font-mono text-emerald-600 font-bold block text-[11px]">
                        +{formatRupiah(addon.price)}
                        {addon.edit_quota_addition > 0 ? ` · +${addon.edit_quota_addition} Edited Photos` : ''}
                      </span>
                      <span className="text-[10px] text-[#9C8792] block leading-tight">
                        {addon.desc}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 7. Notes */}
          <div className="space-y-1.5">
            <label className="text-[#9C8792] font-semibold uppercase tracking-wider block">
              Notes / Special Requests
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Graduation photo session with parents and classmates..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3.5 py-2 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
            />
          </div>

          {/* 8. ESTIMASI TOTAL & REKENING SEABANK (Exact match with Screenshot 1) */}
          <div className="border border-[#F1DDE5] rounded-2xl bg-[#FFFFFF] p-5 sm:p-6 space-y-4 shadow-xl">
            {/* Header: Ringkasan Biaya & Uang Muka (DP) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#F1DDE5]/60">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#2B1F27]">
                  <CreditCard className="w-4 h-4 text-[#C23F69]" />
                  <span>Cost Summary &amp; Deposit (DP)</span>
                </div>
                <p className="text-xs text-[#6F5A66]">
                  Flat Rp 100.000 deposit to lock in an official Analogi Pict photographer date
                </p>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-[11px] text-[#6F5A66] block">Estimated Total Bill</span>
                <span className="text-xl sm:text-2xl font-extrabold text-[#C23F69] font-tabular">
                  {formatRupiah(estimatedTotal)}
                </span>
              </div>
            </div>

            {/* Inner Card 1: Rekening Resmi Pembayaran DP (SeaBank) */}
            <div className="bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-600">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Official Deposit Payment Account ({BRAND.bank.name})</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                <div>
                  <span className="text-[#9C8792] block text-[10px]">Account Number:</span>
                  <span className="font-mono text-base font-bold text-[#C23F69]">
                    {BRAND.bank.accountNumber}
                  </span>
                </div>
                <div>
                  <span className="text-[#9C8792] block text-[10px]">Account Holder:</span>
                  <span className="font-semibold text-[#2B1F27]">
                    {BRAND.bank.accountHolder}
                  </span>
                </div>
                <div>
                  <span className="text-[#9C8792] block text-[10px]">Deposit Amount:</span>
                  <span className="font-mono font-bold text-emerald-600 text-sm">
                    Rp 100.000
                  </span>
                </div>
              </div>
            </div>

            {/* Inner Card 2: Tidak Perlu Unggah Bukti di Formulir */}
            <div className="bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl p-4 flex items-start gap-3 text-xs">
              <div className="p-1 rounded-full bg-[#D9577F]/15 text-[#C23F69] shrink-0 mt-0.5">
                <Info className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h4 className="font-bold text-[#2B1F27]">No Need to Upload Proof in the Form</h4>
                <p className="text-[#6F5A66] leading-relaxed text-[11px]">
                  After transferring the Rp 100.000 deposit to the account above, simply confirm with the Analogi Pict Admin on WhatsApp. Our admin will verify it and activate your reservation status as <strong className="text-[#C23F69]">Stage 1 (Booking confirmed)</strong>.
                </p>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-2 space-y-2">
              <button
                type="submit"
                className="w-full py-3.5 px-6 text-sm font-bold text-[#FFFFFF] bg-gradient-to-r from-[#D9577F] via-[#EE89A8] to-[#D9577F] hover:opacity-95 rounded-xl transition-all shadow-xl active:scale-98 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Submit Graduation Reservation Request &gt;</span>
              </button>

              <p className="text-center text-[11px] text-[#9C8792]">
                After submitting, your schedule is held for 3 business days until the deposit is verified.
              </p>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
