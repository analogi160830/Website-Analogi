import React, { useState, useEffect } from 'react';
import { isTransactionOfClient } from '../../utils/transactions';
import { FgWorkflowSection } from './FgWorkflowSection';
import { createPortal } from 'react-dom';
import {
  X,
  Phone,
  Calendar,
  FolderOpen,
  DollarSign,
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
  FileText,
  User,
  ArrowRight,
  ShieldCheck,
  Edit3,
  Save,
  Star,
  Trash2,
  Camera,
  CloudUpload,
  Download,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import {
  AddOnItem,
  ClientBooking,
  Transaction,
  PackagePlan,
  Region,
  MessageTemplates,
  PhotographerProfiles
} from '../../types';
import {
  buildClientDrivePathParts,
  isPlaceholderDriveFolder,
  type DriveUploadResult
} from '../../services/googleDriveAuth';
import { buildInvoiceNumber, downloadInvoicePdf } from '../../utils/invoiceGenerator';
import {
  formatRupiah,
  formatDateIndo,
  formatDateIndoLong,
  formatDayDateIndoLong,
  formatDayMonthIndo,
  extractLastThreeDigits,
  sortPhotoCodesAscending,
  getStatusDetails,
  getPaymentBadge,
  buildWhatsAppLink,
  renderMessageTemplate
} from '../../utils/formatters';

interface ClientDetailDrawerProps {
  client: ClientBooking;
  transactions: Transaction[];
  packages: PackagePlan[];
  addons: AddOnItem[];
  photographers: string[];
  photographerProfiles?: PhotographerProfiles;
  messageTemplates: MessageTemplates;
  isDriveConnected: boolean;
  onClose: () => void;
  onUpdateClient: (clientId: string, updates: Partial<ClientBooking>) => void;
  onApproveChangeRequest?: (clientId: string, adminNote?: string) => void;
  onRejectChangeRequest?: (clientId: string, adminNote?: string) => void;
  onDeleteClient: (clientId: string) => void;
  onFinishEditingAndOpenFinalAccess: (clientId: string) => void;
  onVerifyFullPayment: (
    clientId: string
  ) => Promise<{ client: ClientBooking; driveResult: DriveUploadResult } | null>;
  onSendInvoiceToDrive: (clientId: string) => Promise<DriveUploadResult>;
  onOpenInvoicePreview: (client: ClientBooking) => void;
  onOpenNewTransactionModal: () => void;
  onOpenClientPortalPreview: (clientId: string) => void;
  onMarkRawComplete?: (clientId: string) => void;
  onCheckRawNow?: (clientId: string) => void;
}

export const ClientDetailDrawer: React.FC<ClientDetailDrawerProps> = ({
  client,
  transactions,
  packages,
  addons,
  photographers,
  photographerProfiles = {},
  messageTemplates,
  isDriveConnected,
  onClose,
  onUpdateClient,
  onApproveChangeRequest,
  onRejectChangeRequest,
  onDeleteClient,
  onFinishEditingAndOpenFinalAccess,
  onVerifyFullPayment,
  onSendInvoiceToDrive,
  onOpenInvoicePreview,
  onOpenNewTransactionModal,
  onOpenClientPortalPreview,
  onMarkRawComplete,
  onCheckRawNow
}) => {
  const photographerOptions = [
    'Unassigned',
    ...photographers,
    'Other (Type Manually)'
  ];
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedPhotoList, setCopiedPhotoList] = useState(false);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState(false);
  const [confirmVerifyPelunasan, setConfirmVerifyPelunasan] = useState(false);
  const [isVerifyingPelunasan, setIsVerifyingPelunasan] = useState(false);
  const [pelunasanFeedback, setPelunasanFeedback] = useState<string | null>(null);
  const [confirmSendDrive, setConfirmSendDrive] = useState(false);
  const [isSendingDrive, setIsSendingDrive] = useState(false);
  const [changeReqAdminNote, setChangeReqAdminNote] = useState('');

  // Full Admin Edit Mode state
  const [isEditingClient, setIsEditingClient] = useState(false);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState({
    client_name: client.client_name,
    phone: client.phone,
    instagram: client.instagram || '',
    campus: client.campus,
    region_id: client.region_id,
    photo_location: client.photo_location,
    photo_date: client.photo_date,
    session_time: client.session_time,
    photographer: client.photographer,
    custom_photographer: '',
    package_id: client.package_id,
    edit_quota: client.edit_quota,
    drive_folder_url: client.drive_folder_url || '',
    notes: client.notes || ''
  });

  // Quick assign FG state when photographer is empty
  const [quickFg, setQuickFg] = useState<string>('');

  // Sync form state whenever selected client changes
  useEffect(() => {
    const rawFg = (client.photographer || '').trim();
    const normalizedFg = rawFg === '' ? 'Unassigned' : rawFg;
    const isPresetFg = photographerOptions.includes(normalizedFg);
    setEditForm({
      client_name: client.client_name,
      phone: client.phone,
      instagram: client.instagram || '',
      campus: client.campus,
      region_id: client.region_id,
      photo_location: client.photo_location,
      photo_date: client.photo_date,
      session_time: client.session_time,
      photographer: isPresetFg ? normalizedFg : 'Other (Type Manually)',
      custom_photographer: isPresetFg ? '' : rawFg,
      package_id: client.package_id,
      edit_quota: client.edit_quota,
      drive_folder_url: client.drive_folder_url || '',
      notes: client.notes || ''
    });
    setQuickFg('');
    setIsEditingClient(false);
    setCopiedBrief(false);
    setCopiedPhotoList(false);
    setConfirmDeleteClient(false);
    setConfirmVerifyPelunasan(false);
    setPelunasanFeedback(null);
    setConfirmSendDrive(false);
  }, [client.id, client.photographer, photographers]);

  // Pesan hasil hilang otomatis
  useEffect(() => {
    if (!pelunasanFeedback) return;
    const t = setTimeout(() => setPelunasanFeedback(null), 7000);
    return () => clearTimeout(t);
  }, [pelunasanFeedback]);

  const handleConfirmVerifyPelunasan = async () => {
    setIsVerifyingPelunasan(true);
    setPelunasanFeedback(null);
    try {
      const res = await onVerifyFullPayment(client.id);
      if (res?.driveResult?.ok) {
        setPelunasanFeedback(
          'PAID status saved & PDF invoice automatically sent to the client\'s Google Drive folder.'
        );
      } else {
        setPelunasanFeedback(
          `PAID status saved & invoice created. ${
            res?.driveResult?.errorMessage ||
            'Connect Google Drive to send it automatically to the client folder.'
          }`
        );
      }
    } finally {
      setIsVerifyingPelunasan(false);
      setConfirmVerifyPelunasan(false);
    }
  };

  const handleConfirmSendDriveOnly = async () => {
    setIsSendingDrive(true);
    setPelunasanFeedback(null);
    try {
      const res = await onSendInvoiceToDrive(client.id);
      if (res.ok) {
        setPelunasanFeedback('PDF invoice sent to the client\'s Google Drive folder.');
      } else {
        setPelunasanFeedback(res.errorMessage || 'Failed to send the invoice to Google Drive.');
      }
    } finally {
      setIsSendingDrive(false);
      setConfirmSendDrive(false);
    }
  };

  const clientTransactions = transactions.filter(
    t => isTransactionOfClient(t, client)
  );

  const statusInfo = getStatusDetails(client.status);
  const paymentBadge = getPaymentBadge(client.payment_status);

  const handleCopyLink = () => {
    const portalUrl = `${window.location.origin}?client_id=${client.client_id_display}`;
    navigator.clipboard.writeText(portalUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyPin = () => {
    if (client.portal_pin_display) {
      navigator.clipboard.writeText(client.portal_pin_display);
      setCopiedPin(true);
      setTimeout(() => setCopiedPin(false), 2000);
    }
  };

  const copyTextToClipboard = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  };

  const handleCopyPhotographerChat = async () => {
    const clientName = client.client_name?.trim() || '-';
    const photoDateText = formatDateIndoLong(client.photo_date);
    const campus = client.campus?.trim() || '-';
    const cleanPhone =
      (client.phone || '').replace(/[^\d+]/g, '') || client.phone?.trim() || '-';
    const photographerName = client.photographer?.trim() || '-';
    const dayDateText = formatDayDateIndoLong(client.photo_date);
    const rawSessionTime = client.session_time?.trim() || '-';
    const sessionTime =
      rawSessionTime === '-' || /\b(WIB|WITA|WIT)\b/i.test(rawSessionTime)
        ? rawSessionTime
        : `${rawSessionTime} WIB`;

    const briefMessage = [
      '*CLIENT DETAILS*',
      `Name : ${clientName}`,
      `Date & Campus : ${photoDateText} & ${campus}`,
      `WA Number : ${cleanPhone}`,
      '',
      '---',
      '',
      '*CHAT FORMAT FOR THE CLIENT*',
      '',
      `Hi ${clientName}! 👋`,
      '',
      `Let me introduce myself, I'm ${photographerName}, a photographer from *Analogi Pict* who will accompany your graduation photo session on:`,
      '',
      `📅 Day, date : ${dayDateText}`,
      `🎓 Campus : ${campus}`,
      `⏰ Time : ${sessionTime}`,
      '',
      'Before the session, there are a few things I\'d like to confirm:',
      '',
      '1. *Meeting point:* Where would you like to meet? Are there specific photo spots you\'d like to visit?',
      '2. *Outfit color:* Could you let me know the color of the outfit you\'ll be wearing?',
      '3. *Photo requests:* Do you have any references or poses you\'d like to try? If so, feel free to send them in this chat.',
      '4. *Photo angle:* Do you prefer your right side, left side, or both?',
      '',
      'If you have any other special requests, don\'t hesitate to let me know.',
      '',
      'Thank you and see you at the photo session! 🤗📸'
    ].join('\n');

    await copyTextToClipboard(briefMessage);
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 2000);
  };

  const handleSaveClientEdit = (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    if (!editForm.client_name.trim() || !editForm.phone.trim() || !editForm.campus.trim()) {
      setEditError('Client name, WhatsApp, and campus are required.');
      return;
    }

    const finalPhotographer =
      editForm.photographer === 'Other (Type Manually)'
        ? editForm.custom_photographer.trim()
        : editForm.photographer === 'Unassigned'
        ? ''
        : editForm.photographer;

    const chosenPackage = packages.find(p => p.id === editForm.package_id);

    onUpdateClient(client.id, {
      client_name: editForm.client_name.trim(),
      phone: editForm.phone.trim(),
      instagram: editForm.instagram.trim(),
      campus: editForm.campus.trim(),
      region_id: editForm.region_id,
      photo_location: editForm.photo_location.trim(),
      photo_date: editForm.photo_date,
      session_time: editForm.session_time.trim(),
      photographer: finalPhotographer,
      package_id: chosenPackage ? chosenPackage.id : client.package_id,
      package_name: chosenPackage ? chosenPackage.name : client.package_name,
      package_price: chosenPackage ? chosenPackage.price : client.package_price,
      total_price: chosenPackage ? chosenPackage.price : client.total_price || client.package_price,
      edit_quota: Number(editForm.edit_quota) || client.edit_quota,
      drive_folder_url: editForm.drive_folder_url.trim(),
      notes: editForm.notes.trim()
    });

    setIsEditingClient(false);
  };

  const targetTotal = client.total_price || client.package_price;
  const remainingBalance = Math.max(0, targetTotal - client.paid_amount);

  // Derive current sequential workflow step label matching screenshots
  const getStageDisplayName = () => {
    switch (client.status) {
      case 'confirmed':
        return '01 Booking Confirmed';
      case 'photo_session':
        return '02 Photo Session';
      case 'file_uploaded':
        return '03 Photo Gallery';
      case 'selection_pending':
      case 'selection_submitted':
        return '04 Photo Selection';
      case 'editing':
        return '05 Editing';
      case 'final_access':
        return '06 Final Access';
      case 'completed':
        return '07 Completed';
      default:
        return statusInfo.label;
    }
  };

  const selectedPhotoCodes =
    client.selected_photo_ids && client.selected_photo_ids.length > 0
      ? client.selected_photo_ids
      : [];

  const sortedPhotoCodes = sortPhotoCodesAscending(
    selectedPhotoCodes.length > 0 ? selectedPhotoCodes : ['AP-0101', 'AP-0102', 'AP-0103']
  );

  const handleCopyPhotoList = async () => {
    const submissionDate = formatDayMonthIndo(client.selection_submitted_at || client.updated_at);
    const listText = [
      `Client name: ${client.client_name}`,
      `Univ: ${client.campus}`,
      `List submitted on: ${submissionDate}`,
      '',
      'Please write the last 3 digits of each file name:',
      ...sortedPhotoCodes.map((code, idx) => `${idx + 1}. ${extractLastThreeDigits(code)}`)
    ].join('\n');

    await copyTextToClipboard(listText);
    setCopiedPhotoList(true);
    setTimeout(() => setCopiedPhotoList(false), 2000);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[520px] lg:w-[560px] bg-[#F4F9FF] border-l border-[#CFE3FA] shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="p-5 border-b border-[#CFE3FA] bg-[#F4F9FF] flex items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold font-mono text-[#1458BA] bg-[#1C73E8]/15 px-2 py-0.5 rounded border border-[#1C73E8]/30">
              {client.order_id}
            </span>
            <span
              className={`px-2 py-0.5 text-xs font-semibold rounded-md border ${statusInfo.badgeBg} ${statusInfo.badgeText} ${statusInfo.badgeBorder}`}
            >
              {statusInfo.label}
            </span>
          </div>
          <h2 className="text-base font-bold text-[#0E2440] truncate">{client.client_name}</h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsEditingClient(!isEditingClient)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors flex items-center gap-1.5 ${
              isEditingClient
                ? 'bg-[#1C73E8] text-[#FFFFFF] border-[#1C73E8]'
                : 'bg-white/84 backdrop-blur-xl text-[#1458BA] hover:bg-[#EAF4FF] border-[#1C73E8]/40'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{isEditingClient ? 'Close Edit' : 'Edit Data'}</span>
          </button>

          <button
            onClick={onClose}
            className="p-2 text-[#435E7E] hover:text-[#0E2440] hover:bg-white/84 backdrop-blur-xl rounded-xl transition-colors"
            aria-label="Close Panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Admin Review Banner: Pengajuan Edit Data dari Portal Klien */}
        {client.fg_workflow?.change_request?.status === 'pending' && (
          <div className="rounded-2xl bg-amber-50/90 backdrop-blur-xl border border-amber-300/80 p-4 space-y-3 text-xs shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Pengajuan Perubahan Data dari Klien</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-900 text-[10px] font-bold uppercase shrink-0">
                Perlu Crosscheck
              </span>
            </div>

            {client.fg_workflow.change_request.reason && (
              <div className="p-2.5 rounded-xl bg-white/85 border border-amber-200 text-[#0E2440]">
                <span className="font-semibold text-amber-800">Alasan Klien: </span>
                {client.fg_workflow.change_request.reason}
              </div>
            )}

            <div className="space-y-1.5 bg-white/85 rounded-xl p-3 border border-[#CFE3FA]">
              {client.fg_workflow.change_request.proposed.photo_date && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Tanggal Foto</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#6C86A6] mr-1.5">
                      {formatDateIndo(client.photo_date)}
                    </span>
                    &rarr; {formatDateIndo(client.fg_workflow.change_request.proposed.photo_date)}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.session_time && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Jam Sesi</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#6C86A6] mr-1.5">
                      {client.session_time}
                    </span>
                    &rarr; {client.fg_workflow.change_request.proposed.session_time}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.campus && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Kampus</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#6C86A6] mr-1.5">{client.campus}</span>
                    &rarr; {client.fg_workflow.change_request.proposed.campus}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.photo_location !== undefined && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Lokasi / Spot</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#6C86A6] mr-1.5">
                      {client.photo_location || '-'}
                    </span>
                    &rarr; {client.fg_workflow.change_request.proposed.photo_location || '-'}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.package_name && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Paket</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#6C86A6] mr-1.5">
                      {client.package_name}
                    </span>
                    &rarr; {client.fg_workflow.change_request.proposed.package_name}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.notes !== undefined && (
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[#435E7E] shrink-0">Catatan</span>
                  <span className="font-semibold text-[#0E2440] text-right">
                    {client.fg_workflow.change_request.proposed.notes || '-'}
                  </span>
                </div>
              )}
            </div>

            <p className="text-[11px] text-amber-800 leading-relaxed">
              Jika disetujui (ACC) dan tanggal/kampus berubah, folder Google Drive klien (beserta JPG, Edited Photos, RAW, &amp; Announcement) akan otomatis dipindahkan ke path tanggal baru tanpa mengubah link Drive.
            </p>

            <input
              type="text"
              value={changeReqAdminNote}
              onChange={e => setChangeReqAdminNote(e.target.value)}
              placeholder="Catatan Admin / alasan penolakan (opsional)..."
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#CFE3FA] text-[#0E2440] placeholder:text-[#6C86A6] text-xs focus:border-[#1C73E8] outline-none"
            />

            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  onApproveChangeRequest?.(client.id, changeReqAdminNote);
                  setChangeReqAdminNote('');
                }}
                className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Setujui (ACC)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onRejectChangeRequest?.(client.id, changeReqAdminNote);
                  setChangeReqAdminNote('');
                }}
                className="min-h-[42px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Tolak</span>
              </button>
            </div>
          </div>
        )}

        {/* Ringkasan Keputusan Pengajuan Perubahan Terakhir + Quick WA */}
        {client.fg_workflow?.change_request &&
          client.fg_workflow.change_request.status !== 'pending' && (
            <div
              className={`rounded-xl px-3.5 py-2.5 border text-xs flex items-center justify-between gap-2 ${
                client.fg_workflow.change_request.status === 'approved'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span className="truncate">
                {client.fg_workflow.change_request.status === 'approved'
                  ? 'Pengajuan perubahan klien terakhir: Disetujui (ACC)'
                  : 'Pengajuan perubahan klien terakhir: Ditolak'}
                {client.fg_workflow.change_request.admin_note
                  ? ` · ${client.fg_workflow.change_request.admin_note}`
                  : ''}
              </span>
              {client.phone && (
                <a
                  href={buildWhatsAppLink(
                    client.phone,
                    client.fg_workflow.change_request.status === 'approved'
                      ? `Halo Kak ${client.client_name}, pengajuan perubahan data sesi foto (${client.order_id}) sudah kami SETUJUI (ACC) ya Kak. Data terbaru sudah diperbarui di Client Portal.${
                          client.fg_workflow.change_request.admin_note
                            ? ` Catatan: ${client.fg_workflow.change_request.admin_note}`
                            : ''
                        }`
                      : `Halo Kak ${client.client_name}, mohon maaf pengajuan perubahan data sesi foto (${client.order_id}) belum dapat kami setujui.${
                          client.fg_workflow.change_request.admin_note
                            ? ` Alasan: ${client.fg_workflow.change_request.admin_note}.`
                            : ''
                        } Silakan balas chat ini agar kita cari solusi jadwal/paket terbaik ya Kak.`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 font-semibold underline hover:opacity-80"
                >
                  Kabari WA
                </a>
              )}
            </div>
          )}

        {/* ================================================================
            ADMIN EDIT CLIENT DATA FORM (Poin 4)
           ================================================================ */}
        {isEditingClient ? (
          <form
            onSubmit={handleSaveClientEdit}
            className="bg-white/84 backdrop-blur-xl border border-[#1C73E8]/50 rounded-2xl p-4 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#CFE3FA]">
              <span className="font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Full Client Data</span>
              </span>
              <span className="font-mono text-[11px] text-[#6C86A6]">{client.order_id}</span>
            </div>

            {editError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-600 rounded-lg text-xs">
                {editError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Client Name *</label>
                <input
                  type="text"
                  value={editForm.client_name}
                  onChange={e => setEditForm({ ...editForm, client_name: e.target.value })}
                  required
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">WhatsApp Number *</label>
                <input
                  type="tel"
                  value={editForm.phone}
                  onChange={e => setEditForm({ ...editForm, phone: e.target.value })}
                  required
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Campus Name *</label>
                <input
                  type="text"
                  value={editForm.campus}
                  onChange={e => setEditForm({ ...editForm, campus: e.target.value })}
                  required
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Instagram</label>
                <input
                  type="text"
                  value={editForm.instagram}
                  onChange={e => setEditForm({ ...editForm, instagram: e.target.value })}
                  placeholder="@username"
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Photo Session Date</label>
                <input
                  type="date"
                  value={editForm.photo_date}
                  onChange={e => setEditForm({ ...editForm, photo_date: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Session Time</label>
                <input
                  type="text"
                  value={editForm.session_time}
                  onChange={e => setEditForm({ ...editForm, session_time: e.target.value })}
                  placeholder="08:30 - 10:00"
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Photographer Assignment</label>
                <select
                  value={editForm.photographer}
                  onChange={e => setEditForm({ ...editForm, photographer: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                >
                  {photographerOptions.map(fg => (
                    <option key={fg} value={fg}>
                      {fg}
                    </option>
                  ))}
                </select>
              </div>

              {editForm.photographer === 'Other (Type Manually)' ? (
                <div className="space-y-1">
                  <label className="text-[#435E7E] font-semibold block">Manual Photographer Name</label>
                  <input
                    type="text"
                    value={editForm.custom_photographer}
                    onChange={e => setEditForm({ ...editForm, custom_photographer: e.target.value })}
                    placeholder="Type photographer name..."
                    className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-[#435E7E] font-semibold block">Region</label>
                  <select
                    value={editForm.region_id}
                    onChange={e =>
                      setEditForm({ ...editForm, region_id: e.target.value as Region })
                    }
                    className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                  >
                    <option value="malang">Malang</option>
                    <option value="surabaya">Surabaya</option>
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Package</label>
                <select
                  value={editForm.package_id}
                  onChange={e => {
                    const pkg = packages.find(p => p.id === e.target.value);
                    setEditForm({
                      ...editForm,
                      package_id: e.target.value,
                      edit_quota: pkg ? pkg.edit_quota : editForm.edit_quota
                    });
                  }}
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                >
                  {packages
                    .filter(p => p.region === editForm.region_id)
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatRupiah(p.price)})
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[#435E7E] font-semibold block">Edit Quota (Photos)</label>
                <input
                  type="number"
                  min={1}
                  value={editForm.edit_quota}
                  onChange={e => setEditForm({ ...editForm, edit_quota: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[#435E7E] font-semibold block">Google Drive Folder Link</label>
                <input
                  type="url"
                  value={editForm.drive_folder_url}
                  onChange={e => setEditForm({ ...editForm, drive_folder_url: e.target.value })}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[#435E7E] font-semibold block">Client Notes</label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={e => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#CFE3FA]">
              <button
                type="button"
                onClick={() => setIsEditingClient(false)}
                className="px-4 py-2 rounded-lg text-[#435E7E] hover:text-[#0E2440] bg-[#F4F9FF] border border-[#CFE3FA]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* ================================================================
                1. SEQUENTIAL PRODUCTION WORKFLOW
               ================================================================ */}
            <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl p-4 space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-[#0E2440]">
                  Sequential Production Workflow
                </h3>
                <p className="text-xs text-[#435E7E]">
                  Current stage:{' '}
                  <strong className="text-[#1458BA]">{getStageDisplayName()}</strong>
                </p>
              </div>

              {/* STAGE 01: Booking Confirmed */}
              {client.status === 'confirmed' && (
                <div className="space-y-2.5 pt-1">
                  <a
                    href={buildWhatsAppLink(
                      client.phone,
                      renderMessageTemplate(messageTemplates.pelunasan_fg_reminder, {
                        client_name: client.client_name,
                        order_id: client.order_id,
                        campus: client.campus,
                        photo_date: formatDateIndo(client.photo_date),
                        session_time: client.session_time,
                        photo_location: client.photo_location,
                        photographer: client.photographer,
                        remaining_balance: formatRupiah(remainingBalance)
                      })
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#0E2440] flex items-center justify-center gap-2 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#1458BA]" />
                    <span>Request Final Payment & Photographer Info (WhatsApp)</span>
                  </a>

                  {client.payment_status !== 'PAID' && (
                    <button
                      type="button"
                      onClick={() => setConfirmVerifyPelunasan(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-600 flex items-center justify-center gap-2 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Verify Final Payment (Mark PAID & Create Invoice)</span>
                    </button>
                  )}

                  <button
                    onClick={() =>
                      onUpdateClient(client.id, {
                        status: 'photo_session'
                      })
                    }
                    className="w-full py-3 px-4 rounded-xl bg-[#E792AE] hover:bg-[#1C73E8] text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <span>Start Photo Session (02 Photo Session)</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* STAGE 02: Photo Session */}
              {client.status === 'photo_session' && (
                <div className="space-y-2.5 pt-1">
                  {client.payment_status !== 'PAID' && (
                    <button
                      type="button"
                      onClick={() => setConfirmVerifyPelunasan(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-600 flex items-center justify-center gap-2 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Verify Final Payment (Mark PAID & Create Invoice)</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      const deadline = new Date();
                      deadline.setDate(deadline.getDate() + 5);
                      onUpdateClient(client.id, {
                        status: 'file_uploaded',
                        file_uploaded: true,
                        selection_deadline: deadline.toISOString().split('T')[0]
                      });
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-[#E792AE] hover:bg-[#1C73E8] text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <span>Session Done → Move to 03 Photo Gallery</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* STAGE 03: Photo Gallery (Tanpa tombol Unlock Drive — langsung aktif untuk klien) */}
              {client.status === 'file_uploaded' && (
                <div className="space-y-3 pt-1">
                  <div className="p-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-xs text-[#435E7E] leading-relaxed">
                    Gallery is already open in <strong className="text-[#1458BA]">Client Portal</strong>. Subfolder{' '}
                    <strong className="text-[#0E2440]">JPG, Edited Photos, & Announcement</strong> set automatically{' '}
                    <strong className="text-[#0E2440]">View Only</strong>, while <strong className="text-emerald-600">RAW</strong> stays{' '}
                    <strong className="text-emerald-600">Editor</strong>. Waiting for the client to click <strong>Choose Photos to Edit</strong>.
                  </div>

                  <button
                    onClick={() => {
                      const deadline = new Date();
                      deadline.setDate(deadline.getDate() + 10);
                      onUpdateClient(client.id, {
                        status: 'editing',
                        selection_submitted: true,
                        selected_photo_ids:
                          selectedPhotoCodes.length > 0
                            ? selectedPhotoCodes
                            : ['AP-0101', 'AP-0102', 'AP-0103', 'AP-0104', 'AP-0105'],
                        selected_photos_count:
                          selectedPhotoCodes.length > 0 ? selectedPhotoCodes.length : 5,
                        selection_submitted_at: new Date().toISOString().split('T')[0],
                        editing_deadline: deadline.toISOString().split('T')[0]
                      });
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#1C73E8]/50 text-[#1458BA] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Finalize Client Selection → Move to 05 Editing</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* STAGE 04: Photo Selection */}
              {(client.status === 'selection_pending' ||
                client.status === 'selection_submitted') && (
                <div className="space-y-3 pt-1">
                  <div className="p-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-xs text-[#435E7E]">
                    {client.selection_submitted ? (
                      <span>
                        The client has submitted their favorite photos in{' '}
                        <strong className="text-[#1458BA]">Client Portal</strong> (
                        <strong className="text-emerald-600 font-mono">
                          {selectedPhotoCodes.length} / {client.edit_quota}
                        </strong>{' '}
                        photos selected). Ready to finalize for Editing.
                      </span>
                    ) : (
                      <span>
                        Waiting for the client to choose favorite photos in{' '}
                        <strong className="text-[#1458BA]">Client Portal</strong> (
                        {selectedPhotoCodes.length} / {client.edit_quota} photos selected).
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      const deadline = new Date();
                      deadline.setDate(deadline.getDate() + 10);
                      onUpdateClient(client.id, {
                        status: 'editing',
                        selection_submitted: true,
                        selected_photo_ids:
                          selectedPhotoCodes.length > 0
                            ? selectedPhotoCodes
                            : ['AP-0101', 'AP-0102', 'AP-0103', 'AP-0104', 'AP-0105'],
                        selected_photos_count:
                          selectedPhotoCodes.length > 0 ? selectedPhotoCodes.length : 5,
                        selection_submitted_at: new Date().toISOString().split('T')[0],
                        editing_deadline: deadline.toISOString().split('T')[0]
                      });
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#1C73E8]/50 text-[#1458BA] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Finalize Client Selection → Move to 05 Editing</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* STAGE 05: Editing */}
              {client.status === 'editing' && (
                <div className="space-y-3 pt-1">
                  <div className="p-3.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#435E7E]">
                        Client's Selected Photo Codes ({sortedPhotoCodes.length} Photos):
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyPhotoList}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1.5 shrink-0 ${
                          copiedPhotoList
                            ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                            : 'bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] text-[#1458BA] border-[#1C73E8]/40'
                        }`}
                        title="Copy the sorted photo list to send to the editor"
                      >
                        {copiedPhotoList ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 text-[#1458BA]" />
                        )}
                        <span>{copiedPhotoList ? 'Copied!' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="p-2.5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA]/70 rounded-lg text-[11px] font-mono text-[#1458BA] space-y-1">
                      <div className="text-[#435E7E]">
                        List submitted on:{' '}
                        <span className="text-[#0E2440] font-semibold">
                          {formatDayMonthIndo(client.selection_submitted_at || client.updated_at)}
                        </span>
                      </div>
                      <ol className="space-y-0.5 pt-1 text-[#0E2440]">
                        {sortedPhotoCodes.map((code, idx) => (
                          <li key={`${code}-${idx}`} className="flex items-center gap-2">
                            <span className="text-[#6C86A6] w-5 text-right">{idx + 1}.</span>
                            <span className="text-[#1458BA] font-bold">
                              {extractLastThreeDigits(code)}
                            </span>
                            <span className="text-[10px] text-[#6C86A6]">({code})</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  <button
                    onClick={() => onFinishEditingAndOpenFinalAccess(client.id)}
                    className="w-full py-3 px-4 rounded-xl bg-[#E792AE] hover:bg-[#1C73E8] text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>EDITING DONE & OPEN FINAL ACCESS</span>
                  </button>
                </div>
              )}

              {/* STAGE 06: Final Access */}
              {client.status === 'final_access' && (
                <div className="space-y-2.5 pt-1">
                  <button
                    onClick={() =>
                      onUpdateClient(client.id, {
                        status: 'completed'
                      })
                    }
                    className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Mark Completed (07 Completed)</span>
                  </button>
                </div>
              )}

              {/* STAGE 07: Completed */}
              {client.status === 'completed' && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-600">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>07 Completed — All Stages Done</span>
                  </div>
                  {client.feedback_rating ? (
                    <div className="pt-1 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-1 text-[#1458BA]">
                          {Array.from({ length: client.feedback_rating }).map((_, idx) => (
                            <Star key={idx} className="w-3.5 h-3.5 fill-[#1C73E8] text-[#1458BA]" />
                          ))}
                          <span className="ml-1 font-mono font-bold">
                            ({client.feedback_rating}/5)
                          </span>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] font-mono bg-[#1C73E8]/15 text-[#1458BA] border border-[#1C73E8]/30 rounded">
                          Vendor & FG:{' '}
                          {client.photographer?.trim() && client.photographer !== 'Unassigned'
                            ? client.photographer
                            : 'Not Set'}
                        </span>
                      </div>
                      {client.feedback_comment && (
                        <p className="text-[#435E7E] italic">"{client.feedback_comment}"</p>
                      )}
                    </div>
                  ) : client.feedback_comment ? (
                    <div className="pt-1 space-y-1 text-xs">
                      <span className="text-[11px] text-[#435E7E] block">
                        Feedback without a star rating:
                      </span>
                      <p className="text-[#0E2440] italic">"{client.feedback_comment}"</p>
                    </div>
                  ) : client.feedback_skipped ? (
                    <p className="text-xs text-[#435E7E]">
                      The client chose to skip the rating & review (Optional).
                    </p>
                  ) : (
                    <p className="text-xs text-[#435E7E]">
                      No review from the client yet (rating is optional).
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Quick Assign FG Banner if empty */}
            {(!client.photographer ||
              client.photographer.trim() === '' ||
              client.photographer === 'Unassigned') && (
              <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-600 flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" />
                    <span>Photographer Not Assigned</span>
                  </span>
                  <span className="text-[10px] font-mono text-amber-600 uppercase">
                    Need Attention
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={quickFg}
                    onChange={e => setQuickFg(e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                  >
                    <option value="">-- Choose Photographer --</option>
                    {photographers.map(fg => (
                      <option key={fg} value={fg}>
                        {fg}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!quickFg}
                    onClick={() => {
                      if (!quickFg) return;
                      onUpdateClient(client.id, { photographer: quickFg });
                      setQuickFg('');
                    }}
                    className="px-3.5 py-2 text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] disabled:opacity-40 rounded-lg transition-colors shrink-0"
                  >
                    Save Photographer
                  </button>
                </div>
              </section>
            )}

            {/* 2. Client Profile & Fast Actions */}
            <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  <span>Client Profile & Contact</span>
                </h3>
                <button
                  type="button"
                  onClick={handleCopyPhotographerChat}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors flex items-center gap-1.5 shrink-0 ${
                    copiedBrief
                      ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                      : 'bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#1458BA] border-[#1C73E8]/35'
                  }`}
                  title="Copy client data & WhatsApp chat format for the photographer"
                >
                  {copiedBrief ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#1458BA]" />
                  )}
                  <span>{copiedBrief ? 'Copied!' : 'Copy Chat Format'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[#6C86A6] block">Campus</span>
                  <span className="text-[#0E2440] font-medium">{client.campus}</span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Operational Region</span>
                  <span className="text-[#0E2440] font-medium uppercase font-mono">
                    {client.region_id}
                  </span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">WhatsApp</span>
                  <a
                    href={buildWhatsAppLink(
                      client.phone,
                      `Hi ${client.client_name}, greetings from Analogi Pict regarding graduation session #${client.order_id}...`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-600 hover:underline flex items-center gap-1 font-mono mt-0.5"
                  >
                    <Phone className="w-3 h-3" />
                    <span>{client.phone}</span>
                  </a>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Instagram</span>
                  <span className="text-[#435E7E] font-mono">{client.instagram || '-'}</span>
                </div>
              </div>
            </section>

            {/* 3. Booking Details */}
            <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>Schedule & Package Details</span>
              </h3>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[#6C86A6] block">Booking Date</span>
                  <span className="text-[#0E2440] font-mono">
                    {formatDateIndo(client.booking_date)}
                  </span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Photo Session Date</span>
                  <span className="text-[#0E2440] font-bold font-mono text-emerald-600">
                    {formatDateIndo(client.photo_date)}
                  </span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Session Time</span>
                  <span className="text-[#0E2440] font-mono">{client.session_time} WIB</span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Photographer</span>
                  <span
                    className={`font-semibold ${
                      client.photographer?.trim() && client.photographer !== 'Unassigned'
                        ? 'text-[#0E2440]'
                        : 'text-amber-600 italic'
                    }`}
                  >
                    {client.photographer?.trim() && client.photographer !== 'Unassigned'
                      ? client.photographer
                      : 'Not Set'}
                  </span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Package Name</span>
                  <span className="text-[#1458BA] font-semibold">{client.package_name}</span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Included Edit Quota</span>
                  <span className="text-[#0E2440] font-mono">{client.edit_quota} Photos</span>
                </div>
              </div>
            </section>

            {/* 4. Payment Summary */}
            <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5" />
                  <span>Payment Status</span>
                </h3>
                <span
                  className={`px-2 py-0.5 text-xs font-bold rounded border ${paymentBadge.badgeBg} ${paymentBadge.badgeText} ${paymentBadge.badgeBorder}`}
                >
                  {paymentBadge.label}
                </span>
              </div>

              <div className="p-3 bg-[#EAF4FF] rounded-lg grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <span className="text-[10px] text-[#6C86A6] uppercase">Total Bill</span>
                  <span className="font-bold text-[#0E2440] block mt-0.5 font-tabular">
                    {formatRupiah(targetTotal)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#6C86A6] uppercase">Verified</span>
                  <span className="font-bold text-emerald-600 block mt-0.5 font-tabular">
                    {formatRupiah(client.paid_amount)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#6C86A6] uppercase">Remaining Balance</span>
                  <span
                    className={`font-bold block mt-0.5 font-tabular ${
                      remainingBalance > 0 ? 'text-amber-600' : 'text-[#6C86A6]'
                    }`}
                  >
                    {formatRupiah(remainingBalance)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] text-[#435E7E] font-semibold block">
                  Client Payment History ({clientTransactions.length}):
                </span>
                {clientTransactions.length === 0 ? (
                  <p className="text-[11px] text-[#6C86A6]">No payments recorded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {clientTransactions.map(tx => (
                      <div
                        key={tx.id}
                        className="p-2 bg-[#EAF4FF] border border-[#CFE3FA] rounded text-xs flex items-center justify-between"
                      >
                        <div>
                          <span className="font-semibold text-[#0E2440]">{tx.type}</span>
                          <span className="text-[10px] text-[#6C86A6] ml-2 font-mono">
                            {formatDateIndo(tx.date)}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-emerald-600">
                          {formatRupiah(tx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {confirmVerifyPelunasan &&
                createPortal(
                  <div
                    className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#3A2631]/35 backdrop-blur-sm"
                    onMouseDown={e => {
                      if (e.target === e.currentTarget && !isVerifyingPelunasan) setConfirmVerifyPelunasan(false);
                    }}
                  >
                    <div className="w-full max-w-md p-6 rounded-2xl bg-white/84 backdrop-blur-xl border border-[#1C73E8]/50 shadow-[0_30px_80px_-20px_rgba(150, 60, 95, 0.18)] space-y-4 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center justify-center w-10 h-10 rounded-full bg-[#1C73E8]/15 border border-[#1C73E8]/40">
                          <CloudUpload className="w-5 h-5 text-[#1458BA]" />
                        </span>
                        <div className="font-bold text-sm text-[#0E2440] leading-snug">
                          Confirm Final Payment & Send Invoice
                        </div>
                      </div>
                      <p className="text-[#B4B8C2] leading-relaxed">
                        Payment status of <strong className="text-[#0E2440]">{client.client_name}</strong>{' '}
                        will be changed to <strong className="text-emerald-600">PAID</strong>, Invoice PDF{' '}
                        <span className="font-mono text-[#1458BA]">{buildInvoiceNumber(client)}</span>{' '}
                        will be created automatically{' '}
                        {isDriveConnected
                          ? 'and sent straight to the client\'s Google Drive folder.'
                          : '(ready to download or send to Drive after signing in to Google Drive).'}
                      </p>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isVerifyingPelunasan}
                          onClick={() => setConfirmVerifyPelunasan(false)}
                          className="px-4 py-2 rounded-lg text-[#435E7E] bg-[#EAF4FF] border border-[#E9CFDA] hover:bg-[#EAF4FF]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isVerifyingPelunasan}
                          onClick={handleConfirmVerifyPelunasan}
                          className="px-4 py-2 rounded-lg font-extrabold text-[#1458BA] bg-[#1C73E8] hover:bg-[#F9CAD8] flex items-center gap-1.5 disabled:opacity-70"
                        >
                          {isVerifyingPelunasan ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isVerifyingPelunasan ? 'Processing...' : 'Yes, Verify as PAID'}</span>
                        </button>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}

              {pelunasanFeedback &&
                createPortal(
                  <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-2rem)] max-w-md px-4 py-3 rounded-xl bg-white/84 backdrop-blur-xl border border-emerald-300 shadow-2xl text-xs text-[#0E2440] flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                    <span className="leading-relaxed">{pelunasanFeedback}</span>
                  </div>,
                  document.body
                )}

              {remainingBalance > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmVerifyPelunasan(true)}
                    className="py-2 px-3 text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Verify Final Payment (PAID)</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNewTransactionModal}
                    className="py-2 px-3 text-xs font-semibold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>Record Manual Installment</span>
                  </button>
                </div>
              )}

              {/* Invoice Pelunasan & Google Drive Sync Card */}
              {(client.payment_status === 'PAID' || client.invoice_number) && (
                <div className="p-3 bg-[#F4F9FF] border border-[#1C73E8]/35 rounded-xl space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#435E7E] block">
                        Official Final Payment Invoice
                      </span>
                      <span className="font-mono font-bold text-[#1458BA]">
                        {buildInvoiceNumber(client)}
                      </span>
                    </div>

                    {client.invoice_drive_status === 'uploaded' ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-600 text-[10px] font-bold">
                        Sent to Drive
                      </span>
                    ) : client.invoice_drive_status === 'error' ? (
                      <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-600 text-[10px] font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Check Drive</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-[#EAF4FF] border border-[#CFE3FA] text-[#435E7E] text-[10px] font-semibold">
                        Ready to Send to Drive
                      </span>
                    )}
                  </div>

                  {client.invoice_drive_error && client.invoice_drive_status === 'error' && (
                    <p className="text-[11px] text-amber-600 leading-relaxed">
                      {client.invoice_drive_error}
                    </p>
                  )}

                  {confirmSendDrive && (
                    <div className="p-2.5 rounded-lg bg-white/84 backdrop-blur-xl border border-[#1C73E8]/40 space-y-2">
                      <p className="text-[11px] text-[#435E7E]">
                        Upload the PDF invoice to the Google Drive folder{' '}
                        <strong className="text-[#0E2440]">{client.client_name}</strong>?
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={isSendingDrive}
                          onClick={() => setConfirmSendDrive(false)}
                          className="px-2.5 py-1 rounded bg-[#F4F9FF] border border-[#CFE3FA] text-[#435E7E]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSendingDrive}
                          onClick={handleConfirmSendDriveOnly}
                          className="px-2.5 py-1 rounded font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] flex items-center gap-1"
                        >
                          {isSendingDrive && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>Send Now</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenInvoicePreview(client)}
                      className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-lg flex items-center gap-1"
                    >
                      <FileText className="w-3 h-3 text-[#1458BA]" />
                      <span>View Invoice</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadInvoicePdf(client, transactions, addons)}
                      className="px-2.5 py-1.5 text-[11px] font-semibold text-[#1458BA] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#1C73E8]/30 rounded-lg flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download PDF</span>
                    </button>

                    {client.invoice_drive_file_url ? (
                      <a
                        href={client.invoice_drive_file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-1"
                      >
                        <span>Open in Drive</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSendDrive(true)}
                        className="px-2.5 py-1.5 text-[11px] font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] rounded-lg flex items-center gap-1"
                      >
                        <CloudUpload className="w-3 h-3" />
                        <span>Send to Drive</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* 5. Drive & Portal Access */}
            <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Google Drive & Client Portal Access</span>
                </h3>
                {!isPlaceholderDriveFolder(client.drive_folder_url) && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-600 text-[10px] font-bold">
                    Active Drive Folder
                  </span>
                )}
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="p-3 bg-[#EAF4FF] rounded-lg space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[#6C86A6] block text-[10px] uppercase">
                        Main Drive Path Structure
                      </span>
                      <span className="font-mono text-[#1458BA] text-[11px] break-all block mt-0.5">
                        {client.drive_folder_path || buildClientDrivePathParts(client).fullPath}
                      </span>
                    </div>
                    <a
                      href={client.drive_folder_url || 'https://drive.google.com'}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 text-xs font-medium text-[#1458BA] bg-[#1C73E8]/15 hover:bg-[#1C73E8]/25 border border-[#1C73E8]/30 rounded-lg flex items-center gap-1 shrink-0"
                    >
                      <span>Open Drive</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* 4 Subfolder Status / Direct Links */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 border-t border-[#CFE3FA]/70 text-[10px]">
                    {client.drive_jpg_folder_url ? (
                      <a
                        href={client.drive_jpg_folder_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-1 rounded bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-between gap-1 truncate"
                      >
                        <span className="truncate font-semibold">JPG</span>
                        <ExternalLink className="w-2.5 h-2.5 text-[#1458BA] shrink-0" />
                      </a>
                    ) : (
                      <div className="px-2 py-1 rounded bg-[#F4F9FF]/70 border border-[#CFE3FA]/60 text-[#435E7E] truncate">
                        JPG (FG)
                      </div>
                    )}

                    {client.drive_edited_folder_url ? (
                      <a
                        href={client.drive_edited_folder_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-1 rounded bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-between gap-1 truncate"
                      >
                        <span className="truncate font-semibold">Edited Photos</span>
                        <ExternalLink className="w-2.5 h-2.5 text-[#1458BA] shrink-0" />
                      </a>
                    ) : (
                      <div className="px-2 py-1 rounded bg-[#F4F9FF]/70 border border-[#CFE3FA]/60 text-[#435E7E] truncate">
                        Edited Photos
                      </div>
                    )}

                    {client.drive_announcement_folder_url ? (
                      <a
                        href={client.drive_announcement_folder_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-1 rounded bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-between gap-1 truncate"
                      >
                        <span className="truncate font-semibold">
                          Announcement
                          {typeof client.drive_announcement_mirrored_count === 'number'
                            ? ` (${client.drive_announcement_mirrored_count})`
                            : ''}
                        </span>
                        <ExternalLink className="w-2.5 h-2.5 text-[#1458BA] shrink-0" />
                      </a>
                    ) : (
                      <div className="px-2 py-1 rounded bg-[#F4F9FF]/70 border border-[#CFE3FA]/60 text-[#435E7E] truncate">
                        Announcement
                      </div>
                    )}

                    {client.drive_raw_folder_url ? (
                      <a
                        href={client.drive_raw_folder_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-between gap-1 truncate"
                        title="RAW Subfolder (Editor — for photographer RAW uploads)"
                      >
                        <span className="truncate font-semibold">RAW</span>
                        <ExternalLink className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                      </a>
                    ) : (
                      <div className="px-2 py-1 rounded bg-[#F4F9FF]/70 border border-[#CFE3FA]/60 text-[#435E7E] truncate">
                        RAW (FG)
                      </div>
                    )}
                  </div>
                </div>

                {/* Portal ID & PIN */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-3 bg-[#EAF4FF] rounded-lg">
                    <span className="text-[#6C86A6] block text-[10px] uppercase">
                      Portal Client ID (3 Digits)
                    </span>
                    <span className="font-mono text-base font-extrabold text-[#1458BA]">
                      {client.client_id_display || client.order_id.substring(3, 6)}
                    </span>
                  </div>

                  <div className="p-3 bg-[#EAF4FF] rounded-lg flex items-center justify-between">
                    <div>
                      <span className="text-[#6C86A6] block text-[10px] uppercase">
                        Access PIN (5 Digits)
                      </span>
                      <span className="font-mono text-base font-bold text-emerald-600">
                        {client.portal_pin_display || '1201'}
                      </span>
                    </div>
                    <button
                      onClick={handleCopyPin}
                      className="px-2 py-1 text-xs font-medium text-[#435E7E] hover:text-[#0E2440] bg-[#DCEEFF] rounded-lg flex items-center gap-1"
                    >
                      {copiedPin ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedPin ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-2">
                  <button
                    onClick={handleCopyLink}
                    className="flex-1 py-2 px-3 text-xs font-medium text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#1458BA]" />
                    )}
                    <span>{copiedLink ? 'Link Copied' : 'Copy Portal Link'}</span>
                  </button>

                  <button
                    onClick={() => onOpenClientPortalPreview(client.id)}
                    className="py-2 px-3 text-xs font-semibold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                    title="Open the Client Portal directly without entering the ID & PIN"
                  >
                    <span>Open Portal</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </section>

            {/* Alur Kerja FG (Calendar & cek RAW) */}
            {onMarkRawComplete && onCheckRawNow && (
              <FgWorkflowSection
                client={client}
                photographerProfiles={photographerProfiles}
                isDriveConnected={isDriveConnected}
                onMarkRawComplete={onMarkRawComplete}
                onCheckRawNow={onCheckRawNow}
              />
            )}

            {/* 6. Notes */}
            <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>Special Client Notes</span>
              </h3>
              <p className="text-xs text-[#435E7E] leading-relaxed italic bg-[#EAF4FF] p-2.5 rounded-lg border border-[#CFE3FA]/50">
                {client.notes || 'No special notes.'}
              </p>
            </section>

            {/* 7. Delete Client Zone */}
            <section className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-rose-600 block">Delete Client Data</span>
                <span className="text-[11px] text-[#435E7E] block">
                  Permanently removes this client from the Main Database.
                </span>
              </div>

              {confirmDeleteClient ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onDeleteClient(client.id)}
                    className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors"
                  >
                    Yes, Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteClient(false)}
                    className="px-3 py-1.5 text-xs font-medium text-[#435E7E] bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteClient(true)}
                  className="px-3 py-2 text-xs font-bold text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 rounded-xl transition-colors flex items-center gap-1.5 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Client</span>
                </button>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
