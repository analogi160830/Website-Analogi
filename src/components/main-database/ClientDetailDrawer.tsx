import React, { useState, useEffect, useMemo } from 'react';
import { isTransactionOfClient } from '../../utils/transactions';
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
  AlertTriangle,
  ChevronDown,
  Clock,
  Pencil,
  RotateCcw,
  Flag,
  Mail,
  GraduationCap,
  Package,
  CreditCard,
  Activity,
  ClipboardList
} from 'lucide-react';
import {
  ActivityLogItem,
  AddOnItem,
  BookingStatus,
  ClientBooking,
  ClientSessionItem,
  Transaction,
  PackagePlan,
  Region,
  MessageTemplates,
  PhotographerProfiles
} from '../../types';
import { FgWorkflowSection } from './FgWorkflowSection';
import { ClientEmailNotificationsCard } from './ClientEmailNotificationsCard';
import { SessionTimePicker } from '../common/SessionTimePicker';
import { buildEditListText, buildFgBriefText } from '../../utils/fgMessages';
import {
  buildClientDrivePathParts,
  isPlaceholderDriveFolder,
  type DriveUploadResult
} from '../../services/googleDriveAuth';
import { buildInvoiceNumber, downloadInvoicePdf } from '../../utils/invoiceGenerator';
import {
  formatRupiah,
  formatDateIndo,
  formatDayMonthIndo,
  extractLastThreeDigits,
  sortPhotoCodesAscending,
  getStatusDetails,
  getPaymentBadge,
  buildWhatsAppLink,
  renderMessageTemplate
} from '../../utils/formatters';
import { BRAND } from '../../config/brand';
import { supabase } from '../../lib/supabase';

type DrawerSectionKey =
  | 'stage'
  | 'email'
  | 'delete'
  | 'fg'
  | 'profile'
  | 'schedule'
  | 'payment'
  | 'drive'
  | 'portal'
  | 'activity'
  | 'notes';

interface ClientDetailDrawerProps {
  client: ClientBooking;
  transactions: Transaction[];
  logs?: ActivityLogItem[];
  packages: PackagePlan[];
  addons: AddOnItem[];
  photographers: string[];
  photographerProfiles?: PhotographerProfiles;
  onMarkRawComplete?: (clientId: string) => void;
  onCheckRawNow?: (clientId: string) => void;
  messageTemplates: MessageTemplates;
  isDriveConnected: boolean;
  onClose: () => void;
  onUpdateClient: (clientId: string, updates: Partial<ClientBooking>) => void;
  onSendClientEmail?: (clientId: string, stage: import('../../types').ClientEmailStage) => Promise<import('../../types').EmailNotificationLog | null>;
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
}

