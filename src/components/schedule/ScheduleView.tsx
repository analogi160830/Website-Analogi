import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Camera,
  Crop,
  FolderOpen,
  UserCheck,
  Filter,
  ArrowUpRight,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react';
import { ClientBooking } from '../../types';
import { formatDateIndo, getStatusDetails } from '../../utils/formatters';

interface ScheduleViewProps {
  clients: ClientBooking[];
  photographers: string[];
  selectedYear: number;
  onUpdateClient: (
    clientId: string,
    updates: Partial<ClientBooking>,
    options?: { actor?: string; adminUserId?: string }
  ) => void;
  onFinishEditing?: (clientId: string) => void;
  onSelectClient: (client: ClientBooking) => void;
  initialPanelMode?: 'photographer' | 'editing';
  onConsumeInitialPanelMode?: () => void;
}

type CalendarEventType = 'session' | 'editing_deadline' | 'final_expiry';
type SchedulePanelMode = 'photographer' | 'editing';
type EditingFilterMode = 'all' | 'critical' | 'near' | 'raw_incomplete';

interface CalendarAgendaItem {
  id: string;
  date: string;
  type: CalendarEventType;
  shortLabel: string;
  badgeText: string;
  client: ClientBooking;
  timeLabel?: string;
}

const MONTH_NAMES_ID = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

function parseSessionMinutes(timeStr?: string): { start: number; end: number } | null {
  if (!timeStr) return null;
  const matches = timeStr.match(/(\d{1,2})[:.](\d{2})/g);
  if (!matches || matches.length === 0) return null;

  const toMin = (token: string) => {
    const [h, m] = token.replace('.', ':').split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
  };

  const start = toMin(matches[0]);
  if (start === null) return null;
  const end = matches.length > 1 ? toMin(matches[1]) ?? start + 90 : start + 90;
  return { start, end: Math.max(end, start + 30) };
}

function isAssignedPhotographer(name?: string): boolean {
  if (!name) return false;
  const normalized = name.trim().toLowerCase();
  return Boolean(normalized && !normalized.includes('unassigned'));
}

function isUpcomingPhotoSession(client: ClientBooking): boolean {
  return client.status === 'confirmed' || client.status === 'photo_session';
}

