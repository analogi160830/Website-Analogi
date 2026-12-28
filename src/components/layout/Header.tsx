import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronDown,
  Calendar,
  ArrowRight,
  LogOut,
  Camera,
  ExternalLink,
  Menu,
  X,
  Home,
  Inbox,
  CreditCard,
  Search,
  MoreHorizontal,
  Check,
  Loader2,
  ClipboardList
} from 'lucide-react';
import { SystemNotification } from '../../types';
import { formatDateIndo } from '../../utils/formatters';
import { GoogleDriveButton } from '../common/GoogleDriveButton';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { BRAND } from '../../config/brand';

interface HeaderProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  pendingRequestsCount: number;
  totalClientsCount: number;
  scheduleAlertsCount?: number;
  onOpenClientPortal: () => void;
  onOpenFgPortal?: () => void;
  selectedYear: number;
  availableYears?: number[];
  onSelectYear: (year: number) => void;
  notifications: SystemNotification[];
  onNotificationClick: (notification: SystemNotification) => void;
  onMarkAllNotificationsRead: () => void;
  onDeleteNotification?: (notifId: string) => void;
  onClearAllNotifications?: () => void;
  onAdminLogout?: () => void;
  syncStatus?: 'idle' | 'saving' | 'saved' | 'error' | 'local_only';
  syncError?: string;
  lastSyncedAt?: number | null;
  onRetrySync?: () => void;
  isDriveConnected?: boolean;
  driveUserEmail?: string | null;
  isConnectingDrive?: boolean;
  onDriveSignIn?: () => void;
  onDriveSignOut?: () => void;
  customLogo?: string;
  customTagline?: string;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onSelectTab,
  pendingRequestsCount,
  totalClientsCount,
  scheduleAlertsCount = 0,
  onOpenClientPortal,
  onOpenFgPortal,
  selectedYear,
  availableYears,
  onSelectYear,
  notifications,
  onNotificationClick,
  onMarkAllNotificationsRead,
  onDeleteNotification,
  onClearAllNotifications,
  onAdminLogout,
  syncStatus = 'idle',
  syncError,
  lastSyncedAt,
  onRetrySync,
  isDriveConnected = false,
  driveUserEmail,
  isConnectingDrive = false,
  onDriveSignIn,
  onDriveSignOut,
  customLogo
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showYearMenu, setShowYearMenu] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showDesktopAdminMenu, setShowDesktopAdminMenu] = useState(false);
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const yearRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const desktopAdminRef = useRef<HTMLDivElement>(null);
  const mobileTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!showNotifications && !showYearMenu && !showAccountMenu && !showDesktopAdminMenu && !showMobileDrawer) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(t)) setShowNotifications(false);
      if (yearRef.current && !yearRef.current.contains(t)) setShowYearMenu(false);
      if (accountRef.current && !accountRef.current.contains(t)) setShowAccountMenu(false);
      if (desktopAdminRef.current && !desktopAdminRef.current.contains(t)) setShowDesktopAdminMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowYearMenu(false);
        setShowAccountMenu(false);
        setShowDesktopAdminMenu(false);
        setShowMobileDrawer(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showNotifications, showYearMenu, showAccountMenu, showDesktopAdminMenu, showMobileDrawer]);

  useEffect(() => {
    const activeBtn = mobileTabRefs.current[currentTab];
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [currentTab]);

  const unreadCount = notifications.filter(n => !n.read).length;

  const navItems = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Dashboard',
      badge: null as number | null,
      badgeTone: 'neutral' as const
    },
    {
      id: 'database',
      label: 'Main Database',
      shortLabel: 'Database',
      badge: totalClientsCount > 0 ? totalClientsCount : null,
      badgeTone: 'neutral' as const
    },
    {
      id: 'requests',
      label: 'Booking Requests',
      shortLabel: 'Requests',
      badge: pendingRequestsCount > 0 ? pendingRequestsCount : null,
      badgeTone: 'sun' as const
    },
    {
      id: 'schedule',
      label: 'Jadwal FG',
      shortLabel: 'Jadwal FG',
      badge: scheduleAlertsCount > 0 ? scheduleAlertsCount : null,
      badgeTone: 'rose' as const
    },
    {
      id: 'finance',
      label: 'Finance',
      shortLabel: 'Finance',
      badge: null as number | null,
      badgeTone: 'neutral' as const
    },
    {
      id: 'analytics',
      label: 'Analytics & AI',
      shortLabel: 'Analytics',
      badge: null as number | null,
      badgeTone: 'neutral' as const
    },
    {
      id: 'settings',
      label: 'Settings',
      shortLabel: 'Settings',
      badge: null as number | null,
      badgeTone: 'neutral' as const
    }
  ];

  const syncLabel =
    syncStatus === 'saved'
      ? 'Tersimpan'
      : syncStatus === 'saving'
      ? 'Menyimpan...'
      : syncStatus === 'error'
      ? 'Gagal simpan'
      : syncStatus === 'local_only'
      ? 'Mode Lokal'
      : 'Tersimpan';

  const syncDotClass =
    syncStatus === 'error'
      ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.65)]'
      : syncStatus === 'saving'
      ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.65)]'
      : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]';

  const syncTooltip =
    syncStatus === 'error'
      ? syncError || 'Gagal menyimpan ke Supabase'
      : syncStatus === 'local_only'
      ? 'Login dengan Google agar perubahan tersimpan ke Supabase'
      : lastSyncedAt
      ? `Terakhir tersimpan ${new Date(lastSyncedAt).toLocaleTimeString('id-ID')}`
      : 'Status sinkronisasi aktif';

  const handleOpenFg = () => {
    if (onOpenFgPortal) {
      onOpenFgPortal();
    } else {
      onSelectTab('schedule');
    }
  };

  return (
    <>
      {/* ROW 1: Sticky Semi-Transparent Frosted Sky Top Utility Bar */}
      <header className="sticky top-0 z-40 pt-[env(safe-area-inset-top)] sky-topbar-glass">
        <div className="dashboard-container-90 px-3.5 sm:px-5 lg:px-0">
          <div className="h-[58px] lg:h-[60px] flex items-center justify-between gap-2 sm:gap-3">
            {/* Left: Brand Identity + Live Sync Dot */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                data-no-scale
                onClick={() => onSelectTab('dashboard')}
                className="flex items-center gap-2.5 text-left shrink-0 cursor-pointer rounded-xl min-h-[44px] focus-visible:outline-2 focus-visible:outline-[#1C73E8]"
              >
                <div className="w-[34px] h-[34px] rounded-[11px] bg-white/85 border border-white shadow-sm overflow-hidden flex items-center justify-center text-[#1C73E8] shrink-0">
                  {customLogo ? (
                    <img src={customLogo} alt={BRAND.name} className="w-full h-full object-cover" />
                  ) : (
                    <Camera className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>
                <div className="flex flex-col leading-none">
                  <span className="font-display-figtree text-[15px] lg:text-[16.5px] font-bold text-[#0E2440] tracking-[-0.02em] whitespace-nowrap">
                    {BRAND.name}
                  </span>
                  <span className="mt-1 inline-flex lg:hidden items-center gap-1.5 text-[10px] font-medium text-[#155CC2]">
                    <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} />
                    <span>{syncLabel}</span>
                  </span>
                </div>
              </button>

              {/* Desktop inline subtle sync pill */}
              <div
                role="status"
                aria-live="polite"
                title={syncTooltip}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/55 border border-white/75 text-[11.5px] font-medium text-[#1F4470]"
              >
                <span className={`w-[7px] h-[7px] rounded-full shrink-0 ${syncDotClass}`} />
                <span>{syncLabel}</span>
                {syncStatus === 'error' && onRetrySync && (
                  <button
                    type="button"
                    onClick={onRetrySync}
                    className="ml-1 underline underline-offset-2 text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    Ulangi
                  </button>
                )}
              </div>
            </div>

            {/* Right: Year, Notifications, Admin Profile (with Drive badge) & Logout */}
            <div className="flex items-center gap-2 shrink-0">

              {/* Year Selector */}
              <div className="relative hidden sm:block" ref={yearRef}>
                <button
                  type="button"
                  data-no-scale
                  onClick={() => {
                    setShowNotifications(false);
                    setShowAccountMenu(false);
                    setShowYearMenu(!showYearMenu);
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[12.5px] font-semibold text-[#0E2440] bg-white/70 hover:bg-white/95 border border-white/85 rounded-full transition-colors font-figure-inter cursor-pointer shadow-xs"
                  aria-expanded={showYearMenu}
                  aria-label={`Pilih tahun booking, saat ini ${selectedYear}`}
                >
                  <Calendar className="w-3.5 h-3.5 text-[#1C73E8]" aria-hidden="true" />
                  <span>{selectedYear}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#547294]" aria-hidden="true" />
                </button>

                {showYearMenu && (
                  <div className="absolute right-0 mt-2 w-44 bg-white/95 backdrop-blur-2xl border border-white rounded-2xl shadow-[0_18px_40px_-14px_rgba(14,52,102,0.28)] py-1.5 z-50">
                    <div className="px-3.5 py-1.5 text-[11px] font-semibold text-[#6C86A6]">
                      Periode Booking
                    </div>
                    {(availableYears && availableYears.length ? availableYears : [selectedYear]).map(year => (
                      <button
                        key={year}
                        type="button"
                        data-no-scale
                        onClick={() => {
                          onSelectYear(year);
                          setShowYearMenu(false);
                        }}
                        className={`w-full min-h-[40px] flex items-center justify-between px-3.5 py-2 text-xs text-left transition-colors cursor-pointer ${
                          selectedYear === year
                            ? 'text-[#1458BA] bg-[#EAF4FF] font-bold'
                            : 'text-[#435E7E] hover:text-[#0E2440] hover:bg-[#F4F9FF]'
                        }`}
                      >
                        <span className="font-figure-inter">Tahun {year}</span>
                        {selectedYear === year && (
                          <span className="text-[10px] text-[#1C73E8] font-bold">Aktif</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Notifications Dropdown */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  data-no-scale
                  onClick={() => {
                    setShowYearMenu(false);
                    setShowAccountMenu(false);
                    setShowNotifications(!showNotifications);
                  }}
                  className={`relative flex items-center justify-center w-11 h-11 lg:w-9 lg:h-9 rounded-full border transition-colors cursor-pointer shadow-xs ${
                    unreadCount > 0
                      ? 'text-[#1C73E8] bg-white/85 border-white hover:bg-white'
                      : 'text-[#2C4B70] bg-white/70 border-white/85 hover:text-[#0E2440] hover:bg-white/95'
                  }`}
                  aria-label="Notifikasi Operasional"
                  aria-expanded={showNotifications}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className={`w-[16px] h-[16px] ${unreadCount > 0 ? 'bell-ring' : ''}`}
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 2.5a1.4 1.4 0 0 1 1.4 1.4v.62A6.6 6.6 0 0 1 18.6 11v3.2c0 .5.2 1 .56 1.36l.9.9c.7.7.2 1.9-.8 1.9H4.74c-1 0-1.5-1.2-.8-1.9l.9-.9c.36-.36.56-.86.56-1.36V11a6.6 6.6 0 0 1 5.2-6.48V3.9A1.4 1.4 0 0 1 12 2.5Z" />
                    <path d="M9.6 19.6h4.8a2.4 2.4 0 0 1-4.8 0Z" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[17px] h-[17px] px-1 text-[10px] font-bold text-white bg-[#1C73E8] ring-2 ring-white rounded-full font-figure-inter">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 bg-white/95 backdrop-blur-2xl border border-white rounded-2xl shadow-[0_22px_50px_-14px_rgba(14,52,102,0.3)] py-2 z-50">
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#E3EFFC]">
                      <span className="text-xs font-bold text-[#0E2440]">
                        Notifikasi Operasional ({unreadCount})
                      </span>
                      <div className="flex items-center gap-3">
                        {unreadCount > 0 ? (
                          <button
                            type="button"
                            onClick={onMarkAllNotificationsRead}
                            className="text-[11px] font-semibold text-[#1C73E8] hover:underline cursor-pointer"
                          >
                            Tandai Dibaca
                          </button>
                        ) : (
                          notifications.length > 0 && (
                            <span className="text-[11px] text-[#6C86A6]">Semua dibaca</span>
                          )
                        )}
                        {onClearAllNotifications && notifications.length > 0 && (
                          <button
                            type="button"
                            onClick={onClearAllNotifications}
                            className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer"
                          >
                            Bersihkan
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-[60vh] sm:max-h-80 overflow-y-auto divide-y divide-[#EEF5FD]">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#6C86A6]">
                          Belum ada notifikasi saat ini.
                        </div>
                      ) : (
                        notifications.map(n => {
                          const actionLabel =
                            n.type === 'booking_request' || n.type === 'pending_dp'
                              ? 'Buka Antrean Booking Requests'
                              : n.type === 'payment_pending'
                              ? 'Buka Verifikasi Pembayaran'
                              : 'Buka Detail Klien';

                          return (
                            <div
                              key={n.id}
                              className={`relative flex items-start transition-colors hover:bg-[#F3F8FF] group ${
                                !n.read ? 'bg-[#EAF4FF]/65' : ''
                              }`}
                            >
                              <button
                                type="button"
                                data-no-scale
                                onClick={() => {
                                  setShowNotifications(false);
                                  onNotificationClick(n);
                                }}
                                className="flex-1 min-w-0 text-left p-3.5 pr-2 text-xs block cursor-pointer"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-semibold text-[#0E2440] flex items-center gap-1.5 min-w-0">
                                    {!n.read && (
                                      <span className="w-2 h-2 rounded-full bg-[#1C73E8] shrink-0" />
                                    )}
                                    <span className="truncate">{n.title}</span>
                                  </span>
                                  <span className="text-[10px] text-[#6C86A6] shrink-0 font-figure-inter">
                                    {formatDateIndo(n.timestamp)}
                                  </span>
                                </div>
                                <p className="mt-1 text-[#435E7E] leading-relaxed">{n.message}</p>
                                <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-[#1C73E8] group-hover:underline">
                                  <span>{actionLabel}</span>
                                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                                </div>
                              </button>

                              {onDeleteNotification && (
                                <button
                                  type="button"
                                  data-no-scale
                                  onClick={e => {
                                    e.stopPropagation();
                                    onDeleteNotification(n.id);
                                  }}
                                  aria-label={`Hapus notifikasi ${n.title}`}
                                  title="Hapus notifikasi"
                                  className="mt-2.5 mr-2 w-7 h-7 rounded-lg flex items-center justify-center text-[#7F98B5] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                                >
                                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile/Tablet Account Popover (< lg) */}
              <div className="relative lg:hidden" ref={accountRef}>
                <button
                  type="button"
                  data-no-scale
                  onClick={() => {
                    setShowYearMenu(false);
                    setShowNotifications(false);
                    setShowAccountMenu(!showAccountMenu);
                  }}
                  aria-label="Menu akun admin dan tautan cepat"
                  aria-expanded={showAccountMenu}
                  className="flex items-center justify-center w-11 h-11 rounded-full bg-[#1C73E8] border-2 border-white text-[11.5px] font-bold text-white shadow-sm cursor-pointer"
                >
                  AP
                </button>

                {showAccountMenu && (
                  <div className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-72 bg-white/95 backdrop-blur-2xl border border-white rounded-2xl shadow-2xl p-3.5 space-y-3 z-50">
                    <div className="flex items-center justify-between pb-2.5 border-b border-[#E3EFFC]">
                      <div>
                        <div className="text-xs font-bold text-[#0E2440]">{BRAND.shortName} Admin</div>
                        <div className="text-[11px] text-[#6C86A6]">{syncTooltip}</div>
                      </div>
                      {syncStatus === 'error' && onRetrySync && (
                        <button
                          type="button"
                          onClick={onRetrySync}
                          className="text-xs font-semibold text-[#1C73E8] underline cursor-pointer"
                        >
                          Ulangi
                        </button>
                      )}
                    </div>

                    <div className="sm:hidden">
                      <div className="text-[11px] text-[#6C86A6] mb-1.5">Tahun Booking</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(availableYears && availableYears.length ? availableYears : [selectedYear]).map(year => (
                          <button
                            key={year}
                            type="button"
                            data-no-scale
                            onClick={() => {
                              onSelectYear(year);
                              setShowAccountMenu(false);
                            }}
                            className={`h-9 px-3 rounded-full text-xs font-semibold font-figure-inter cursor-pointer border ${
                              selectedYear === year
                                ? 'bg-[#1C73E8] text-white border-[#1C73E8]'
                                : 'bg-[#F4F9FF] text-[#435E7E] border-[#CFE3FA]'
                            }`}
                          >
                            {year}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        data-no-scale
                        onClick={() => {
                          setShowAccountMenu(false);
                          onOpenClientPortal();
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#0E2440] flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <ExternalLink className="w-4 h-4 text-[#1C73E8]" aria-hidden="true" />
                          <span>Buka Portal Klien</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#6C86A6]" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        data-no-scale
                        onClick={() => {
                          setShowAccountMenu(false);
                          handleOpenFg();
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#0E2440] flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Camera className="w-4 h-4 text-[#1C73E8]" aria-hidden="true" />
                          <span>Buka Portal FG</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#6C86A6]" aria-hidden="true" />
                      </button>

                      {onDriveSignIn && onDriveSignOut && (
                        <div className="pt-0.5">
                          <GoogleDriveButton
                            isConnected={isDriveConnected}
                            userEmail={driveUserEmail}
                            isConnecting={isConnectingDrive}
                            onSignIn={onDriveSignIn}
                            onSignOut={onDriveSignOut}
                          />
                        </div>
                      )}

                      <PWAInstallButton compact />

                      {onAdminLogout && (
                        <button
                          type="button"
                          data-no-scale
                          onClick={() => {
                            setShowAccountMenu(false);
                            onAdminLogout();
                          }}
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" aria-hidden="true" />
                          <span>Kunci &amp; Keluar Admin</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Desktop Admin Pill Chip (with Google Drive check/cross corner badge) & Logout */}
              <div className="hidden lg:flex items-center gap-2">
                <div className="relative" ref={desktopAdminRef}>
                  <button
                    type="button"
                    data-no-scale
                    onClick={() => {
                      setShowYearMenu(false);
                      setShowNotifications(false);
                      setShowDesktopAdminMenu(prev => !prev);
                    }}
                    className="relative h-9 pl-[5px] pr-3.5 rounded-full bg-white/75 hover:bg-white/95 border border-white/90 inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#0E2440] shadow-xs transition-colors cursor-pointer"
                    title={
                      isConnectingDrive
                        ? 'Menghubungkan Google Drive...'
                        : isDriveConnected
                        ? `Google Drive Aktif (${driveUserEmail || 'Terhubung'}) — Klik untuk kelola`
                        : 'Google Drive Belum Terhubung — Klik untuk hubungkan'
                    }
                    aria-expanded={showDesktopAdminMenu}
                  >
                    <span className="w-[26px] h-[26px] rounded-full bg-[#1C73E8] flex items-center justify-center text-[10.5px] font-bold text-white">
                      AP
                    </span>
                    <span>{BRAND.shortName} Admin</span>

                    {/* Corner Drive Status Badge: Green Check or Red Cross */}
                    <span
                      aria-label={isDriveConnected ? 'Google Drive aktif' : 'Google Drive belum terhubung'}
                      className={`absolute -top-1 -right-1 w-[17px] h-[17px] rounded-full ring-2 ring-white flex items-center justify-center shadow-sm ${
                        isConnectingDrive
                          ? 'bg-[#1C73E8] text-white'
                          : isDriveConnected
                          ? 'bg-emerald-500 text-white'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      {isConnectingDrive ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" aria-hidden="true" />
                      ) : isDriveConnected ? (
                        <Check className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" />
                      ) : (
                        <X className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {showDesktopAdminMenu && (
                    <div className="absolute right-0 mt-2 w-72 bg-white border border-[#CFE3FA] rounded-2xl shadow-[0_20px_45px_-14px_rgba(14,52,102,0.3)] p-2 z-50">
                      <div className="px-3 pt-2 pb-2.5 border-b border-[#E3EFFC] mb-1.5">
                        <div className="text-[13px] font-bold text-[#0E2440]">{BRAND.shortName} Admin</div>
                        <div className="text-[11.5px] text-[#547294] mt-0.5 truncate">
                          {isDriveConnected
                            ? `Drive aktif · ${driveUserEmail || 'Terhubung'}`
                            : 'Google Drive belum terhubung'}
                        </div>
                      </div>
                      {[
                        {
                          key: 'client',
                          icon: <ExternalLink className="w-4 h-4" aria-hidden="true" />,
                          label: 'Portal Klien',
                          desc: 'Halaman yang dilihat klien',
                          onClick: onOpenClientPortal
                        },
                        {
                          key: 'fg',
                          icon: <Camera className="w-4 h-4" aria-hidden="true" />,
                          label: 'Portal FG',
                          desc: 'Jadwal & upload RAW fotografer',
                          onClick: handleOpenFg
                        },
                        {
                          key: 'booking',
                          icon: <ClipboardList className="w-4 h-4" aria-hidden="true" />,
                          label: 'Form Reservasi',
                          desc: 'Halaman booking publik',
                          onClick: () => window.open(`${window.location.origin}/?book=1`, '_blank', 'noopener')
                        }
                      ].map(item => (
                        <button
                          key={item.key}
                          type="button"
                          data-no-scale
                          onClick={() => {
                            setShowDesktopAdminMenu(false);
                            item.onClick();
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left hover:bg-[#F4F9FF] transition-colors cursor-pointer"
                        >
                          <span className="w-8 h-8 rounded-[10px] bg-[#EAF4FF] text-[#1C73E8] flex items-center justify-center shrink-0">
                            {item.icon}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-[#0E2440]">{item.label}</span>
                            <span className="block text-[11.5px] text-[#6C86A6]">{item.desc}</span>
                          </span>
                        </button>
                      ))}
                      {onDriveSignIn && onDriveSignOut && (
                        <div className="px-1 pt-2 mt-1.5 border-t border-[#E3EFFC]">
                          <GoogleDriveButton
                            isConnected={isDriveConnected}
                            userEmail={driveUserEmail}
                            isConnecting={isConnectingDrive}
                            onSignIn={() => {
                              setShowDesktopAdminMenu(false);
                              onDriveSignIn();
                            }}
                            onSignOut={() => {
                              setShowDesktopAdminMenu(false);
                              onDriveSignOut();
                            }}
                          />
                        </div>
                      )}
                      {onAdminLogout && (
                        <button
                          type="button"
                          data-no-scale
                          onClick={() => {
                            setShowDesktopAdminMenu(false);
                            onAdminLogout();
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2 mt-1.5 rounded-xl text-left hover:bg-rose-50 transition-colors cursor-pointer border-t border-[#E3EFFC] pt-2.5"
                        >
                          <span className="w-8 h-8 rounded-[10px] bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                            <LogOut className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <span className="text-[13px] font-semibold text-rose-700">Kunci &amp; Keluar Admin</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ROW 2 (Desktop lg+): Floating Semi-Transparent Sky-Glass Pill Dock (Reference Signature!) */}
      <div className="hidden lg:block relative z-30">
        <div className="dashboard-container-90 py-3.5 flex items-center justify-center gap-3">
          {/* Center: Iconic Translucent Sky-Glass Capsule Navigation Bar with Crisp White Active Pill */}
          <nav
            aria-label="Navigasi utama admin"
            className="h-[52px] p-[5px] rounded-full sky-pill-dock inline-flex items-center gap-1 xl:gap-1.5 overflow-x-auto no-scrollbar max-w-full"
          >
            {navItems.map(item => {
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-no-scale
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className={`inline-flex items-center gap-2 h-[42px] px-3.5 xl:px-[18px] rounded-full font-ui-inter text-[13px] xl:text-[14px] whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-white text-[#124B91] font-bold shadow-[0_6px_18px_-6px_rgba(10,44,96,0.45)]'
                      : 'text-white/90 font-medium hover:text-white hover:bg-white/15'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge !== null && (
                    <span
                      className={`px-[7px] py-[2px] text-[10.5px] font-bold rounded-full font-figure-inter leading-none ${
                        item.badgeTone === 'sun'
                          ? isActive
                            ? 'bg-[#1C73E8] text-white'
                            : 'bg-[#F5C469] text-[#1A2D46]'
                          : item.badgeTone === 'rose'
                          ? 'bg-rose-500 text-white'
                          : isActive
                          ? 'bg-[#E6F2FF] text-[#124B91]'
                          : 'bg-white/20 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

        </div>
      </div>

      {/* MOBILE SUB-NAVIGATION BAR (< lg) */}
      <div className="lg:hidden relative z-30 px-3.5 sm:px-5 pt-2.5 pb-1.5 flex items-center gap-2">
        <button
          type="button"
          data-no-scale
          onClick={() => setShowMobileDrawer(prev => !prev)}
          aria-label="Buka menu navigasi lainnya"
          aria-expanded={showMobileDrawer}
          className="w-11 h-11 rounded-full sky-wing-pill flex items-center justify-center text-white shrink-0 cursor-pointer"
        >
          {showMobileDrawer ? <X className="w-[18px] h-[18px]" /> : <Menu className="w-[18px] h-[18px]" />}
        </button>

        <nav
          aria-label="Navigasi cepat mobile"
          className="flex-1 h-11 p-1 rounded-full sky-pill-dock flex items-center gap-1 overflow-x-auto no-scrollbar snap-x snap-mandatory"
        >
          {navItems.map(item => {
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                ref={el => {
                  mobileTabRefs.current[item.id] = el;
                }}
                type="button"
                data-no-scale
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onSelectTab(item.id);
                  setShowMobileDrawer(false);
                }}
                className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-[12.5px] whitespace-nowrap transition-colors cursor-pointer shrink-0 snap-center ${
                  isActive
                    ? 'bg-white text-[#124B91] font-bold shadow-xs'
                    : 'text-white/90 font-medium hover:text-white'
                }`}
              >
                <span>{item.shortLabel}</span>
                {item.badge !== null && (
                  <span
                    className={`text-[10px] font-bold font-figure-inter ${
                      isActive ? 'text-[#1C73E8]' : 'text-[#FDE68A]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* MOBILE HAMBURGER / MORE DRAWER (< lg) */}
      {showMobileDrawer && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end sm:justify-start bg-[#0A2548]/40 backdrop-blur-sm">
          <div
            className="flex-1"
            onClick={() => setShowMobileDrawer(false)}
            aria-hidden="true"
          />
          <div className="bg-white/95 backdrop-blur-2xl border-t sm:border border-white rounded-t-3xl sm:rounded-2xl sm:mx-5 sm:mt-16 p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#E3EFFC]">
              <span className="text-xs font-bold uppercase tracking-[0.08em] text-[#1C73E8]">
                Menu Navigasi Admin
              </span>
              <button
                type="button"
                data-no-scale
                onClick={() => setShowMobileDrawer(false)}
                className="w-9 h-9 rounded-full bg-[#F1F7FF] flex items-center justify-center text-[#435E7E] cursor-pointer"
                aria-label="Tutup menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {navItems.map(item => {
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-no-scale
                    onClick={() => {
                      onSelectTab(item.id);
                      setShowMobileDrawer(false);
                    }}
                    className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between border cursor-pointer ${
                      isActive
                        ? 'bg-[#1C73E8] text-white border-[#1C73E8]'
                        : 'bg-[#F4F9FF] text-[#0E2440] border-[#D4E6FA]'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {item.badge !== null && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-figure-inter ${
                          isActive ? 'bg-white/25 text-white' : 'bg-[#EAF4FF] text-[#1C73E8]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#E3EFFC]">
              <button
                type="button"
                data-no-scale
                onClick={() => {
                  setShowMobileDrawer(false);
                  onOpenClientPortal();
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] text-xs font-semibold text-[#0E2440] flex items-center justify-center gap-2 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#1C73E8]" />
                <span>Portal Klien</span>
              </button>
              <button
                type="button"
                data-no-scale
                onClick={() => {
                  setShowMobileDrawer(false);
                  handleOpenFg();
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] text-xs font-semibold text-[#0E2440] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#1C73E8]" />
                <span>Portal FG</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE FIXED FROSTED GLASS BOTTOM NAVIGATION BAR (< lg) */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)] bg-white/82 backdrop-blur-2xl border-t border-white shadow-[0_-8px_28px_-12px_rgba(14,52,102,0.18)]"
      >
        <div className="grid grid-cols-5 h-[62px] items-center px-1.5">
          <button
            type="button"
            data-no-scale
            onClick={() => {
              onSelectTab('dashboard');
              setShowMobileDrawer(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10.5px] cursor-pointer ${
              currentTab === 'dashboard' && !showMobileDrawer
                ? 'text-[#1C73E8] font-bold'
                : 'text-[#5C7696] font-medium'
            }`}
          >
            <Home className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Home</span>
          </button>

          <button
            type="button"
            data-no-scale
            onClick={() => {
              onSelectTab('requests');
              setShowMobileDrawer(false);
            }}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10.5px] cursor-pointer ${
              currentTab === 'requests' && !showMobileDrawer
                ? 'text-[#1C73E8] font-bold'
                : 'text-[#5C7696] font-medium'
            }`}
          >
            <Inbox className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Request</span>
            {pendingRequestsCount > 0 && (
              <span className="absolute top-1.5 right-4 min-w-[15px] h-[15px] px-1 rounded-full bg-[#1C73E8] text-white text-[9px] font-bold flex items-center justify-center font-figure-inter">
                {pendingRequestsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-no-scale
            onClick={() => {
              onSelectTab('finance');
              setShowMobileDrawer(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10.5px] cursor-pointer ${
              currentTab === 'finance' && !showMobileDrawer
                ? 'text-[#1C73E8] font-bold'
                : 'text-[#5C7696] font-medium'
            }`}
          >
            <CreditCard className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Transaksi</span>
          </button>

          <button
            type="button"
            data-no-scale
            onClick={() => {
              onSelectTab('database');
              setShowMobileDrawer(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10.5px] cursor-pointer ${
              currentTab === 'database' && !showMobileDrawer
                ? 'text-[#1C73E8] font-bold'
                : 'text-[#5C7696] font-medium'
            }`}
          >
            <Search className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Cari</span>
          </button>

          <button
            type="button"
            data-no-scale
            onClick={() => setShowMobileDrawer(prev => !prev)}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10.5px] cursor-pointer ${
              showMobileDrawer || ['schedule', 'analytics', 'settings'].includes(currentTab)
                ? 'text-[#1C73E8] font-bold'
                : 'text-[#5C7696] font-medium'
            }`}
          >
            <MoreHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
};
