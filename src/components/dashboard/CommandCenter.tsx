import React, { useState, useMemo } from 'react';
import { EmberSparks } from '../common/EmberSparks';
import {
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
  PenLine,
  ExternalLink,
  Inbox,
  ChevronLeft,
  ChevronRight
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
import { LiveWeatherMapCard } from './LiveWeatherMapCard';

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
  onOpenClientPortal?: () => void;
  onOpenFgPortal?: () => void;
  onOpenScheduleEditingMonitor?: () => void;
  customHeroImage?: string;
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
  onFinishEditingAndOpenFinalAccess,
  onOpenClientPortal,
  onOpenFgPortal,
  onOpenScheduleEditingMonitor,
  customHeroImage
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
  const finalAccessClients = yearClients.filter(c => c.status === 'final_access');

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Operational anchor date (2027-02-12 while system clock is pre-2027, or today otherwise)
  const todayStr =
    selectedYear === 2027 && new Date().getFullYear() < 2027
      ? '2027-02-12'
      : new Date().toISOString().split('T')[0];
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
        !c.photographer || c.photographer.trim() === '' || (c.photographer === 'Belum Ditugaskan' || c.photographer.toLowerCase() === 'unassigned');

      // 1. Belum dapat fotografer (FG kosong)
      if (hasNoFg) {
        const photoDiff = getDiffDaysFromAnchor(c.photo_date, anchorDate);
        const isUrgentSession =
          c.status === 'photo_session' || (photoDiff !== null && photoDiff <= 3);
        items.push({
          id: `${c.id}-no-fg`,
          category: 'no_fg',
          severity: isUrgentSession ? 'critical' : 'high',
          badgeLabel: 'Belum Ada FG',
          title: `${c.client_name} belum memiliki fotografer (FG)`,
          description: `${c.order_id} · ${c.campus} · Jadwal foto ${formatDateIndo(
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
            badgeLabel: `Lewat Deadline +${overdueDays} Hari`,
            title: `Editing ${c.client_name} melewati deadline`,
            description: `${c.order_id} · Target selesai ${formatDateIndo(
              c.editing_deadline
            )} (${c.package_name}, ${c.edit_quota} foto)`,
            client: c
          });
        } else if (editDiff !== null && editDiff >= 0 && editDiff <= 3) {
          items.push({
            id: `${c.id}-edit-near`,
            category: 'editing_near',
            severity: editDiff === 0 ? 'critical' : 'high',
            badgeLabel: editDiff === 0 ? 'Deadline Hari Ini' : `Deadline H-${editDiff}`,
            title: `Editing ${c.client_name} mendekati deadline`,
            description: `${c.order_id} · Target selesai ${formatDateIndo(
              c.editing_deadline
            )} (${c.package_name}, ${c.edit_quota} foto)`,
            client: c
          });
        }
      }

      // 4. Klien belum melakukan pemilihan foto edit
      if (c.status === 'selection_pending' || c.status === 'file_uploaded') {
        const selDiff = getDiffDaysFromAnchor(c.selection_deadline, anchorDate);
        let badge = 'Belum Pilih Foto';
        let sev: 'critical' | 'high' | 'medium' = 'medium';
        if (selDiff !== null && selDiff < 0) {
          badge = `Seleksi Lewat +${Math.abs(selDiff)} Hari`;
          sev = 'high';
        } else if (selDiff !== null && selDiff <= 2) {
          badge = selDiff === 0 ? 'Batas Pilih Hari Ini' : `Batas Pilih H-${selDiff}`;
          sev = 'high';
        }
        items.push({
          id: `${c.id}-sel-wait`,
          category: 'selection_waiting',
          severity: sev,
          badgeLabel: badge,
          title: `${c.client_name} belum mengirim pilihan foto edit`,
          description: `${c.order_id} · ${c.campus} · Kuota ${c.edit_quota} foto${
            c.selection_deadline ? ` · Batas ${formatDateIndo(c.selection_deadline)}` : ''
          }`,
          client: c,
          waMessage: `Halo Kak ${c.client_name}, salam dari Analogi Pict. Mengingatkan untuk memilih ${c.edit_quota} foto favorit melalui Client Portal (${c.order_id}) agar tim editor kami dapat segera memprosesnya ya Kak. Terima kasih!`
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
          badgeLabel: 'Belum Lunas (DP)',
          title: `Tagihan pelunasan ${c.client_name} belum diverifikasi`,
          description: `${c.order_id} · Sisa tagihan ${formatRupiah(remaining)} · Tahap ${
            getStatusDetails(c.status).label
          }`,
          client: c,
          waMessage: `Halo Kak ${c.client_name}, menginformasikan sisa pelunasan paket ${c.package_name} sebesar ${formatRupiah(
            remaining
          )} untuk pesanan ${c.order_id} dapat ditransfer ke rekening studio Analogi Pict ya Kak. Terima kasih!`
        });
      }

      if (c.status === 'final_access' && c.final_access_expires_at) {
        const expDiff = getDiffDaysFromAnchor(c.final_access_expires_at, anchorDate);
        if (expDiff !== null && expDiff >= 0 && expDiff <= 2) {
          items.push({
            id: `${c.id}-final-exp`,
            category: 'other',
            severity: 'high',
            badgeLabel: expDiff === 0 ? 'Akses Habis Hari Ini' : `Akses Sisa ${expDiff} Hari`,
            title: `Masa unduh Final Delivery ${c.client_name} hampir habis`,
            description: `${c.order_id} · Akses berakhir ${formatDateIndo(
              c.final_access_expires_at
            )}. Ingatkan klien segera download file.`,
            client: c,
            waMessage: `Halo Kak ${c.client_name}, akses unduh file final Analogi Pict (${c.order_id}) tersisa hingga ${formatDateIndo(
              c.final_access_expires_at
            )}. Segera unduh & amankan seluruh file JPG dan Edited Files sebelum link otomatis ditutup ya Kak!`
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

  // Combined compact timeline for "Aktivitas Terbaru & Jadwal Hari Ini"
  const compactFeedItems = useMemo(() => {
    const sessionEntries = sessionsToday.slice(0, 3).map(s => ({
      id: `today-${s.id}`,
      kind: 'session' as const,
      title: `${s.client_name} (${s.campus || '-'})`,
      meta: `${s.session_time} · FG ${s.photographer?.trim() || 'Belum Diisi'}`,
      client: s
    }));

    const logEntries = logs.slice(0, Math.max(2, 4 - sessionEntries.length)).map(log => {
      const matched = clients.find(c => c.id === log.client_id || c.order_id === log.order_id);
      return {
        id: `log-${log.id}`,
        kind: 'log' as const,
        title: log.order_id ? `${log.order_id} · ${log.client_name || log.action}` : log.action,
        meta: `${log.details} (${log.timestamp})`,
        client: matched
      };
    });

    return [...sessionEntries, ...logEntries].slice(0, 4);
  }, [sessionsToday, logs, clients]);

  // Recent client previews for Upcoming & Editing cards
  // Kalender 7 hari (diadaptasi dari Bestari): geser per minggu, pilih hari untuk melihat sesinya.
  const [calendarWeekOffset, setCalendarWeekOffset] = useState(0);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(todayStr);
  const calendarDays = useMemo(() => {
    const dayLabels = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(anchorDate);
      d.setDate(anchorDate.getDate() + calendarWeekOffset * 7 + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const daySessions = clients
        .filter(c => c.status !== 'cancelled' && c.photo_date === iso)
        .sort((a, b) => (a.session_time || '').localeCompare(b.session_time || ''));
      return { iso, dayShort: dayLabels[d.getDay()], dayNum: d.getDate(), isToday: iso === todayStr, sessions: daySessions };
    });
  }, [anchorDate, calendarWeekOffset, clients, todayStr]);
  const calendarWeekCount = useMemo(
    () => calendarDays.reduce((n, d) => n + d.sessions.length, 0),
    [calendarDays]
  );
  const selectedDayObj = useMemo(
    () => calendarDays.find(d => d.iso === selectedCalendarDate) || calendarDays[0],
    [calendarDays, selectedCalendarDate]
  );
  const shiftCalendarWeek = (delta: number) => {
    const next = delta === 0 ? 0 : calendarWeekOffset + delta;
    setCalendarWeekOffset(next);
    const d = new Date(anchorDate);
    d.setDate(anchorDate.getDate() + next * 7);
    setSelectedCalendarDate(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    );
  };
  const openEditingMonitor = () =>
    onOpenScheduleEditingMonitor ? onOpenScheduleEditingMonitor() : onNavigateTab('schedule');

  const editingPreview = useMemo(() => {
    return [...activeEditing]
      .sort((a, b) => (a.editing_deadline || '').localeCompare(b.editing_deadline || ''))
      .slice(0, 3);
  }, [activeEditing]);

  const formatShortDate = (dateStr?: string) => {
    const d = parseYmdLocal(dateStr);
    if (!d) return '-';
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(d);
  };

  const formatDeadlineTag = (dateStr?: string) => {
    const diff = getDiffDaysFromAnchor(dateStr, anchorDate);
    if (diff === null) return '-';
    if (diff < 0) return `+${Math.abs(diff)} hari`;
    if (diff === 0) return 'Hari ini';
    return `H-${diff}`;
  };

  // Full 12-month photo session trend (Jan-Des) for selectedYear based strictly on photo_date
  const bookingTrend = useMemo(() => {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const counts = new Array(12).fill(0) as number[];
    clients.forEach(c => {
      if (c.status === 'cancelled') return;
      const src = String(c.photo_date || '').trim();
      const match = /^(\d{4})-(\d{2})-\d{2}/.exec(src);
      if (!match) return;
      const y = Number(match[1]);
      const m = Number(match[2]) - 1;
      if (y === selectedYear && m >= 0 && m < 12) {
        counts[m] += 1;
      }
    });
    return monthNames.map((label, idx) => ({ label, value: counts[idx] }));
  }, [clients, selectedYear]);

  const trendChart = useMemo(() => {
    const width = 360;
    const top = 20;
    const bottom = 96;
    const n = bookingTrend.length;
    const maxVal = Math.max(1, ...bookingTrend.map(p => p.value));
    const step = n > 1 ? (width - 32) / (n - 1) : 0;
    const coords = bookingTrend.map((p, i) => ({
      x: 16 + i * step,
      y: bottom - (p.value / maxVal) * (bottom - top),
      ...p
    }));
    let line = '';
    coords.forEach((c, i) => {
      if (i === 0) {
        line = `M ${c.x} ${c.y}`;
      } else {
        const prev = coords[i - 1];
        const midX = (prev.x + c.x) / 2;
        line += ` C ${midX} ${prev.y}, ${midX} ${c.y}, ${c.x} ${c.y}`;
      }
    });
    const area = coords.length
      ? `${line} L ${coords[coords.length - 1].x} ${bottom} L ${coords[0].x} ${bottom} Z`
      : '';
    const peakIndex = coords.reduce((best, c, i) => (c.value > coords[best].value ? i : best), 0);
    return { coords, line, area, bottom, maxVal, peakIndex };
  }, [bookingTrend]);

  return (
    <div className="dashboard-container-90 space-y-4 sm:space-y-6 font-ui-inter">
      {/* ABOVE THE FOLD — V6 FULL-VIEWPORT APPLE LIQUID GLASS BENTO LAYOUT */}
      <div className="flex flex-col lg:grid lg:grid-rows-[minmax(256px,0.88fr)_minmax(340px,1.12fr)] gap-3.5 sm:gap-[18px] lg:min-h-[calc(100svh-146px)]">
        {/* TOP ROW (Balanced & Breathable ~44-46% height): Upcoming (3 cols) | Dominant Command Center (6 cols, no photo) | Editing (3 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-[18px] items-stretch">
          {/* LEFT: UPCOMING */}
          <section className="order-2 lg:order-1 lg:col-span-3 bestari-glass rounded-[20px] p-4 sm:px-5 sm:py-5 flex flex-col justify-between gap-3.5 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                data-no-scale
                onClick={() => scrollToSection('upcoming-sessions')}
                className="text-left cursor-pointer"
              >
                <h2 className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#435E7E]">
                  Upcoming
                </h2>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-figure-inter text-[38px] sm:text-[46px] font-bold leading-none tracking-[-0.04em] text-[#0E2440]">
                    <CountUp value={upcomingSessions.length} />
                  </span>
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#435E7E] whitespace-nowrap">
                  <span className="text-[#1458BA] font-semibold">{sessionsToday.length} hari ini</span>
                  <span> · Semua wilayah</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('upcoming-sessions')}
                aria-label="Lihat semua sesi upcoming"
                className="w-8 h-8 rounded-[10px] bg-white/65 hover:bg-white/90 border border-white/80 flex items-center justify-center text-[#1C73E8] cursor-pointer shrink-0 transition-colors"
              >
                <Calendar className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="pt-3 border-t border-white/60 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#435E7E]">
                  {calendarWeekCount} sesi minggu ini
                </span>
                <div className="flex items-center gap-1">
                  {calendarWeekOffset !== 0 && (
                    <button
                      type="button"
                      onClick={() => shiftCalendarWeek(0)}
                      className="px-2 h-6 rounded-md text-[10.5px] font-semibold text-[#1458BA] hover:bg-white/80 cursor-pointer"
                    >
                      Hari ini
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => shiftCalendarWeek(-1)}
                    aria-label="Minggu sebelumnya"
                    className="w-6 h-6 rounded-md flex items-center justify-center text-[#1C73E8] hover:bg-white/80 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftCalendarWeek(1)}
                    aria-label="Minggu berikutnya"
                    className="w-6 h-6 rounded-md flex items-center justify-center text-[#1C73E8] hover:bg-white/80 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map(day => {
                  const isSelected = selectedDayObj?.iso === day.iso;
                  return (
                    <button
                      key={day.iso}
                      type="button"
                      data-no-scale
                      onClick={() => setSelectedCalendarDate(day.iso)}
                      aria-pressed={isSelected}
                      aria-label={`${day.dayShort} ${day.dayNum}, ${day.sessions.length} sesi`}
                      className={`flex flex-col items-center py-1.5 rounded-[10px] border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#1C73E8] border-[#1C73E8] text-white'
                          : day.isToday
                            ? 'bg-white border-[#1C73E8]/45 text-[#0E2440]'
                            : 'bg-white/55 border-white/80 text-[#0E2440] hover:bg-white/90'
                      }`}
                    >
                      <span className={`text-[9.5px] ${isSelected ? 'text-white/85' : 'text-[#547294]'}`}>
                        {day.dayShort}
                      </span>
                      <span className="font-figure-inter text-[13px] font-bold leading-tight">{day.dayNum}</span>
                      <span
                        className={`mt-0.5 w-1.5 h-1.5 rounded-full ${
                          day.sessions.length === 0
                            ? 'bg-transparent'
                            : isSelected
                              ? 'bg-white'
                              : 'bg-[#1C73E8]'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              {!selectedDayObj || selectedDayObj.sessions.length === 0 ? (
                <span className="text-[11.5px] text-[#547294]">Tidak ada sesi di hari ini.</span>
              ) : (
                <>
                  {selectedDayObj.sessions.slice(0, 2).map(c => (
                    <button
                      key={c.id}
                      type="button"
                      data-no-scale
                      onClick={() => onSelectClient(c)}
                      className="w-full min-h-[28px] flex items-center justify-between gap-2 text-left text-[12.5px] text-[#0E2440] hover:text-[#1458BA] cursor-pointer group transition-colors"
                    >
                      <span className="flex items-baseline gap-1 min-w-0">
                        <span className="font-semibold truncate">{c.client_name}</span>
                        <span className="text-[11px] text-[#547294] whitespace-nowrap shrink-0">
                          · {(c.session_time || '').split(' ')[0] || formatShortDate(c.photo_date)}
                        </span>
                      </span>
                      <ArrowRight
                        className="w-3.5 h-3.5 text-[#1C73E8] shrink-0 group-hover:translate-x-0.5 transition-transform"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                  {selectedDayObj.sessions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('schedule')}
                      className="self-start text-[11px] font-semibold text-[#1458BA] hover:underline cursor-pointer"
                    >
                      +{selectedDayObj.sessions.length - 2} sesi lainnya di Jadwal
                    </button>
                  )}
                </>
              )}
            </div>
          </section>

          {/* CENTER (Dominant & Wider, NO Client Photo): COMMAND CENTER */}
          <section className="order-1 lg:order-2 lg:col-span-6 bestari-hero-glass relative overflow-hidden rounded-[20px] p-5 sm:px-7 sm:py-6 flex flex-col justify-between gap-5 min-w-0">
            <div aria-hidden="true" className="hero-embers-subtle absolute inset-0 pointer-events-none opacity-45">
              <EmberSparks count={10} rise="-240px" />
            </div>

            <div className="relative z-10 space-y-2.5 sm:space-y-3">
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-bold tracking-[0.14em] uppercase text-[#1458BA]">
                <span className="h-px w-6 bg-[#1C73E8]" aria-hidden="true" />
                <span>Command Center</span>
              </div>

              <h1 className="font-display-figtree text-[24px] sm:text-[30px] xl:text-[35px] font-bold leading-[1.12] tracking-[-0.025em] text-[#0E2440]">
                Capture Every Moment,{' '}
                <span className="text-[#1C73E8] whitespace-nowrap">Frame It!</span>
              </h1>

              <blockquote className="border-l-2 border-[#1C73E8]/55 pl-4">
                <p className="text-[12px] sm:text-[13.5px] italic text-[#1E3A5F] leading-relaxed">
                  “Learn from yesterday, live for today, hope for tomorrow. The important thing is not to stop questioning.”
                </p>
                <footer className="mt-1 text-[11.5px] sm:text-[12.5px] font-bold not-italic text-[#0E2440]">
                  — Albert Einstein
                </footer>
              </blockquote>
            </div>

            {/* Quick Actions (Clean single row on desktop) */}
            <div className="relative z-10 flex flex-wrap items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={onOpenNewBookingModal}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4.5 rounded-full text-[12.5px] font-bold text-white bg-gradient-to-br from-[#2B86F5] to-[#1662CC] hover:from-[#1C73E8] hover:to-[#1252B0] shadow-[0_10px_24px_-10px_rgba(28,115,232,0.55)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Tambah Booking</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('requests')}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full text-[12.5px] font-semibold text-[#0E2440] bg-white/62 hover:bg-white/88 backdrop-blur-md border border-white/80 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Inbox className="w-3.5 h-3.5 text-[#1C73E8] shrink-0" aria-hidden="true" />
                <span>Requests ({requests.length})</span>
              </button>

              <button
                type="button"
                onClick={onOpenNewTransactionModal}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full text-[12.5px] font-semibold text-[#0E2440] bg-white/62 hover:bg-white/88 backdrop-blur-md border border-white/80 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <DollarSign className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>Catat Transaksi</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('database')}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full text-[12.5px] font-semibold text-[#0E2440] bg-white/62 hover:bg-white/88 backdrop-blur-md border border-white/80 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Search className="w-3.5 h-3.5 text-[#435E7E] shrink-0" aria-hidden="true" />
                <span>Cari Klien</span>
              </button>
            </div>
          </section>

          {/* RIGHT: EDITING */}
          <section className="order-3 lg:col-span-3 bestari-glass rounded-[20px] p-4 sm:px-5 sm:py-5 flex flex-col justify-between gap-3.5 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                data-no-scale
                onClick={() => scrollToSection('editing-monitor')}
                className="text-left cursor-pointer"
              >
                <h2 className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#435E7E]">
                  Editing
                </h2>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-figure-inter text-[38px] sm:text-[46px] font-bold leading-none tracking-[-0.04em] text-[#0E2440]">
                    <CountUp value={activeEditing.length} />
                  </span>
                </div>
                <div className="mt-1.5 text-[11.5px] text-[#435E7E] whitespace-nowrap">
                  <span>{editingDeadlinesNear.length} dekat SLA · </span>
                  <span className="text-[#1458BA] font-semibold">Max 10 hari</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('editing-monitor')}
                aria-label="Lihat semua progres editing"
                className="w-8 h-8 rounded-[10px] bg-white/65 hover:bg-white/90 border border-white/80 flex items-center justify-center text-[#1C73E8] cursor-pointer shrink-0 transition-colors"
              >
                <PenLine className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="pt-3 border-t border-white/60 flex flex-col gap-2">
              {editingPreview.length === 0 ? (
                <span className="text-[11.5px] text-[#547294]">Tidak ada antrean editing.</span>
              ) : (
                editingPreview.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    data-no-scale
                    onClick={() => onSelectClient(c)}
                    className="w-full min-h-[28px] flex items-center justify-between gap-2 text-left text-[12.5px] text-[#0E2440] hover:text-[#1458BA] cursor-pointer group transition-colors"
                  >
                    <span className="flex items-baseline gap-1 min-w-0">
                      <span className="font-semibold truncate">{c.client_name}</span>
                      <span className="text-[11px] text-[#547294] whitespace-nowrap shrink-0">
                        · {formatDeadlineTag(c.editing_deadline)}
                      </span>
                    </span>
                    <ArrowRight
                      className="w-3.5 h-3.5 text-[#1C73E8] shrink-0 group-hover:translate-x-0.5 transition-transform"
                      aria-hidden="true"
                    />
                  </button>
                ))
              )}
            </div>
          </section>
        </div>

        {/* BOTTOM ROW (Spacious & Seated Cleanly Near Bottom Edge): Solid Map (4 cols) | Need Attention (4 cols) | Trend Chart (4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-[18px] items-stretch">
          {/* LEFT: LIVE WEATHER & MAP (Solid, NOT transparent) */}
          <div className="lg:col-span-4 flex min-w-0">
            <div className="w-full flex flex-col [&>section]:flex-1 [&>section]:min-h-[310px] [&>section]:border-white/75">
              <LiveWeatherMapCard />
            </div>
          </div>

          {/* CENTER: NEED ATTENTION */}
          <section className="lg:col-span-4 bestari-attention-glass rounded-[20px] p-4 sm:px-[22px] sm:py-5 flex flex-col justify-between gap-3.5 min-w-0">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-700">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                  <h2 className="text-[11.5px] sm:text-[12px] font-bold uppercase tracking-[0.08em]">
                    Need Attention ({attentionCounts.all})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => scrollToSection('need-attention-panel')}
                  className="text-[12px] font-semibold text-rose-700 hover:text-[#0E2440] underline underline-offset-4 cursor-pointer min-h-[30px]"
                >
                  Lihat daftar
                </button>
              </div>
              <p className="text-[12px] sm:text-[12.5px] text-rose-900/85 leading-snug">
                Prioritas tindakan: FG kosong, deadline editing, dan seleksi foto klien.
              </p>
            </div>

            {attentionItems.length === 0 ? (
              <div className="flex-1 flex items-center justify-center rounded-xl bg-white/62 backdrop-blur-md border border-white/80 px-3.5 py-4 gap-2.5 text-xs text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Semua jadwal, FG, dan deadline dalam kondisi aman.</span>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-center space-y-2">
                {attentionItems.slice(0, 4).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    data-no-scale
                    onClick={() => onSelectClient(item.client)}
                    className="w-full text-left rounded-xl bg-white/62 hover:bg-white/88 backdrop-blur-md border border-white/80 px-3 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer shadow-xs"
                  >
                    <span
                      className={`mt-1.5 w-[7px] h-[7px] rounded-full shrink-0 ${
                        item.severity === 'critical'
                          ? 'bg-rose-500'
                          : item.severity === 'high'
                          ? 'bg-amber-500'
                          : 'bg-[#1C73E8]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[#0E2440] line-clamp-1">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-rose-700/90 truncate mt-0.5 font-medium">
                        {item.badgeLabel} · {item.client.order_id}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* RIGHT: TREN SESI FOTO (12-Month Chart) */}
          <section className="lg:col-span-4 bestari-glass cd-card-wash rounded-[20px] p-4 sm:px-5 sm:py-5 flex flex-col justify-between gap-3 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[10.5px] sm:text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#435E7E]">
                  Tren Sesi Foto {selectedYear}
                </h2>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-figure-inter text-[28px] sm:text-[34px] font-bold leading-none text-[#0E2440]">
                    <CountUp value={totalClients} />
                  </span>
                  <span className="text-[11.5px] sm:text-[12.5px] font-semibold text-emerald-700">
                    Total Klien · Aktif
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('database')}
                className="inline-flex items-center gap-1 text-[11.5px] sm:text-[12.5px] font-semibold text-[#1458BA] hover:underline cursor-pointer min-h-[32px] shrink-0"
              >
                <span>Main Database</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              data-no-scale
              onClick={() => onNavigateTab('database')}
              aria-label="Buka Main Database dari grafik tren booking"
              className="flex-1 flex items-end w-full cursor-pointer pt-2"
            >
              <svg viewBox="0 0 360 124" className="block w-full h-auto max-h-[210px]">
                <defs>
                  <linearGradient id="analogiTrendArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1C73E8" stopOpacity="0.38" />
                    <stop offset="100%" stopColor="#1C73E8" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <line x1="8" y1="96" x2="352" y2="96" stroke="rgba(20,88,186,0.18)" />
                {trendChart.coords.map((c, i) => (
                  <rect
                    key={`bar-${c.label}`}
                    x={c.x - 6}
                    y={c.y}
                    width="12"
                    height={Math.max(2, trendChart.bottom - c.y)}
                    rx="3"
                    fill={
                      c.value > 0 && i === trendChart.peakIndex
                        ? 'rgba(28,115,232,0.44)'
                        : c.value > 0
                        ? 'rgba(28,115,232,0.22)'
                        : 'rgba(28,115,232,0.06)'
                    }
                  />
                ))}
                {trendChart.area && <path d={trendChart.area} fill="url(#analogiTrendArea)" />}
                {trendChart.line && (
                  <path d={trendChart.line} fill="none" stroke="#1C73E8" strokeWidth="2.4" strokeLinecap="round" />
                )}
                {trendChart.coords.map((c, i) =>
                  c.value > 0 ? (
                    <g key={`pt-${c.label}`}>
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r={i === trendChart.peakIndex ? 4.5 : 3.2}
                        fill="#1C73E8"
                        stroke="#FFFFFF"
                        strokeWidth="1.8"
                      />
                      <text
                        x={c.x}
                        y={Math.max(11, c.y - 8)}
                        textAnchor="middle"
                        fill={i === trendChart.peakIndex ? '#0E2440' : '#1E3A5F'}
                        fontSize="10"
                        fontWeight={i === trendChart.peakIndex ? 700 : 600}
                      >
                        {c.value}
                      </text>
                    </g>
                  ) : null
                )}
                {trendChart.coords.map((c, i) => (
                  <text
                    key={`lbl-${c.label}`}
                    x={c.x}
                    y="115"
                    textAnchor="middle"
                    fill={c.value > 0 && i === trendChart.peakIndex ? '#1458BA' : c.value > 0 ? '#1E3A5F' : '#547294'}
                    fontSize="9.5"
                    fontWeight={c.value > 0 && i === trendChart.peakIndex ? 700 : 500}
                  >
                    {c.label}
                  </text>
                ))}
              </svg>
            </button>
          </section>
        </div>
      </div>

      {/* ROW 3: Reference Bottom Split (8 cols Aktivitas & Jadwal Hari Ini + 4 cols Portal Quick Access) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 items-stretch">
        {/* Left 8 Cols: Aktivitas Terbaru & Jadwal Hari Ini */}
        <div className="lg:col-span-8 cd-tray flex">
          <div className="cd-card w-full p-4 sm:p-6 flex flex-col justify-between gap-3.5 sm:gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCEBFA]">
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="w-4 h-4 text-[#1C73E8] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="text-[12px] sm:text-[13px] font-semibold uppercase tracking-[0.06em] text-[#0E2440]">
                    Aktivitas &amp; Jadwal Hari Ini
                  </h2>
                  <p className="text-xs text-[#547294] mt-0.5">
                    {sessionsToday.length} sesi foto hari ini dan log terbaru.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => scrollToSection('audit-log-section')}
                className="text-xs font-medium text-[#1C73E8] hover:underline cursor-pointer shrink-0"
              >
                Lihat Audit Log
              </button>
            </div>

            {compactFeedItems.length === 0 ? (
              <div className="py-5 text-center text-xs text-[#547294]">
                Belum ada sesi hari ini atau aktivitas terbaru yang tercatat.
              </div>
            ) : (
              <div className="space-y-2">
                {compactFeedItems.map(entry => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 py-1.5 px-2 rounded-xl hover:bg-[#EAF4FF]/70 transition-colors"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                          entry.kind === 'session' ? 'bg-[#1C73E8]' : 'bg-[#9EC5ED]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#0E2440] truncate">
                          {entry.title}
                        </div>
                        <p className="text-xs text-[#547294] truncate mt-0.5">{entry.meta}</p>
                      </div>
                    </div>
                    {entry.client && (
                      <button
                        type="button"
                        onClick={() => onSelectClient(entry.client!)}
                        className="shrink-0 text-xs font-medium text-[#1C73E8] hover:underline cursor-pointer py-0.5"
                      >
                        Detail
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 Cols: Client & FG Portal Quick Access */}
        <div className="lg:col-span-4 cd-tray flex">
          <div className="cd-card w-full p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5">
            <div className="space-y-1.5">
              <h2 className="text-[12px] sm:text-[13px] font-semibold uppercase tracking-[0.06em] text-[#0E2440]">
                Client &amp; FG Portal Quick Access
              </h2>
              <p className="text-[12px] sm:text-[13px] text-[#547294] leading-relaxed">
                Buka portal wisudawan atau Portal Tim FG lapangan secara langsung.
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => (onOpenClientPortal ? onOpenClientPortal() : onNavigateTab('database'))}
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] px-3 sm:px-4 rounded-full text-xs font-semibold text-[#0E2440] bg-[#EAF4FF] hover:bg-[#D8ECFF] border border-[#CFE3FA] transition-colors cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#1C73E8] shrink-0" aria-hidden="true" />
                <span>Portal Klien</span>
              </button>

              <button
                type="button"
                onClick={() => (onOpenFgPortal ? onOpenFgPortal() : onNavigateTab('schedule'))}
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] px-3 sm:px-4 rounded-full text-xs font-semibold text-[#0E2440] bg-[#EAF4FF] hover:bg-[#D8ECFF] border border-[#CFE3FA] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 text-[#1C73E8] shrink-0" aria-hidden="true" />
                <span>Portal FG</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2B: FULL NEED ATTENTION PANEL (All Filters & Quick Actions Preserved) */}
      <section
        id="need-attention-panel"
        className="scroll-mt-28 cd-tray"
      >
        <div className="cd-card p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#DCEBFA]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-[10px] bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display-figtree text-base font-semibold text-[#0E2440]">
                    Need Attention
                  </h2>
                  <span className="px-2.5 py-0.5 text-[11px] font-figure-inter font-semibold rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                    {attentionCounts.all} Perlu Tindakan
                  </span>
                </div>
                <p className="text-xs text-[#547294] mt-0.5">
                  Daftar prioritas klien tanpa fotografer (FG), editing melewati/mendekati deadline, belum memilih foto edit, dan tindak lanjut penting lainnya.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('database')}
              className="text-xs font-semibold text-[#1C73E8] hover:underline flex items-center gap-1 shrink-0 cursor-pointer self-start sm:self-auto"
            >
              <span>Buka Main Database</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Category Filter Tabs (Swipeable on iPhone, Wrapped on sm+) */}
          <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-2 text-xs pb-0.5 sm:pb-0">
            {[
              { id: 'all' as AttentionCategory, label: `Semua (${attentionCounts.all})` },
              { id: 'no_fg' as AttentionCategory, label: `Belum Dapat FG (${attentionCounts.no_fg})` },
              {
                id: 'editing_overdue' as AttentionCategory,
                label: `Editing Overdue (${attentionCounts.editing_overdue})`
              },
              {
                id: 'editing_near' as AttentionCategory,
                label: `Dekat Deadline (${attentionCounts.editing_near})`
              },
              {
                id: 'selection_waiting' as AttentionCategory,
                label: `Belum Pilih Foto (${attentionCounts.selection_waiting})`
              },
              { id: 'other' as AttentionCategory, label: `Lainnya (${attentionCounts.other})` }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                data-no-scale
                onClick={() => setAttentionFilter(tab.id)}
                className={`shrink-0 min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors border cursor-pointer whitespace-nowrap ${
                  attentionFilter === tab.id
                    ? 'bg-[#1C73E8] text-white border-[#1C73E8] font-semibold'
                    : 'bg-[#F4F9FF]/90 text-[#547294] border-[#DCEBFA] hover:text-[#0E2440]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Alerts List */}
          {visibleAttentionItems.length === 0 ? (
            <div className="py-8 text-center bg-[#F4F9FF]/90 border border-[#DCEBFA] rounded-2xl space-y-1">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" aria-hidden="true" />
              <p className="text-xs font-semibold text-[#0E2440]">
                Tidak ada item Need Attention pada kategori ini!
              </p>
              <p className="text-[11px] text-[#547294]">
                Seluruh jadwal, FG, dan deadline berada dalam kondisi aman.
              </p>
            </div>
          ) : (
            <div className="max-h-[380px] overflow-y-auto space-y-2.5 pr-0.5">
              {visibleAttentionItems.map(item => {
                const sevStyles =
                  item.severity === 'critical'
                    ? 'border-l-rose-500 bg-rose-50/75'
                    : item.severity === 'high'
                    ? 'border-l-amber-400 bg-amber-50/75'
                    : 'border-l-sky-400 bg-[#F4F9FF]';

                const badgeStyles =
                  item.severity === 'critical'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : item.severity === 'high'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-[#EAF4FF] text-sky-800 border-[#BFDDFB]';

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
                    className={`p-3.5 rounded-xl border border-[#DCEBFA] border-l-4 ${sevStyles} flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#BFDDFB] transition-colors`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[#1C73E8] shrink-0 mt-0.5">
                        <IconComp className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${badgeStyles}`}
                          >
                            {item.badgeLabel}
                          </span>
                          <span className="text-xs font-semibold text-[#0E2440]">
                            {item.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#547294] leading-relaxed">{item.description}</p>
                      </div>
                    </div>

                    <div
                      className={`shrink-0 gap-2 ${
                        item.waMessage
                          ? 'grid grid-cols-2 sm:flex sm:items-center w-full sm:w-auto'
                          : 'flex w-full sm:w-auto'
                      }`}
                    >
                      {item.waMessage && (
                        <a
                          href={buildWhatsAppLink(item.client.phone, item.waMessage)}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs sm:text-[11px] font-semibold text-emerald-700 bg-emerald-950/50 hover:bg-emerald-950 border border-emerald-200 rounded-full transition-colors flex items-center justify-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 sm:w-3 sm:h-3" aria-hidden="true" />
                          <span>Kirim WA</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectClient(item.client)}
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-1.5 text-xs sm:text-[11px] font-semibold text-white bg-[#1C73E8] hover:bg-[#1458BA] rounded-full transition-colors cursor-pointer"
                      >
                        {item.category === 'no_fg' ? 'Isi Nama FG' : 'Buka Detail'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2C: EDITING MONITOR */}
      <section id="editing-monitor" className="scroll-mt-28 cd-tray">
        <div className="cd-card p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#DCEBFA]">
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-[#1C73E8]" aria-hidden="true" />
              <h2 className="font-display-figtree text-base font-semibold text-[#0E2440]">
                Editing Monitor
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-figure-inter text-[#1C73E8] font-semibold">
                {activeEditing.length} Antrean
              </span>
              {activeEditing.length > 0 && (
                <button
                  type="button"
                  onClick={openEditingMonitor}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold text-white bg-[#1C73E8] hover:bg-[#1458BA] cursor-pointer transition-colors"
                >
                  <span>Lihat semua di Jadwal</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {activeEditing.length > 3 && (
            <p className="-mt-2 mb-3 text-[11px] text-[#547294]">
              Menampilkan 3 antrean dengan deadline terdekat.
            </p>
          )}

          {activeEditing.length === 0 ? (
            <p className="text-xs text-[#547294] text-center py-6">
              Tidak ada antrean editing yang aktif saat ini.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {editingPreview.map(client => {
                const hasFg =
                  client.photographer?.trim() && client.photographer !== 'Belum Ditugaskan';
                const pickedCount = client.selected_photo_ids?.length || 0;
                return (
                  <div
                    key={client.id}
                    className="p-4 bg-[#F4F9FF] border border-[#DCEBFA] rounded-2xl space-y-2.5 flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectClient(client)}
                          className="text-xs font-semibold text-[#0E2440] hover:text-[#1C73E8] hover:underline text-left cursor-pointer"
                          title="Buka data klien"
                        >
                          {client.client_name}
                        </button>
                        <div className="text-[11px] text-[#547294] font-figure-inter">
                          {client.order_id} · {client.package_name} ({client.edit_quota} Foto)
                        </div>
                      </div>
                      <span className="shrink-0 px-2.5 py-0.5 text-[10px] font-figure-inter font-semibold bg-amber-50 text-amber-800 border border-amber-800/60 rounded-full">
                        Target: {formatDateIndo(client.editing_deadline)}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#547294] space-y-0.5">
                      <div>Kampus: <span className="text-[#0E2440]">{client.campus || '-'}</span></div>
                      <div>
                        FG:{' '}
                        <span className={hasFg ? 'text-[#0E2440]' : 'text-amber-700'}>
                          {hasFg ? client.photographer : 'Belum Diisi'}
                        </span>
                      </div>
                      <div>
                        List edit:{' '}
                        <span className="text-[#0E2440]">
                          {pickedCount > 0 ? `${pickedCount} foto` : 'Belum ada'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectClient(client)}
                      className="text-xs sm:text-[11px] text-[#1C73E8] font-semibold hover:underline self-start cursor-pointer py-0.5"
                    >
                      Lihat link Drive &amp; nomor foto &rarr;
                    </button>

                    {/* Single-Click "EDITING SELESAI & BUKA FINAL ACCESS" Button */}
                    <button
                      type="button"
                      onClick={() => onFinishEditingAndOpenFinalAccess(client.id)}
                      className="mt-auto w-full min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold text-white bg-[#1C73E8] hover:bg-[#1458BA] rounded-full transition-colors cursor-pointer"
                      title="Satu tombol: mengubah status jadi Final Access, membuka folder Edited Files, menerbitkan invoice, dan masa akses 7 hari kalender"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>EDITING SELESAI &amp; BUKA FINAL ACCESS</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 3: Two-Column Operational Command Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left 8 Cols: Today's Tasks, Upcoming Sessions & DP Clients */}
        <div className="lg:col-span-8 space-y-4 sm:space-y-5">
          {/* Today's Tasks */}
          <div className="cd-tray">
            <div className="cd-card p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[#DCEBFA]">
                <h2 className="font-display-figtree text-base font-semibold text-[#0E2440]">
                  Today&apos;s Tasks &amp; Operational Priorities
                </h2>
                <span className="text-xs font-figure-inter text-[#547294]">
                  Target Selesai Hari Ini
                </span>
              </div>

              <div className="space-y-2.5">
                {/* Task 1: Sesi foto hari ini */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-[#F4F9FF] border border-[#DCEBFA] rounded-xl hover:border-[#1C73E8]/35 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-[#EAF4FF] text-[#1C73E8] rounded-lg shrink-0 mt-0.5">
                      <Camera className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#0E2440]">
                        Sesi Foto Wisuda Hari Ini ({sessionsToday.length} Booking)
                      </h3>
                      <p className="text-xs text-[#547294] mt-0.5 leading-relaxed">
                        {sessionsToday.length > 0
                          ? sessionsToday
                              .slice(0, 2)
                              .map(
                                s =>
                                  `${s.client_name} (${s.campus} · FG ${
                                    s.photographer?.trim() || 'Belum Diisi'
                                  }) ${s.session_time}`
                              )
                              .join('; ')
                          : 'Tidak ada sesi foto terjadwal hari ini.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (sessionsToday[0]) {
                        onSelectClient(sessionsToday[0]);
                      } else {
                        onNavigateTab('database');
                      }
                    }}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#1C73E8] bg-[#1C73E8]/10 sm:bg-transparent hover:bg-[#1C73E8]/15 rounded-full transition-colors shrink-0 cursor-pointer text-center"
                  >
                    Buka Detail
                  </button>
                </div>

                {/* Task 2: Upload JPG Fotografer */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-[#F4F9FF] border border-[#DCEBFA] rounded-xl hover:border-[#1C73E8]/35 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-[#1C73E8]/12 text-[#1C73E8] rounded-lg shrink-0 mt-0.5">
                      <FolderOpen className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#0E2440]">
                        Pemeriksaan Folder JPG Drive Fotografer ({jpgUploadsPending.length} Antrean)
                      </h3>
                      <p className="text-xs text-[#547294] mt-0.5 leading-relaxed">
                        Periksa kelengkapan file RAW/JPG yang telah diunggah fotografer untuk sesi foto berjalan.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('database')}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#D6D8DF] bg-white/[0.05] sm:bg-transparent hover:text-[#0E2440] hover:bg-white/[0.08] rounded-full transition-colors shrink-0 cursor-pointer text-center"
                  >
                    Cek Drive
                  </button>
                </div>

                {/* Task 3: Klien belum seleksi foto */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-[#F4F9FF] border border-[#DCEBFA] rounded-xl hover:border-amber-400/35 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-amber-50 text-amber-700 rounded-lg shrink-0 mt-0.5">
                      <Hourglass className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#0E2440]">
                        Reminder Seleksi Foto Klien ({selectionPending.length} Klien Menunggu)
                      </h3>
                      <p className="text-xs text-[#547294] mt-0.5 leading-relaxed">
                        {selectionPending.length > 0
                          ? `${selectionPending[0].client_name} (${selectionPending[0].campus}) dan ${Math.max(
                              0,
                              selectionPending.length - 1
                            )} klien lainnya belum mengirim list foto edit.`
                          : 'Seluruh klien galeri sudah mengirimkan list pilihan foto edit.'}
                      </p>
                    </div>
                  </div>
                  {selectionPending[0] ? (
                    <a
                      href={buildWhatsAppLink(
                        selectionPending[0].phone,
                        `Halo Kak ${selectionPending[0].client_name}, ini dari Analogi Pict. Mengingatkan kembali bahwa galeri foto wisuda kakak di ${selectionPending[0].campus} sudah siap untuk dipilih di Client Portal ya kak. Terima kasih!`
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center px-3.5 py-2 sm:py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50/90 sm:bg-transparent hover:bg-emerald-50 rounded-full transition-colors shrink-0"
                    >
                      Kirim WA
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('database')}
                      className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#D6D8DF] bg-white/[0.05] sm:bg-transparent hover:text-[#0E2440] hover:bg-white/[0.08] rounded-full transition-colors shrink-0 cursor-pointer text-center"
                    >
                      Lihat Data
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Upcoming Sessions List */}
          <div id="upcoming-sessions" className="scroll-mt-28 cd-tray">
            <div className="cd-card p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-[#DCEBFA]">
                <h2 className="font-display-figtree text-sm sm:text-base font-semibold text-[#0E2440]">
                  Jadwal Sesi Foto Mendatang ({upcomingSessions.length})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab('database')}
                  className="text-xs font-medium text-[#1C73E8] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <span>Lihat Semua</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {upcomingSessions.length === 0 ? (
                <p className="text-xs text-[#547294] text-center py-6">
                  Belum ada jadwal sesi foto mendatang untuk tahun {selectedYear}.
                </p>
              ) : (
                <div className="divide-y divide-[#E4F0FC]">
                  {upcomingSessions.map(c => {
                    const statusInfo = getStatusDetails(c.status);
                    return (
                      <button
                        type="button"
                        data-no-scale
                        key={c.id}
                        className="w-full text-left py-3 px-2 sm:px-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:bg-[#EAF4FF]/70 rounded-xl transition-colors cursor-pointer"
                        onClick={() => onSelectClient(c)}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-figure-inter font-semibold text-[#1C73E8]">
                              {c.order_id}
                            </span>
                            <span className="text-xs font-semibold text-[#0E2440]">
                              {c.client_name}
                            </span>
                            <span className="text-[11px] text-[#547294]">·</span>
                            <span className="text-xs text-[#547294]">{c.campus}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#547294]">
                            <span>Tgl: {formatDateIndo(c.photo_date)}</span>
                            <span>Jam: {c.session_time}</span>
                            <span
                              className={
                                c.photographer?.trim() && c.photographer !== 'Belum Ditugaskan'
                                  ? ''
                                  : 'text-amber-700 font-medium'
                              }
                            >
                              FG:{' '}
                              {c.photographer?.trim() && c.photographer !== 'Belum Ditugaskan'
                                ? c.photographer
                                : 'Belum Diisi'}
                            </span>
                            <span>Paket: {c.package_name}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-full border ${statusInfo.badgeBg} ${statusInfo.badgeText} ${statusInfo.badgeBorder}`}
                          >
                            {statusInfo.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Klien yang sudah bayar DP */}
          <div id="dp-clients" className="scroll-mt-28 cd-tray">
            <div className="cd-card p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-[#DCEBFA]">
                <h2 className="font-display-figtree text-sm sm:text-base font-semibold text-[#0E2440]">
                  Klien Sudah Bayar DP ({pendingPaymentsClients.length})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab('finance')}
                  className="text-xs font-medium text-[#1C73E8] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <span>Buka Finance</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {pendingPaymentsClients.length === 0 ? (
                <p className="text-xs text-[#547294] text-center py-6">
                  Belum ada klien dengan status DP.
                </p>
              ) : (
                <div className="divide-y divide-[#E4F0FC]">
                  {pendingPaymentsClients.map(c => (
                    <button
                      type="button"
                      data-no-scale
                      key={c.id}
                      onClick={() => onSelectClient(c)}
                      className="w-full text-left py-3 px-2 sm:px-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#EAF4FF]/70 rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-figure-inter font-semibold text-[#1C73E8]">{c.order_id}</span>
                          <span className="text-xs font-semibold text-[#0E2440]">{c.client_name}</span>
                          <span className="text-[11px] text-[#547294]">·</span>
                          <span className="text-xs text-[#547294]">{c.campus}</span>
                        </div>
                        <div className="text-xs text-[#547294]">
                          Tgl foto: {formatDateIndo(c.photo_date)} · Paket: {c.package_name}
                        </div>
                      </div>
                      <span className="self-start sm:self-auto shrink-0 px-2.5 py-1 text-[11px] font-medium rounded-full border bg-amber-50 text-amber-800 border-amber-800/60">
                        DP · menunggu pelunasan
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Smart Reminders & Recent State Transitions */}
        <div className="lg:col-span-4 space-y-5">
          {/* Smart Reminders Feed */}
          <div className="cd-tray">
            <div className="cd-card p-4 sm:p-6">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#DCEBFA]">
                <AlertCircle className="w-4 h-4 text-[#1C73E8]" aria-hidden="true" />
                <h2 className="font-display-figtree text-sm sm:text-base font-semibold text-[#0E2440]">
                  Smart Reminders
                </h2>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="p-3.5 bg-[#F4F9FF] border border-[#DCEBFA] rounded-xl space-y-1">
                  <span className="font-semibold text-[#0E2440] block">DP Masuk Belum Dikonfirmasi</span>
                  <p className="text-[#547294] leading-snug">
                    Ada {requests.length} calon wisudawan di antrean Booking Requests menunggu verifikasi.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('requests')}
                    className="text-[11px] text-[#1C73E8] font-semibold hover:underline inline-block mt-1 cursor-pointer"
                  >
                    Buka Antrean &rarr;
                  </button>
                </div>

                <div className="p-3.5 bg-[#F4F9FF] border border-[#DCEBFA] rounded-xl space-y-1">
                  <span className="font-semibold text-[#0E2440] block">
                    Final Access Aktif ({finalAccessClients.length})
                  </span>
                  {finalAccessClients.length > 0 ? (
                    <p className="text-[#547294] leading-snug">
                      {finalAccessClients[0].client_name} ({finalAccessClients[0].order_id})
                      {finalAccessClients[0].final_access_expires_at
                        ? ` memiliki akses unduh hingga ${formatDateIndo(finalAccessClients[0].final_access_expires_at)}.`
                        : ' sedang dalam tahap Final Delivery.'}
                    </p>
                  ) : (
                    <p className="text-[#547294] leading-snug">
                      Belum ada klien yang sedang aktif di tahap Final Access saat ini.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Recent State Transitions */}
          <div className="cd-tray">
            <div className="cd-card p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-3 pb-3 border-b border-[#DCEBFA]">
                <h2 className="font-display-figtree text-sm sm:text-base font-semibold text-[#0E2440]">
                  Recent State Transitions
                </h2>
                <a
                  href="#audit-log-section"
                  className="text-[11px] font-semibold text-[#1C73E8] hover:underline shrink-0"
                >
                  Lihat Semua &darr;
                </a>
              </div>
              {logs.length === 0 ? (
                <p className="text-xs text-[#547294] py-4 text-center">
                  Belum ada log transisi status.
                </p>
              ) : (
                <div className="space-y-3">
                  {logs.slice(0, 4).map(log => (
                    <div
                      key={log.id}
                      className="text-xs space-y-1 pb-2.5 border-b border-white/[0.06] last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2 text-[#547294]">
                        <span className="font-figure-inter text-[10px] px-2 py-0.5 rounded-full bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[#1C73E8]">
                          {log.admin_user_id || 'ADM-001'}
                        </span>
                        <span className="text-[10px] font-figure-inter">{log.timestamp}</span>
                      </div>
                      <div className="font-semibold text-[#0E2440] text-[11px]">
                        {log.order_id ? `${log.order_id} · ${log.client_name}` : log.action}
                      </div>
                      <p className="text-[#547294] text-[11px] leading-relaxed">{log.details}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. DETAILED AUDIT LOG & PROJECT PROGRESSION SYSTEM */}
      <section
        id="audit-log-section"
        className="scroll-mt-28 cd-tray"
      >
        <div className="cd-card overflow-hidden">
          {/* Audit Log Header */}
          <div className="p-4 sm:p-5 border-b border-[#DCEBFA] flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F4F9FF] border border-[#1C73E8]/30 flex items-center justify-center text-[#1C73E8] shrink-0">
                <History className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display-figtree text-sm sm:text-base font-semibold text-[#0E2440]">
                    Detailed Audit Log &amp; Project Progression
                  </h2>
                  <span className="px-2 py-0.5 text-[10px] font-figure-inter font-semibold bg-[#1C73E8]/15 text-[#1458BA] border border-[#1C73E8]/30 rounded-full">
                    {stateTransitionCount} Transisi · {logs.length} Log
                  </span>
                </div>
                <p className="text-xs text-[#547294] mt-0.5">
                  Rekam jejak otomatis setiap perpindahan tahap proyek, timestamp presisi, dan penanggung jawab.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportAuditCsv}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-[#0E2440] bg-[#EAF4FF] hover:bg-[#D8ECFF] border border-[#CFE3FA] rounded-full transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#1C73E8]" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Audit Log Filters */}
          <div className="p-3.5 sm:p-4 bg-[#F4F9FF]/90/80 border-b border-[#DCEBFA] space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
              {/* Search Box */}
              <div className="relative md:col-span-5">
                <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#547294] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Cari catatan audit"
                  value={auditSearch}
                  onChange={e => setAuditSearch(e.target.value)}
                  placeholder="Cari Order ID, Klien, Admin ID..."
                  className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-base sm:text-xs text-[#0E2440] placeholder-[#7F98B5] focus:outline-none focus:border-[#1C73E8]"
                />
              </div>

              {/* Client Progression Filter */}
              <div className="md:col-span-4">
                <select
                  aria-label="Filter proyek klien"
                  value={auditClientFilter}
                  onChange={e => setAuditClientFilter(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-base sm:text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8] cursor-pointer"
                >
                  <option value="all">Semua Proyek Klien</option>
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
                  aria-label="Filter operator admin"
                  value={auditAdminFilter}
                  onChange={e => setAuditAdminFilter(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-base sm:text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8] font-figure-inter cursor-pointer"
                >
                  <option value="all">Semua Admin / Actor ID</option>
                  {uniqueAdminIds.map(id => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Event Category Tabs (Swipeable on iPhone) */}
            <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-2 text-xs pb-0.5 sm:pb-0">
              <span className="shrink-0 text-[11px] text-[#547294] font-semibold flex items-center gap-1 mr-1">
                <Filter className="w-3 h-3" aria-hidden="true" />
                <span>Kategori:</span>
              </span>
              {[
                { id: 'all', label: `Semua (${logs.length})` },
                { id: 'state_transition', label: `Transisi (${stateTransitionCount})` },
                { id: 'payment', label: 'Pembayaran' },
                { id: 'data_update', label: 'Edit Data' },
                { id: 'portal_action', label: 'Portal Klien' }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  data-no-scale
                  onClick={() => setAuditTypeFilter(tab.id)}
                  className={`shrink-0 min-h-[44px] sm:min-h-[36px] px-3.5 sm:px-3 py-1.5 sm:py-1 rounded-full text-xs sm:text-[11px] font-semibold transition-colors border cursor-pointer whitespace-nowrap ${
                    auditTypeFilter === tab.id
                      ? 'bg-[#1C73E8] text-white border-[#1C73E8]'
                      : 'bg-[#F4F9FF] text-[#547294] border-[#DCEBFA] hover:text-[#0E2440]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Audit Log Card List (iPhone 14 Pro friendly, zero sideways table scroll) */}
          <div className="md:hidden divide-y divide-white/[0.07]">
            {visibleAuditLogs.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[#547294]">
                Belum ada catatan audit yang cocok dengan filter saat ini.
              </div>
            ) : (
              visibleAuditLogs.map(log => {
                const matchedClient = clients.find(
                  c => c.id === log.client_id || c.order_id === log.order_id
                );
                const isTransition = Boolean(log.from_status && log.to_status);

                return (
                  <div key={log.id} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F4F9FF]/90 border border-[#1C73E8]/30 font-figure-inter text-[10px] font-semibold text-[#1C73E8]">
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                        <span>{log.admin_user_id || 'ADM-001'}</span>
                      </span>
                      <span className="font-figure-inter text-[11px] text-[#547294]">
                        {log.timestamp}
                      </span>
                    </div>

                    {log.order_id ? (
                      <button
                        type="button"
                        onClick={() => matchedClient && onSelectClient(matchedClient)}
                        disabled={!matchedClient}
                        className={`text-left block ${matchedClient ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <span className="font-figure-inter font-semibold text-[#1C73E8]">
                          {log.order_id}
                        </span>
                        <span className="text-[#547294]"> · </span>
                        <span className="font-semibold text-[#0E2440]">{log.client_name || '-'}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#547294] block">Sistem Global · {log.actor}</span>
                    )}

                    <div>
                      {isTransition ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-full bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[11px] text-[#547294] font-medium">
                            {getAuditStatusLabel(log.from_status)}
                          </span>
                          <ArrowRight className="w-3 h-3 text-[#1C73E8] shrink-0" aria-hidden="true" />
                          <span className="px-2 py-0.5 rounded-full bg-emerald-950/50 border border-emerald-200 text-[11px] text-emerald-700 font-semibold">
                            {getAuditStatusLabel(log.to_status)}
                          </span>
                        </div>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[11px] text-[#547294] font-medium">
                          {log.action}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#E8E6E0] leading-relaxed">{log.details}</p>

                    {log.changed_fields && log.changed_fields.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {log.changed_fields.map(f => (
                          <span
                            key={f}
                            className="px-1.5 py-0.5 text-[10px] font-figure-inter bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[#547294] rounded"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Audit Log Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F4F9FF]/90 border-b border-[#DCEBFA] text-[#547294] font-semibold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 font-figure-inter">Timestamp</th>
                  <th className="py-3 px-4">Admin User ID</th>
                  <th className="py-3 px-4">Proyek / Klien</th>
                  <th className="py-3 px-4">Transisi Tahap (Progression)</th>
                  <th className="py-3 px-4">Detail Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4F0FC]">
                {visibleAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#547294]">
                      Belum ada catatan audit yang cocok dengan filter saat ini.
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
                        className="hover:bg-[#EAF4FF]/70 transition-colors align-top"
                      >
                        {/* Timestamp */}
                        <td className="py-3.5 px-4 font-figure-inter text-[11px] text-[#547294] whitespace-nowrap">
                          {log.timestamp}
                        </td>

                        {/* Admin User ID & Actor */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex flex-col gap-0.5">
                            <span className="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full bg-[#F4F9FF]/90 border border-[#1C73E8]/30 font-figure-inter text-[11px] font-semibold text-[#1C73E8]">
                              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                              <span>{log.admin_user_id || 'ADM-001'}</span>
                            </span>
                            <span className="text-[11px] text-[#547294]">{log.actor}</span>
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
                              <span className="font-figure-inter font-semibold text-[#1C73E8] group-hover:underline block">
                                {log.order_id}
                              </span>
                              <span className="text-[11px] text-[#0E2440] block">
                                {log.client_name || '-'}
                              </span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#547294]">Sistem Global</span>
                          )}
                        </td>

                        {/* Progression Badges */}
                        <td className="py-3.5 px-4">
                          {isTransition ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-full bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[11px] text-[#547294] font-medium">
                                {getAuditStatusLabel(log.from_status)}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-[#1C73E8] shrink-0" aria-hidden="true" />
                              <span className="px-2 py-0.5 rounded-full bg-emerald-950/50 border border-emerald-200 text-[11px] text-emerald-700 font-semibold">
                                {getAuditStatusLabel(log.to_status)}
                              </span>
                            </div>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[11px] text-[#547294] font-medium">
                              {log.action}
                            </span>
                          )}
                        </td>

                        {/* Details */}
                        <td className="py-3.5 px-4 max-w-md">
                          <p className="text-xs text-[#0E2440] leading-relaxed">{log.details}</p>
                          {log.changed_fields && log.changed_fields.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {log.changed_fields.map(f => (
                                <span
                                  key={f}
                                  className="px-1.5 py-0.5 text-[10px] font-figure-inter bg-[#F4F9FF]/90 border border-[#DCEBFA] text-[#547294] rounded"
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
          <div className="p-3.5 bg-[#F4F9FF]/90 border-t border-[#DCEBFA] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#547294]">
            <span>
              Menampilkan {visibleAuditLogs.length} dari {filteredAuditLogs.length} catatan audit
            </span>
            {filteredAuditLogs.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAllAuditLogs(!showAllAuditLogs)}
                className="text-[#1C73E8] hover:underline font-semibold cursor-pointer self-start sm:self-auto"
              >
                {showAllAuditLogs
                  ? 'Tampilkan Lebih Sedikit (10 Terbaru)'
                  : `Tampilkan Semua (${filteredAuditLogs.length} Log)`}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
