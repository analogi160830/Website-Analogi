import React, { useState, useMemo } from 'react';
import {
  Users,
  Calendar,
  Clock,
  AlertCircle,
  AlertTriangle,
  Plus,
  ArrowRight,
  CheckCircle2,
  Camera,
  FolderOpen,
  DollarSign,
  Search,
  Hourglass,
  ShieldCheck,
  History,
  Download,
  Filter,
  Phone,
  UserX,
  Image as ImageIcon,
  CalendarCheck,
  CreditCard,
  Brush
} from 'lucide-react';
import {
  ClientBooking,
  BookingRequest,
  Transaction,
  ActivityLogItem
} from '../../types';
import {
  formatRupiah,
  formatDateIndo,
  getStatusDetails,
  getAuditStatusLabel,
  buildWhatsAppLink
} from '../../utils/formatters';
import { CountUp } from '../common/CountUp';

import { BRAND, BANK_LINE } from '../../config/brand';

interface CommandCenterProps {
  clients: ClientBooking[];
  requests: BookingRequest[];
  transactions: Transaction[];
  logs: ActivityLogItem[];
  selectedYear: number;
  onNavigateTab: (tab: string) => void;
  onSelectClient: (client: ClientBooking) => void;
  onOpenNewBookingModal: () => void;
  onOpenNewTransactionModal: () => void;
  onFinishEditingAndOpenFinalAccess: (clientId: string) => void;
}

type AttentionCategory =
  | 'all'
  | 'no_fg'
  | 'editing_overdue'
  | 'editing_near'
  | 'selection_waiting'
  | 'other';

interface AttentionItem {
  id: string;
  category: Exclude<AttentionCategory, 'all'>;
  severity: 'critical' | 'high' | 'medium';
  badgeLabel: string;
  title: string;
  description: string;
  client: ClientBooking;
  waMessage?: string;
}

function parseYmdLocal(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  d.setHours(0, 0, 0, 0);
  return isNaN(d.getTime()) ? null : d;
}

function getDiffDaysFromAnchor(targetDateStr: string | undefined, anchorDate: Date): number | null {
  const target = parseYmdLocal(targetDateStr);
  if (!target) return null;
  return Math.round((target.getTime() - anchorDate.getTime()) / (1000 * 60 * 60 * 24));
}

