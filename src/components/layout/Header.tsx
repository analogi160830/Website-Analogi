import React, { useState, useEffect, useRef } from 'react';
import {
  Bell,
  ChevronDown,
  Calendar,
  Menu,
  ArrowRight,
  LogOut
} from 'lucide-react';
import { SystemNotification } from '../../types';
import { formatDateIndo } from '../../utils/formatters';
import { GoogleDriveButton } from '../common/GoogleDriveButton';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { IS_PREVIEW } from '../../config/brand';

interface HeaderProps {
  currentTab: string;
  selectedYear: number;
  availableYears?: number[];
  onSelectYear: (year: number) => void;
  notifications: SystemNotification[];
  onNotificationClick: (notification: SystemNotification) => void;
  onMarkAllNotificationsRead: () => void;
  onToggleMobileSidebar: () => void;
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
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  selectedYear,
  availableYears,
  onSelectYear,
  notifications,
  onNotificationClick,
  onMarkAllNotificationsRead,
  onToggleMobileSidebar,
  onAdminLogout,
  syncStatus = 'idle',
  syncError,
  lastSyncedAt,
  onRetrySync,
  isDriveConnected = false,
  driveUserEmail,
  isConnectingDrive = false,
  onDriveSignIn,
  onDriveSignOut
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showYearMenu, setShowYearMenu] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const yearRef = useRef<HTMLDivElement>(null);

  // Tutup dropdown saat klik/tap di luar area, atau tekan Escape
  useEffect(() => {
    if (!showNotifications && !showYearMenu) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(t)) setShowNotifications(false);
      if (yearRef.current && !yearRef.current.contains(t)) setShowYearMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setShowNotifications(false); setShowYearMenu(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showNotifications, showYearMenu]);

  const unreadCount = notifications.filter(n => !n.read).length;

  const tabTitles: Record<string, { title: string; subtitle: string }> = {
    dashboard: { title: 'Command Center', subtitle: 'Daily Operations & Production Monitoring' },
    database: { title: 'Main Database', subtitle: 'Booking Data Center & Client Management' },
    requests: { title: 'Booking Requests', subtitle: 'Incoming Requests & Deposit Verification' },
    schedule: { title: 'Photographer Schedule', subtitle: 'Daily Schedule Matrix & Photographer Conflict Detection' },
    finance: { title: 'Finance & Transactions', subtitle: 'Cash Income, Final Payments, & Add-ons' },
    analytics: { title: 'Analytics & AI Insights', subtitle: 'Photographer Performance Metrics & Smart Insights' },
    settings: { title: 'System Settings', subtitle: 'Package Rates, Operational Rules, & Templates' }
  };

  const activeHeader = tabTitles[currentTab] || { title: 'Command Center', subtitle: 'Daily Operations' };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between px-4 lg:px-10 py-4 lg:py-5 bg-white/75 backdrop-blur-xl border-b border-[#F1DDE5]">
      {/* Left: Mobile hamburger + Page Title */}
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleMobileSidebar}
          className="lg:hidden flex items-center justify-center w-10 h-10 text-[#2B1F27] hover:text-[#C23F69] active:scale-95 rounded-lg transition-all"
          aria-label="Toggle Navigation Menu"
        >
          <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <line x1="4" y1="6.5" x2="20" y2="6.5" />
            <line x1="4" y1="12" x2="15" y2="12" />
            <line x1="4" y1="17.5" x2="20" y2="17.5" />
          </svg>
        </button>

        <div className="flex flex-col">
          <h1 className="font-display text-lg sm:text-xl lg:text-[28px] font-extrabold text-[#2B1F27] tracking-tight leading-none whitespace-nowrap">
            {activeHeader.title}
          </h1>
          <span className="mt-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[#8A7480] hidden sm:block">
            {activeHeader.subtitle}
          </span>
        </div>
      </div>

      {/* Right: Install App, Drive Connect, Year Selector, Notification, Profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        {syncStatus !== 'idle' && !(IS_PREVIEW && syncStatus === 'local_only') && (
          <div
            role="status"
            aria-live="polite"
            title={
              syncStatus === 'error'
                ? syncError || 'Failed to save to Supabase'
                : syncStatus === 'local_only'
                ? 'Sign in with Google so changes are saved to Supabase'
                : lastSyncedAt
                ? `Last saved ${new Date(lastSyncedAt).toLocaleTimeString('en-GB')}`
                : undefined
            }
            className={`flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg border text-[11px] font-semibold ${
              syncStatus === 'saved'
                ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                : syncStatus === 'saving'
                ? 'bg-[#FFFFFF] text-[#A8335A] border-[#D9577F]/40'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                syncStatus === 'saved'
                  ? 'bg-emerald-400'
                  : syncStatus === 'saving'
                  ? 'bg-[#D9577F] animate-pulse'
                  : 'bg-red-400'
              }`}
            />
            <span className="hidden sm:inline">
              {syncStatus === 'saved' && 'Saved to Supabase'}
              {syncStatus === 'saving' && 'Saving...'}
              {syncStatus === 'error' && 'Save failed, retrying'}
              {syncStatus === 'local_only' && 'Not saved: sign in with Google'}
            </span>
            {syncStatus === 'error' && onRetrySync && (
              <button
                type="button"
                onClick={onRetrySync}
                className="underline underline-offset-2 hover:text-white cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}
        <PWAInstallButton compact />

        {onDriveSignIn && onDriveSignOut && (
          <div className="hidden sm:block">
            <GoogleDriveButton
              isConnected={isDriveConnected}
              userEmail={driveUserEmail}
              isConnecting={isConnectingDrive}
              onSignIn={onDriveSignIn}
              onSignOut={onDriveSignOut}
              compact
            />
          </div>
        )}

        {/* Year Selector */}
        <div className="relative" ref={yearRef}>
          <button
            onClick={() => setShowYearMenu(!showYearMenu)}
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 text-[13px] font-semibold text-[#2B1F27] bg-white hover:bg-[#FCEEF3] border border-[#EAD5DE] rounded-xl shadow-sm transition-colors tabular-nums"
          >
            <Calendar className="w-4 h-4 text-[#8A7480]" />
            <span><span className="hidden sm:inline">Year </span>{selectedYear}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#6F5A66]" />
          </button>

          {showYearMenu && (
            <div className="absolute right-0 mt-2 w-44 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl shadow-2xl py-1 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-3 py-1.5 text-[11px] font-medium text-[#9C8792] uppercase tracking-wider">
                Choose Booking Period
              </div>
              {(availableYears && availableYears.length ? availableYears : [selectedYear]).map(year => (
                <button
                  key={year}
                  onClick={() => {
                    onSelectYear(year);
                    setShowYearMenu(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs text-left transition-colors ${
                    selectedYear === year
                      ? 'text-[#C23F69] bg-[#FCEEF3] font-semibold'
                      : 'text-[#6F5A66] hover:text-[#2B1F27] hover:bg-[#FCEEF3]/50'
                  }`}
                >
                  <span>Year {year}</span>
                  {selectedYear === year && <span className="text-[10px] text-[#C23F69] font-mono">Active</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Notifications Dropdown */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className={`relative flex items-center justify-center w-10 h-10 rounded-full border transition-colors ${
              unreadCount > 0
                ? 'text-[#C23F69] bg-[#D9577F]/10 border-[#D9577F]/50 hover:bg-[#D9577F]/20'
                : 'text-[#6F5A66] bg-[#FFFFFF] border-[#E9CFDA] hover:text-[#2B1F27] hover:bg-[#FCEEF3]'
            }`}
            aria-label="Operational Notifications"
          >
            <svg viewBox="0 0 24 24" className={`w-[22px] h-[22px] ${unreadCount > 0 ? 'bell-ring' : ''}`} fill="currentColor" aria-hidden="true">
              <path d="M12 2.5a1.4 1.4 0 0 1 1.4 1.4v.62A6.6 6.6 0 0 1 18.6 11v3.2c0 .5.2 1 .56 1.36l.9.9c.7.7.2 1.9-.8 1.9H4.74c-1 0-1.5-1.2-.8-1.9l.9-.9c.36-.36.56-.86.56-1.36V11a6.6 6.6 0 0 1 5.2-6.48V3.9A1.4 1.4 0 0 1 12 2.5Z" />
              <path d="M9.6 19.6h4.8a2.4 2.4 0 0 1-4.8 0Z" />
            </svg>
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[19px] h-[19px] px-1 text-[10px] font-extrabold text-[#FFFFFF] bg-[#D9577F] ring-2 ring-[#FFF9FB] rounded-full tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#FFFFFF] border border-[#F1DDE5] rounded-xl shadow-2xl py-2 z-50">
              <div className="flex items-center justify-between px-4 py-2 border-b border-[#F1DDE5]">
                <span className="text-xs font-bold text-[#2B1F27] tracking-wide">
                  Operational Notifications ({unreadCount})
                </span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="text-[11px] font-semibold text-[#C23F69] hover:underline"
                  >
                    Mark All as Read
                  </button>
                ) : (
                  <span className="text-[11px] text-[#9C8792]">All read</span>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[#F1DDE5]/50">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#9C8792]">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map(n => {
                    const actionLabel =
                      n.type === 'booking_request' || n.type === 'pending_dp'
                        ? 'Open Booking Requests Queue'
                        : n.type === 'payment_pending'
                        ? 'Open Payment Verification'
                        : 'Open Client Details';

                    return (
                      <button
                        type="button"
                        key={n.id}
                        data-no-scale
                        onClick={() => {
                          setShowNotifications(false);
                          onNotificationClick(n);
                        }}
                        className={`w-full text-left p-3.5 text-xs transition-colors hover:bg-[#FCEEF3] block cursor-pointer group ${
                          !n.read ? 'bg-[#D9577F]/5' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-[#2B1F27] flex items-center gap-1.5">
                            {!n.read && (
                              <span className="w-2 h-2 rounded-full bg-[#D9577F] shrink-0" />
                            )}
                            <span>{n.title}</span>
                          </span>
                          <span className="text-[10px] text-[#9C8792] shrink-0 font-mono">
                            {formatDateIndo(n.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[#6F5A66] leading-relaxed">{n.message}</p>
                        <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-[#C23F69] group-hover:underline">
                          <span>{actionLabel}</span>
                          <ArrowRight className="w-3 h-3" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Single Admin Profile & Lock Button */}
        <div className="flex items-center gap-2.5 pl-3">
          <div className="hidden sm:flex w-10 h-10 rounded-full bg-gradient-to-br from-[#EE89A8] to-[#D9577F] items-center justify-center text-sm font-bold text-white shadow-[0_8px_18px_-8px_rgba(217,87,127,0.8)]">
            AP
          </div>
          <div className="hidden md:flex items-center text-left">
            <span className="text-sm font-semibold text-[#2B1F27] leading-none">
              Analogi Admin
            </span>
          </div>
          {onAdminLogout && (
            <button
              type="button"
              onClick={onAdminLogout}
              className="p-2 text-[#6F5A66] hover:text-rose-600 hover:bg-[#FFFFFF] border border-[#F1DDE5] rounded-lg transition-colors"
              title="Lock & Sign Out"
              aria-label="Lock & Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
