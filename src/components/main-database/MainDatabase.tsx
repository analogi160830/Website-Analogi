import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  Users,
  ChevronDown,
  RotateCcw,
  Sparkles,
  ArrowUpDown,
  Calendar,
  Camera,
  MapPin,
  ExternalLink,
  Download,
  Check,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  UploadCloud,
  Unlock,
  FileText,
  X,
  Loader2,
  Layers
} from 'lucide-react';
import {
  ActivityLogItem,
  AddOnItem,
  ClientBooking,
  ClientEmailStage,
  EmailNotificationLog,
  Transaction,
  PackagePlan,
  MessageTemplates,
  PhotographerProfiles
} from '../../types';
import { formatDateIndo, getStatusDetails } from '../../utils/formatters';
import { downloadBestariExcelReport } from '../../utils/excelExport';
import type { DriveUploadResult } from '../../services/googleDriveAuth';
import { ClientDetailDrawer } from './ClientDetailDrawer';
import { DateRangeCalendarFilter } from './DateRangeCalendarFilter';
import { InvoicePreviewModal } from '../modals/InvoicePreviewModal';
import { GoogleDriveButton } from '../common/GoogleDriveButton';

function parseStartMinutesForSort(timeStr?: string): number {
  if (!timeStr) return 9999;
  const match = timeStr.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return 9999;
  return Number(match[1]) * 60 + Number(match[2]);
}

interface MainDatabaseProps {
  clients: ClientBooking[];
  transactions: Transaction[];
  logs?: ActivityLogItem[];
  packages: PackagePlan[];
  addons: AddOnItem[];
  photographers: string[];
  photographerProfiles?: PhotographerProfiles;
  onMarkRawComplete?: (clientId: string) => void;
  onCheckRawNow?: (clientId: string) => void;
  messageTemplates: MessageTemplates;
  selectedYear: number;
  isDriveConnected: boolean;
  driveUserEmail?: string | null;
  isConnectingDrive?: boolean;
  driveAuthError?: string | null;
  onClearDriveAuthError?: () => void;
  onDriveSignIn: () => void;
  onDriveSignOut: () => void;
  onUpdateClient: (clientId: string, updates: Partial<ClientBooking>) => void;
  onSendClientEmail?: (clientId: string, stage: ClientEmailStage) => Promise<EmailNotificationLog | null>;
  onApproveChangeRequest?: (clientId: string, adminNote?: string) => void;
  onRejectChangeRequest?: (clientId: string, adminNote?: string) => void;
  onDeleteClient: (clientId: string) => void;
  onFinishEditingAndOpenFinalAccess: (clientId: string) => void;
  onVerifyFullPayment: (
    clientId: string
  ) => Promise<{ client: ClientBooking; driveResult: DriveUploadResult } | null>;
  onBulkVerifyFullPayment: (clientIds: string[]) => Promise<{
    totalProcessed: number;
    uploadedCount: number;
    pendingDriveCount: number;
    errorCount: number;
  }>;
  onBulkUpdateWorkflowStatus: (
    clientIds: string[],
    targetStatus: 'photo_session' | 'file_uploaded' | 'selection_pending' | 'final_access' | 'completed'
  ) => number;
  onBulkAssignPhotographer: (clientIds: string[], photographerName: string) => number;
  onBulkDeleteClients: (clientIds: string[]) => number;
  onSendInvoiceToDrive: (clientId: string) => Promise<DriveUploadResult>;
  onOpenNewTransactionModal: () => void;
  onOpenClientPortalPreview: (clientId: string) => void;
  selectedClientFromParent?: ClientBooking | null;
  onClearSelectedClient?: () => void;
}

type BulkActionKind =
  | { type: 'verify_pelunasan' }
  | { type: 'status'; target: 'photo_session' | 'file_uploaded' | 'selection_pending' | 'final_access' | 'completed'; label: string }
  | { type: 'assign_fg'; photographer: string }
  | { type: 'delete' };