export const CommandCenter: React.FC<CommandCenterProps> = ({
  clients,
  requests,
  transactions,
  logs,
  selectedYear,
  onNavigateTab,
  onSelectClient,
  onOpenNewBookingModal,
  onOpenNewTransactionModal,
  onFinishEditingAndOpenFinalAccess
}) => {
  // Audit Log filter states
  const [auditSearch, setAuditSearch] = useState('');
  const [auditTypeFilter, setAuditTypeFilter] = useState<string>('all');
  const [auditClientFilter, setAuditClientFilter] = useState<string>('all');
  const [auditAdminFilter, setAuditAdminFilter] = useState<string>('all');
  const [showAllAuditLogs, setShowAllAuditLogs] = useState(false);

  // Need Attention filter tab
  const [attentionFilter, setAttentionFilter] = useState<AttentionCategory>('all');

  // Filter by selected year
  const yearClients = clients.filter(c => c.booking_year === selectedYear);

  // Overview metrics
  const totalClients = yearClients.length;
  const upcomingSessions = yearClients.filter(
    c => c.status === 'confirmed' || c.status === 'photo_session'
  );
  const pendingPaymentsClients = yearClients.filter(c => c.payment_status === 'DP');
  const activeEditing = yearClients.filter(c => c.status === 'editing');

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Operational anchor date = today's local date
  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const anchorDate = useMemo(() => parseYmdLocal(todayStr) || new Date(), [todayStr]);

  const sessionsToday = yearClients.filter(c => c.photo_date === todayStr);
  const jpgUploadsPending = yearClients.filter(c => c.status === 'photo_session' && !c.file_uploaded);
  const selectionPending = yearClients.filter(
    c => c.status === 'selection_pending' || c.status === 'file_uploaded'
  );
  const editingDeadlinesNear = activeEditing.filter(c => {
    const diff = getDiffDaysFromAnchor(c.editing_deadline, anchorDate);
    return diff !== null && diff <= 3;
  });

  // Dynamic Need Attention items builder
  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    yearClients.forEach(c => {
      if (c.status === 'cancelled') return;

      const hasNoFg =
        !c.photographer || c.photographer.trim() === '' || c.photographer === 'Unassigned';

      // 1. Belum dapat fotografer (FG kosong)
      if (hasNoFg) {
        const photoDiff = getDiffDaysFromAnchor(c.photo_date, anchorDate);
        const isUrgentSession =
          c.status === 'photo_session' || (photoDiff !== null && photoDiff <= 3);
        items.push({
          id: `${c.id}-no-fg`,
          category: 'no_fg',
          severity: isUrgentSession ? 'critical' : 'high',
          badgeLabel: 'No Photographer',
          title: `${c.client_name} has no photographer assigned`,
          description: `${c.order_id} · ${c.campus} · Photo date ${formatDateIndo(
            c.photo_date
          )} (${getStatusDetails(c.status).label})`,
          client: c
        });
      }

      // 2 & 3. Editing melewati deadline / mendekati deadline
      if (c.status === 'editing' && c.editing_deadline) {
        const editDiff = getDiffDaysFromAnchor(c.editing_deadline, anchorDate);
        if (editDiff !== null && editDiff < 0) {
          const overdueDays = Math.abs(editDiff);
          items.push({
            id: `${c.id}-edit-overdue`,
            category: 'editing_overdue',
            severity: 'critical',
            badgeLabel: `Past Deadline +${overdueDays} Days`,
            title: `Editing ${c.client_name} is past the deadline`,
            description: `${c.order_id} · Target date ${formatDateIndo(
              c.editing_deadline
            )} (${c.package_name}, ${c.edit_quota} photos)`,
            client: c
          });
        } else if (editDiff !== null && editDiff >= 0 && editDiff <= 3) {
          items.push({
            id: `${c.id}-edit-near`,
            category: 'editing_near',
            severity: editDiff === 0 ? 'critical' : 'high',
            badgeLabel: editDiff === 0 ? 'Deadline Today' : `Deadline H-${editDiff}`,
            title: `Editing ${c.client_name} is close to the deadline`,
            description: `${c.order_id} · Target date ${formatDateIndo(
              c.editing_deadline
            )} (${c.package_name}, ${c.edit_quota} photos)`,
            client: c
          });
        }
      }

      // 4. Klien belum melakukan pemilihan foto edit
      if (c.status === 'selection_pending' || c.status === 'file_uploaded') {
        const selDiff = getDiffDaysFromAnchor(c.selection_deadline, anchorDate);
        let badge = 'Photos Not Selected';
        let sev: 'critical' | 'high' | 'medium' = 'medium';
        if (selDiff !== null && selDiff < 0) {
          badge = `Selection Overdue +${Math.abs(selDiff)} Days`;
          sev = 'high';
        } else if (selDiff !== null && selDiff <= 2) {
          badge = selDiff === 0 ? 'Selection Due Today' : `Selection Due D-${selDiff}`;
          sev = 'high';
        }
        items.push({
          id: `${c.id}-sel-wait`,
          category: 'selection_waiting',
          severity: sev,
          badgeLabel: badge,
          title: `${c.client_name} has not submitted their edit selection`,
          description: `${c.order_id} · ${c.campus} · Quota ${c.edit_quota} photos${
            c.selection_deadline ? ` · Due ${formatDateIndo(c.selection_deadline)}` : ''
          }`,
          client: c,
          waMessage: `Hi ${c.client_name}, greetings from Analogi Pict. Just a reminder to choose your ${c.edit_quota} favorite photos via the Client Portal (${c.order_id}) so our editors can start processing them. Thank you!`
        });
      }

      // 5. Lainnya: Pelunasan tertunda saat/sesudah sesi, atau Final Access hampir tutup
      const photoDiff = getDiffDaysFromAnchor(c.photo_date, anchorDate);
      const isPostOrImminentSession =
        c.status === 'photo_session' ||
        c.status === 'file_uploaded' ||
        c.status === 'selection_pending' ||
        c.status === 'editing' ||
        c.status === 'final_access' ||
        (c.status === 'confirmed' && photoDiff !== null && photoDiff <= 1);

      if (c.payment_status === 'DP' && isPostOrImminentSession) {
        const remaining = Math.max(0, (c.total_price || c.package_price) - c.paid_amount);
        items.push({
          id: `${c.id}-pay-due`,
          category: 'other',
          severity: c.status === 'photo_session' || c.status === 'final_access' ? 'high' : 'medium',
          badgeLabel: 'Not Fully Paid (Deposit)',
          title: `Final payment for ${c.client_name} not verified yet`,
          description: `${c.order_id} · Balance ${formatRupiah(remaining)} · Stage ${
            getStatusDetails(c.status).label
          }`,
          client: c,
          waMessage: `Hi ${c.client_name}, this is a note that the remaining balance for package ${c.package_name} of ${formatRupiah(
            remaining
          )} for order ${c.order_id} can be transferred to ${BANK_LINE}. Thank you!`
        });
      }

      if (c.status === 'final_access' && c.final_access_expires_at) {
        const expDiff = getDiffDaysFromAnchor(c.final_access_expires_at, anchorDate);
        if (expDiff !== null && expDiff >= 0 && expDiff <= 2) {
          items.push({
            id: `${c.id}-final-exp`,
            category: 'other',
            severity: 'high',
            badgeLabel: expDiff === 0 ? 'Access Ends Today' : `Access Left ${expDiff} Days`,
            title: `Final Delivery download period ${c.client_name} almost expired`,
            description: `${c.order_id} · Access ends ${formatDateIndo(
              c.final_access_expires_at
            )}. Remind the client to download their files.`,
            client: c,
            waMessage: `Hi ${c.client_name}, your Analogi Pict final file download access (${c.order_id}) remains open until ${formatDateIndo(
              c.final_access_expires_at
            )}. Please download & back up all JPG and Edited Files before the link closes automatically!`
          });
        }
      }
    });

    const severityRank = { critical: 0, high: 1, medium: 2 };
    return items.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  }, [yearClients, anchorDate]);

  const attentionCounts = useMemo(() => {
    return {
      all: attentionItems.length,
      no_fg: attentionItems.filter(i => i.category === 'no_fg').length,
      editing_overdue: attentionItems.filter(i => i.category === 'editing_overdue').length,
      editing_near: attentionItems.filter(i => i.category === 'editing_near').length,
      selection_waiting: attentionItems.filter(i => i.category === 'selection_waiting').length,
      other: attentionItems.filter(i => i.category === 'other').length
    };
  }, [attentionItems]);

  const visibleAttentionItems = useMemo(() => {
    if (attentionFilter === 'all') return attentionItems;
    return attentionItems.filter(i => i.category === attentionFilter);
  }, [attentionItems, attentionFilter]);

  // Audit Log filtering & derived values
  const uniqueAdminIds = Array.from(
    new Set(logs.map(l => l.admin_user_id || 'ADM-001'))
  ).sort();

  const stateTransitionCount = logs.filter(
    l => l.event_type === 'state_transition' || Boolean(l.from_status && l.to_status)
  ).length;

  const filteredAuditLogs = logs.filter(log => {
    const isTransition =
      log.event_type === 'state_transition' || Boolean(log.from_status && log.to_status);

    if (auditTypeFilter === 'state_transition' && !isTransition) return false;
    if (auditTypeFilter === 'payment' && log.event_type !== 'payment') return false;
    if (auditTypeFilter === 'data_update' && log.event_type !== 'data_update') return false;
    if (auditTypeFilter === 'portal_action' && log.event_type !== 'portal_action') return false;

    if (auditClientFilter !== 'all') {
      if (log.order_id !== auditClientFilter && log.client_id !== auditClientFilter) {
        return false;
      }
    }

    if (auditAdminFilter !== 'all') {
      if ((log.admin_user_id || 'ADM-001') !== auditAdminFilter) {
        return false;
      }
    }

    if (auditSearch.trim()) {
      const q = auditSearch.toLowerCase();
      const haystack = [
        log.timestamp,
        log.admin_user_id,
        log.actor,
        log.action,
        log.details,
        log.order_id || '',
        log.client_name || '',
        getAuditStatusLabel(log.from_status),
        getAuditStatusLabel(log.to_status)
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  const visibleAuditLogs = showAllAuditLogs
    ? filteredAuditLogs
    : filteredAuditLogs.slice(0, 10);

  const handleExportAuditCsv = () => {
    const headers = [
      'Timestamp',
      'Admin User ID',
      'Actor',
      'Order ID',
      'Client Name',
      'Event Type',
      'From Status',
      'To Status',
      'Details'
    ];
    const rows = filteredAuditLogs.map(log => [
      log.timestamp,
      log.admin_user_id || 'ADM-001',
      log.actor,
      log.order_id || '-',
      log.client_name || '-',
      log.event_type || 'activity',
      log.from_status ? getAuditStatusLabel(log.from_status) : '-',
      log.to_status ? getAuditStatusLabel(log.to_status) : '-',
      `"${(log.details || '').replace(/"/g, '""')}"`
    ]);

    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `analogi-audit-log-${selectedYear}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Welcome banner with photo collage */}
      <div className="relative overflow-hidden rounded-[28px] border border-white/80 bg-gradient-to-br from-[#E6F0FB] via-[#F7EEF6] to-[#FCE4EC] shadow-[0_24px_60px_-34px_rgba(150,60,95,0.45)]">
        <div className="relative grid lg:grid-cols-[1.15fr_1fr] min-h-[260px] lg:min-h-[330px]">
          <div className="relative z-10 flex flex-col justify-center px-6 sm:px-10 py-9 lg:py-12">
            <span className="inline-flex w-fit items-center gap-2 px-3 py-1 mb-4 rounded-full bg-white/70 border border-white text-[11px] font-semibold tracking-[0.14em] uppercase text-[#C23F69]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D9577F]" /> {BRAND.name} Studio
            </span>
            <h1 className="font-display text-[26px] sm:text-[34px] lg:text-[40px] font-extrabold text-[#1F1720] leading-[1.12] tracking-tight max-w-xl">
              Behind every iconic graduation portrait is a solid team making it happen.
            </h1>
            <p className="mt-4 text-[15px] sm:text-base text-[#4A3A43]">
              Let&apos;s manage the chaos and deliver magic today.
            </p>
          </div>

          {/* Collage (ganti foto di public/images/analogi/) */}
          <div className="relative h-56 sm:h-72 lg:h-auto" aria-hidden="true">
            <div
              className="absolute inset-0 lg:right-[34%] bg-cover banner-kenburns"
              style={{
                backgroundImage: `url('${BRAND.images.banner}')`,
                backgroundPosition: '50% 30%',
                WebkitMaskImage: 'linear-gradient(to right, transparent 0%, #000 30%)',
                maskImage: 'linear-gradient(to right, transparent 0%, #000 30%)'
              }}
            />
            <div className="hidden lg:block absolute top-4 right-4 w-[38%] h-[52%] rounded-[22px] overflow-hidden ring-4 ring-white/80 shadow-xl rotate-[2deg]">
              <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${BRAND.images.bannerSide1}')` }} />
            </div>
            <div className="hidden lg:block absolute bottom-4 right-6 w-[40%] h-[40%] rounded-[22px] overflow-hidden ring-4 ring-white/80 shadow-xl -rotate-[2deg]">
              <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${BRAND.images.bannerSide2}')` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={onOpenNewBookingModal}
          className="flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-[#E2628B] to-[#EE89A8] rounded-2xl shadow-[0_14px_28px_-14px_rgba(217,87,127,0.9)] hover:brightness-105 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Booking</span>
        </button>
        <button
          onClick={() => onNavigateTab('requests')}
          className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#2B1F27] bg-white hover:bg-[#FCEEF3] border border-[#EAD5DE] rounded-2xl shadow-sm transition-colors"
        >
          <CalendarCheck className="w-4 h-4 text-[#6F5A66]" />
          <span>Booking Requests ({requests.length})</span>
        </button>
        <button
          onClick={onOpenNewTransactionModal}
          className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#2B1F27] bg-white hover:bg-[#FCEEF3] border border-[#EAD5DE] rounded-2xl shadow-sm transition-colors"
        >
          <CreditCard className="w-4 h-4 text-[#6F5A66]" />
          <span>Record Transaction</span>
        </button>
        <button
          onClick={() => onNavigateTab('database')}
          className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#2B1F27] bg-white hover:bg-[#FCEEF3] border border-[#EAD5DE] rounded-2xl shadow-sm transition-colors"
        >
          <Search className="w-4 h-4 text-[#6F5A66]" />
          <span>Find Client</span>
        </button>
      </div>

      {/* 2. Overview metric cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5">
        {[
          {
            key: 'clients',
            label: 'Total Clients',
            value: totalClients,
            caption: `Operational year ${selectedYear} · 100% Active`,
            icon: Users,
            tile: 'bg-[#FDE4EC] text-[#D9577F]',
            onClick: () => onNavigateTab('database')
          },
          {
            key: 'sessions',
            label: 'Upcoming Sessions',
            value: upcomingSessions.length,
            caption: `${sessionsToday.length} sessions today · All regions`,
            icon: Calendar,
            tile: 'bg-[#ECE7FB] text-[#7C6BD6]',
            onClick: () => scrollToSection('upcoming-sessions')
          },
          {
            key: 'payments',
            label: 'Pending Payments',
            value: pendingPaymentsClients.length,
            caption: 'Awaiting final payment',
            icon: CreditCard,
            tile: 'bg-[#FDF1D6] text-[#D49A1E]',
            onClick: () => scrollToSection('dp-clients')
          },
          {
            key: 'editing',
            label: 'Active Editing',
            value: activeEditing.length,
            caption: 'Max 10-day deadline',
            icon: Brush,
            tile: 'bg-[#E3EFFC] text-[#4A8BD6]',
            onClick: () => scrollToSection('editing-monitor')
          }
        ].map(card => {
          const Icon = card.icon;
          return (
            <button
              type="button"
              key={card.key}
              onClick={card.onClick}
              className="soft-card text-left w-full cursor-pointer bg-white/90 border border-[#F3E3EA] p-6 rounded-3xl hover:-translate-y-0.5 hover:border-[#EBC3D2] transition-all"
            >
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${card.tile}`}>
                <Icon className="w-6 h-6" />
              </div>
              <p className="mt-7 text-[13px] font-bold uppercase tracking-[0.04em] text-[#2B1F27]">{card.label}</p>
              <div className="mt-1 text-[40px] leading-none font-extrabold text-[#1F1720] font-display tabular-nums">
                <CountUp value={card.value} />
              </div>
              <p className="mt-3 text-[13px] text-[#4A3A43]">{card.caption}</p>
            </button>
          );
        })}
      </div>

      {/* 2B. NEED ATTENTION PANEL */}
      <section className="bg-[#FFFFFF] border border-amber-200 rounded-2xl p-5 shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F1DDE5]">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
                  Need Attention
                </h2>
                <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded-full bg-rose-50 text-rose-600 border border-rose-200">
                  {attentionCounts.all} Need Action
                </span>
              </div>
              <p className="text-xs text-[#6F5A66] mt-0.5">
                Priority list: clients without a photographer, editing past/near deadline, photos not yet selected, and other important follow-ups.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('database')}
            className="text-xs font-semibold text-[#C23F69] hover:underline flex items-center gap-1 shrink-0"
          >
            <span>Open Main Database</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            { id: 'all' as AttentionCategory, label: `All (${attentionCounts.all})` },
            { id: 'no_fg' as AttentionCategory, label: `No Photographer (${attentionCounts.no_fg})` },
            {
              id: 'editing_overdue' as AttentionCategory,
              label: `Editing Past Deadline (${attentionCounts.editing_overdue})`
            },
            {
              id: 'editing_near' as AttentionCategory,
              label: `Editing Near Deadline (${attentionCounts.editing_near})`
            },
            {
              id: 'selection_waiting' as AttentionCategory,
              label: `Photos Not Selected (${attentionCounts.selection_waiting})`
            },
            { id: 'other' as AttentionCategory, label: `Other (${attentionCounts.other})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAttentionFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors border cursor-pointer ${
                attentionFilter === tab.id
                  ? 'bg-[#D9577F] text-[#FFFFFF] border-[#D9577F]'
                  : 'bg-[#FFF7FA] text-[#6F5A66] border-[#F1DDE5] hover:text-[#2B1F27]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Alerts List */}
        {visibleAttentionItems.length === 0 ? (
          <div className="py-8 text-center bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl space-y-1">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
            <p className="text-xs font-semibold text-[#2B1F27]">
              No Need Attention items in this category!
            </p>
            <p className="text-[11px] text-[#9C8792]">
              All schedules, photographers, and deadlines are on track.
            </p>
          </div>
        ) : (
          <div className="max-h-[360px] overflow-y-auto space-y-2 pr-1">
            {visibleAttentionItems.map(item => {
              const sevStyles =
                item.severity === 'critical'
                  ? 'border-l-rose-500 bg-rose-50'
                  : item.severity === 'high'
                  ? 'border-l-amber-400 bg-amber-50'
                  : 'border-l-blue-400 bg-[#FCEEF3]';

              const badgeStyles =
                item.severity === 'critical'
                  ? 'bg-rose-50 text-rose-600 border-rose-200'
                  : item.severity === 'high'
                  ? 'bg-amber-50 text-amber-600 border-amber-200'
                  : 'bg-blue-50 text-blue-600 border-blue-200';

              const IconComp =
                item.category === 'no_fg'
                  ? UserX
                  : item.category === 'editing_overdue' || item.category === 'editing_near'
                  ? Clock
                  : item.category === 'selection_waiting'
                  ? ImageIcon
                  : AlertCircle;

              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border border-[#F1DDE5] border-l-4 ${sevStyles} flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#D9577F]/40 transition-colors`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-[#FFF7FA] border border-[#F1DDE5] text-[#C23F69] shrink-0 mt-0.5">
                      <IconComp className="w-4 h-4" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded border ${badgeStyles}`}
                        >
                          {item.badgeLabel}
                        </span>
                        <span className="text-xs font-bold text-[#2B1F27] truncate">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6F5A66]">{item.description}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.waMessage && (
                      <a
                        href={buildWhatsAppLink(item.client.phone, item.waMessage)}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 text-[11px] font-semibold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Send WA</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectClient(item.client)}
                      className="px-3 py-1.5 text-[11px] font-bold text-[#FFFFFF] bg-[#D9577F] hover:bg-[#EE89A8] rounded-lg transition-colors cursor-pointer"
                    >
                      {item.category === 'no_fg' ? 'Assign Photographer' : 'Open Details'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2C. EDITING MONITOR (di bawah Need Attention, di atas Today's Tasks) */}
      <section
        id="editing-monitor"
        className="scroll-mt-24 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl p-5"
      >
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#F1DDE5]">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#C23F69]" />
            <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
              Editing Monitor
            </h2>
          </div>
          <span className="text-xs font-mono text-[#A8335A] font-bold">
            {activeEditing.length} in Queue
          </span>
        </div>

        {activeEditing.length === 0 ? (
          <p className="text-xs text-[#9C8792] text-center py-6">
            No active editing queue at the moment.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {activeEditing.map(client => {
              const hasFg =
                client.photographer?.trim() && client.photographer !== 'Unassigned';
              const pickedCount = client.selected_photo_ids?.length || 0;
              return (
                <div
                  key={client.id}
                  className="p-3.5 bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl space-y-2.5 flex flex-col"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectClient(client)}
                        className="text-xs font-bold text-[#2B1F27] hover:text-[#C23F69] hover:underline text-left cursor-pointer"
                        title="Open client data"
                      >
                        {client.client_name}
                      </button>
                      <div className="text-[11px] text-[#6F5A66] font-mono">
                        {client.order_id} · {client.package_name} ({client.edit_quota} Photos)
                      </div>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 text-[10px] font-mono font-bold bg-amber-50 text-amber-600 border border-amber-200 rounded">
                      Target: {formatDateIndo(client.editing_deadline)}
                    </span>
                  </div>

                  <div className="text-[11px] text-[#6F5A66] space-y-0.5">
                    <div>Campus: <span className="text-[#2B1F27]">{client.campus || '-'}</span></div>
                    <div>
                      FG:{' '}
                      <span className={hasFg ? 'text-[#2B1F27]' : 'text-amber-600'}>
                        {hasFg ? client.photographer : 'Not Set'}
                      </span>
                    </div>
                    <div>
                      List edit:{' '}
                      <span className="text-[#2B1F27]">
                        {pickedCount > 0 ? `${pickedCount} photos` : 'None yet'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectClient(client)}
                    className="text-[11px] text-[#C23F69] font-semibold hover:underline self-start cursor-pointer"
                  >
                    View Drive link &amp; photo numbers &rarr;
                  </button>

                  {/* Single-Click "EDITING SELESAI & BUKA FINAL ACCESS" Button */}
                  <button
                    onClick={() => onFinishEditingAndOpenFinalAccess(client.id)}
                    className="mt-auto w-full flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold text-[#FFFFFF] bg-gradient-to-r from-[#D9577F] to-[#EE89A8] hover:from-[#EE89A8] hover:to-[#D9577F] rounded-lg transition-all shadow-sm active:scale-98"
                    title="One button: sets status to Final Access, opens the Edited Files folder, issues the invoice, and starts the 7-calendar-day access period"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>EDITING DONE &amp; OPEN FINAL ACCESS</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Two-Column Operational Command Split: Today's Tasks & Smart Reminders */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Today's Tasks & Upcoming Sessions */}
        <div className="lg:col-span-2 space-y-6">
          {/* Today's Tasks (Section 17.4 & 5.2) */}
          <div className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#F1DDE5]">
              <div className="flex items-center gap-2.5">
                <div className="w-2 h-2 rounded-full bg-[#D9577F]" />
                <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
                  Today's Tasks &amp; Operational Priorities
                </h2>
              </div>
              <span className="text-xs font-mono text-[#9C8792]">
                Target Due Today
              </span>
            </div>

            <div className="space-y-2.5">
              {/* Task 1: Sesi foto hari ini */}
              <div className="flex items-center justify-between p-3.5 bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl hover:border-[#D9577F]/30 transition-colors">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-blue-50 text-blue-600 rounded-lg shrink-0 mt-0.5">
                    <Camera className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[#2B1F27]">
                      Today's Graduation Photo Sessions ({sessionsToday.length} Booking)
                    </h3>
                    <p className="text-xs text-[#6F5A66] mt-0.5">
                      {sessionsToday.length > 0
                        ? sessionsToday
                            .slice(0, 2)
                            .map(
                              s =>
                                `${s.client_name} (${s.campus} · FG ${
                                  s.photographer?.trim() || 'Not Set'
                                }) ${s.session_time}`
                            )
                            .join('; ')
                        : 'No photo sessions scheduled today.'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    if (sessionsToday[0]) {
                      onSelectClient(sessionsToday[0]);
                    } else {
                      onNavigateTab('database');
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-[#C23F69] hover:text-[#A8335A] hover:bg-[#D9577F]/10 rounded-lg transition-colors shrink-0"
                >
                  Open Details
                </button>
              </div>

              {/* Task 2: Upload JPG Fotografer */}
              <div className="flex items-center justify-between p-3.5 bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl hover:border-[#D9577F]/30 transition-colors">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-purple-50 text-purple-600 rounded-lg shrink-0 mt-0.5">
                    <FolderOpen className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[#2B1F27]">
                      Photographer Drive JPG Folder Check ({jpgUploadsPending.length} in Queue)
                    </h3>
                    <p className="text-xs text-[#6F5A66] mt-0.5">
                      Check that the RAW/JPG files uploaded by photographers for ongoing sessions are complete.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => onNavigateTab('database')}
                  className="px-3 py-1.5 text-xs font-medium text-[#6F5A66] hover:text-[#2B1F27] hover:bg-[#F8E3EB] rounded-lg transition-colors shrink-0"
                >
                  Check Drive
                </button>
              </div>

              {/* Task 3: Klien belum seleksi foto */}
              <div className="flex items-center justify-between p-3.5 bg-[#FCEEF3] border border-[#F1DDE5] rounded-xl hover:border-amber-300 transition-colors">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-amber-50 text-amber-600 rounded-lg shrink-0 mt-0.5">
                    <Hourglass className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[#2B1F27]">
                      Client Photo Selection Reminder ({selectionPending.length} Clients Waiting)
                    </h3>
                    <p className="text-xs text-[#6F5A66] mt-0.5">
                      {selectionPending.length > 0
                        ? `${selectionPending[0].client_name} (${selectionPending[0].campus}) and ${Math.max(
                            0,
                            selectionPending.length - 1
                          )} other clients have not submitted their edit list.`
                        : 'All gallery clients have submitted their edit selection.'}
                    </p>
                  </div>
                </div>
                {selectionPending[0] ? (
                  <a
                    href={buildWhatsAppLink(
                      selectionPending[0].phone,
                      `Hi ${selectionPending[0].client_name}, this is Analogi Pict. Just a reminder that your graduation photo gallery for ${selectionPending[0].campus} is ready to be selected in the Client Portal. Thank you!`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 text-xs font-medium text-emerald-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors shrink-0"
                  >
                    Send WA
                  </a>
                ) : (
                  <button
                    onClick={() => onNavigateTab('database')}
                    className="px-3 py-1.5 text-xs font-medium text-[#6F5A66] hover:text-[#2B1F27] hover:bg-[#F8E3EB] rounded-lg transition-colors shrink-0"
                  >
                    View Data
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Upcoming Sessions List */}
          <div id="upcoming-sessions" className="scroll-mt-24 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#F1DDE5]">
              <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
                Upcoming Photo Sessions ({upcomingSessions.length})
              </h2>
              <button
                onClick={() => onNavigateTab('database')}
                className="text-xs font-medium text-[#C23F69] hover:underline flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[#F1DDE5]/50">
              {upcomingSessions.map(c => {
                const statusInfo = getStatusDetails(c.status);
                return (
                  <div
                    key={c.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FCEEF3]/40 px-2 rounded-lg transition-colors cursor-pointer"
                    onClick={() => onSelectClient(c)}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-[#C23F69]">
                          {c.order_id}
                        </span>
                        <span className="text-xs font-semibold text-[#2B1F27]">
                          {c.client_name}
                        </span>
                        <span className="text-[11px] text-[#9C8792]">·</span>
                        <span className="text-xs text-[#6F5A66]">{c.campus}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9C8792]">
                        <span>Date: {formatDateIndo(c.photo_date)}</span>
                        <span>Time: {c.session_time}</span>
                        <span
                          className={
                            c.photographer?.trim() && c.photographer !== 'Unassigned'
                              ? ''
                              : 'text-amber-600 font-medium'
                          }
                        >
                          FG:{' '}
                          {c.photographer?.trim() && c.photographer !== 'Unassigned'
                            ? c.photographer
                            : 'Not Set'}
                        </span>
                        <span>Package: {c.package_name}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border ${statusInfo.badgeBg} ${statusInfo.badgeText} ${statusInfo.badgeBorder}`}
                      >
                        {statusInfo.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Klien yang sudah bayar DP */}
          <div id="dp-clients" className="scroll-mt-24 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#F1DDE5]">
              <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
                Clients Who Paid a Deposit ({pendingPaymentsClients.length})
              </h2>
              <button
                onClick={() => onNavigateTab('finance')}
                className="text-xs font-medium text-[#C23F69] hover:underline flex items-center gap-1"
              >
                <span>Open Finance</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pendingPaymentsClients.length === 0 ? (
              <p className="text-xs text-[#9C8792] text-center py-6">
                No clients with deposit status yet.
              </p>
            ) : (
              <div className="divide-y divide-[#F1DDE5]/50">
                {pendingPaymentsClients.map(c => (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => onSelectClient(c)}
                    className="w-full text-left py-3 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#FCEEF3]/40 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold text-[#C23F69]">{c.order_id}</span>
                        <span className="text-xs font-semibold text-[#2B1F27]">{c.client_name}</span>
                        <span className="text-[11px] text-[#9C8792]">·</span>
                        <span className="text-xs text-[#6F5A66]">{c.campus}</span>
                      </div>
                      <div className="text-xs text-[#9C8792]">
                        Photo date: {formatDateIndo(c.photo_date)} · Package: {c.package_name}
                      </div>
                    </div>
                    <span className="shrink-0 px-2.5 py-1 text-[11px] font-medium rounded-lg border bg-amber-50 text-amber-600 border-amber-200">
                      Deposit · awaiting final payment
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 1 Col: Smart Reminders & Recent Activity */}
        <div className="space-y-6">
          {/* Smart Reminders Feed (Section 17.2) */}
          <div className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#F1DDE5]">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#C23F69]" />
                <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
                  Smart Reminders
                </h2>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 bg-[#FCEEF3] border-l-2 border-[#D9577F] rounded-r-lg space-y-1">
                <span className="font-bold text-[#2B1F27] block">Deposits Not Yet Confirmed</span>
                <p className="text-[#6F5A66] leading-snug">
                  There are {requests.length} prospective graduates in the Booking Requests queue awaiting verification.
                </p>
                <button
                  onClick={() => onNavigateTab('requests')}
                  className="text-[11px] text-[#C23F69] font-semibold hover:underline inline-block mt-1"
                >
                  Open Queue &rarr;
                </button>
              </div>

              <div className="p-3 bg-[#FCEEF3] border-l-2 border-emerald-500 rounded-r-lg space-y-1">
                <span className="font-bold text-[#2B1F27] block">Final Access Active</span>
                <p className="text-[#6F5A66] leading-snug">
                  Clients in Final Delivery have an active download period. Remind them to back up their files.
                </p>
              </div>
            </div>
          </div>

          {/* Recent Activity Stream (Section 5.2) */}
          <div className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#F1DDE5]">
              <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
                Recent State Transitions
              </h2>
              <a
                href="#audit-log-section"
                className="text-[11px] font-semibold text-[#C23F69] hover:underline"
              >
                View All &darr;
              </a>
            </div>
            <div className="space-y-3">
              {logs.slice(0, 4).map(log => (
                <div key={log.id} className="text-xs space-y-1 pb-2.5 border-b border-[#F1DDE5]/40 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-[#9C8792]">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#FFF7FA] border border-[#F1DDE5] text-[#C23F69]">
                      {log.admin_user_id || 'ADM-001'}
                    </span>
                    <span className="text-[10px] font-mono">{log.timestamp}</span>
                  </div>
                  <div className="font-semibold text-[#2B1F27] text-[11px]">
                    {log.order_id ? `${log.order_id} · ${log.client_name}` : log.action}
                  </div>
                  <p className="text-[#6F5A66] text-[11px] leading-relaxed">{log.details}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 4. DETAILED AUDIT LOG & PROJECT PROGRESSION SYSTEM */}
      <section
        id="audit-log-section"
        className="bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl overflow-hidden"
      >
        {/* Audit Log Header */}
        <div className="p-5 border-b border-[#F1DDE5] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FCEEF3] border border-[#D9577F]/30 flex items-center justify-center text-[#C23F69] shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-[#2B1F27] tracking-wide uppercase">
                  Detailed Audit Log &amp; Project Progression
                </h2>
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-[#D9577F]/15 text-[#A8335A] border border-[#D9577F]/30 rounded">
                  {stateTransitionCount} State Transitions · {logs.length} Total Logs
                </span>
              </div>
              <p className="text-xs text-[#6F5A66] mt-0.5">
                Automatic record of every project stage change, with precise timestamps and the person responsible.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleExportAuditCsv}
              className="px-3 py-1.5 text-xs font-semibold text-[#2B1F27] bg-[#FCEEF3] hover:bg-[#F8E3EB] border border-[#F1DDE5] rounded-xl transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#C23F69]" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Audit Log Filters */}
        <div className="p-4 bg-[#FFF7FA]/70 border-b border-[#F1DDE5] space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
            {/* Search Box */}
            <div className="relative md:col-span-5">
              <Search className="w-3.5 h-3.5 text-[#9C8792] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearch}
                onChange={e => setAuditSearch(e.target.value)}
                placeholder="Search Order ID, Client, Admin ID (ADM-001), or status transition..."
                className="w-full pl-9 pr-3 py-2 bg-[#FFFFFF] border border-[#F1DDE5] rounded-lg text-[#2B1F27] placeholder-[#9C8792] focus:outline-none focus:border-[#D9577F]"
              />
            </div>

            {/* Client Progression Filter */}
            <div className="md:col-span-4">
              <select
                value={auditClientFilter}
                onChange={e => setAuditClientFilter(e.target.value)}
                className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#F1DDE5] rounded-lg text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
              >
                <option value="all">All Client Projects (Progression Timeline)</option>
                {clients.map(c => (
                  <option key={c.id} value={c.order_id}>
                    {c.order_id} · {c.client_name}
                  </option>
                ))}
              </select>
            </div>

            {/* Admin Operator Filter */}
            <div className="md:col-span-3">
              <select
                value={auditAdminFilter}
                onChange={e => setAuditAdminFilter(e.target.value)}
                className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#F1DDE5] rounded-lg text-[#2B1F27] focus:outline-none focus:border-[#D9577F] font-mono"
              >
                <option value="all">All Admin / Actor IDs</option>
                {uniqueAdminIds.map(id => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Event Category Tabs */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[11px] text-[#9C8792] font-semibold flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3" />
              <span>Category:</span>
            </span>
            {[
              { id: 'all', label: `All Activities (${logs.length})` },
              { id: 'state_transition', label: `State Transitions (${stateTransitionCount})` },
              { id: 'payment', label: 'Payments' },
              { id: 'data_update', label: 'Edit Client Data' },
              { id: 'portal_action', label: 'Client Portal' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setAuditTypeFilter(tab.id)}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors border ${
                  auditTypeFilter === tab.id
                    ? 'bg-[#D9577F] text-[#FFFFFF] border-[#D9577F]'
                    : 'bg-[#FFFFFF] text-[#6F5A66] border-[#F1DDE5] hover:text-[#2B1F27]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Audit Log Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FFF7FA] border-b border-[#F1DDE5] text-[#9C8792] font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 font-mono">Timestamp</th>
                <th className="py-3 px-4">Admin User ID</th>
                <th className="py-3 px-4">Project / Client</th>
                <th className="py-3 px-4">Stage Transition (Progression)</th>
                <th className="py-3 px-4">Audit Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1DDE5]/50">
              {visibleAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#9C8792]">
                    No audit records match the current filter.
                  </td>
                </tr>
              ) : (
                visibleAuditLogs.map(log => {
                  const matchedClient = clients.find(
                    c => c.id === log.client_id || c.order_id === log.order_id
                  );
                  const isTransition = Boolean(log.from_status && log.to_status);

                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-[#FCEEF3]/60 transition-colors align-top"
                    >
                      {/* Timestamp */}
                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#6F5A66] whitespace-nowrap">
                        {log.timestamp}
                      </td>

                      {/* Admin User ID & Actor */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded bg-[#FFF7FA] border border-[#D9577F]/30 font-mono text-[11px] font-bold text-[#C23F69]">
                            <ShieldCheck className="w-3 h-3" />
                            <span>{log.admin_user_id || 'ADM-001'}</span>
                          </span>
                          <span className="text-[11px] text-[#6F5A66]">{log.actor}</span>
                        </div>
                      </td>

                      {/* Project / Client */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {log.order_id ? (
                          <button
                            type="button"
                            onClick={() => matchedClient && onSelectClient(matchedClient)}
                            disabled={!matchedClient}
                            className={`text-left group ${
                              matchedClient ? 'cursor-pointer' : 'cursor-default'
                            }`}
                          >
                            <span className="font-mono font-bold text-[#A8335A] group-hover:underline block">
                              {log.order_id}
                            </span>
                            <span className="text-[11px] text-[#2B1F27] block">
                              {log.client_name || '-'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#9C8792]">Global System</span>
                        )}
                      </td>

                      {/* Progression Badges */}
                      <td className="py-3.5 px-4">
                        {isTransition ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-[#FFF7FA] border border-[#F1DDE5] text-[11px] text-[#6F5A66] font-medium">
                              {getAuditStatusLabel(log.from_status)}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#C23F69] shrink-0" />
                            <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-600 font-semibold">
                              {getAuditStatusLabel(log.to_status)}
                            </span>
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[#FFF7FA] border border-[#F1DDE5] text-[11px] text-[#6F5A66] font-medium">
                            {log.action}
                          </span>
                        )}
                      </td>

                      {/* Details */}
                      <td className="py-3.5 px-4 max-w-md">
                        <p className="text-xs text-[#2B1F27] leading-relaxed">{log.details}</p>
                        {log.changed_fields && log.changed_fields.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {log.changed_fields.map(f => (
                              <span
                                key={f}
                                className="px-1.5 py-0.5 text-[10px] font-mono bg-[#FFF7FA] border border-[#F1DDE5] text-[#6F5A66] rounded"
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="p-3.5 bg-[#FFF7FA] border-t border-[#F1DDE5] flex items-center justify-between text-xs text-[#9C8792]">
          <span>
            Showing {visibleAuditLogs.length} of {filteredAuditLogs.length} audit records
          </span>
          {filteredAuditLogs.length > 10 && (
            <button
              onClick={() => setShowAllAuditLogs(!showAllAuditLogs)}
              className="text-[#C23F69] hover:underline font-semibold"
            >
              {showAllAuditLogs
                ? 'Show Less (10 Latest)'
                : `Show All (${filteredAuditLogs.length} Log)`}
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
