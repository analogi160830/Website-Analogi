import React from 'react';
import {
  LayoutGrid,
  Database,
  CalendarCheck,
  Calendar,
  CircleDollarSign,
  TrendingUp,
  Settings,
  Users,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react';
import { BRAND } from '../../config/brand';

interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  pendingRequestsCount: number;
  totalClientsCount: number;
  scheduleAlertsCount?: number;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenClientPortal: () => void;
  customLogo?: string;
  customTagline?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  pendingRequestsCount,
  totalClientsCount,
  scheduleAlertsCount = 0,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  onOpenClientPortal,
  customLogo,
  customTagline
}) => {
  const logoSrc = customLogo?.trim() || BRAND.images.logo;
  const taglineText = customTagline?.trim() || BRAND.tagline;

  const navItems: Array<{ id: string; label: string; icon: React.ElementType; badge: number | null }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid, badge: null },
    { id: 'database', label: 'Main Database', icon: Database, badge: null },
    { id: 'requests', label: 'Booking Requests', icon: CalendarCheck, badge: pendingRequestsCount > 0 ? pendingRequestsCount : null },
    { id: 'schedule', label: 'FG Schedule', icon: Calendar, badge: scheduleAlertsCount > 0 ? scheduleAlertsCount : null },
    { id: 'finance', label: 'Finance', icon: CircleDollarSign, badge: null },
    { id: 'analytics', label: 'Analytics & AI', icon: TrendingUp, badge: null },
    { id: 'settings', label: 'Settings', icon: Settings, badge: null }
  ];
  void totalClientsCount;

  return (
    <>
      {isMobileOpen && (
        <div className="fixed inset-0 bg-[#3A2631]/30 backdrop-blur-sm z-40 lg:hidden" onClick={onCloseMobile} />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 flex flex-col bg-white/85 backdrop-blur-xl border-r border-[#CFE3FA] shadow-[8px_0_40px_-28px_rgba(150,60,95,0.25)] transition-all duration-300 ease-in-out ${
          isCollapsed ? 'w-20' : 'w-64'
        } ${isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className={`flex items-center justify-between ${isCollapsed ? 'px-3' : 'px-5'} pt-6 pb-5`}>
          <div className={`flex items-center gap-3 ${isCollapsed ? 'mx-auto' : ''}`}>
            <img
              src={logoSrc}
              alt={`${BRAND.name} logo`}
              className="w-11 h-11 rounded-2xl object-cover shadow-[0_8px_20px_-8px_rgba(217,87,127,0.6)] shrink-0"
            />
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-[17px] font-extrabold tracking-tight text-[#0E2440] leading-tight font-display">
                  {BRAND.name}
                </p>
                <p className="text-[11px] text-[#6C86A6] leading-tight mt-0.5 truncate">{taglineText}</p>
              </div>
            )}
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-[#435E7E] hover:text-[#0E2440] hover:bg-[#EAF4FF] rounded-lg"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="mx-5 h-px bg-gradient-to-r from-transparent via-[#CFE3FA] to-transparent" />

        {/* Navigation */}
        <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 ${isCollapsed ? 'justify-center px-0' : 'px-3.5'} py-2.5 text-[13.5px] rounded-xl transition-all duration-200 relative ${
                  isActive
                    ? 'text-white font-semibold bg-gradient-to-r from-[#E2628B] to-[#4BA3F7] shadow-[0_10px_24px_-12px_rgba(217,87,127,0.85)]'
                    : 'text-[#4A3A43] font-medium hover:text-[#0E2440] hover:bg-[#EAF4FF]'
                }`}
                title={item.label}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-white' : 'text-[#8A7480]'}`} />
                {!isCollapsed && <span className="flex-1 text-left">{item.label}</span>}
                {item.badge !== null && (
                  <span
                    className={`${
                      isCollapsed ? 'absolute top-1 right-2' : ''
                    } min-w-[22px] h-[22px] px-1.5 inline-flex items-center justify-center text-[11px] font-bold rounded-full ${
                      isActive ? 'bg-white text-[#1458BA]' : 'bg-[#E2628B] text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Client Portal card */}
        <div className="p-3 space-y-2">
          {!isCollapsed ? (
            <div className="p-4 bg-white border border-[#CFE3FA] rounded-2xl shadow-[0_12px_30px_-22px_rgba(150,60,95,0.35)]">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EEEAFB] flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5 text-[#7C6BD6]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-[#0E2440]">Client Portal</p>
                  <p className="text-[11.5px] text-[#435E7E] leading-snug mt-0.5">
                    Clients track progress, pick photos &amp; download results.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  onOpenClientPortal();
                  onCloseMobile();
                }}
                className="mt-3 w-full px-3 py-2 text-xs font-semibold text-[#0E2440] bg-white hover:bg-[#EAF4FF] border border-[#E9CFDA] rounded-xl transition-colors"
              >
                Open Client Portal
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                onOpenClientPortal();
                onCloseMobile();
              }}
              className="w-full p-2.5 flex items-center justify-center bg-[#EEEAFB] text-[#7C6BD6] hover:bg-[#E4DEFA] rounded-xl transition-colors"
              title="Open Client Portal"
            >
              <Users className="w-5 h-5" />
            </button>
          )}

          <button
            onClick={onToggleCollapse}
            className="hidden lg:flex w-full items-center justify-center p-2 text-[#6C86A6] hover:text-[#0E2440] hover:bg-[#EAF4FF] rounded-lg transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </aside>
    </>
  );
};