export const MainDatabase: React.FC<MainDatabaseProps> = ({
  clients,
  transactions,
  logs = [],
  packages,
  addons,
  photographers,
  photographerProfiles,
  onMarkRawComplete,
  onCheckRawNow,
  messageTemplates,
  selectedYear,
  isDriveConnected,
  driveUserEmail,
  isConnectingDrive = false,
  driveAuthError,
  onClearDriveAuthError,
  onDriveSignIn,
  onDriveSignOut,
  onUpdateClient,
  onSendClientEmail,
  onApproveChangeRequest,
  onRejectChangeRequest,
  onDeleteClient,
  onFinishEditingAndOpenFinalAccess,
  onVerifyFullPayment,
  onBulkVerifyFullPayment,
  onBulkUpdateWorkflowStatus,
  onBulkAssignPhotographer,
  onBulkDeleteClients,
  onSendInvoiceToDrive,
  onOpenNewTransactionModal,
  onOpenClientPortalPreview,
  selectedClientFromParent,
  onClearSelectedClient
}) => {
  const [exportStatus, setExportStatus] = useState<'csv' | 'csv' | 'json' | null>(null);
  const [clientToDelete, setClientToDelete] = useState<ClientBooking | null>(null);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [bulkFgName, setBulkFgName] = useState<string>('');
  const [pendingBulkAction, setPendingBulkAction] = useState<BulkActionKind | null>(null);
  const [isProcessingBulk, setIsProcessingBulk] = useState(false);
  const [bulkBannerMessage, setBulkBannerMessage] = useState<string | null>(null);
  const [invoicePreviewClientId, setInvoicePreviewClientId] = useState<string | null>(null);
  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRegion, setFilterRegion] = useState<string>('all');
  const [filterCampus, setFilterCampus] = useState<string>('all');
  const [filterPackage, setFilterPackage] = useState<string>('all');
  const [filterPhotographer, setFilterPhotographer] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterPayment, setFilterPayment] = useState<string>('all');
  const [filterDateStart, setFilterDateStart] = useState<string | null>(null);
  const [filterDateEnd, setFilterDateEnd] = useState<string | null>(null);
  const [isCrossYearSearch, setIsCrossYearSearch] = useState(false);

  // Selected client ID for side panel (derives fresh client object from store)
  const [activeClientId, setActiveClientId] = useState<string | null>(
    selectedClientFromParent?.id || null
  );

  const activeClient = useMemo(
    () => clients.find(c => c.id === activeClientId) || null,
    [clients, activeClientId]
  );

  // Update if parent passes selection
  React.useEffect(() => {
    if (selectedClientFromParent) {
      setActiveClientId(selectedClientFromParent.id);
    }
  }, [selectedClientFromParent]);

  // Reset date range when switching active year
  React.useEffect(() => {
    setFilterDateStart(null);
    setFilterDateEnd(null);
  }, [selectedYear]);

  // Count sessions per photo_date for visual dots in calendar popover
  const sessionDateCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    clients.forEach(c => {
      if (c.status === 'cancelled') return;
      if (!isCrossYearSearch && c.booking_year !== selectedYear) return;
      const d = (c.photo_date || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        counts[d] = (counts[d] || 0) + 1;
      }
    });
    return counts;
  }, [clients, selectedYear, isCrossYearSearch]);

  // Extract unique campus, package, FG values
  const campusList = useMemo(() => {
    return Array.from(new Set(clients.map(c => c.campus))).sort();
  }, [clients]);

  const packageList = useMemo(() => {
    return Array.from(new Set(clients.map(c => c.package_name))).sort();
  }, [clients]);

  const photographerList = useMemo(() => {
    const names = new Set<string>(photographers);
    clients.forEach(c => {
      if (c.photographer && c.photographer.trim() !== '' && c.photographer !== 'Unassigned') {
        names.add(c.photographer);
      }
      c.sessions?.forEach(s => {
        if (s.photographer && s.photographer.trim() !== '' && s.photographer !== 'Unassigned') {
          names.add(s.photographer);
        }
      });
    });
    return Array.from(names).sort();
  }, [clients, photographers]);

  // Filtered clients list
  const filteredClients = useMemo(() => {
    return clients.filter(c => {
      // Cross year vs single year
      if (!isCrossYearSearch && c.booking_year !== selectedYear) {
        return false;
      }

      // Photo date single/range calendar filter
      if (filterDateStart) {
        const pDate = (c.photo_date || '').trim();
        const rangeEnd = filterDateEnd || filterDateStart;
        if (!pDate || pDate < filterDateStart || pDate > rangeEnd) {
          return false;
        }
      }

      // Region filter
      if (filterRegion !== 'all' && c.region_id !== filterRegion) {
        return false;
      }

      // Campus filter
      if (filterCampus !== 'all' && c.campus !== filterCampus) {
        return false;
      }

      // Package filter
      if (filterPackage !== 'all' && c.package_name !== filterPackage) {
        return false;
      }

      // FG filter (supports multi-session photographers too)
      if (filterPhotographer !== 'all') {
        const sessionFgs = (c.sessions || []).map(s => (s.photographer || '').trim());
        const fgVal = (c.photographer || '').trim();
        const allFgs = sessionFgs.length > 0 ? sessionFgs : [fgVal];
        if (filterPhotographer === '__unassigned__') {
          const hasUnassigned = allFgs.some(f => f === '' || f === 'Unassigned');
          if (!hasUnassigned) return false;
        } else if (!allFgs.includes(filterPhotographer)) {
          return false;
        }
      }

      // Status filter
      if (filterStatus !== 'all') {
        if (filterStatus === 'selection_pending') {
          if (c.status !== 'selection_pending' && c.status !== 'selection_submitted') {
            return false;
          }
        } else if (c.status !== filterStatus) {
          return false;
        }
      }

      // Payment filter
      if (filterPayment !== 'all' && c.payment_status !== filterPayment) {
        return false;
      }

      // Global text search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const sessionFgText = (c.sessions || []).map(s => s.photographer || '').join(' ').toLowerCase();
        const match =
          c.client_name.toLowerCase().includes(q) ||
          c.order_id.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          c.campus.toLowerCase().includes(q) ||
          (c.instagram && c.instagram.toLowerCase().includes(q)) ||
          (c.photographer || '').toLowerCase().includes(q) ||
          sessionFgText.includes(q);
        if (!match) return false;
      }

      return true;
    }).sort((a, b) => {
      // 1. Urutkan berdasarkan tanggal sesi foto (paling awal ke akhir)
      if (!a.photo_date && !b.photo_date) {
        // lanjut ke jam sesi
      } else if (!a.photo_date) {
        return 1;
      } else if (!b.photo_date) {
        return -1;
      } else {
        const dateDiff = a.photo_date.localeCompare(b.photo_date);
        if (dateDiff !== 0) return dateDiff;
      }

      // 2. Jika tanggal sama, urutkan berdasarkan jam sesi mulai paling pagi
      const timeDiff =
        parseStartMinutesForSort(a.session_time) -
        parseStartMinutesForSort(b.session_time);
      if (timeDiff !== 0) return timeDiff;

      // 3. Jika tanggal & jam sama, urutkan berdasarkan nama klien A-Z
      return (a.client_name || '')
        .trim()
        .localeCompare((b.client_name || '').trim(), 'id', { sensitivity: 'base' });
    });
  }, [
    clients,
    selectedYear,
    isCrossYearSearch,
    filterDateStart,
    filterDateEnd,
    filterRegion,
    filterCampus,
    filterPackage,
    filterPhotographer,
    filterStatus,
    filterPayment,
    searchQuery
  ]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setFilterRegion('all');
    setFilterCampus('all');
    setFilterPackage('all');
    setFilterPhotographer('all');
    setFilterStatus('all');
    setFilterPayment('all');
    setFilterDateStart(null);
    setFilterDateEnd(null);
    setIsCrossYearSearch(false);
  };

  const handleExportDatabaseCsv = () => {
    const sortedAll = [...clients].sort((a, b) => {
      if (!a.photo_date) return 1;
      if (!b.photo_date) return -1;
      return a.photo_date.localeCompare(b.photo_date);
    });
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Order ID',
      'ID Portal',
      'PIN Portal',
      'Year',
      'Status',
      'Booking Date',
      'Photo Session Date',
      'Session Time',
      'Region',
      'Package',
      'Edit Quota',
      'Total Bill',
      'Paid',
      'Payment Status',
      'Client Name',
      'Campus',
      'Photographer',
      'WhatsApp',
      'Instagram',
      'Link Drive',
      'Add-on',
      'Photos Selected',
      'Notes'
    ];
    const rows = sortedAll.map(c => [
      c.order_id,
      c.client_id_display,
      c.portal_pin_display || '',
      c.booking_year,
      getStatusDetails(c.status).label,
      c.booking_date,
      c.photo_date,
      c.session_time,
      c.region_id.toUpperCase(),
      c.package_name,
      c.edit_quota,
      c.total_price || c.package_price,
      c.paid_amount,
      c.payment_status,
      c.client_name,
      c.campus,
      c.photographer,
      c.phone,
      c.instagram || '',
      c.drive_folder_url || '',
      (c.selected_addons || []).join('; '),
      (c.selected_photo_ids || []).join('; '),
      c.notes || ''
    ]);

    const csv = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows.map(r => r.map(escapeCsv).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `analogi-main-database-backup-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setExportStatus('csv');
    setTimeout(() => setExportStatus(null), 2500);
  };

  const handleExportDatabaseExcel = () => {
    downloadBestariExcelReport(clients, selectedYear, transactions);
    setExportStatus('csv');
    setTimeout(() => setExportStatus(null), 2500);
  };

  const handleExportDatabaseJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      total_clients: clients.length,
      clients
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `analogi-main-database-backup-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setExportStatus('json');
    setTimeout(() => setExportStatus(null), 2500);
  };

  // Multi-select helpers
  const validSelectedIds = useMemo(() => {
    const existingSet = new Set(clients.map(c => c.id));
    return selectedClientIds.filter(id => existingSet.has(id));
  }, [clients, selectedClientIds]);

  const selectedIdSet = useMemo(() => new Set(validSelectedIds), [validSelectedIds]);

  const allVisibleSelected =
    filteredClients.length > 0 && filteredClients.every(c => selectedIdSet.has(c.id));

  const someVisibleSelected =
    !allVisibleSelected && filteredClients.some(c => selectedIdSet.has(c.id));

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredClients.map(c => c.id);
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedClientIds(prev => prev.filter(id => !visibleSet.has(id)));
    } else {
      setSelectedClientIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const toggleSelectClient = (clientId: string) => {
    setSelectedClientIds(prev =>
      prev.includes(clientId) ? prev.filter(id => id !== clientId) : [...prev, clientId]
    );
  };

  const selectedClientsList = useMemo(
    () => clients.filter(c => selectedIdSet.has(c.id)),
    [clients, selectedIdSet]
  );

  const invoicePreviewClient = useMemo(
    () => clients.find(c => c.id === invoicePreviewClientId) || null,
    [clients, invoicePreviewClientId]
  );

  const handleExecuteBulkAction = async () => {
    if (!pendingBulkAction || validSelectedIds.length === 0) return;
    setIsProcessingBulk(true);
    setBulkBannerMessage(null);
    try {
      if (pendingBulkAction.type === 'verify_pelunasan') {
        const res = await onBulkVerifyFullPayment(validSelectedIds);
        if (res.uploadedCount > 0 && res.pendingDriveCount === 0 && res.errorCount === 0) {
          setBulkBannerMessage(
            `${res.totalProcessed} clients verified as PAID & all PDF invoices (${res.uploadedCount}) automatically sent to each client's Google Drive folder.`
          );
        } else if (res.pendingDriveCount > 0 && res.uploadedCount === 0) {
          setBulkBannerMessage(
            `${res.totalProcessed} clients verified as PAID & PDF invoices created. Connect Google Drive (Sign in with Google) to send invoices to client Drive folders.`
          );
        } else {
          setBulkBannerMessage(
            `${res.totalProcessed} clients verified as PAID & invoices created (${res.uploadedCount} sent to Drive, ${res.pendingDriveCount} waiting for Drive connection, ${res.errorCount} need a Drive folder link check).`
          );
        }
      } else if (pendingBulkAction.type === 'status') {
        const count = onBulkUpdateWorkflowStatus(validSelectedIds, pendingBulkAction.target);
        setBulkBannerMessage(
          `Successfully updated ${count} selected clients to stage ${pendingBulkAction.label}.`
        );
      } else if (pendingBulkAction.type === 'assign_fg') {
        const count = onBulkAssignPhotographer(validSelectedIds, pendingBulkAction.photographer);
        setBulkBannerMessage(
          `Successfully assigned photographer ${pendingBulkAction.photographer} to ${count} selected clients.`
        );
        setBulkFgName('');
      } else if (pendingBulkAction.type === 'delete') {
        const deletedIds = new Set(validSelectedIds);
        const count = onBulkDeleteClients(validSelectedIds);
        setBulkBannerMessage(`Successfully deleted ${count} selected clients from the Main Database.`);
        if (activeClientId && deletedIds.has(activeClientId)) {
          setActiveClientId(null);
          if (onClearSelectedClient) onClearSelectedClient();
        }
      }
      setSelectedClientIds([]);
    } finally {
      setIsProcessingBulk(false);
      setPendingBulkAction(null);
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Top Banner / Explainer + Export Backup */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#EAF4FF] border border-[#1C73E8]/30 flex items-center justify-center text-[#1458BA] shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0E2440]">
              Main Database Booking ({filteredClients.length} Clients)
            </h2>
            <p className="text-xs text-[#435E7E]">
              The main operational table. Click any row to open the detail panel on the right.
            </p>
          </div>
        </div>

        {/* Cross-Year Toggle & Export Database Backup Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 text-xs text-[#435E7E] cursor-pointer hover:text-[#0E2440] mr-1">
            <input
              type="checkbox"
              checked={isCrossYearSearch}
              onChange={e => setIsCrossYearSearch(e.target.checked)}
              className="rounded bg-[#F4F9FF] border-[#CFE3FA] text-[#1458BA] focus:ring-0"
            />
            <span>Search Across Years (All Years)</span>
          </label>

          <button
            type="button"
            onClick={handleExportDatabaseExcel}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1C73E8] hover:bg-[#1458BA] rounded-lg transition-colors shadow-sm cursor-pointer"
            title="Download a colour Excel report (.xlsx) with SUMMARY, DATA_ORDER, and DASHBOARD tabs"
          >
            {exportStatus === 'csv' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{exportStatus === 'csv' ? 'Excel Terunduh!' : 'Export Excel (.xlsx)'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportDatabaseCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1458BA] bg-white hover:bg-[#EAF4FF] border border-[#1C73E8]/35 rounded-lg transition-colors cursor-pointer"
            title="Download all Main Database data as CSV (Excel)"
          >
            {exportStatus === 'csv' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#1458BA]" />
            )}
            <span>{exportStatus === 'csv' ? 'CSV Terunduh!' : 'CSV'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportDatabaseJson}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1458BA] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#1C73E8]/35 rounded-lg transition-colors"
            title="Download the full Main Database archive as JSON"
          >
            {exportStatus === 'json' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#1458BA]" />
            )}
            <span>{exportStatus === 'json' ? 'JSON Terunduh!' : 'Backup JSON'}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar (Section 6.4) */}
      <div className="relative z-30 bg-white border border-[#CFE3FA] rounded-xl p-3.5 sm:p-4 space-y-3">
        {/* Row 1: Global Search Input + Visual Date-Range Calendar Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6C86A6] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search clients by Order ID, name, campus, WhatsApp, or photographer"
              placeholder="Search by Order ID (AP001...), Client Name, Campus, WhatsApp, or Photographer..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-xs text-[#0E2440] placeholder-[#6C86A6] focus:outline-none focus:border-[#1C73E8] transition-colors"
            />
          </div>

          <DateRangeCalendarFilter
            selectedYear={selectedYear}
            startDate={filterDateStart}
            endDate={filterDateEnd}
            sessionDateCounts={sessionDateCounts}
            onChangeRange={(start, end) => {
              setFilterDateStart(start);
              setFilterDateEnd(end);
            }}
          />
        </div>

        {/* Row 2: Select Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          {/* Region */}
          <select
            aria-label="Filter by region"
            value={filterRegion}
            onChange={e => setFilterRegion(e.target.value)}
            className="px-2.5 py-1.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
          >
            <option value="all">All Regions</option>
            <option value="malang">Malang</option>
            <option value="surabaya">Surabaya</option>
          </select>

          {/* Campus */}
          <select
            aria-label="Filter by campus"
            value={filterCampus}
            onChange={e => setFilterCampus(e.target.value)}
            className="px-2.5 py-1.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8] truncate"
          >
            <option value="all">All Campuses</option>
            {campusList.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {/* Package */}
          <select
            aria-label="Filter by package"
            value={filterPackage}
            onChange={e => setFilterPackage(e.target.value)}
            className="px-2.5 py-1.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8] truncate"
          >
            <option value="all">All Packages</option>
            {packageList.map(p => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {/* Photographer */}
          <select
            aria-label="Filter by photographer"
            value={filterPhotographer}
            onChange={e => setFilterPhotographer(e.target.value)}
            className="px-2.5 py-1.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8] truncate"
          >
            <option value="all">All Photographers</option>
            <option value="__unassigned__">Not Assigned (No Photographer)</option>
            {photographerList.map(fg => (
              <option key={fg} value={fg}>
                {fg}
              </option>
            ))}
          </select>

          {/* Status */}
          <select
            aria-label="Filter status"
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="px-2.5 py-1.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
          >
            <option value="all">All Statuses</option>
            <option value="confirmed">01 Booking Confirmed</option>
            <option value="photo_session">02 Photo Session</option>
            <option value="file_uploaded">03 Photo Gallery</option>
            <option value="selection_pending">04 Photo Selection</option>
            <option value="editing">05 Editing</option>
            <option value="final_access">06 Final Access</option>
            <option value="completed">07 Completed</option>
          </select>

          {/* Reset button */}
          <button
            type="button"
            onClick={handleResetFilters}
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-[#435E7E] hover:text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-lg transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filter</span>
          </button>
        </div>
      </div>

      {/* Drive Auth Error Banner */}
      {driveAuthError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start justify-between gap-3 text-xs text-rose-700">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{driveAuthError}</span>
          </div>
          {onClearDriveAuthError && (
            <button
              type="button"
              onClick={onClearDriveAuthError}
              className="p-1 text-rose-600 hover:text-[#0E2440] shrink-0"
              aria-label="Close error message"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Bulk Action Result Banner */}
      {bulkBannerMessage && (
        <div className="p-3.5 bg-white/84 backdrop-blur-xl border border-[#1C73E8]/50 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[#1458BA]">
            <CheckCircle2 className="w-4 h-4 text-[#1458BA] shrink-0" />
            <span>{bulkBannerMessage}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isDriveConnected && (
              <GoogleDriveButton
                isConnected={isDriveConnected}
                userEmail={driveUserEmail}
                isConnecting={isConnectingDrive}
                onSignIn={onDriveSignIn}
                onSignOut={onDriveSignOut}
                compact
              />
            )}
            <button
              type="button"
              onClick={() => setBulkBannerMessage(null)}
              className="p-1 text-[#435E7E] hover:text-[#0E2440]"
              aria-label="Close message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* High-Season Bulk Actions Toolbar (Appears when >= 1 client selected) */}
      {validSelectedIds.length > 0 && (
        <div className="sticky top-[68px] z-20 p-4 bg-[#EAF4FF]/95 backdrop-blur-xl border border-[#1C73E8]/60 rounded-2xl shadow-2xl space-y-3 animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#1C73E8] text-[#FFFFFF] text-xs font-extrabold tabular-nums">
                {validSelectedIds.length} Clients Selected
              </span>
              <span className="text-xs text-[#435E7E]">
                ({selectedClientsList.filter(c => c.payment_status !== 'PAID').length} still on deposit ·{' '}
                {selectedClientsList.filter(c => !c.file_uploaded).length} not uploaded yet)
              </span>
            </div>

            <div className="flex items-center gap-2">
              {!isDriveConnected && (
                <GoogleDriveButton
                  isConnected={isDriveConnected}
                  userEmail={driveUserEmail}
                  isConnecting={isConnectingDrive}
                  onSignIn={onDriveSignIn}
                  onSignOut={onDriveSignOut}
                  compact
                />
              )}
              <button
                type="button"
                onClick={() => setSelectedClientIds([])}
                className="px-3 py-1.5 text-xs font-semibold text-[#435E7E] hover:text-[#0E2440] bg-[#EAF4FF] border border-[#CFE3FA] rounded-lg flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear Selection</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingBulkAction({ type: 'delete' })}
                className="px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete {validSelectedIds.length} Selected</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#CFE3FA]/70">
            <button
              type="button"
              onClick={() => setPendingBulkAction({ type: 'verify_pelunasan' })}
              className="px-3 py-2 text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] rounded-xl flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Verify Final Payment + Invoice &amp; Drive</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPendingBulkAction({
                  type: 'status',
                  target: 'file_uploaded',
                  label: '03 Photo Gallery (Files Uploaded)'
                })
              }
              className="px-3 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-50 border border-indigo-200 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <UploadCloud className="w-3.5 h-3.5 text-indigo-600" />
              <span>Mark Uploaded (03 Gallery)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPendingBulkAction({
                  type: 'status',
                  target: 'photo_session',
                  label: '02 Photo Session'
                })
              }
              className="px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <Camera className="w-3.5 h-3.5 text-blue-600" />
              <span>02 Photo Session</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPendingBulkAction({
                  type: 'status',
                  target: 'selection_pending',
                  label: '04 Photo Selection'
                })
              }
              className="px-3 py-2 text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <Unlock className="w-3.5 h-3.5 text-amber-600" />
              <span>Open Selection (04)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPendingBulkAction({
                  type: 'status',
                  target: 'final_access',
                  label: '06 Final Access'
                })
              }
              className="px-3 py-2 text-xs font-semibold text-[#1458BA] bg-yellow-50 hover:bg-yellow-50 border border-[#1C73E8]/50 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-[#1458BA]" />
              <span>Open Final Access (06)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPendingBulkAction({
                  type: 'status',
                  target: 'completed',
                  label: '07 Completed'
                })
              }
              className="px-3 py-2 text-xs font-bold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-1.5 transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark Completed (07)</span>
            </button>

            {/* Quick Bulk Assign FG */}
            <div className="flex items-center gap-1.5 ml-auto">
              <select
                value={bulkFgName}
                onChange={e => setBulkFgName(e.target.value)}
                className="px-2.5 py-1.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
              >
                <option value="">Bulk Assign Photographer...</option>
                {[...photographers]
                  .sort((a, b) => a.trim().localeCompare(b.trim(), 'id', { sensitivity: 'base' }))
                  .map(fg => (
                    <option key={fg} value={fg}>
                      {fg}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!bulkFgName}
                onClick={() =>
                  bulkFgName &&
                  setPendingBulkAction({ type: 'assign_fg', photographer: bulkFgName })
                }
                className="px-3 py-1.5 text-xs font-bold text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] disabled:opacity-40 border border-[#1C73E8]/40 rounded-lg transition-colors"
              >
                Apply Photographer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Table (Section 6.2) */}
      <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl overflow-hidden">
        {/* Mobile Client Cards (iPhone 14 Pro, zero sideways table scroll) */}
        <div className="md:hidden">
          {filteredClients.length > 0 && (
            <div className="px-3.5 py-2.5 bg-white border-b border-[#CFE3FA] flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-[#435E7E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  ref={el => {
                    if (el) el.indeterminate = someVisibleSelected;
                  }}
                  onChange={toggleSelectAllVisible}
                  aria-label="Select all visible clients"
                  className="rounded bg-white border-[#CFE3FA] text-[#1458BA] focus:ring-0 cursor-pointer"
                />
                <span>Select all ({filteredClients.length})</span>
              </label>
              <span className="text-[11px] text-[#435E7E]">Tap a card for details</span>
            </div>
          )}

          {filteredClients.length === 0 ? (
            <div className="text-center py-10 px-4 text-xs text-[#435E7E]">
              No client data matches the filter.
            </div>
          ) : (
            <div className="divide-y divide-[#CFE3FA]/70">
              {filteredClients.map(c => {
                const statusInfo = getStatusDetails(c.status);
                const isActiveDrawer = activeClient?.id === c.id;
                const isChecked = selectedIdSet.has(c.id);
                const hasFg = Boolean(
                  c.photographer && c.photographer.trim() !== '' && c.photographer !== 'Unassigned'
                );

                return (
                  <div
                    key={c.id}
                    onClick={() => setActiveClientId(c.id)}
                    className={`p-3.5 space-y-2.5 cursor-pointer transition-colors ${
                      isActiveDrawer
                        ? 'bg-[#1C73E8]/12 border-l-2 border-[#1C73E8]'
                        : isChecked
                        ? 'bg-[#1C73E8]/6'
                        : 'active:bg-white/80'
                    }`}
                  >
                    {/* Top row: Checkbox + Order ID + Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          onClick={e => {
                            e.stopPropagation();
                            toggleSelectClient(c.id);
                          }}
                          className="p-1 -m-1"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            aria-label={`Select client ${c.client_name}`}
                            className="w-4 h-4 rounded bg-white border-[#CFE3FA] text-[#1458BA] focus:ring-0 cursor-pointer"
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="font-mono text-xs font-bold text-[#1458BA] block">
                            {c.order_id}
                          </span>
                          <span className="text-sm font-semibold text-[#0E2440] block truncate">
                            {c.client_name}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${statusInfo.badgeBg} ${statusInfo.badgeText} ${statusInfo.badgeBorder}`}
                      >
                        {statusInfo.label}
                      </span>
                    </div>

                    {/* Meta row */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#435E7E]">
                      <span>{formatDateIndo(c.photo_date)}</span>
                      <span>· {c.campus}</span>
                      <span>
                        · FG:{' '}
                        {hasFg ? (
                          <strong className="text-[#0E2440] font-medium">{c.photographer}</strong>
                        ) : (
                          <span className="text-amber-600 font-medium">Not Set</span>
                        )}
                      </span>
                    </div>

                    {/* Bottom row: Package + Payment + Quick Actions */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#CFE3FA]/50">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-xs text-[#0E2440] font-medium truncate">
                          {c.package_name}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold tracking-wide border ${
                            c.payment_status === 'PAID'
                              ? 'bg-emerald-400/15 text-emerald-700 border-emerald-300/35'
                              : 'bg-[#1C73E8]/18 text-[#0E2440] border-[#1C73E8]/40'
                          }`}
                        >
                          {c.payment_status === 'PAID' ? 'PAID' : 'DP'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(c.payment_status === 'PAID' || c.invoice_number) && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setInvoicePreviewClientId(c.id);
                            }}
                            className="min-h-[44px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white text-[#1458BA] border border-[#1C73E8]/40 text-xs font-medium"
                            title={`View Invoice ${c.client_name}`}
                          >
                            <FileText className="w-3.5 h-3.5 text-[#1458BA]" />
                            <span>Invoice</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setClientToDelete(c);
                          }}
                          className="w-11 h-11 inline-flex items-center justify-center rounded-lg bg-white text-[#435E7E] hover:text-rose-600 border border-[#CFE3FA]"
                          aria-label={`Delete client ${c.client_name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#EAF4FF] border-b border-[#CFE3FA] text-[#0E2440] font-semibold tracking-wider uppercase">
                <th className="py-3.5 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    ref={el => {
                      if (el) el.indeterminate = someVisibleSelected;
                    }}
                    onChange={toggleSelectAllVisible}
                    aria-label="Select all visible clients"
                    className="rounded bg-white border-[#CFE3FA] text-[#0E2440] focus:ring-0 cursor-pointer"
                  />
                </th>
                <th className="py-3.5 px-3">1. Order ID</th>
                <th className="py-3.5 px-3">2. Status</th>
                <th className="py-3.5 px-3">3. Photo Date</th>
                <th className="py-3.5 px-3">4. Package &amp; Payment</th>
                <th className="py-3.5 px-3">5. Client Name</th>
                <th className="py-3.5 px-3">6. Campus</th>
                <th className="py-3.5 px-3">7. Photographer</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CFE3FA]">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-12 text-[#0E2440]">
                    No client data matches the filter.
                  </td>
                </tr>
              ) : (
                filteredClients.map(c => {
                  const statusInfo = getStatusDetails(c.status);
                  const isActiveDrawer = activeClient?.id === c.id;
                  const isChecked = selectedIdSet.has(c.id);
                  const rawSessionTime = (c.session_time || '').trim();
                  const sessionTimeDisplay = rawSessionTime
                    ? /wib/i.test(rawSessionTime)
                      ? rawSessionTime
                      : `${rawSessionTime} WIB`
                    : '-';

                  return (
                    <tr
                      key={c.id}
                      onClick={() => setActiveClientId(c.id)}
                      className={`cursor-pointer transition-colors ${
                        isActiveDrawer
                          ? 'bg-[#EAF4FF] border-l-2 border-[#CFE3FA]'
                          : isChecked
                          ? 'bg-[#EAF4FF]'
                          : 'hover:bg-[#DCEEFF]'
                      }`}
                    >
                      {/* Multi-select Checkbox */}
                      <td
                        className="py-3.5 pl-4 pr-2"
                        onClick={e => {
                          e.stopPropagation();
                          toggleSelectClient(c.id);
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          aria-label={`Select client ${c.client_name}`}
                          className="rounded bg-white border-[#CFE3FA] text-[#0E2440] focus:ring-0 cursor-pointer"
                        />
                      </td>

                      {/* 1. Status (Only 07 Completed uses green) */}
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${statusInfo.badgeBg} ${statusInfo.badgeText} ${statusInfo.badgeBorder}`}
                        >
                          {statusInfo.label}
                        </span>
                      </td>

                      {/* 2. Tgl Foto */}
                      <td className="py-3.5 px-3 font-mono text-[#0E2440]">
                        {formatDateIndo(c.photo_date)}
                      </td>

                      {/* 3. Jam Sesi Foto */}
                      <td className="py-3.5 px-3 font-mono text-[#0E2440]">
                        {sessionTimeDisplay}
                      </td>

                      {/* 4. Nama Klien */}
                      <td className="py-3.5 px-3 font-semibold text-[#0E2440]">
                        {c.client_name}
                      </td>

                      {/* 5. Kampus */}
                      <td className="py-3.5 px-3 text-[#0E2440] font-medium">{c.campus}</td>

                      {/* 6. Paket & Pembayaran (Non-green badges to keep green exclusive to 07 Completed) */}
                      <td className="py-3.5 px-3">
                        <span className="text-[#0E2440] font-medium block">
                          {c.package_name}
                        </span>
                        <span
                          className={`inline-flex items-center mt-0.5 px-2 py-0.5 rounded-md text-[10.5px] font-semibold tracking-wide border ${
                            c.payment_status === 'PAID'
                              ? 'bg-emerald-400/15 text-emerald-700 border-emerald-300/35'
                              : 'bg-[#1C73E8]/18 text-[#0E2440] border-[#1C73E8]/40'
                          }`}
                        >
                          {c.payment_status === 'PAID' ? 'PAID' : 'DP'}
                        </span>
                      </td>

                      {/* 7. Fotografer */}
                      <td className="py-3.5 px-3 text-[#0E2440]">
                        {c.photographer && c.photographer.trim() !== '' && c.photographer !== 'Unassigned' ? (
                          <span className="text-[#0E2440] font-medium">{c.photographer}</span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-600 border border-amber-200 italic">
                            Not Set
                          </span>
                        )}
                      </td>

                      {/* 8. Aksi */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(c.payment_status === 'PAID' || c.invoice_number) && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setInvoicePreviewClientId(c.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F9FF] hover:bg-[#EAF4FF] text-[#1458BA] border border-[#1C73E8]/40 transition-colors"
                              title={`View Invoice ${c.client_name}`}
                            >
                              <FileText className="w-3.5 h-3.5 text-[#1458BA]" />
                              <span className="hidden xl:inline">Invoice</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setClientToDelete(c);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F9FF] hover:bg-rose-50 text-[#435E7E] hover:text-rose-600 border border-[#CFE3FA] hover:border-rose-200 transition-colors"
                            title={`Delete client ${c.client_name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline">Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer pagination / summary */}
        <div className="p-3 bg-white border-t border-[#CFE3FA] flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-[#435E7E]">
          <span>Showing {filteredClients.length} of {clients.length} total clients</span>
          <span className="font-mono">Operational Year: {selectedYear}</span>
        </div>
      </div>

      {/* Delete Client Confirmation Modal */}
      {clientToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/40 backdrop-blur-sm p-4">
          <div className="bg-[#F4F9FF] border border-rose-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#0E2440]">
                  Delete Client from Main Database?
                </h3>
                <p className="text-xs text-[#435E7E] leading-relaxed">
                  Client data <strong className="text-[#0E2440]">{clientToDelete.client_name}</strong>{' '}
                  (<span className="font-mono text-[#1458BA]">{clientToDelete.order_id}</span> ·{' '}
                  {clientToDelete.campus}) will be permanently removed from the client list.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClientToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-[#435E7E] hover:text-[#0E2440] bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const deletingId = clientToDelete.id;
                  onDeleteClient(deletingId);
                  if (activeClientId === deletingId) {
                    setActiveClientId(null);
                    if (onClearSelectedClient) onClearSelectedClient();
                  }
                  setClientToDelete(null);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Yes, Delete Client</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Action Confirmation Modal */}
      {pendingBulkAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/40 backdrop-blur-sm p-4">
          <div
            className={`bg-white border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150 ${
              pendingBulkAction.type === 'delete' ? 'border-rose-200' : 'border-[#1C73E8]/50'
            }`}
          >
            <div className="flex items-start gap-3">
              {pendingBulkAction.type === 'delete' ? (
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-[#1C73E8]/15 border border-[#1C73E8]/40 flex items-center justify-center text-[#1458BA] shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              )}
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#0E2440]">
                  {pendingBulkAction.type === 'delete'
                    ? `Delete ${validSelectedIds.length} Clients from Main Database?`
                    : `Confirm Bulk Action (${validSelectedIds.length} Clients)`}
                </h3>
                <p className="text-xs text-[#435E7E] leading-relaxed">
                  {pendingBulkAction.type === 'delete' ? (
                    <>
                      Details <strong className="text-[#0E2440]">{validSelectedIds.length} selected clients</strong> below will be <strong className="text-rose-600">permanently deleted</strong> from the client list and cannot be restored. Please double-check the list before continuing.
                    </>
                  ) : pendingBulkAction.type === 'verify_pelunasan' ? (
                    <>
                      You are about to verify the final payment (<strong className="text-[#0E2440]">PAID</strong>), issue the{' '}
                      <strong className="text-[#1458BA]">Invoice PDF</strong>,{' '}
                      {isDriveConnected
                        ? 'and send it automatically to each client\'s Google Drive folder.'
                        : 'and prepare the invoice to be sent to Drive after signing in to Google Drive.'}
                    </>
                  ) : pendingBulkAction.type === 'status' ? (
                    <>
                      Change workflow status for <strong className="text-[#0E2440]">{validSelectedIds.length} selected clients</strong> to{' '}
                      <strong className="text-[#1458BA]">{pendingBulkAction.label}</strong>?
                    </>
                  ) : (
                    <>
                      Assign photographer <strong className="text-[#1458BA]">{pendingBulkAction.photographer}</strong> to{' '}
                      <strong className="text-[#0E2440]">{validSelectedIds.length} selected clients</strong>?
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="max-h-36 overflow-y-auto p-3 rounded-xl bg-white/84 backdrop-blur-xl border border-[#CFE3FA] space-y-1 text-[11px]">
              {selectedClientsList.map(c => (
                <div key={c.id} className="flex items-center justify-between gap-2 text-[#435E7E]">
                  <span className="truncate text-[#0E2440] font-medium">
                    {c.client_name} <span className="text-[#6C86A6]">({c.campus})</span>
                  </span>
                  <span className="font-mono text-[#1458BA] shrink-0">{c.order_id}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isProcessingBulk}
                onClick={() => setPendingBulkAction(null)}
                className="px-4 py-2 text-xs font-semibold text-[#435E7E] hover:text-[#0E2440] bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isProcessingBulk}
                onClick={handleExecuteBulkAction}
                className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 ${
                  pendingBulkAction.type === 'delete'
                    ? 'text-white bg-rose-600 hover:bg-rose-500'
                    : 'text-white bg-[#1C73E8] hover:bg-[#1458BA]'
                }`}
              >
                {isProcessingBulk ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : pendingBulkAction.type === 'delete' ? (
                  <Trash2 className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isProcessingBulk
                    ? 'Processing...'
                    : pendingBulkAction.type === 'delete'
                    ? `Yes, Delete ${validSelectedIds.length} Clients`
                    : 'Yes, Run Now'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-in Client Detail Drawer (Maintains table visibility!) */}
      {activeClient && (
        <ClientDetailDrawer
          client={activeClient}
          transactions={transactions}
          logs={logs}
          packages={packages}
          addons={addons}
          photographers={photographers}
          photographerProfiles={photographerProfiles}
          onMarkRawComplete={onMarkRawComplete}
          onCheckRawNow={onCheckRawNow}
          messageTemplates={messageTemplates}
          isDriveConnected={isDriveConnected}
          onClose={() => {
            setActiveClientId(null);
            if (onClearSelectedClient) onClearSelectedClient();
          }}
          onUpdateClient={onUpdateClient}
          onSendClientEmail={onSendClientEmail}
          onApproveChangeRequest={onApproveChangeRequest}
          onRejectChangeRequest={onRejectChangeRequest}
          onDeleteClient={clientId => {
            onDeleteClient(clientId);
            setActiveClientId(null);
            if (onClearSelectedClient) onClearSelectedClient();
          }}
          onFinishEditingAndOpenFinalAccess={onFinishEditingAndOpenFinalAccess}
          onVerifyFullPayment={onVerifyFullPayment}
          onSendInvoiceToDrive={onSendInvoiceToDrive}
          onOpenInvoicePreview={client => setInvoicePreviewClientId(client.id)}
          onOpenNewTransactionModal={onOpenNewTransactionModal}
          onOpenClientPortalPreview={onOpenClientPortalPreview}
        />
      )}

      {/* Invoice Preview Modal */}
      {invoicePreviewClient && (
        <InvoicePreviewModal
          client={invoicePreviewClient}
          transactions={transactions}
          addons={addons}
          isDriveConnected={isDriveConnected}
          driveUserEmail={driveUserEmail}
          isConnectingDrive={isConnectingDrive}
          onDriveSignIn={onDriveSignIn}
          onDriveSignOut={onDriveSignOut}
          onSendInvoiceToDrive={async clientId => {
            await onSendInvoiceToDrive(clientId);
          }}
          onClose={() => setInvoicePreviewClientId(null)}
        />
      )}
    </div>
  );
};