export const ClientDetailDrawer: React.FC<ClientDetailDrawerProps> = ({
  client,
  transactions,
  logs = [],
  packages,
  addons,
  photographers,
  photographerProfiles = {},
  onMarkRawComplete,
  onCheckRawNow,
  messageTemplates,
  isDriveConnected,
  onClose,
  onUpdateClient,
  onSendClientEmail,
  onApproveChangeRequest,
  onRejectChangeRequest,
  onDeleteClient,
  onFinishEditingAndOpenFinalAccess,
  onVerifyFullPayment,
  onSendInvoiceToDrive,
  onOpenInvoicePreview,
  onOpenNewTransactionModal,
  onOpenClientPortalPreview
}) => {
  const sortedPhotographers = [...photographers].sort((a, b) =>
    a.trim().localeCompare(b.trim(), 'id', { sensitivity: 'base' })
  );
  const photographerOptions = [
    'Unassigned',
    ...sortedPhotographers,
    'Other (Type Manually)'
  ];
  // Menu ikon ala Gojek: hanya satu bagian yang terbuka pada satu waktu
  const [activeSection, setActiveSection] = useState<DrawerSectionKey | null>(null);
  const isSectionOpen = (key: DrawerSectionKey) => activeSection === key;
  const toggleSection = (key: DrawerSectionKey) =>
    setActiveSection(prev => (prev === key ? null : key));

  const [copiedPortalChat, setCopiedPortalChat] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedPhotoList, setCopiedPhotoList] = useState(false);
  const [isPhotoListOpen, setIsPhotoListOpen] = useState(false);
  const [isEditingDeadline, setIsEditingDeadline] = useState(false);
  const [deadlineDraft, setDeadlineDraft] = useState(client.editing_deadline || '');
  const [confirmDeleteClient, setConfirmDeleteClient] = useState(false);
  const [confirmVerifyPelunasan, setConfirmVerifyPelunasan] = useState(false);
  const [isVerifyingPelunasan, setIsVerifyingPelunasan] = useState(false);
  const [pelunasanFeedback, setPelunasanFeedback] = useState<string | null>(null);
  const [confirmSendDrive, setConfirmSendDrive] = useState(false);
  const [isSendingDrive, setIsSendingDrive] = useState(false);
  const [changeReqAdminNote, setChangeReqAdminNote] = useState('');

  // Reset all accordions and inline edit states whenever admin switches client
  useEffect(() => {
    setActiveSection(null);
    setIsEditingClient(false);
  }, [client.id]);

  useEffect(() => {
    setCopiedPortalChat(false);
    setIsPhotoListOpen(false);
    setIsEditingDeadline(false);
    setDeadlineDraft(client.editing_deadline || '');
  }, [client.id, client.editing_deadline]);

  // Chronological per-client activity log combining system logs + client milestones
  const clientActivityTimeline = useMemo(() => {
    type TimelineEntry = {
      id: string;
      timeMs: number;
      timeLabel: string;
      title: string;
      desc: string;
      tone: 'default' | 'green' | 'amber';
    };

    const fmtTs = (iso?: string) => {
      if (!iso) return '-';
      const d = new Date(iso);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    };

    const items: TimelineEntry[] = [];
    const seenKeys = new Set<string>();

    const matchingLogs = logs.filter(
      l =>
        (l.client_id && l.client_id === client.id) ||
        (l.client_name &&
          client.client_name &&
          l.client_name.trim().toLowerCase() === client.client_name.trim().toLowerCase()) ||
        (l.details && client.order_id && l.details.includes(client.order_id))
    );

    matchingLogs.forEach(l => {
      const ms = l.timestamp ? new Date(l.timestamp).getTime() : 0;
      const key = `${l.action}|${l.details}|${Math.floor(ms / 60000)}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      const lower = `${l.action} ${l.details}`.toLowerCase();
      const tone: 'default' | 'green' | 'amber' =
        lower.includes('paid') || lower.includes('done') || lower.includes('send list')
          ? 'green'
          : lower.includes('review') || lower.includes('rating') || lower.includes('bintang')
          ? 'amber'
          : 'default';
      items.push({
        id: `log-${l.id}`,
        timeMs: Number.isFinite(ms) ? ms : 0,
        timeLabel: fmtTs(l.timestamp),
        title: l.action,
        desc: l.details || l.actor || '',
        tone
      });
    });

    // Synthesize key milestones if not already present in logs
    if (client.booking_date) {
      const ms = new Date(`${client.booking_date}T09:00:00`).getTime();
      const hasBooking = items.some(i =>
        `${i.title} ${i.desc}`.toLowerCase().includes('booking') ||
        `${i.title} ${i.desc}`.toLowerCase().includes('reservasi')
      );
      if (!hasBooking) {
        items.push({
          id: 'ms-booking',
          timeMs: Number.isFinite(ms) ? ms : 0,
          timeLabel: formatDateIndo(client.booking_date),
          title: 'Reservation Form Submitted / Booking Received',
          desc: `${client.package_name} (${client.campus}) · DP ${formatRupiah(client.paid_amount)}`,
          tone: 'default'
        });
      }
    }

    if (client.fg_workflow?.gcal_session?.synced_at) {
      const ms = new Date(client.fg_workflow.gcal_session!.synced_at).getTime();
      items.push({
        id: 'ms-gcal',
        timeMs: Number.isFinite(ms) ? ms : 0,
        timeLabel: fmtTs(client.fg_workflow.gcal_session!.synced_at),
        title: 'Google Calendar Invite Sent to Photographer',
        desc: client.photographer || 'Photographer Team',
        tone: 'default'
      });
    }

    if (client.payment_status === 'PAID') {
      const hasLunas = items.some(i =>
        `${i.title} ${i.desc}`.toLowerCase().includes('paid')
      );
      if (!hasLunas) {
        const ms = client.invoice_issued_at ? new Date(client.invoice_issued_at).getTime() : 0;
        items.push({
          id: 'ms-lunas',
          timeMs: Number.isFinite(ms) ? ms : 0,
          timeLabel: client.invoice_issued_at ? formatDateIndo(client.invoice_issued_at) : 'Verified',
          title: 'Final Payment Verified (PAID)',
          desc: `Total paid ${formatRupiah(client.paid_amount)}${client.invoice_number ? ` · ${client.invoice_number}` : ''}`,
          tone: 'green'
        });
      }
    }

    if (client.selected_photo_ids && client.selected_photo_ids.length > 0) {
      const hasList = items.some(i =>
        `${i.title} ${i.desc}`.toLowerCase().includes('list') ||
        `${i.title} ${i.desc}`.toLowerCase().includes('choose photos')
      );
      if (!hasList) {
        const ms = client.selection_submitted_at ? new Date(client.selection_submitted_at).getTime() : 0;
        items.push({
          id: 'ms-selection',
          timeMs: Number.isFinite(ms) ? ms : 0,
          timeLabel: client.selection_submitted_at ? fmtTs(client.selection_submitted_at) : 'Via Client Portal',
          title: `Edit List Submitted (${client.selected_photo_ids.length} Photos)`,
          desc: `Photo codes chosen via the Client Portal`,
          tone: 'green'
        });
      }
    }

    if (client.feedback_rating && client.feedback_rating > 0) {
      const hasReview = items.some(i =>
        `${i.title} ${i.desc}`.toLowerCase().includes('rating') ||
        `${i.title} ${i.desc}`.toLowerCase().includes('review')
      );
      if (!hasReview) {
        const stars = '★'.repeat(client.feedback_rating) + '☆'.repeat(Math.max(0, 5 - client.feedback_rating));
        items.push({
          id: 'ms-review',
          timeMs: Date.now(),
          timeLabel: 'Client Review',
          title: `Rated ${stars} (${client.feedback_rating}/5)`,
          desc: client.feedback_comment ? `"${client.feedback_comment}"` : 'No written comment',
          tone: 'amber'
        });
      }
    }

    return items.sort((a, b) => b.timeMs - a.timeMs);
  }, [logs, client]);

  // Full Admin Edit Mode state
  const [isEditingClient, setIsEditingClient] = useState(false);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState({
    status: client.status as BookingStatus,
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
    selected_addons: Array.isArray(client.selected_addons) ? [...client.selected_addons] : ([] as string[]),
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
      status: client.status,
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
      selected_addons: Array.isArray(client.selected_addons) ? [...client.selected_addons] : [],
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
  }, [client.id, client.status, client.photographer, photographers]);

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

  const handleCopyPortalMessage = async () => {
    const portalId =
      client.client_id_display || client.order_id.match(/^[A-Z]+(\d{3})/i)?.[1] || client.order_id;
    const portalPin = client.portal_pin_display || '-';
    const portalUrl = `${window.location.origin}/?portal=1`;
    const message = [
      `Hi ${client.client_name}, selamat wisuda! 🎓🥳`,
      `Terima kasih banyak sudah mempercayakan momen spesial ini kepada ${BRAND.name}. Kami mohon maaf apabila ada kekurangan selama sesi pemotretan berlangsung. 😊🙏`,
      '',
      `Hasil foto Kakak sudah siap dan bisa diakses melalui link berikut ya:`,
      `👉 ${portalUrl}`,
      '',
      `ID : ${portalId}`,
      `PIN : ${portalPin}`,
      '',
      `Semoga hasilnya sesuai harapan dan bisa jadi kenangan yang berkesan. Kalau berkenan, jangan lupa tag kami saat upload di media sosial, kami akan senang sekali lihat postingannya. 🤗`,
      '',
      `Kalau ada permintaan khusus lainnya, jangan ragu kabari kami ya.`,
      `Salam hangat, Tim ${BRAND.name} 💛`,
      BRAND.hashtag
    ].join('\n');

    await copyTextToClipboard(message);
    setCopiedPortalChat(true);
    setTimeout(() => setCopiedPortalChat(false), 2200);
  };

  const handleCopyPhotographerChat = async () => {
    const briefMessage = buildFgBriefText(
      client,
      client.photographer?.trim() || '-',
      messageTemplates.fg_h1_client_reminder
    );
    await copyTextToClipboard(briefMessage);
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 2000);
  };

  const editChosenPackage = packages.find(p => p.id === editForm.package_id);
  const editPackageChanged = editForm.package_id !== client.package_id;
  const editBasePackagePrice =
    editPackageChanged && editChosenPackage
      ? editChosenPackage.price
      : client.package_price || editChosenPackage?.price || 0;

  const editAddonsTotal = editForm.selected_addons.reduce((sum, addonName) => {
    const matched = addons.find(a => a.name === addonName);
    return sum + (matched?.price ?? 0);
  }, 0);

  const editComputedTotal = editBasePackagePrice + editAddonsTotal;

  const getEditAddonCount = (addonName: string) =>
    editForm.selected_addons.filter(name => name === addonName).length;

  const handleIncrementEditAddon = (addon: AddOnItem) => {
    setEditForm(prev => ({
      ...prev,
      selected_addons: [...prev.selected_addons, addon.name],
      edit_quota:
        addon.edit_quota_addition && addon.edit_quota_addition > 0
          ? Math.max(1, (Number(prev.edit_quota) || 0) + addon.edit_quota_addition)
          : prev.edit_quota
    }));
  };

  const handleDecrementEditAddon = (addonName: string, quotaDelta = 0) => {
    setEditForm(prev => {
      const idx = prev.selected_addons.lastIndexOf(addonName);
      if (idx === -1) return prev;
      const nextAddons = [...prev.selected_addons];
      nextAddons.splice(idx, 1);
      return {
        ...prev,
        selected_addons: nextAddons,
        edit_quota:
          quotaDelta > 0
            ? Math.max(1, (Number(prev.edit_quota) || 1) - quotaDelta)
            : prev.edit_quota
      };
    });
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

    const statusChanged = editForm.status !== client.status;
    const nextPaymentStatus =
      client.paid_amount >= editComputedTotal && editComputedTotal > 0 ? 'PAID' : 'DP';

    onUpdateClient(client.id, {
      ...(statusChanged
        ? {
            status: editForm.status,
            editing_finished:
              editForm.status === 'final_access' || editForm.status === 'completed'
          }
        : {}),
      client_name: editForm.client_name.trim(),
      phone: editForm.phone.trim(),
      instagram: editForm.instagram.trim(),
      campus: editForm.campus.trim(),
      region_id: editForm.region_id,
      photo_location: editForm.photo_location.trim(),
      photo_date: editForm.photo_date,
      session_time: editForm.session_time.trim(),
      photographer: finalPhotographer,
      package_id: editPackageChanged && editChosenPackage ? editChosenPackage.id : client.package_id,
      package_name:
        editPackageChanged && editChosenPackage ? editChosenPackage.name : client.package_name,
      package_price: editBasePackagePrice,
      selected_addons: editForm.selected_addons,
      total_price: editComputedTotal,
      payment_status: nextPaymentStatus,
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
    const listText = buildEditListText({
      clientName: client.client_name,
      campus: client.campus,
      submittedAt: client.selection_submitted_at || client.updated_at,
      codes: sortedPhotoCodes
    });

    await copyTextToClipboard(listText);
    setCopiedPhotoList(true);
    setTimeout(() => setCopiedPhotoList(false), 2000);
  };

  return (
    <div className="fixed inset-y-0 right-0 sm:inset-y-3 sm:right-3 z-[60] w-full sm:w-[500px] lg:w-[540px] sm:rounded-[28px] bg-[linear-gradient(180deg,#FFFFFF_0%,#F7FBFF_100%)] border border-[#CFE3FA] shadow-[0_28px_64px_-18px_rgba(14,36,64,0.38)] flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
      {/* Header: hanya data inti klien */}
      <div className="px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] sm:pt-5 border-b border-[#DCEBFA] bg-[linear-gradient(180deg,#EAF4FF,#F7FBFF)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11.5px] font-semibold font-mono text-[#6C86A6]">{client.order_id}</span>
            <h2 className="text-[20px] font-bold text-[#0E2440] leading-tight truncate mt-0.5">{client.client_name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center text-[#0E2440] bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-full transition-colors cursor-pointer shrink-0"
            aria-label="Close Panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-3 space-y-2 text-[13.5px] text-[#0E2440]">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-[#1C73E8] shrink-0" aria-hidden="true" />
            <span>
              {client.photo_date ? formatDateIndo(client.photo_date) : 'Date not set'}
              <span className="text-[#6C86A6]"> · {client.session_time || 'Time not set'}</span>
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <GraduationCap className="w-4 h-4 text-[#1C73E8] shrink-0" aria-hidden="true" />
            <span className="truncate">{client.campus || '-'}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Package className="w-4 h-4 text-[#1C73E8] shrink-0" aria-hidden="true" />
            <span className="truncate">{client.package_name || '-'}</span>
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 pt-3.5 pb-[max(96px,calc(env(safe-area-inset-bottom)+84px))] sm:px-5 sm:pt-4 space-y-3">
        {/* Admin Review Banner: Pengajuan Edit Data dari Portal Klien */}
        {client.fg_workflow?.change_request?.status === 'pending' && (
          <div className="rounded-2xl bg-amber-50 border border-amber-500/45 p-4 space-y-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Client Change Request</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-[#0E2440] text-[10px] font-bold uppercase">
                Needs a Crosscheck
              </span>
            </div>

            {client.fg_workflow.change_request.reason && (
              <div className="p-2.5 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] text-[#0E2440]">
                <span className="font-semibold text-[#0E2440]">Client's reason: </span>
                {client.fg_workflow.change_request.reason}
              </div>
            )}

            <div className="space-y-1.5 bg-white/85 rounded-xl p-3 border border-[#CFE3FA]">
              {client.fg_workflow.change_request.proposed.photo_date && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Photo Date</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#435E7E] mr-1.5">
                      {formatDateIndo(client.photo_date)}
                    </span>
                    &rarr; {formatDateIndo(client.fg_workflow.change_request.proposed.photo_date)}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.session_time && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Session Time</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#435E7E] mr-1.5">
                      {client.session_time}
                    </span>
                    &rarr; {client.fg_workflow.change_request.proposed.session_time}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.campus && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Campus</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#435E7E] mr-1.5">{client.campus}</span>
                    &rarr; {client.fg_workflow.change_request.proposed.campus}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.photo_location !== undefined && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Location / Spot</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#435E7E] mr-1.5">
                      {client.photo_location || '-'}
                    </span>
                    &rarr; {client.fg_workflow.change_request.proposed.photo_location || '-'}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.package_name && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#435E7E]">Package</span>
                  <span className="font-semibold text-[#0E2440]">
                    <span className="line-through text-[#435E7E] mr-1.5">
                      {client.package_name}
                    </span>
                    &rarr; {client.fg_workflow.change_request.proposed.package_name}
                  </span>
                </div>
              )}
              {client.fg_workflow.change_request.proposed.notes !== undefined && (
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[#435E7E] shrink-0">Notes</span>
                  <span className="font-semibold text-[#0E2440] text-right">
                    {client.fg_workflow.change_request.proposed.notes || '-'}
                  </span>
                </div>
              )}
            </div>

            <p className="text-[11px] text-[#435E7E] leading-relaxed">
              If approved and the date/campus changes, the client's Google Drive folder (with JPG, Edited Photos, RAW, &amp; Announcement) moves to the new date path automatically. The Drive link stays the same.
            </p>

            <input
              type="text"
              value={changeReqAdminNote}
              onChange={e => setChangeReqAdminNote(e.target.value)}
              placeholder="Admin note / reason for declining (optional)..."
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
                <span>Approve</span>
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
                <span>Reject</span>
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
                  ? 'bg-[#EAF4FF] border-[#CFE3FA] text-[#0E2440]'
                  : 'bg-rose-50 border-rose-500/30 text-rose-700'
              }`}
            >
              <span className="truncate">
                {client.fg_workflow.change_request.status === 'approved'
                  ? 'Latest client change request: Approved'
                  : 'Latest client change request: Declined'}
                {client.fg_workflow.change_request.admin_note
                  ? ` · ${client.fg_workflow.change_request.admin_note}`
                  : ''}
              </span>
              {client.phone && (
                <a
                  href={buildWhatsAppLink(
                    client.phone,
                    client.fg_workflow.change_request.status === 'approved'
                      ? `Hi ${client.client_name}, pengajuan perubahan data sesi foto (${client.order_id}) sudah kami SETUJUI ya Kak. Data terbaru sudah diperbarui di Client Portal.${
                          client.fg_workflow.change_request.admin_note
                            ? ` Catatan: ${client.fg_workflow.change_request.admin_note}`
                            : ''
                        }`
                      : `Hi ${client.client_name}, mohon maaf pengajuan perubahan data sesi foto (${client.order_id}) belum dapat kami setujui.${
                          client.fg_workflow.change_request.admin_note
                            ? ` Alasan: ${client.fg_workflow.change_request.admin_note}.`
                            : ''
                        } Silakan balas chat ini agar kita cari solusi jadwal/paket terbaik ya Kak.`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 font-semibold underline hover:opacity-80"
                >
                  Notify on WhatsApp
                </a>
              )}
            </div>
          )}
        {/* Menu ikon: isi tiap bagian baru muncul setelah ikonnya diklik */}
        {(() => {
          const hasFg = Boolean(client.photographer?.trim() && client.photographer !== 'Unassigned');
          const emailSent = (['booking_confirmed', 'pelunasan', 'foto_siap', 'edit_selesai'] as const).filter(
            k => client.fg_workflow?.email_logs?.[k]?.status === 'sent'
          ).length;
          const hasEmail = Boolean((client.email || client.fg_workflow?._client_email || '').trim());
          const balance = Math.max(0, (client.total_price || client.package_price || 0) - (client.paid_amount || 0));
          const hasDrive = Boolean(
            client.drive_folder_url && !client.drive_folder_url.includes('analogi-placeholder-')
          );
          const tiles: Array<{
            key: DrawerSectionKey | 'edit';
            label: string;
            sub: string;
            icon: React.ReactNode;
            badge?: string;
            badgeTone?: 'warn' | 'info';
            tone?: 'danger';
            hidden?: boolean;
          }> = [
            { key: 'stage', label: 'Stage', sub: statusInfo.label.replace(/^0?\d+\s*/, ''), icon: <Flag className="w-6 h-6" /> },
            {
              key: 'fg',
              label: 'Photographer',
              sub: hasFg ? client.photographer : 'Unassigned',
              icon: <Camera className="w-6 h-6" />,
              badge: hasFg ? undefined : '!',
              badgeTone: 'warn',
              hidden: !(onMarkRawComplete && onCheckRawNow)
            },
            {
              key: 'payment',
              label: 'Payment',
              sub: client.payment_status === 'PAID' ? 'Paid' : `${formatRupiah(balance)} left`,
              icon: <CreditCard className="w-6 h-6" />,
              badge: client.payment_status === 'PAID' ? undefined : 'DP',
              badgeTone: 'warn'
            },
            {
              key: 'email',
              label: 'Email',
              sub: hasEmail ? `${emailSent}/4 sent` : 'Not set',
              icon: <Mail className="w-6 h-6" />,
              hidden: !onSendClientEmail
            },
            { key: 'schedule', label: 'Booking', sub: 'Sessions & package', icon: <ClipboardList className="w-6 h-6" /> },
            { key: 'drive', label: 'Drive', sub: hasDrive ? 'Connected' : 'Not set', icon: <FolderOpen className="w-6 h-6" /> },
            { key: 'portal', label: 'Portal', sub: 'ID & PIN', icon: <ExternalLink className="w-6 h-6" /> },
            { key: 'profile', label: 'Profile', sub: 'Contact', icon: <User className="w-6 h-6" /> },
            {
              key: 'activity',
              label: 'Activity',
              sub: 'Log',
              icon: <Activity className="w-6 h-6" />,
              badge: clientActivityTimeline.length > 0 ? String(clientActivityTimeline.length) : undefined,
              badgeTone: 'info'
            },
            { key: 'notes', label: 'Notes', sub: client.notes?.trim() ? 'Has notes' : 'Empty', icon: <FileText className="w-6 h-6" /> },
            { key: 'edit', label: 'Edit data', sub: isEditingClient ? 'Editing' : 'All fields', icon: <Edit3 className="w-6 h-6" /> },
            { key: 'delete', label: 'Delete', sub: 'Remove client', icon: <Trash2 className="w-6 h-6" />, tone: 'danger' }
          ];
          return (
            <div className="grid grid-cols-4 gap-x-1.5 gap-y-4 pt-1 pb-1">
              {tiles
                .filter(t => !t.hidden)
                .map(t => {
                  const isActive = t.key === 'edit' ? isEditingClient : activeSection === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      data-no-scale
                      aria-pressed={isActive}
                      onClick={() => {
                        if (t.key === 'edit') {
                          setActiveSection(null);
                          setIsEditingClient(prev => !prev);
                          return;
                        }
                        setIsEditingClient(false);
                        toggleSection(t.key);
                      }}
                      className="group flex flex-col items-center gap-1.5 rounded-2xl py-1 cursor-pointer min-w-0"
                    >
                      <span className="relative">
                        <span
                          className={`w-[54px] h-[54px] rounded-[16px] flex items-center justify-center transition-colors ${
                            t.tone === 'danger'
                              ? isActive
                                ? 'bg-rose-600 text-white'
                                : 'bg-rose-50 text-rose-600 group-hover:bg-rose-100'
                              : isActive
                              ? 'bg-[#1C73E8] text-white'
                              : 'bg-[#EAF4FF] text-[#1C73E8] group-hover:bg-[#DCEEFF]'
                          }`}
                        >
                          {t.icon}
                        </span>
                        {t.badge && (
                          <span
                            className={`absolute -top-1.5 -right-2 min-w-[20px] h-[18px] px-1.5 rounded-full border text-[10px] font-bold flex items-center justify-center ${
                              t.badgeTone === 'warn'
                                ? 'bg-amber-50 border-amber-200 text-amber-700'
                                : 'bg-white border-[#CFE3FA] text-[#1458BA]'
                            }`}
                          >
                            {t.badge}
                          </span>
                        )}
                      </span>
                      <span className="text-[12.5px] font-semibold text-[#0E2440] leading-tight text-center">{t.label}</span>
                      <span className="text-[11px] text-[#6C86A6] leading-tight text-center truncate max-w-full px-1 -mt-0.5">
                        {t.sub}
                      </span>
                    </button>
                  );
                })}
            </div>
          );
        })()}

        {!isEditingClient && !activeSection && (
          <p className="text-center text-[12px] text-[#6C86A6] pb-1">Tap an icon to see its details</p>
        )}

        {/* ================================================================
            ADMIN EDIT CLIENT DATA FORM (Poin 4)
           ================================================================ */}
        {isEditingClient ? (
          <form
            onSubmit={handleSaveClientEdit}
            className="bg-white border border-[#CFE3FA] rounded-2xl p-4 space-y-4 text-xs"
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
                <SessionTimePicker
                  compact
                  value={editForm.session_time}
                  onChange={val => setEditForm({ ...editForm, session_time: val })}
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

              <div className="space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[#435E7E] font-semibold block">
                    Service Add-ons (Extra Time, etc.)
                  </label>
                  {editForm.selected_addons.length > 0 && (
                    <span className="text-[11px] font-mono text-[#0E2440]">
                      {editForm.selected_addons.length} selected · +{formatRupiah(editAddonsTotal)}
                    </span>
                  )}
                </div>

                {addons.length === 0 ? (
                  <p className="text-[11px] text-[#435E7E] px-3 py-2 rounded-lg bg-white border border-[#CFE3FA]">
                    No add-ons in Settings yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#CFE3FA] rounded-xl bg-white border border-[#CFE3FA] overflow-hidden">
                    {addons.map(addon => {
                      const count = getEditAddonCount(addon.name);
                      const isSelected = count > 0;
                      return (
                        <div
                          key={addon.id}
                          className={`px-3 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                            isSelected ? 'bg-[#EAF4FF]' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0E2440] truncate">
                              {addon.name}
                            </div>
                            <div className="text-[11px] text-[#435E7E]">
                              +{formatRupiah(addon.price)}
                              {addon.edit_quota_addition
                                ? ` · +${addon.edit_quota_addition} edited photos`
                                : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSelected ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDecrementEditAddon(
                                      addon.name,
                                      addon.edit_quota_addition || 0
                                    )
                                  }
                                  aria-label={`Decrease ${addon.name}`}
                                  className="w-7 h-7 rounded-lg bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#0E2440] font-bold flex items-center justify-center"
                                >
                                  -
                                </button>
                                <span className="min-w-[22px] text-center font-mono text-xs font-bold text-[#0E2440]">
                                  {count}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleIncrementEditAddon(addon)}
                                  aria-label={`Add ${addon.name}`}
                                  className="w-7 h-7 rounded-lg bg-[#1C73E8] hover:bg-[#1C73E8] text-white font-bold flex items-center justify-center"
                                >
                                  +
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleIncrementEditAddon(addon)}
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[11px] font-semibold text-[#0E2440] transition-colors"
                              >
                                + Add
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(() => {
                  const catalogNames = new Set(addons.map(a => a.name));
                  const legacyAddons = editForm.selected_addons.filter(
                    name => !catalogNames.has(name)
                  );
                  if (legacyAddons.length === 0) return null;
                  return (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {legacyAddons.map((name, idx) => (
                        <span
                          key={`${name}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#CFE3FA] text-[11px] text-[#0E2440]"
                        >
                          <span>{name}</span>
                          <button
                            type="button"
                            onClick={() => handleDecrementEditAddon(name)}
                            aria-label={`Delete ${name}`}
                            className="text-[#6C86A6] hover:text-[#0E2440]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  );
                })()}

                <div className="px-3 py-2 rounded-lg bg-white/80 border border-[#CFE3FA] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#435E7E]">
                    Total Bill:{' '}
                    <strong className="text-[#0E2440] font-mono">
                      {formatRupiah(editComputedTotal)}
                    </strong>
                  </span>
                  {editComputedTotal > client.paid_amount ? (
                    <span className="text-[#0E2440] font-mono">
                      Balance due: {formatRupiah(editComputedTotal - client.paid_amount)}
                    </span>
                  ) : (
                    <span className="text-[#0E2440] font-semibold">PAID</span>
                  )}
                </div>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[#435E7E] font-semibold block">
                  Stage (Manual Correction)
                </label>
                <select
                  value={editForm.status}
                  onChange={e =>
                    setEditForm({ ...editForm, status: e.target.value as BookingStatus })
                  }
                  className="w-full px-3 py-2 bg-white border border-[#CFE3FA] rounded-lg text-[#0E2440] font-semibold focus:outline-none focus:border-[#CFE3FA]"
                >
                  <option value="confirmed">01 Booking Confirmed</option>
                  <option value="photo_session">02 Photo Session</option>
                  <option value="file_uploaded">03 Photo Gallery</option>
                  <option value="selection_pending">04 Photo Selection</option>
                  <option value="editing">05 Editing Process</option>
                  <option value="final_access">06 Final Access</option>
                  <option value="completed">07 Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <p className="text-[11px] text-[#435E7E]">
                  Use this to move a client's stage back or change it manually (e.g. from 06 Final Access back to 05 Editing).
                </p>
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
                className="px-4 py-2 rounded-lg font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#1458BA] flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* ================================================================
                1. WORKFLOW PRODUKSI BERURUTAN
               ================================================================ */}
            {isSectionOpen('stage') && (
            <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl p-4 space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-[#0E2440]">
                  Production Workflow
                </h3>
                <p className="text-xs text-[#435E7E]">
                  Current stage:{' '}
                  <strong className="text-[#0E2440]">{getStageDisplayName()}</strong>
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
                    <Phone className="w-3.5 h-3.5 text-[#0E2440]" />
                    <span>Request Final Payment & Photographer Info (WhatsApp)</span>
                  </a>

                  <button
                    onClick={() =>
                      onUpdateClient(client.id, {
                        status: 'photo_session'
                      })
                    }
                    className="w-full py-3 px-4 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <span>Start Photo Session (02 Photo Session)</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* STAGE 02: Photo Session */}
              {client.status === 'photo_session' && (
                <div className="space-y-2.5 pt-1">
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
                    className="w-full py-3 px-4 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md"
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
                    Gallery is already open in <strong className="text-[#0E2440]">Client Portal</strong>. Subfolder{' '}
                    <strong className="text-[#0E2440]">JPG, Edited Photos, & Announcement</strong> set automatically{' '}
                    <strong className="text-[#0E2440]">View Only</strong>, while the <strong className="text-[#0E2440]">RAW</strong> stays{' '}
                    <strong className="text-[#0E2440]">Editor</strong>. Waiting for the client to click <strong>Choose Photos to Edit</strong>.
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
                        <strong className="text-[#0E2440]">Client Portal</strong> (
                        <strong className="text-[#0E2440] font-mono">
                          {selectedPhotoCodes.length} / {client.edit_quota}
                        </strong>{' '}
                        photos selected). Ready to finalize for Editing.
                      </span>
                    ) : (
                      <span>
                        Waiting for the client to choose favorite photos in{' '}
                        <strong className="text-[#0E2440]">Client Portal</strong> (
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
                        selection_submitted_at:
                          client.selection_submitted_at || new Date().toISOString().split('T')[0],
                        editing_deadline:
                          client.editing_deadline || deadline.toISOString().split('T')[0]
                      });
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#1C73E8]/50 text-[#1458BA] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Finalize Client Selection → Move to 05 Editing</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* STAGE 05: Editing (Opsi 1 — 2-Kolom Kompak) */}
              {client.status === 'editing' && (() => {
                const daysLeft = (() => {
                  if (!client.editing_deadline) return null;
                  const now = new Date();
                  const todayMid = new Date(
                    now.getFullYear(),
                    now.getMonth(),
                    now.getDate()
                  ).getTime();
                  const targetMid = new Date(
                    `${client.editing_deadline.slice(0, 10)}T00:00:00`
                  ).getTime();
                  if (!Number.isFinite(targetMid)) return null;
                  return Math.round((targetMid - todayMid) / 86400000);
                })();

                const deadlineSubLabel =
                  daysLeft === null
                    ? 'Click the pencil icon to set'
                    : daysLeft < 0
                    ? `Late ${Math.abs(daysLeft)} days`
                    : daysLeft === 0
                    ? 'Due today'
                    : `D-${daysLeft}`;

                const handleSaveDeadline = () => {
                  const trimmed = deadlineDraft.trim();
                  if (!trimmed) return;
                  onUpdateClient(client.id, { editing_deadline: trimmed });
                  setIsEditingDeadline(false);
                };

                const handleReopenPhotoSelection = () => {
                  const ok = window.confirm(
                    `Reopen photo selection for ${client.client_name} in the Client Portal?\n\nThe ${sortedPhotoCodes.length} previously chosen photos and the current editing deadline are kept. The client only swaps the photos they want and sends the list again.`
                  );
                  if (!ok) return;
                  const nextWf = { ...(client.fg_workflow || {}) };
                  delete nextWf.raw;
                  delete nextWf.raw_sessions;
                  onUpdateClient(client.id, {
                    status: 'selection_pending',
                    selection_submitted: false,
                    fg_workflow: Object.keys(nextWf).length > 0 ? nextWf : undefined
                  });
                };

                return (
                  <div className="space-y-2.5 pt-1">
                    {/* 2-Column Compact Metric Tiles */}
                    <div className="grid grid-cols-2 gap-2">
                      {/* Left Tile: Collapsible Photo List Trigger + Quick Copy Icon */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setIsPhotoListOpen(prev => !prev)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setIsPhotoListOpen(prev => !prev);
                          }
                        }}
                        aria-expanded={isPhotoListOpen}
                        className="p-2.5 rounded-xl bg-white/90 hover:bg-[#EAF4FF] border border-[#CFE3FA] transition-colors cursor-pointer flex flex-col gap-0.5 text-left"
                      >
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#6C86A6]">
                            PHOTO LIST
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleCopyPhotoList();
                              }}
                              title={copiedPhotoList ? 'Copied!' : 'Copy photo code list'}
                              aria-label="Copy photo code list"
                              className="w-6 h-6 rounded-md bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              {copiedPhotoList ? (
                                <Check className="w-3 h-3 text-[#0E2440]" />
                              ) : (
                                <Copy className="w-3 h-3 text-[#0E2440]" />
                              )}
                            </button>
                            <ChevronDown
                              className={`w-3.5 h-3.5 text-[#435E7E] transition-transform ${
                                isPhotoListOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                        </div>
                        <div className="text-sm font-bold font-mono text-[#0E2440]">
                          {sortedPhotoCodes.length} Photos
                        </div>
                        <div className="text-[10.5px] text-[#6C86A6] truncate">
                          {copiedPhotoList
                            ? 'List copied!'
                            : `Disetor ${formatDayMonthIndo(
                                client.selection_submitted_at || client.updated_at
                              )} · ${isPhotoListOpen ? 'Click to close' : 'Click to open'}`}
                        </div>
                      </div>

                      {/* Right Tile: Deadline Editing + Pencil Icon-Only Button */}
                      <div className="p-2.5 rounded-xl bg-white/90 border border-[#CFE3FA] flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <span className="text-[9.5px] font-bold tracking-wider uppercase text-[#6C86A6]">
                            DEADLINE EDITING
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setDeadlineDraft(client.editing_deadline || '');
                              setIsEditingDeadline(prev => !prev);
                            }}
                            title="Sunting deadline editing"
                            aria-label="Sunting deadline editing"
                            className={`w-6 h-6 rounded-md border inline-flex items-center justify-center transition-colors cursor-pointer ${
                              isEditingDeadline
                                ? 'bg-[#1C73E8] text-white border-[#CFE3FA]'
                                : 'bg-[#EAF4FF] hover:bg-[#DCEEFF] border-[#CFE3FA] text-[#0E2440]'
                            }`}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-sm font-bold font-mono text-[#0E2440] truncate">
                          {client.editing_deadline
                            ? formatDateIndo(client.editing_deadline)
                            : 'Not set'}
                        </div>
                        <div className="text-[10.5px] font-mono text-[#6C86A6] truncate">
                          {deadlineSubLabel}
                        </div>
                      </div>
                    </div>

                    {/* Inline Deadline Date Editor (opens when pencil icon is clicked) */}
                    {isEditingDeadline && (
                      <div className="p-2.5 rounded-xl bg-white border border-[#CFE3FA] space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#435E7E]">
                          <span className="font-semibold text-[#0E2440]">Edit Deadline Editing</span>
                          <span>Kept when the client revises the list</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={deadlineDraft}
                            onChange={e => setDeadlineDraft(e.target.value)}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-mono text-[#0E2440] focus:outline-none focus:border-[#CFE3FA]"
                          />
                          <button
                            type="button"
                            onClick={handleSaveDeadline}
                            disabled={!deadlineDraft.trim()}
                            className="px-3 py-1.5 rounded-lg bg-[#1C73E8] hover:bg-[#1C73E8] disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeadlineDraft(client.editing_deadline || '');
                              setIsEditingDeadline(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] text-xs font-semibold cursor-pointer shrink-0"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Collapsible Photo List Content (hidden by default) */}
                    {isPhotoListOpen && (
                      <div className="p-3 bg-white border border-[#CFE3FA] rounded-xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#435E7E]">
                            List submitted on:{' '}
                            <strong className="text-[#0E2440]">
                              {formatDayMonthIndo(
                                client.selection_submitted_at || client.updated_at
                              )}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyPhotoList}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#0E2440] border border-[#CFE3FA] flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {copiedPhotoList ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedPhotoList ? 'Copied!' : 'Copy'}</span>
                          </button>
                        </div>

                        <div className="max-h-56 overflow-y-auto pr-1">
                          {sortedPhotoCodes.length === 0 ? (
                            <p className="text-[11px] text-[#6C86A6] py-1">
                              No photo codes recorded yet.
                            </p>
                          ) : (
                            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono text-[#0E2440]">
                              {sortedPhotoCodes.map((code, idx) => (
                                <li key={`${code}-${idx}`} className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[#6C86A6] w-5 text-right shrink-0">
                                    {idx + 1}.
                                  </span>
                                  <span className="text-[#0E2440] font-bold shrink-0">
                                    {extractLastThreeDigits(code)}
                                  </span>
                                  <span className="text-[10px] text-[#6C86A6] truncate">
                                    ({code})
                                  </span>
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Split Action Row: Buka Ulang List + Selesai & Final Access */}
                    <div className="grid grid-cols-1 sm:grid-cols-[0.88fr_1.12fr] gap-2">
                      <button
                        type="button"
                        onClick={handleReopenPhotoSelection}
                        className="py-2.5 px-3 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        title="Let the client change their photo picks in the Client Portal without deleting the old list & deadline"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reopen List</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Are the edited files for ${client.client_name} fully uploaded, and do you want to open 06 Final Access?`
                            )
                          ) {
                            onFinishEditingAndOpenFinalAccess(client.id);
                          }
                        }}
                        className="py-2.5 px-3 rounded-xl bg-[#1C73E8] hover:bg-[#1C73E8] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>EDITING DONE & OPEN FINAL ACCESS</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* STAGE 06: Final Access */}
              {client.status === 'final_access' && (
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Mark project ${client.client_name} as 07 Completed?`
                        )
                      ) {
                        onUpdateClient(client.id, {
                          status: 'completed'
                        });
                      }
                    }}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#FFFFFF] text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Mark Completed (07 Completed)</span>
                  </button>
                </div>
              )}

              {/* STAGE 07: Completed */}
              {client.status === 'completed' && (
                <div className="p-4 bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-600">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>07 Completed — All Stages Done</span>
                  </div>
                  {client.feedback_rating ? (
                    <div className="pt-1 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-1 text-[#1458BA]">
                          {Array.from({ length: client.feedback_rating }).map((_, idx) => (
                            <Star key={idx} className="w-3.5 h-3.5 fill-white text-[#0E2440]" />
                          ))}
                          <span className="ml-1 font-mono font-bold">
                            ({client.feedback_rating}/5)
                          </span>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] font-mono bg-[#EAF4FF] text-[#0E2440] border border-[#CFE3FA] rounded">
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
            )}

            {/* Quick Assign FG Banner if empty */}
            {(isSectionOpen('stage') || isSectionOpen('fg')) && (!client.photographer ||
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
                    {sortedPhotographers.map(fg => (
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
                    className="px-3.5 py-2 text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#1458BA] disabled:opacity-40 rounded-lg transition-colors shrink-0"
                  >
                    Save Photographer
                  </button>
                </div>
              </section>
            )}

            {onMarkRawComplete && onCheckRawNow && isSectionOpen('fg') && (
              <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection('fg')}
                  aria-expanded={isSectionOpen('fg')}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Photographer Workflow</span>
                    </span>
                    <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                      {client.photographer?.trim() && client.photographer !== 'Unassigned'
                        ? client.photographer
                        : 'No photographer assigned'}
                      {client.fg_workflow?.gcal_session?.synced_at ? ' · Calendar sent' : ''}
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-[#435E7E] shrink-0 transition-transform ${
                      isSectionOpen('fg') ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isSectionOpen('fg') && (
                  <div className="px-3 pb-3 pt-1 border-t border-[#CFE3FA]">
                    <FgWorkflowSection
                      client={client}
                      photographerProfiles={photographerProfiles}
                      isDriveConnected={isDriveConnected}
                      onMarkRawComplete={onMarkRawComplete}
                      onCheckRawNow={onCheckRawNow}
                    />
                  </div>
                )}
              </section>
            )}

            {/* 2. Client Profile & Fast Actions (Collapsible Accordion) */}
            {isSectionOpen('profile') && (
            <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('profile')}
                aria-expanded={isSectionOpen('profile')}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    <span>Client Profile & Contact</span>
                  </span>
                  <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                    {client.campus} · {client.phone}
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#435E7E] shrink-0 transition-transform ${
                    isSectionOpen('profile') ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isSectionOpen('profile') && (
                <div className="px-4 pb-4 pt-3 border-t border-[#CFE3FA] space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleCopyPhotographerChat}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer ${
                        copiedBrief
                          ? 'bg-[#EAF4FF] text-[#0E2440] border-[#CFE3FA]'
                          : 'bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#0E2440] border-[#CFE3FA]'
                      }`}
                      title="Copy client data & WhatsApp chat format for the photographer"
                    >
                      {copiedBrief ? (
                        <Check className="w-3.5 h-3.5 text-[#0E2440]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedBrief ? 'Copied!' : 'Copy Chat Format'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[#435E7E] block">Campus</span>
                      <span className="text-[#0E2440] font-medium">{client.campus}</span>
                    </div>
                    <div>
                      <span className="text-[#435E7E] block">Operational Region</span>
                      <span className="text-[#0E2440] font-medium uppercase font-mono">
                        {client.region_id}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#435E7E] block">WhatsApp</span>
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
                      <span className="text-[#435E7E] block">Instagram</span>
                      <span className="text-[#0E2440] font-mono">{client.instagram || '-'}</span>
                    </div>
                  </div>
                </div>
              )}
            </section>
            )}

            {onSendClientEmail && isSectionOpen('email') && (
              <ClientEmailNotificationsCard
                client={client}
                onUpdateEmail={email =>
                  onUpdateClient(client.id, {
                    email: email || undefined,
                    fg_workflow: {
                      ...(client.fg_workflow || {}),
                      _client_email: email || undefined
                    }
                  })
                }
                onSendEmail={onSendClientEmail}
              />
            )}

            {/* 3. Booking Details (Collapsible Accordion) */}
            {isSectionOpen('schedule') && (
            <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('schedule')}
                aria-expanded={isSectionOpen('schedule')}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Schedule & Package Details</span>
                  </span>
                  <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                    {formatDateIndo(client.photo_date)} · {client.session_time} · {client.package_name}
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#435E7E] shrink-0 transition-transform ${
                    isSectionOpen('schedule') ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isSectionOpen('schedule') && (
                <div className="px-4 pb-4 pt-3 border-t border-[#CFE3FA] space-y-3">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[#435E7E] block">Booking Date</span>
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
                        : 'text-[#0E2440] italic'
                    }`}
                  >
                    {client.photographer?.trim() && client.photographer !== 'Unassigned'
                      ? client.photographer
                      : 'Not Set'}
                  </span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Package Name</span>
                  <span className="text-[#0E2440] font-semibold">{client.package_name}</span>
                </div>
                <div>
                  <span className="text-[#6C86A6] block">Included Edit Quota</span>
                  <span className="text-[#0E2440] font-mono">{client.edit_quota} Photos</span>
                </div>
              </div>

              {/* Pengaturan Multi-Sesi & FG per Sesi (1 ID & 1 PIN, Google Calendar terpisah per FG) */}
              {(() => {
                const syncSessionsToClient = (nextSessions: ClientSessionItem[]) => {
                  const assignedFgs = Array.from(
                    new Set(
                      nextSessions
                        .map(s => (s.photographer || '').trim())
                        .filter(fg => fg && fg !== 'Unassigned')
                    )
                  );
                  const summaryFg = assignedFgs.length > 0 ? assignedFgs.join(' & ') : 'Unassigned';
                  const summaryTime = nextSessions.map(s => s.session_time).filter(Boolean).join(' & ');
                  const summaryPkg = nextSessions.map(s => s.package_name).filter(Boolean).join(' + ');
                  const summaryQuota = nextSessions.reduce((sum, s) => sum + (s.edit_quota || 0), 0);
                  onUpdateClient(client.id, {
                    sessions: nextSessions.length > 1 ? nextSessions : undefined,
                    photographer: summaryFg,
                    session_time: summaryTime || client.session_time,
                    package_name: summaryPkg || client.package_name,
                    edit_quota: summaryQuota > 0 ? summaryQuota : client.edit_quota
                  });
                };

                const handleAddSecondSession = () => {
                  const baseSessions: ClientSessionItem[] =
                    Array.isArray(client.sessions) && client.sessions.length > 0
                      ? client.sessions
                      : [
                          {
                            id: 's1',
                            session_no: 1,
                            package_id: client.package_id,
                            package_name: client.package_name,
                            package_price: client.package_price,
                            edit_quota: client.edit_quota,
                            selected_addons: client.selected_addons || [],
                            session_time: client.session_time || '08:30 - 10:00',
                            photo_location: client.photo_location || '',
                            photographer: client.photographer || 'Unassigned',
                            notes: client.notes || '',
                            file_uploaded: client.file_uploaded
                          }
                        ];
                  const nextNo = baseSessions.length + 1;
                  const defaultPkg =
                    packages.find(p => p.region === client.region_id && p.is_active) || packages[0];
                  const newSession: ClientSessionItem = {
                    id: `s${nextNo}`,
                    session_no: nextNo,
                    package_id: defaultPkg?.id || client.package_id,
                    package_name: defaultPkg?.name || client.package_name,
                    package_price: defaultPkg?.price || 0,
                    edit_quota: defaultPkg?.edit_quota || 15,
                    session_time: '11:00 - 12:30',
                    photo_location: client.photo_location || '',
                    photographer: 'Unassigned',
                    notes: '',
                    file_uploaded: false
                  };
                  const nextList = [...baseSessions, newSession];
                  const addedPrice = newSession.package_price || 0;
                  const assignedFgs = Array.from(
                    new Set(
                      nextList
                        .map(s => (s.photographer || '').trim())
                        .filter(fg => fg && fg !== 'Unassigned')
                    )
                  );
                  onUpdateClient(client.id, {
                    sessions: nextList,
                    photographer: assignedFgs.length > 0 ? assignedFgs.join(' & ') : 'Unassigned',
                    session_time: nextList.map(s => s.session_time).join(' & '),
                    package_name: nextList.map(s => s.package_name).join(' + '),
                    package_price: nextList.reduce((sum, s) => sum + (s.package_price || 0), 0),
                    edit_quota: nextList.reduce((sum, s) => sum + (s.edit_quota || 0), 0),
                    total_price: (client.total_price || client.package_price) + addedPrice
                  });
                };

                const handleRemoveSession = (removeIdx: number) => {
                  const current = Array.isArray(client.sessions) ? client.sessions : [];
                  if (current.length <= 1) return;
                  const target = current[removeIdx];
                  if (!target) return;
                  if (
                    !window.confirm(
                      `Remove Session ${target.session_no} (${target.package_name} · ${target.session_time})? The total price and edit quota adjust automatically.`
                    )
                  ) {
                    return;
                  }

                  const remaining = current
                    .filter((_, i) => i !== removeIdx)
                    .map((item, i) => ({
                      ...item,
                      session_no: i + 1
                    }));

                  const assignedFgs = Array.from(
                    new Set(
                      remaining
                        .map(s => (s.photographer || '').trim())
                        .filter(fg => fg && fg !== 'Unassigned')
                    )
                  );
                  const remainingPkgPrice = remaining.reduce(
                    (sum, s) => sum + (s.package_price || 0),
                    0
                  );
                  const currentAddonsTotal = (client.selected_addons || []).reduce(
                    (sum, addonName) => {
                      const matched = addons.find(a => a.name === addonName);
                      return sum + (matched?.price ?? 0);
                    },
                    0
                  );
                  const nextTotalPrice =
                    remainingPkgPrice > 0
                      ? remainingPkgPrice + currentAddonsTotal
                      : Math.max(0, (client.total_price || client.package_price) - (target.package_price || 0));
                  const nextPaymentStatus =
                    client.paid_amount >= nextTotalPrice && nextTotalPrice > 0 ? 'PAID' : 'DP';

                  onUpdateClient(client.id, {
                    sessions: remaining.length > 1 ? remaining : undefined,
                    photographer: assignedFgs.length > 0 ? assignedFgs.join(' & ') : 'Unassigned',
                    session_time: remaining.map(s => s.session_time).filter(Boolean).join(' & '),
                    package_id: remaining[0]?.package_id || client.package_id,
                    package_name: remaining.map(s => s.package_name).filter(Boolean).join(' + '),
                    package_price: remainingPkgPrice || client.package_price,
                    edit_quota: remaining.reduce((sum, s) => sum + (s.edit_quota || 0), 0),
                    total_price: nextTotalPrice,
                    payment_status: nextPaymentStatus
                  });
                };

                const hasMulti = Array.isArray(client.sessions) && client.sessions.length > 1;
                const fgChoices = [
                  'Unassigned',
                  ...sortedPhotographers.filter(p => p && p !== 'Unassigned' && p !== 'Other (Type Manually)')
                ];

                return (
                  <div className="pt-3 mt-1 border-t border-[#CFE3FA] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#1458BA]">
                        {hasMulti
                          ? `Multi-Session Schedule (${client.sessions!.length} sessions · separate photographers & Calendar)`
                          : 'Another Session on the Same Day?'}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddSecondSession}
                        className="px-2.5 py-1 rounded-lg bg-[#1C73E8]/15 hover:bg-[#1458BA]/25 border border-[#1C73E8]/40 text-[11px] font-semibold text-[#1458BA] cursor-pointer whitespace-nowrap"
                      >
                        + Add Session
                      </button>
                    </div>

                    {hasMulti && (
                      <div className="space-y-2">
                        {client.sessions!.map((s, idx) => (
                          <div
                            key={s.id}
                            className="p-3 rounded-xl bg-white border border-[#CFE3FA] space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-full bg-[#1C73E8]/20 border border-[#1C73E8]/40 text-[10.5px] font-bold text-[#1458BA]">
                                  Sessions {s.session_no}
                                </span>
                                <span className="text-xs font-semibold text-[#0E2440] truncate">
                                  {s.package_name}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {s.drive_jpg_subfolder_url && (
                                  <a
                                    href={s.drive_jpg_subfolder_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10.5px] font-semibold text-sky-600 hover:underline"
                                  >
                                    JPG {s.session_no}
                                  </a>
                                )}
                                {s.drive_raw_subfolder_url && (
                                  <a
                                    href={s.drive_raw_subfolder_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10.5px] font-semibold text-[#0E2440] hover:underline"
                                  >
                                    RAW {s.session_no}
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSession(idx)}
                                  title={`Remove Session ${s.session_no}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[10.5px] font-semibold text-rose-700 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              <div className="space-y-1">
                                <label className="text-[10px] font-semibold text-[#435E7E] uppercase block">
                                  Photographer, session {s.session_no} (Separate Calendar Invites)
                                </label>
                                <select
                                  value={s.photographer || 'Unassigned'}
                                  onChange={e => {
                                    const next = client.sessions!.map((item, i) =>
                                      i === idx ? { ...item, photographer: e.target.value } : item
                                    );
                                    syncSessionsToClient(next);
                                  }}
                                  className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#CFE3FA] text-xs text-[#0E2440] focus:outline-none focus:border-[#CFE3FA]"
                                >
                                  {!fgChoices.includes(s.photographer || 'Unassigned') && s.photographer && (
                                    <option value={s.photographer}>{s.photographer}</option>
                                  )}
                                  {fgChoices.map(fg => (
                                    <option key={fg} value={fg}>
                                      {fg}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-1">
                                <label className="text-[10px] font-semibold text-[#435E7E] uppercase block">
                                  Session Time {s.session_no} (WIB)
                                </label>
                                <SessionTimePicker
                                  compact
                                  value={s.session_time}
                                  onChange={val => {
                                    const next = client.sessions!.map((item, i) =>
                                      i === idx ? { ...item, session_time: val } : item
                                    );
                                    syncSessionsToClient(next);
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
                </div>
              )}
            </section>
            )}

            {/* 4. Payment Summary (Collapsible Accordion - Single Verifikasi Pelunasan Button!) */}
            {isSectionOpen('payment') && (
            <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('payment')}
                aria-expanded={isSectionOpen('payment')}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>Payment Status</span>
                  </span>
                  <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                    {client.payment_status === 'PAID'
                      ? `Paid · ${formatRupiah(client.paid_amount)}`
                      : `Deposit · Balance ${formatRupiah(remainingBalance)}`}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2 py-0.5 text-[10.5px] font-bold rounded-full border bg-[#EAF4FF] text-[#0E2440] border-[#CFE3FA]`}
                  >
                    {paymentBadge.label}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#435E7E] transition-transform ${
                      isSectionOpen('payment') ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </button>

              {isSectionOpen('payment') && (
                <div className="px-4 pb-4 pt-3 border-t border-[#CFE3FA] space-y-3">
                  {client.fg_workflow?.payment_proof && (
                    <PaymentProofCard client={client} />
                  )}
                  <div className="p-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl grid grid-cols-3 gap-2 text-center text-xs">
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
                      remainingBalance > 0 ? 'text-[#0E2440]' : 'text-[#6C86A6]'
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
                        <span className="font-mono font-bold text-[#0E2440]">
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
                    className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-white/35 backdrop-blur-sm"
                    onMouseDown={e => {
                      if (e.target === e.currentTarget && !isVerifyingPelunasan) setConfirmVerifyPelunasan(false);
                    }}
                  >
                    <div className="w-full max-w-md p-6 rounded-2xl bg-white border border-[#CFE3FA] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] space-y-4 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center justify-center w-10 h-10 rounded-full bg-[#1C73E8]/15 border border-[#1C73E8]/40">
                          <CloudUpload className="w-5 h-5 text-[#1458BA]" />
                        </span>
                        <div className="font-bold text-sm text-[#0E2440] leading-snug">
                          Confirm Final Payment & Send Invoice
                        </div>
                      </div>
                      <p className="text-[#435E7E] leading-relaxed">
                        Payment status <strong className="text-[#0E2440]">{client.client_name}</strong>{' '}
                        will be changed to <strong className="text-[#0E2440]">PAID</strong>, Invoice PDF{' '}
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
                          className="px-4 py-2 rounded-lg text-[#435E7E] bg-[#EAF4FF] border border-[#CFE3FA] hover:bg-[#EAF4FF]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isVerifyingPelunasan}
                          onClick={handleConfirmVerifyPelunasan}
                          className="px-4 py-2 rounded-lg font-extrabold text-[#1458BA] bg-[#1C73E8] hover:bg-[#DCEEFF] flex items-center gap-1.5 disabled:opacity-70"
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
                    className="py-2 px-3 text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#1458BA] rounded-lg transition-colors flex items-center justify-center gap-1.5"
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
                      <span className="font-mono font-bold text-[#0E2440]">
                        {buildInvoiceNumber(client)}
                      </span>
                    </div>

                    {client.invoice_drive_status === 'uploaded' ? (
                      <span className="px-2 py-0.5 rounded bg-[#EAF4FF] border border-[#CFE3FA] text-[#0E2440] text-[10px] font-bold">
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
                    <p className="text-[11px] text-[#0E2440] leading-relaxed">
                      {client.invoice_drive_error}
                    </p>
                  )}

                  {confirmSendDrive && (
                    <div className="p-2.5 rounded-lg bg-white border border-[#CFE3FA] space-y-2">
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
                          className="px-2.5 py-1 rounded font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#1458BA] flex items-center gap-1"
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
                      <FileText className="w-3 h-3 text-[#0E2440]" />
                      <span>View Invoice</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadInvoicePdf(client, transactions, addons)}
                      className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0E2440] bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-lg flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download PDF</span>
                    </button>

                    {client.invoice_drive_file_url ? (
                      <a
                        href={client.invoice_drive_file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-lg flex items-center gap-1"
                      >
                        <span>Open in Drive</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSendDrive(true)}
                        className="px-2.5 py-1.5 text-[11px] font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#1458BA] rounded-lg flex items-center gap-1"
                      >
                        <CloudUpload className="w-3 h-3" />
                        <span>Send to Drive</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
                </div>
              )}
            </section>
            )}

            {/* Google Drive & File (Collapsible Accordion) */}
            {isSectionOpen('drive') && (
            <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('drive')}
                aria-expanded={isSectionOpen('drive')}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Google Drive &amp; File</span>
                  </span>
                  <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                    Main Drive · JPG, Edited Photos, Announcement, RAW
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!isPlaceholderDriveFolder(client.drive_folder_url) && (
                    <span className="px-2 py-0.5 rounded-full bg-[#EAF4FF] border border-[#CFE3FA] text-[#0E2440] text-[10px] font-semibold">
                      Drive Active
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-[#435E7E] transition-transform ${
                      isSectionOpen('drive') ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </button>

              {isSectionOpen('drive') && (
                <div className="px-4 pb-4 pt-3 border-t border-[#CFE3FA] space-y-2.5 text-xs">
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
                        <div className="px-2 py-1 rounded bg-white/70 border border-[#CFE3FA] text-[#6C86A6] truncate">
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
                        <div className="px-2 py-1 rounded bg-white/70 border border-[#CFE3FA] text-[#6C86A6] truncate">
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
                        <div className="px-2 py-1 rounded bg-white/70 border border-[#CFE3FA] text-[#6C86A6] truncate">
                          Announcement
                        </div>
                      )}

                      {client.drive_raw_folder_url ? (
                        <a
                          href={client.drive_raw_folder_url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-1 rounded bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-between gap-1 truncate"
                          title="RAW Subfolder (Editor — for photographer RAW uploads)"
                        >
                          <span className="truncate font-semibold">RAW</span>
                          <ExternalLink className="w-2.5 h-2.5 text-[#1458BA] shrink-0" />
                        </a>
                      ) : (
                        <div className="px-2 py-1 rounded bg-white/70 border border-[#CFE3FA] text-[#6C86A6] truncate">
                          RAW (FG)
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
            )}

            {/* Portal Klien (Collapsible Accordion with Unified Salin Button) */}
            {isSectionOpen('portal') && (
            <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('portal')}
                aria-expanded={isSectionOpen('portal')}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Client Portal</span>
                  </span>
                  <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                    ID {client.client_id_display || client.order_id.substring(3, 6)} · Copy access message &amp; open portal
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#435E7E] shrink-0 transition-transform ${
                    isSectionOpen('portal') ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isSectionOpen('portal') && (
                <div className="px-4 pb-4 pt-3 border-t border-[#CFE3FA] space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-3 bg-white rounded-lg border border-[#CFE3FA]">
                      <span className="text-[#6C86A6] block text-[10px] uppercase">
                        Portal Client ID (3 Digits)
                      </span>
                      <span className="font-mono text-base font-bold text-emerald-600">
                        {client.client_id_display || client.order_id.substring(3, 6)}
                      </span>
                    </div>

                    <div className="p-3 bg-white rounded-lg border border-[#CFE3FA]">
                      <span className="text-[#6C86A6] block text-[10px] uppercase">
                        5-Digit Access PIN
                      </span>
                      <span className="font-mono text-base font-bold text-emerald-600">
                        {client.portal_pin_display || '1201'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyPortalMessage}
                      className="flex-1 py-2 px-3 text-xs font-bold text-white bg-[#1C73E8] hover:bg-[#1C73E8] rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      {copiedPortalChat ? (
                        <Check className="w-3.5 h-3.5 text-[#0E2440]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#0E2440]" />
                      )}
                      <span>{copiedPortalChat ? 'Portal Message Copied' : 'Copy'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenClientPortalPreview(client.id)}
                      className="py-2 px-3.5 text-xs font-semibold text-[#0E2440] bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                      title="Open the Client Portal directly without entering the ID & PIN"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Portal</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-[#435E7E] leading-relaxed">
                    The <strong className="text-[#0E2440]">Copy</strong> button copies the graduation WhatsApp message with the portal link, ID{' '}
                    <span className="font-mono text-[#0E2440]">
                      {client.client_id_display || client.order_id.substring(3, 6)}
                    </span>
                    , and PIN{' '}
                    <span className="font-mono text-[#0E2440]">
                      {client.portal_pin_display || '1201'}
                    </span>{' '}
                    for this client.
                  </p>
                </div>
              )}
            </section>
            )}

            {/* 6. Log Aktivitas Klien (Collapsible Timeline Accordion) */}
            {isSectionOpen('activity') && (
            <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('activity')}
                aria-expanded={isSectionOpen('activity')}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Client Activity Log</span>
                  </span>
                  <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                    {clientActivityTimeline.length > 0
                      ? `${clientActivityTimeline.length} entries · Latest: ${clientActivityTimeline[0].title}`
                      : 'No activity recorded yet'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-[#EAF4FF] border border-[#CFE3FA] text-[10.5px] font-semibold text-[#0E2440]">
                    {clientActivityTimeline.length}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#435E7E] transition-transform ${
                      isSectionOpen('activity') ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </button>

              {isSectionOpen('activity') && (
                <div className="px-4 pb-4 pt-3 border-t border-[#CFE3FA]">
                  {clientActivityTimeline.length === 0 ? (
                    <p className="text-xs text-[#435E7E] text-center py-3">
                      No activity recorded for this client yet.
                    </p>
                  ) : (
                    <div className="relative pl-4 space-y-3 before:content-[''] before:absolute before:left-[5px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-[#EAF4FF]">
                      {clientActivityTimeline.map(item => (
                        <div key={item.id} className="relative text-xs">
                          <span
                            className={`absolute -left-[14.5px] top-1 w-2 h-2 rounded-full ${
                              item.tone === 'green'
                                ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.6)]'
                                : item.tone === 'amber'
                                ? 'bg-yellow-200 shadow-[0_0_8px_rgba(254,240,138,0.7)]'
                                : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.6)]'
                            }`}
                          />
                          <div className="text-[10px] font-mono text-[#435E7E]">
                            {item.timeLabel}
                          </div>
                          <div className="font-semibold text-[#0E2440] mt-0.5">{item.title}</div>
                          {item.desc && (
                            <div className="text-[11px] text-[#435E7E] mt-0.5 leading-relaxed">
                              {item.desc}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
            )}

            {/* 7. Notes (Collapsible Accordion) */}
            {isSectionOpen('notes') && (
            <section className="rounded-2xl bg-[#EAF4FF] border border-[#CFE3FA] overflow-hidden">
              <button
                type="button"
                onClick={() => toggleSection('notes')}
                aria-expanded={isSectionOpen('notes')}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#DCEEFF] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#0E2440] uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Special Client Notes</span>
                  </span>
                  <span className="block text-[11px] text-[#435E7E] truncate mt-0.5">
                    {client.notes?.trim() ? client.notes : 'No special notes'}
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#435E7E] shrink-0 transition-transform ${
                    isSectionOpen('notes') ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isSectionOpen('notes') && (
                <div className="px-4 pb-4 pt-3 border-t border-[#CFE3FA]">
                  <p className="text-xs text-[#0E2440] leading-relaxed italic bg-[#F4F9FF] p-3 rounded-xl border border-[#CFE3FA]">
                    {client.notes || 'No special notes.'}
                  </p>
                </div>
              )}
            </section>
            )}

            {/* 7. Delete Client Zone */}
            {isSectionOpen('delete') && (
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
                  className="px-3 py-2 text-xs font-bold text-rose-600 hover:text-[#0E2440] bg-rose-50 hover:bg-rose-600 border border-rose-200 rounded-xl transition-colors flex items-center gap-1.5 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Client</span>
                </button>
              )}
            </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};

/** Bukti pelunasan dari Portal Klien: hasil cek AI + tombol lihat gambar (hanya admin). */
const PaymentProofCard: React.FC<{ client: ClientBooking }> = ({ client }) => {
  const proof = client.fg_workflow?.payment_proof;
  const [imageUrl, setImageUrl] = useState<string | null>(proof?.image_data || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  if (!proof) return null;

  const loadImage = async () => {
    if (imageUrl) {
      window.open(imageUrl, '_blank', 'noopener');
      return;
    }
    if (!supabase) {
      setError('The receipt image is only available when the cloud database is connected.');
      return;
    }
    setLoading(true);
    setError('');
    const { data, error: err } = await supabase
      .from('payment_proofs')
      .select('image_data')
      .eq('id', proof.proof_id)
      .maybeSingle();
    setLoading(false);
    if (err || !data?.image_data) {
      setError(err?.message || 'Receipt image not found.');
      return;
    }
    setImageUrl(data.image_data as string);
  };

  const tone =
    proof.ai_status === 'flag'
      ? 'bg-amber-50 border-amber-200 text-amber-800'
      : proof.ai_status === 'ok'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
      : 'bg-[#F4F9FF] border-[#CFE3FA] text-[#435E7E]';
  const label =
    proof.ai_status === 'flag' ? 'Needs a check' : proof.ai_status === 'ok' ? 'Looks fine' : 'Not checked by AI';

  return (
    <div className="rounded-xl border border-[#CFE3FA] bg-white p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#0E2440]">Transfer receipt from the client</div>
          <div className="text-[11px] text-[#6C86A6]">
            Uploaded {formatDateIndo(proof.submitted_at.slice(0, 10))} · marked as paid automatically
          </div>
        </div>
        <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${tone}`}>{label}</span>
      </div>
      {proof.ai_notes && <p className="text-[11.5px] text-[#435E7E] leading-relaxed">{proof.ai_notes}</p>}
      {imageUrl && (
        <a href={imageUrl} target="_blank" rel="noopener noreferrer" className="block">
          <img
            src={imageUrl}
            alt={`Transfer receipt from ${client.client_name}`}
            className="w-full max-h-[360px] object-contain rounded-lg border border-[#DCEBFA] bg-[#F4F9FF]"
          />
        </a>
      )}
      {!imageUrl && (
        <button
          type="button"
          onClick={() => void loadImage()}
          disabled={loading}
          className="w-full min-h-[38px] rounded-lg border border-[#CFE3FA] bg-[#F4F9FF] hover:bg-[#EAF4FF] text-xs font-semibold text-[#0E2440] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
          <span>{loading ? 'Loading receipt...' : 'View transfer receipt'}</span>
        </button>
      )}
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </div>
  );
};