function normalizeIsoDate(raw?: string): string | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function diffIsoDays(targetIso?: string, baseIso?: string): number | null {
  const a = normalizeIsoDate(targetIso);
  const b = normalizeIsoDate(baseIso);
  if (!a || !b) return null;
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const utcA = Date.UTC(ay, am - 1, ad);
  const utcB = Date.UTC(by, bm - 1, bd);
  return Math.round((utcA - utcB) / 86400000);
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function abbreviateCampus(campus?: string): string {
  const raw = (campus || '').trim();
  if (!raw) return '-';
  const lower = raw.toLowerCase();
  if (lower.includes('brawijaya')) return 'UB';
  if (lower.includes('negeri malang')) return 'UM';
  if (lower.includes('politeknik negeri malang') || lower.includes('polinema')) return 'Polinema';
  if (lower.includes('maulana malik') || lower.includes('uin malang') || lower.startsWith('uin')) return 'UIN';
  if (lower.includes('muhammadiyah malang') || lower === 'umm') return 'UMM';
  if (lower.includes('airlangga')) return 'UNAIR';
  if (lower.includes('sepuluh nopember') || lower === 'its') return 'ITS';
  if (lower.includes('negeri surabaya') || lower === 'unesa') return 'UNESA';
  if (lower.includes('islam malang') || lower === 'unisma') return 'UNISMA';
  if (lower.includes('merdeka') || lower === 'unmer') return 'UNMER';
  if (lower.includes('stt malang')) return 'STTM';
  if (raw.length <= 10) return raw;
  return raw.slice(0, 9).trim() + '.';
}

function shortClientName(name?: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Client';
  return parts[0].length <= 12 ? parts[0] : parts[0].slice(0, 11) + '.';
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  clients,
  photographers,
  selectedYear,
  onUpdateClient,
  onFinishEditing,
  onSelectClient,
  initialPanelMode,
  onConsumeInitialPanelMode
}) => {
  const todayIso = useMemo(() => getTodayIso(), []);
  const initialDate = useMemo(() => {
    const todayYear = Number(todayIso.slice(0, 4));
    if (todayYear === selectedYear) return todayIso;
    const firstClientDate = clients
      .filter(c => c.booking_year === selectedYear && c.status !== 'cancelled' && c.photo_date)
      .map(c => normalizeIsoDate(c.photo_date))
      .filter((d): d is string => Boolean(d))
      .sort()[0];
    return firstClientDate || `${selectedYear}-01-01`;
  }, [todayIso, selectedYear, clients]);

  const [calMonth, setCalMonth] = useState<{ year: number; month: number }>(() => ({
    year: Number(initialDate.slice(0, 4)),
    month: Number(initialDate.slice(5, 7)) - 1
  }));
  const [selectedCalDate, setSelectedCalDate] = useState<string>(initialDate);
  const [filterFgBySelectedDate, setFilterFgBySelectedDate] = useState<boolean>(false);
  const [calendarCategory, setCalendarCategory] = useState<'all' | CalendarEventType>('all');

  const [panelMode, setPanelMode] = useState<SchedulePanelMode>(
    initialPanelMode || 'photographer'
  );

  useEffect(() => {
    if (!initialPanelMode) return;
    setPanelMode(initialPanelMode);
    onConsumeInitialPanelMode?.();
  }, [initialPanelMode, onConsumeInitialPanelMode]);
  const [showPastSessions, setShowPastSessions] = useState<boolean>(false);
  const [regionFilter, setRegionFilter] = useState<'all' | 'malang' | 'surabaya'>('all');
  const [fgFilter, setFgFilter] = useState<string>('all');
  const [onlyIssues, setOnlyIssues] = useState<boolean>(false);
  const [copiedFgLink, setCopiedFgLink] = useState<boolean>(false);

  const [editingFilter, setEditingFilter] = useState<EditingFilterMode>('all');
  const [copiedEditId, setCopiedEditId] = useState<string | null>(null);
  const [confirmFinishId, setConfirmFinishId] = useState<string | null>(null);

  const allYearSessions = useMemo(
    () =>
      clients.filter(
        c => c.booking_year === selectedYear && c.status !== 'cancelled' && Boolean(c.photo_date)
      ),
    [clients, selectedYear]
  );

  const upcomingSessions = useMemo(
    () => allYearSessions.filter(isUpcomingPhotoSession),
    [allYearSessions]
  );

  const pastSessionsCount = allYearSessions.length - upcomingSessions.length;

  const activeClients = useMemo(
    () => (showPastSessions || filterFgBySelectedDate ? allYearSessions : upcomingSessions),
    [showPastSessions, filterFgBySelectedDate, allYearSessions, upcomingSessions]
  );

  const conflictMap = useMemo(() => {
    const conflicts = new Map<string, string[]>();
    const byDateAndFg = new Map<string, ClientBooking[]>();

    for (const c of activeClients) {
      if (!isAssignedPhotographer(c.photographer) || !c.photo_date) continue;
      const key = `${c.photo_date}__${c.photographer.trim().toLowerCase()}`;
      const list = byDateAndFg.get(key) || [];
      list.push(c);
      byDateAndFg.set(key, list);
    }

    for (const [, list] of byDateAndFg) {
      if (list.length < 2) continue;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          const rangeA = parseSessionMinutes(a.session_time);
          const rangeB = parseSessionMinutes(b.session_time);

          const overlaps =
            !rangeA ||
            !rangeB ||
            (rangeA.start < rangeB.end && rangeB.start < rangeA.end);

          if (overlaps) {
            const existingA = conflicts.get(a.id) || [];
            conflicts.set(a.id, [...existingA, `${b.client_name} (${b.session_time || '-'})`]);
            const existingB = conflicts.get(b.id) || [];
            conflicts.set(b.id, [...existingB, `${a.client_name} (${a.session_time || '-'})`]);
          }
        }
      }
    }

    return conflicts;
  }, [activeClients]);

  const editingQueue = useMemo(() => {
    return clients
      .filter(c => c.booking_year === selectedYear && c.status === 'editing')
      .map(c => {
        const diffDays = diffIsoDays(c.editing_deadline, todayIso);
        const urgency: 'critical' | 'near' | 'safe' =
          diffDays !== null && diffDays <= 1
            ? 'critical'
            : diffDays !== null && diffDays <= 3
            ? 'near'
            : 'safe';
        const photoCount = c.selected_photo_ids?.length || c.selected_photos_count || c.edit_quota || 0;
        const rawState = c.fg_workflow?.raw;
        const rawComplete = rawState?.status === 'complete';
        const rawIncomplete = Boolean(rawState && rawState.status !== 'complete');
        return {
          client: c,
          diffDays,
          urgency,
          photoCount,
          rawState,
          rawComplete,
          rawIncomplete
        };
      })
      .sort((a, b) => {
        const da = a.diffDays ?? 9999;
        const db = b.diffDays ?? 9999;
        if (da !== db) return da - db;
        return (a.client.client_name || '').localeCompare(b.client.client_name || '', 'id', {
          sensitivity: 'base'
        });
      });
  }, [clients, selectedYear, todayIso]);

  const editingStats = useMemo(() => {
    let totalPhotos = 0;
    let critical = 0;
    let near = 0;
    let safe = 0;
    let rawIncomplete = 0;

    for (const item of editingQueue) {
      totalPhotos += item.photoCount;
      if (item.urgency === 'critical') critical++;
      else if (item.urgency === 'near') near++;
      else safe++;
      if (item.rawIncomplete) rawIncomplete++;
    }

    return {
      total: editingQueue.length,
      totalPhotos,
      critical,
      near,
      safe,
      rawIncomplete
    };
  }, [editingQueue]);

  const filteredEditingQueue = useMemo(() => {
    if (editingFilter === 'all') return editingQueue;
    if (editingFilter === 'critical') return editingQueue.filter(i => i.urgency === 'critical');
    if (editingFilter === 'near') return editingQueue.filter(i => i.urgency === 'near');
    return editingQueue.filter(i => i.rawIncomplete);
  }, [editingQueue, editingFilter]);

  const handleCopyEditList = async (client: ClientBooking) => {
    const list = client.selected_photo_ids || [];
    const text =
      list.length > 0
        ? list.join('\n')
        : `${client.client_name} (${client.order_id}) - no photo code list yet.`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard denial in restricted browser contexts
    }
    setCopiedEditId(client.id);
    setTimeout(() => {
      setCopiedEditId(prev => (prev === client.id ? null : prev));
    }, 2200);
  };

  const handleMarkEditingDone = (client: ClientBooking) => {
    if (confirmFinishId !== client.id) {
      setConfirmFinishId(client.id);
      setTimeout(() => {
        setConfirmFinishId(prev => (prev === client.id ? null : prev));
      }, 4500);
      return;
    }

    setConfirmFinishId(null);
    if (onFinishEditing) {
      onFinishEditing(client.id);
    } else {
      onUpdateClient(client.id, {
        status: 'final_access',
        editing_finished: true,
        final_access_expires_at: shiftIsoDate(todayIso, 7)
      });
    }
  };

  // Build Master Calendar agenda items (3 categories: Sesi Foto, Deadline Editing H-2..H, Batas Akses Final)
  const calendarAgendaByDate = useMemo(() => {
    const map = new Map<string, CalendarAgendaItem[]>();
    const pushItem = (item: CalendarAgendaItem) => {
      const list = map.get(item.date) || [];
      list.push(item);
      map.set(item.date, list);
    };

    for (const c of clients) {
      if (c.status === 'cancelled') continue;

      // 1. Sesi Foto
      const photoIso = normalizeIsoDate(c.photo_date);
      if (photoIso) {
        pushItem({
          id: `ses-${c.id}`,
          date: photoIso,
          type: 'session',
          shortLabel: `${shortClientName(c.client_name)} · ${abbreviateCampus(c.campus)}`,
          badgeText: 'Photo Session',
          client: c,
          timeLabel: c.session_time || 'Time not set'
        });
      }

      // 2. Deadline Editing (muncul di 3 hari terakhir: H-2, H-1, Hari H khusus status 05 Editing)
      if (c.status === 'editing') {
        const editDue = normalizeIsoDate(c.editing_deadline);
        if (editDue) {
          const offsets: Array<{ delta: number; tag: string }> = [
            { delta: -2, tag: 'H-2' },
            { delta: -1, tag: 'H-1' },
            { delta: 0, tag: 'Session day' }
          ];
          for (const { delta, tag } of offsets) {
            const targetDate = shiftIsoDate(editDue, delta);
            pushItem({
              id: `edit-${c.id}-${delta}`,
              date: targetDate,
              type: 'editing_deadline',
              shortLabel: `Edit ${tag} · ${shortClientName(c.client_name)}`,
              badgeText: `Deadline Edit (${tag})`,
              client: c
            });
          }
        }
      }

      // 3. Batas Akses Download Final (muncul tepat di hari H expired khusus status 06 Final Access)
      if (c.status === 'final_access') {
        const finalExp = normalizeIsoDate(c.final_access_expires_at);
        if (finalExp) {
          pushItem({
            id: `fin-${c.id}`,
            date: finalExp,
            type: 'final_expiry',
            shortLabel: `Final deadline · ${shortClientName(c.client_name)}`,
            badgeText: 'Download Access Deadline',
            client: c
          });
        }
      }
    }

    // Sort items within each date: Sesi Foto (by start time) -> Deadline Edit -> Batas Final
    const typeRank: Record<CalendarEventType, number> = {
      session: 0,
      editing_deadline: 1,
      final_expiry: 2
    };
    for (const [key, list] of map.entries()) {
      list.sort((a, b) => {
        if (typeRank[a.type] !== typeRank[b.type]) return typeRank[a.type] - typeRank[b.type];
        const ma = parseSessionMinutes(a.timeLabel)?.start ?? 9999;
        const mb = parseSessionMinutes(b.timeLabel)?.start ?? 9999;
        return ma - mb;
      });
      map.set(key, list);
    }

    return map;
  }, [clients]);

  // Dates with FG issues (unassigned FG or FG conflict) for subtle warning dot on calendar cells
  const issueDatesSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of activeClients) {
      const iso = normalizeIsoDate(c.photo_date);
      if (!iso) continue;
      if (!isAssignedPhotographer(c.photographer) || conflictMap.has(c.id)) {
        set.add(iso);
      }
    }
    return set;
  }, [activeClients, conflictMap]);

  // Build 35 or 42 calendar cells starting on Monday (Sen)
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(Date.UTC(calMonth.year, calMonth.month, 1));
    const jsDow = firstOfMonth.getUTCDay(); // 0=Sun, 1=Mon...
    const mondayOffset = jsDow === 0 ? 6 : jsDow - 1;
    const daysInMonth = new Date(Date.UTC(calMonth.year, calMonth.month + 1, 0)).getUTCDate();
    const totalCells = mondayOffset + daysInMonth > 35 ? 42 : 35;

    const cells: Array<{ iso: string; dayNum: number; isCurrentMonth: boolean }> = [];
    for (let i = 0; i < totalCells; i++) {
      const dt = new Date(Date.UTC(calMonth.year, calMonth.month, 1 - mondayOffset + i));
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      cells.push({
        iso: `${y}-${m}-${d}`,
        dayNum: dt.getUTCDate(),
        isCurrentMonth: dt.getUTCMonth() === calMonth.month && dt.getUTCFullYear() === calMonth.year
      });
    }
    return cells;
  }, [calMonth]);

  const monthCounts = useMemo(() => {
    const prefix = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-`;
    let sessions = 0;
    let edits = 0;
    let finals = 0;
    for (const [iso, list] of calendarAgendaByDate.entries()) {
      if (!iso.startsWith(prefix)) continue;
      for (const item of list) {
        if (item.type === 'session') sessions++;
        else if (item.type === 'editing_deadline') edits++;
        else if (item.type === 'final_expiry') finals++;
      }
    }
    return { sessions, edits, finals };
  }, [calendarAgendaByDate, calMonth]);

  const selectedDateAgenda = useMemo(() => {
    const raw = calendarAgendaByDate.get(selectedCalDate) || [];
    if (calendarCategory === 'all') return raw;
    return raw.filter(item => item.type === calendarCategory);
  }, [calendarAgendaByDate, selectedCalDate, calendarCategory]);

  const unassignedCount = useMemo(
    () => activeClients.filter(c => !isAssignedPhotographer(c.photographer)).length,
    [activeClients]
  );

  const conflictClientCount = conflictMap.size;

  const fgWorkload = useMemo(() => {
    const counts = new Map<string, number>();
    for (const name of photographers) {
      counts.set(name, 0);
    }
    for (const c of activeClients) {
      if (!isAssignedPhotographer(c.photographer)) continue;
      counts.set(c.photographer, (counts.get(c.photographer) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeClients, photographers]);

  const filteredSessions = useMemo(() => {
    return activeClients
      .filter(c => {
        if (filterFgBySelectedDate && normalizeIsoDate(c.photo_date) !== selectedCalDate) {
          return false;
        }
        if (regionFilter !== 'all' && c.region_id !== regionFilter) return false;
        if (fgFilter === 'unassigned') {
          if (isAssignedPhotographer(c.photographer)) return false;
        } else if (fgFilter !== 'all' && c.photographer !== fgFilter) {
          return false;
        }
        if (onlyIssues) {
          const hasIssue = !isAssignedPhotographer(c.photographer) || conflictMap.has(c.id);
          if (!hasIssue) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = (a.photo_date || '').localeCompare(b.photo_date || '');
        if (dateCmp !== 0) return dateCmp;
        const minA = parseSessionMinutes(a.session_time)?.start ?? 0;
        const minB = parseSessionMinutes(b.session_time)?.start ?? 0;
        return minA - minB;
      });
  }, [
    activeClients,
    filterFgBySelectedDate,
    selectedCalDate,
    regionFilter,
    fgFilter,
    onlyIssues,
    conflictMap
  ]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, ClientBooking[]>();
    for (const c of filteredSessions) {
      const dateKey = c.photo_date || 'Not Scheduled';
      const arr = map.get(dateKey) || [];
      arr.push(c);
      map.set(dateKey, arr);
    }
    return Array.from(map.entries());
  }, [filteredSessions]);

  const sortedPhotographers = useMemo(
    () => [...photographers].sort((a, b) => a.trim().localeCompare(b.trim(), 'id', { sensitivity: 'base' })),
    [photographers]
  );

  const photographerOptions = useMemo(() => {
    const set = new Set<string>(sortedPhotographers);
    for (const c of activeClients) {
      if (c.photographer && c.photographer !== 'Unassigned') set.add(c.photographer);
    }
    const sorted = Array.from(set).sort((a, b) =>
      a.trim().localeCompare(b.trim(), 'id', { sensitivity: 'base' })
    );
    return ['Unassigned', ...sorted];
  }, [sortedPhotographers, activeClients]);

  const goMonth = (delta: number) => {
    setCalMonth(prev => {
      const dt = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  };

  const goToday = () => {
    const y = Number(todayIso.slice(0, 4));
    const m = Number(todayIso.slice(5, 7)) - 1;
    setCalMonth({ year: y, month: m });
    setSelectedCalDate(todayIso);
    setFilterFgBySelectedDate(false);
  };

  const getAgendaBadgeClass = (type: CalendarEventType) => {
    if (type === 'editing_deadline') {
      return 'bg-rose-400/20 text-rose-700 border-rose-300/35';
    }
    if (type === 'final_expiry') {
      return 'bg-emerald-400/20 text-emerald-700 border-emerald-300/35';
    }
    return 'bg-sky-400/20 text-sky-700 border-sky-300/35';
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* =====================================================================
          SECTION 1: MASTER MONTHLY CALENDAR + SELECTED DATE DETAIL PANEL
      ===================================================================== */}
      <section className="bestari-glass rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[#0E2440] shrink-0" />
              <h2 className="text-base font-bold text-[#0E2440]">
                Schedule &amp; Kalender Studio
              </h2>
            </div>
            <p className="text-xs text-[#435E7E]">
              Track photo sessions, editing deadlines (D-2 to the day), and final download deadlines in one monthly calendar.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => goMonth(-1)}
              aria-label="Previous month"
              className="min-h-[38px] px-2.5 rounded-full border border-[#CFE3FA] bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#0E2440] flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-[144px] text-center text-xs sm:text-sm font-bold text-white px-3.5 py-2 rounded-full border border-[#CFE3FA] bg-black/25">
              {MONTH_NAMES_ID[calMonth.month]} {calMonth.year}
            </div>
            <button
              type="button"
              onClick={() => goMonth(1)}
              aria-label="Next month"
              className="min-h-[38px] px-2.5 rounded-full border border-[#CFE3FA] bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#0E2440] flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="min-h-[38px] px-4 rounded-full bg-[#1C73E8] text-white text-xs font-semibold hover:bg-[#1C73E8] shadow-[0_4px_14px_rgba(0,0,0,0.20)] transition-colors"
            >
              Today
            </button>
          </div>
        </div>

        {/* Category Filter Chips */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              { id: 'all', label: 'All Events' },
              { id: 'session', label: `Photo Sessions (${monthCounts.sessions})`, dot: 'bg-sky-300' },
              {
                id: 'editing_deadline',
                label: `Deadline Editing (${monthCounts.edits})`,
                dot: 'bg-rose-300'
              },
              {
                id: 'final_expiry',
                label: `Download Access Deadlines (${monthCounts.finals})`,
                dot: 'bg-emerald-300'
              }
            ] as Array<{ id: 'all' | CalendarEventType; label: string; dot?: string }>
          ).map(chip => {
            const active = calendarCategory === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setCalendarCategory(chip.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#1C73E8] text-[#0E2440] border-[#CFE3FA] shadow-[0_4px_12px_rgba(0,0,0,0.18)]'
                    : 'bg-[#EAF4FF] text-[#0E2440] border-[#CFE3FA] hover:bg-[#DCEEFF]'
                }`}
              >
                {chip.dot && (
                  <span
                    className={`w-2 h-2 rounded-full ${active ? 'bg-white' : chip.dot}`}
                  />
                )}
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>

        {/* Calendar Board + Selected Date Side Detail Panel */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Monthly 7-Column Calendar */}
          <div className="xl:col-span-8 rounded-2xl border border-[#CFE3FA] bg-black/25 overflow-x-auto">
            <div className="min-w-[600px]">
              <div className="grid grid-cols-7 bg-black/25 border-b border-[#CFE3FA]">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                  <div
                    key={day}
                    className="py-2 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#435E7E]"
                  >
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7">
                {calendarCells.map(cell => {
                  const rawItems = calendarAgendaByDate.get(cell.iso) || [];
                  const visibleItems =
                    calendarCategory === 'all'
                      ? rawItems
                      : rawItems.filter(it => it.type === calendarCategory);
                  const shown = visibleItems.slice(0, 3);
                  const overflowCount = Math.max(0, visibleItems.length - 3);
                  const isSelected = cell.iso === selectedCalDate;
                  const isToday = cell.iso === todayIso;
                  const hasIssue = issueDatesSet.has(cell.iso);

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => {
                        setSelectedCalDate(cell.iso);
                        setFilterFgBySelectedDate(true);
                      }}
                      className={`min-h-[88px] p-1.5 sm:p-2 border-r border-b border-[#CFE3FA] text-left flex flex-col gap-1 transition-colors relative ${
                        !cell.isCurrentMonth
                          ? 'bg-black/20 opacity-40'
                          : isSelected
                          ? 'bg-[#EAF4FF] ring-2 ring-inset ring-[#CFE3FA]'
                          : isToday
                          ? 'bg-[#EAF4FF] hover:bg-[#DCEEFF]'
                          : 'bg-transparent hover:bg-[#DCEEFF]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-xs font-bold font-tabular ${
                            isSelected ? 'text-[#0E2440]' : 'text-[#0E2440]'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        <div className="flex items-center gap-1">
                          {hasIssue && (
                            <span
                              title="Some sessions have no photographer or a clash"
                              className="w-2 h-2 rounded-full bg-rose-400 shrink-0"
                            />
                          )}
                          {isToday && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#1C73E8] text-white">
                              Today
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-0.5 w-full">
                        {shown.map(item => (
                          <div
                            key={item.id}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border truncate ${getAgendaBadgeClass(
                              item.type
                            )}`}
                          >
                            {item.shortLabel}
                          </div>
                        ))}
                        {overflowCount > 0 && (
                          <div className="text-[10px] font-semibold text-[#435E7E] pl-1">
                            +{overflowCount} more
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Side Detail Panel for Selected Date */}
          <aside className="xl:col-span-4 rounded-2xl border border-[#CFE3FA] bg-black/25 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#CFE3FA]">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6C86A6] block">
                  Selected Date Details
                </span>
                <h3 className="text-sm font-bold text-[#0E2440] mt-0.5">
                  {formatDateIndo(selectedCalDate)}
                </h3>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EAF4FF] border border-[#CFE3FA] text-[11px] font-bold text-[#0E2440] shrink-0">
                {selectedDateAgenda.length} Agenda
              </span>
            </div>

            {selectedDateAgenda.length === 0 ? (
              <div className="py-8 text-center space-y-1">
                <p className="text-xs font-semibold text-[#0E2440]">
                  Nothing on this date
                </p>
                <p className="text-[11px] text-[#435E7E]">
                  Pick another date in the calendar to see sessions or deadlines.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {selectedDateAgenda.map(item => {
                  const fgLabel = isAssignedPhotographer(item.client.photographer)
                    ? item.client.photographer
                    : 'Unassigned';
                  const hasConflict = conflictMap.has(item.client.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectClient(item.client)}
                      className="w-full text-left p-2.5 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getAgendaBadgeClass(
                            item.type
                          )}`}
                        >
                          {item.badgeText}
                        </span>
                        {item.timeLabel && (
                          <span className="text-[10.5px] font-mono text-[#435E7E]">
                            {item.timeLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-[#0E2440] flex items-center justify-between gap-1">
                        <span className="truncate">{item.client.client_name}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#435E7E] shrink-0" />
                      </div>
                      <div className="text-[11px] text-[#435E7E] truncate">
                        {item.client.campus} · {item.client.package_name}
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-0.5">
                        <span className="text-[#435E7E]">
                          FG:{' '}
                          <strong
                            className={
                              !isAssignedPhotographer(item.client.photographer)
                                ? 'text-amber-700'
                                : 'text-[#0E2440]'
                            }
                          >
                            {fgLabel}
                          </strong>
                        </span>
                        {hasConflict && (
                          <span className="text-[10px] font-bold text-rose-600">
                            Photographer clash
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {filterFgBySelectedDate && (
              <button
                type="button"
                onClick={() => setFilterFgBySelectedDate(false)}
                className="w-full py-2 px-3 rounded-full border border-[#CFE3FA] bg-[#EAF4FF] hover:bg-[#DCEEFF] text-xs font-semibold text-[#0E2440] flex items-center justify-center gap-1.5 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Show All Dates in the Photographer Schedule</span>
              </button>
            )}
          </aside>
        </div>
      </section>

      {/* Mobile compact mode switcher */}
      <div
        className="flex md:hidden items-center gap-2 p-1.5 rounded-2xl bg-white/80 backdrop-blur-xl border border-[#CFE3FA]"
        role="tablist"
        aria-label="Mode tampilan Schedule"
      >
        <button
          type="button"
          role="tab"
          aria-selected={panelMode === 'photographer'}
          onClick={() => setPanelMode('photographer')}
          className={`flex-1 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
            panelMode === 'photographer'
              ? 'bg-[#1C73E8] text-[#0E2440] shadow-sm'
              : 'text-[#435E7E] hover:text-[#0E2440]'
          }`}
        >
          <Camera className="w-4 h-4 shrink-0" />
          <span>Photographer Schedule</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
              panelMode === 'photographer'
                ? 'bg-white/10 text-[#0E2440]'
                : 'bg-[#EAF4FF] text-[#0E2440]'
            }`}
          >
            {upcomingSessions.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={panelMode === 'editing'}
          onClick={() => setPanelMode('editing')}
          className={`flex-1 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
            panelMode === 'editing'
              ? 'bg-[#1C73E8] text-[#0E2440] shadow-sm'
              : 'text-[#435E7E] hover:text-[#0E2440]'
          }`}
        >
          <Crop className="w-4 h-4 shrink-0" />
          <span>Editing Monitor</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
              panelMode === 'editing'
                ? 'bg-white/10 text-[#0E2440]'
                : 'bg-[#EAF4FF] text-[#0E2440]'
            }`}
          >
            {editingStats.total}
          </span>
        </button>
      </div>

      {/* Full-width workspace with slim floating left icon rail on desktop */}
      <div className="flex items-start gap-4">
        <aside
          className="hidden md:flex flex-col items-center gap-1.5 p-1.5 rounded-full bg-white/60 backdrop-blur-2xl border border-[#CFE3FA] shadow-lg sticky top-24 shrink-0"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Mode tampilan Schedule"
        >
          <button
            type="button"
            role="tab"
            aria-selected={panelMode === 'photographer'}
            aria-label={`Photographer Schedule (${upcomingSessions.length} upcoming)`}
            title={`Photographer Schedule (${upcomingSessions.length})`}
            onClick={() => setPanelMode('photographer')}
            className={`group relative w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              panelMode === 'photographer'
                ? 'bg-[#1C73E8] text-[#0E2440] shadow-md'
                : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-[#DCEEFF]'
            }`}
          >
            <Camera className="w-[18px] h-[18px]" strokeWidth={1.8} />
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-white border border-[#CFE3FA] text-[9.5px] font-bold text-[#0E2440] flex items-center justify-center">
              {upcomingSessions.length}
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute left-full ml-3 px-2.5 py-1 rounded-lg bg-white/95 border border-[#CFE3FA] text-[11px] font-medium text-[#0E2440] whitespace-nowrap shadow-xl z-30">
              Photographer Schedule ({upcomingSessions.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={panelMode === 'editing'}
            aria-label={`Editing Monitor (${editingStats.total} in queue)`}
            title={`Editing Monitor (${editingStats.total})`}
            onClick={() => setPanelMode('editing')}
            className={`group relative w-10 h-10 rounded-full flex items-center justify-center transition-all ${
              panelMode === 'editing'
                ? 'bg-[#1C73E8] text-[#0E2440] shadow-md'
                : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-[#DCEEFF]'
            }`}
          >
            <Crop className="w-[18px] h-[18px]" strokeWidth={1.8} />
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-white border border-[#CFE3FA] text-[9.5px] font-bold text-[#0E2440] flex items-center justify-center">
              {editingStats.total}
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute left-full ml-3 px-2.5 py-1 rounded-lg bg-white/95 border border-[#CFE3FA] text-[11px] font-medium text-[#0E2440] whitespace-nowrap shadow-xl z-30">
              Editing Monitor ({editingStats.total})
            </span>
          </button>
        </aside>

        <div className="flex-1 min-w-0 space-y-4">
          {panelMode === 'photographer' ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Camera className="w-5 h-5 text-[#1458BA]" />
                    <h2 className="text-sm sm:text-base font-bold text-[#0E2440]">
                      Photographer Schedule ({selectedYear})
                    </h2>
                    {filterFgBySelectedDate && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white text-[#0E2440] text-[11px] font-semibold">
                        <span>Filter: {formatDateIndo(selectedCalDate)}</span>
                        <button
                          type="button"
                          onClick={() => setFilterFgBySelectedDate(false)}
                          aria-label="Clear date filter"
                          className="hover:opacity-80"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#435E7E]">
                    {showPastSessions
                      ? 'Showing all photo sessions, including ones already shot.'
                      : 'Showing today\'s and upcoming sessions. Clients whose session is done move to the Database automatically.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                  {filterFgBySelectedDate && (
                    <button
                      type="button"
                      onClick={() => setFilterFgBySelectedDate(false)}
                      className="px-3.5 py-2 text-xs font-semibold rounded-xl border bg-[#F4F9FF] text-[#1458BA] border-[#CFE3FA] hover:bg-[#EAF4FF] transition-all flex items-center gap-1.5"
                    >
                      <span>Show All</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      const url = `${window.location.origin}?fg=1`;
                      try {
                        await navigator.clipboard.writeText(url);
                      } catch {
                        // Ignore clipboard denial
                      }
                      setCopiedFgLink(true);
                      setTimeout(() => setCopiedFgLink(false), 2500);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold rounded-xl border bg-[#F4F9FF] text-[#1458BA] border-[#CFE3FA] hover:bg-[#EAF4FF] transition-all flex items-center gap-1.5"
                  >
                    {copiedFgLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#1458BA] shrink-0" />
                    )}
                    <span className="truncate">{copiedFgLink ? 'Copied!' : 'Link Portal FG'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOnlyIssues(prev => !prev)}
                    className={`min-h-[44px] sm:min-h-0 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all flex items-center justify-center gap-1.5 ${
                      onlyIssues
                        ? 'bg-[#1C73E8] text-white border-[#1C73E8]'
                        : 'bg-white text-[#1458BA] border-[#CFE3FA] hover:bg-[#EAF4FF]'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span className="truncate">{onlyIssues ? 'Issues Only' : 'Issues Filter'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-2xl space-y-1">
                  <span className="text-[11px] font-semibold uppercase text-[#435E7E] block">
                    {showPastSessions ? 'Total Sessions' : 'Upcoming Sessions'}
                  </span>
                  <div className="text-2xl font-extrabold text-[#0E2440] font-tabular">
                    {activeClients.length}
                  </div>
                  <p className="text-xs text-[#435E7E]">
                    {showPastSessions ? `All sessions in ${selectedYear}` : 'Today & upcoming'}
                  </p>
                </div>

                <div
                  className={`p-3.5 sm:p-4 bg-white border rounded-2xl space-y-1 ${
                    unassignedCount > 0 ? 'border-amber-200' : 'border-[#CFE3FA]'
                  }`}
                >
                  <span className="text-[11px] font-semibold uppercase text-amber-600 block">
                    No Photographer Yet
                  </span>
                  <div className="text-2xl font-extrabold text-amber-600 font-tabular">
                    {unassignedCount}
                  </div>
                  <p className="text-xs text-[#435E7E]">Needs a photographer before the day</p>
                </div>

                <div
                  className={`col-span-2 sm:col-span-1 p-3.5 sm:p-4 bg-white border rounded-2xl space-y-1 ${
                    conflictClientCount > 0 ? 'border-rose-200' : 'border-[#CFE3FA]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-semibold uppercase ${
                        conflictClientCount > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      Photographer Conflict Detection
                    </span>
                    {conflictClientCount > 0 ? (
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                  </div>
                  <div
                    className={`text-2xl font-extrabold font-tabular ${
                      conflictClientCount > 0 ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                  >
                    {conflictClientCount}
                  </div>
                  <p className="text-xs text-[#435E7E]">
                    {conflictClientCount > 0
                      ? 'Some photographer schedules overlap at the same time'
                      : showPastSessions
                      ? 'All photographer schedules are conflict-free'
                      : 'All photographer schedules are conflict-free'}
                  </p>
                </div>
              </div>

              <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-2xl space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter schedule by region"
                      value={regionFilter}
                      onChange={e => setRegionFilter(e.target.value as 'all' | 'malang' | 'surabaya')}
                      className="min-h-[44px] sm:min-h-0 px-3 py-2 bg-white border border-[#CFE3FA] rounded-xl text-base sm:text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                    >
                      <option value="all">All Areas</option>
                      <option value="malang">Area Malang</option>
                      <option value="surabaya">Area Surabaya</option>
                    </select>

                    <select
                      aria-label="Filter schedule by photographer"
                      value={fgFilter}
                      onChange={e => setFgFilter(e.target.value)}
                      className="min-h-[44px] sm:min-h-0 px-3 py-2 bg-white border border-[#CFE3FA] rounded-xl text-base sm:text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                    >
                      <option value="all">All Photographers</option>
                      <option value="unassigned">No Photographer ({unassignedCount})</option>
                      {sortedPhotographers.map(fg => (
                        <option key={fg} value={fg}>
                          {fg}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-3 flex-wrap">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
                      {fgWorkload
                        .filter(([, count]) => count > 0 || fgFilter !== 'all')
                        .map(([name, count]) => (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setFgFilter(prev => (prev === name ? 'all' : name))}
                            className={`shrink-0 min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs sm:text-[11px] font-medium border transition-colors ${
                              fgFilter === name
                                ? 'bg-[#1C73E8] text-white border-[#CFE3FA] font-semibold'
                                : 'bg-white border-[#CFE3FA] text-[#435E7E] hover:text-[#0E2440]'
                            }`}
                          >
                            {name}: <strong className="font-mono">{count}</strong>
                          </button>
                        ))}
                    </div>

                    {pastSessionsCount > 0 && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={showPastSessions}
                        onClick={() => setShowPastSessions(prev => !prev)}
                        className="inline-flex items-center gap-2 text-xs text-[#435E7E] hover:text-[#0E2440] transition-colors shrink-0 min-h-[36px]"
                      >
                        <span
                          className={`w-8 h-[18px] rounded-full p-0.5 border transition-colors flex items-center ${
                            showPastSessions
                              ? 'bg-white/90 border-[#CFE3FA] justify-end'
                              : 'bg-white border-[#CFE3FA] justify-start'
                          }`}
                        >
                          <span
                            className={`w-3 h-3 rounded-full transition-colors ${
                              showPastSessions ? 'bg-white' : 'bg-white/80'
                            }`}
                          />
                        </span>
                        <span>Show Past Sessions ({pastSessionsCount})</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {groupedByDate.length === 0 ? (
                <div className="p-8 sm:p-12 text-center bg-white border border-[#CFE3FA] rounded-2xl space-y-2">
                  <CalendarDays className="w-8 h-8 text-[#1458BA] mx-auto opacity-70" />
                  <h3 className="text-sm font-bold text-[#0E2440]">
                    {upcomingSessions.length === 0 && !showPastSessions
                      ? 'No upcoming photo sessions yet.'
                      : 'No sessions match the filter.'}
                  </h3>
                  <p className="text-xs text-[#435E7E]">
                    {filterFgBySelectedDate
                      ? 'No sessions on the date chosen in the calendar. Click "Show All" to see other dates.'
                      : upcomingSessions.length === 0 && pastSessionsCount > 0 && !showPastSessions
                      ? 'All sessions this year are past the shoot stage. Turn on "Show Past Sessions" to see the history.'
                      : 'Change the area or photographer filter to see the shoot schedule.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedByDate.map(([dateKey, sessions]) => (
                    <section
                      key={dateKey}
                      className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl overflow-hidden"
                    >
                      <div className="px-5 py-3 bg-[#F4F9FF] border-b border-[#CFE3FA] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CalendarDays className="w-4 h-4 text-[#1458BA] shrink-0" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0E2440]">
                            {formatDateIndo(dateKey)}
                            {dateKey === todayIso ? ' · TODAY' : ''}
                          </h3>
                        </div>
                        <span className="text-[11px] font-mono text-[#435E7E]">
                          {sessions.length} Sessions
                        </span>
                      </div>

                      <div className="divide-y divide-[#CFE3FA]">
                        {sessions.map(session => {
                          const conflicts = conflictMap.get(session.id);
                          const isUnassigned = !isAssignedPhotographer(session.photographer);
                          const statusMeta = getStatusDetails(session.status);

                          return (
                            <div
                              key={session.id}
                              className={`p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 transition-colors ${
                                conflicts
                                  ? 'bg-rose-50'
                                  : isUnassigned
                                  ? 'bg-amber-50'
                                  : 'hover:bg-[#EAF4FF]/60'
                              }`}
                            >
                              <div className="space-y-1.5 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F9FF] border border-[#CFE3FA] font-mono text-[11px] font-bold text-[#1458BA]">
                                    <Clock className="w-3 h-3 text-[#1458BA]" />
                                    {session.session_time || 'Time not set'}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#435E7E]">
                                    {session.order_id}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-[#EAF4FF] text-[10px] uppercase font-mono text-[#435E7E]">
                                    {session.region_id}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-baseline gap-2">
                                  <span className="text-sm font-bold text-[#0E2440]">
                                    {session.client_name}
                                  </span>
                                  <span className="text-xs text-[#435E7E]">
                                    · {session.package_name}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#435E7E]">
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="w-3.5 h-3.5 text-[#1458BA] shrink-0" />
                                    {session.campus}
                                    {session.photo_location ? ` (${session.photo_location})` : ''}
                                  </span>
                                </div>

                                {conflicts && (
                                  <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
                                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                    <span>
                                      Schedule conflict {session.photographer} with: {conflicts.join(', ')}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                                <div className="flex items-center gap-1.5">
                                  <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#1458BA] shrink-0" />
                                  <select
                                    value={session.photographer || 'Unassigned'}
                                    onChange={e =>
                                      onUpdateClient(session.id, { photographer: e.target.value })
                                    }
                                    aria-label={`Choose photographer for ${session.client_name}`}
                                    className={`w-full sm:w-auto min-h-[44px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 rounded-lg text-base sm:text-xs border focus:outline-none focus:border-[#1C73E8] ${
                                      conflicts
                                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                                        : isUnassigned
                                        ? 'bg-amber-50 border-amber-200 text-amber-700'
                                        : 'bg-white border-[#CFE3FA] text-[#0E2440]'
                                    }`}
                                  >
                                    {photographerOptions.map(fg => (
                                      <option key={fg} value={fg}>
                                        {fg}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onSelectClient(session)}
                                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#1458BA] flex items-center justify-center gap-1"
                                >
                                  <UserCheck className="w-3.5 h-3.5 text-[#1458BA]" />
                                  <span>Detail</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Crop className="w-5 h-5 text-[#1458BA]" />
                    <h2 className="text-sm sm:text-base font-bold text-[#0E2440]">
                      Editing Monitor ({selectedYear})
                    </h2>
                  </div>
                  <p className="text-xs text-[#435E7E]">
                    Editing queue details, sorted by nearest deadline.
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CFE3FA] text-xs font-medium text-[#435E7E] shrink-0 self-start sm:self-auto">
                  <Clock className="w-3.5 h-3.5 text-[#1458BA]" />
                  <span>Sort: Nearest Deadline</span>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-2xl space-y-1">
                  <span className="text-[11px] font-semibold uppercase text-[#435E7E] block">
                    Edit Queue
                  </span>
                  <div className="text-2xl font-extrabold text-[#0E2440] font-tabular">
                    {editingStats.total}
                  </div>
                  <p className="text-xs text-[#435E7E]">Total {editingStats.totalPhotos} edited photos</p>
                </div>

                <div
                  className={`p-3.5 sm:p-4 bg-white border rounded-2xl space-y-1 ${
                    editingStats.critical > 0 ? 'border-rose-200' : 'border-[#CFE3FA]'
                  }`}
                >
                  <span className="text-[11px] font-semibold uppercase text-rose-600 block">
                    Critical (&le; D-1)
                  </span>
                  <div className="text-2xl font-extrabold text-rose-700 font-tabular">
                    {editingStats.critical}
                  </div>
                  <p className="text-xs text-[#435E7E]">Top priority today</p>
                </div>

                <div
                  className={`p-3.5 sm:p-4 bg-white border rounded-2xl space-y-1 ${
                    editingStats.near > 0 ? 'border-amber-200' : 'border-[#CFE3FA]'
                  }`}
                >
                  <span className="text-[11px] font-semibold uppercase text-amber-600 block">
                    Approaching (D-2..3)
                  </span>
                  <div className="text-2xl font-extrabold text-amber-700 font-tabular">
                    {editingStats.near}
                  </div>
                  <p className="text-xs text-[#435E7E]">Due in the next 3 days</p>
                </div>

                <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-2xl space-y-1">
                  <span className="text-[11px] font-semibold uppercase text-[#435E7E] block">
                    On track (&ge; D-4)
                  </span>
                  <div className="text-2xl font-extrabold text-[#0E2440] font-tabular">
                    {editingStats.safe}
                  </div>
                  <p className="text-xs text-[#435E7E]">On track for the D+10 SLA</p>
                </div>
              </div>

              <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
                  {(
                    [
                      { id: 'all', label: `All (${editingStats.total})` },
                      { id: 'critical', label: `Critical / Overdue (${editingStats.critical})` },
                      { id: 'near', label: `H-3 (${editingStats.near})` },
                      { id: 'raw_incomplete', label: `RAW Incomplete (${editingStats.rawIncomplete})` }
                    ] as Array<{ id: EditingFilterMode; label: string }>
                  ).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setEditingFilter(tab.id)}
                      className={`shrink-0 min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        editingFilter === tab.id
                          ? 'bg-[#1C73E8] text-white border-[#CFE3FA] font-semibold'
                          : 'bg-white border-[#CFE3FA] text-[#435E7E] hover:text-[#0E2440]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[#435E7E] shrink-0">Editing SLA: 10 Days</span>
              </div>

              {filteredEditingQueue.length === 0 ? (
                <div className="p-8 sm:p-12 text-center bg-white border border-[#CFE3FA] rounded-2xl space-y-2">
                  <Crop className="w-8 h-8 text-[#1458BA] mx-auto opacity-70" />
                  <h3 className="text-sm font-bold text-[#0E2440]">
                    {editingQueue.length === 0
                      ? 'No editing queue right now.'
                      : 'No editing clients match the filter.'}
                  </h3>
                  <p className="text-xs text-[#435E7E]">
                    {editingQueue.length === 0
                      ? 'Clients appear here automatically when they reach stage 05 Editing.'
                      : 'Choose the "All" filter to see every active editing job.'}
                  </p>
                </div>
              ) : (
                <section className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 bg-[#F4F9FF] border-b border-[#CFE3FA] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Crop className="w-4 h-4 text-[#1458BA] shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#0E2440]">
                        Active Editing Queue
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono text-[#435E7E]">
                      {filteredEditingQueue.length} Client
                    </span>
                  </div>

                  <div className="divide-y divide-[#CFE3FA]">
                    {filteredEditingQueue.map(({ client, diffDays, urgency, photoCount, rawState }) => {
                      const deadlineLabel =
                        diffDays === null
                          ? 'No deadline'
                          : diffDays < 0
                          ? `Overdue ${Math.abs(diffDays)} days`
                          : diffDays === 0
                          ? 'Today'
                          : diffDays === 1
                          ? 'D-1 · Tomorrow'
                          : `H-${diffDays}`;

                      const deadlineChipClass =
                        urgency === 'critical'
                          ? 'bg-rose-50 border-rose-500/40 text-rose-700'
                          : urgency === 'near'
                          ? 'bg-amber-50 border-amber-500/40 text-amber-700'
                          : 'bg-white border-[#CFE3FA] text-[#1458BA]';

                      const rawLabel = !rawState
                        ? null
                        : rawState.status === 'complete'
                        ? `RAW Complete (${rawState.found}/${rawState.expected})`
                        : rawState.status === 'partial'
                        ? `RAW missing (${rawState.found}/${rawState.expected})`
                        : `Waiting for RAW (0/${rawState.expected})`;

                      const folderHref =
                        rawState && rawState.status !== 'complete'
                          ? client.drive_raw_folder_url || client.drive_folder_url
                          : client.drive_edited_folder_url || client.drive_folder_url;
                      const folderLabel =
                        rawState && rawState.status !== 'complete' && client.drive_raw_folder_url
                          ? 'RAW'
                          : 'Edited';

                      const isConfirming = confirmFinishId === client.id;

                      return (
                        <div
                          key={client.id}
                          className={`p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 transition-colors ${
                            urgency === 'critical' ? 'bg-rose-50' : 'hover:bg-[#EAF4FF]/60'
                          }`}
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[11px] font-bold ${deadlineChipClass}`}
                              >
                                <Clock className="w-3 h-3" />
                                {deadlineLabel}
                                {client.editing_deadline
                                  ? ` (${formatDateIndo(client.editing_deadline)})`
                                  : ''}
                              </span>
                              <span className="font-mono text-[11px] text-[#435E7E]">
                                {client.order_id}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[#EAF4FF] border border-[#CFE3FA] text-[10.5px] font-medium text-[#0E2440]">
                                {photoCount} Photos
                              </span>
                              {rawLabel && (
                                <span
                                  className={`text-[11px] font-medium ${
                                    rawState?.status === 'complete'
                                      ? 'text-[#435E7E]'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {rawLabel}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-sm font-bold text-[#0E2440]">
                                {client.client_name}
                              </span>
                              <span className="text-xs text-[#435E7E]">
                                · {client.package_name}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#435E7E]">
                              <span>{client.campus}</span>
                              {client.selection_submitted_at && (
                                <span>
                                  · List sent {formatDateIndo(client.selection_submitted_at)}
                                </span>
                              )}
                              <span>
                                · FG {isAssignedPhotographer(client.photographer) ? client.photographer : 'Not filled in'}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {folderHref && (
                              <a
                                href={folderHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-medium text-[#0E2440] inline-flex items-center gap-1.5 transition-colors"
                              >
                                <FolderOpen className="w-3.5 h-3.5 text-[#1458BA]" />
                                <span>{folderLabel}</span>
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => handleCopyEditList(client)}
                              className="min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-medium text-[#0E2440] inline-flex items-center gap-1.5 transition-colors"
                            >
                              {copiedEditId === client.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 text-[#1458BA]" />
                              )}
                              <span>{copiedEditId === client.id ? 'Tersalin' : 'Copy List'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleMarkEditingDone(client)}
                              className={`min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                isConfirming
                                  ? 'bg-emerald-50 border-emerald-500/60 text-emerald-700'
                                  : 'bg-white hover:bg-[#EAF4FF] border-[#CFE3FA] text-[#0E2440]'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{isConfirming ? 'Confirm 06?' : 'Done'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onSelectClient(client)}
                              className="min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#1458BA] inline-flex items-center gap-1"
                            >
                              <UserCheck className="w-3.5 h-3.5 text-[#1458BA]" />
                              <span>Detail</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
