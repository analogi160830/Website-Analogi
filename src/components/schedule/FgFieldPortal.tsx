import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Lock,
  ArrowLeft,
  CalendarDays,
  Clock,
  MapPin,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  LogOut,
  RefreshCw,
  Image as ImageIcon
} from 'lucide-react';
import { BookingStatus, Region } from '../../types';
import { formatDateIndo, getStatusDetails } from '../../utils/formatters';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { BRAND } from '../../config/brand';
import type { ClientBooking } from '../../types';
import {
  fetchFgBoardByPin,
  submitFgUpdateToFirestore
} from '../../services/firestoreSync';

interface FgSessionItem {
  id: string;
  order_id: string;
  client_name: string;
  booking_year: number;
  region_id: Region;
  campus: string;
  photo_location: string;
  photo_date: string;
  session_time: string;
  package_name: string;
  edit_quota: number;
  photographer: string;
  status: BookingStatus;
  notes?: string;
  drive_folder_url?: string;
  drive_jpg_folder_url?: string;
  drive_edited_folder_url?: string;
  selected_photo_ids: string[];
  editing_deadline?: string;
}

interface FgFieldPortalProps {
  onExitPortal: () => void;
  /** Mode pratinjau: jadwal dibangun dari data klien lokal */
  previewData?: { clients: ClientBooking[]; photographers: string[] };
}

export const FgFieldPortal: React.FC<FgFieldPortalProps> = ({ onExitPortal, previewData }) => {
  const [isAuthed, setIsAuthed] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [verifiedPin, setVerifiedPinState] = useState<string>(() => {
    try {
      return sessionStorage.getItem('analogi_fg_pin') || '';
    } catch {
      return '';
    }
  });
  const setVerifiedPin = (value: string) => {
    setVerifiedPinState(value);
    try {
      if (value) sessionStorage.setItem('analogi_fg_pin', value);
      else sessionStorage.removeItem('analogi_fg_pin');
    } catch {
      /* abaikan */
    }
  };
  const [boardHash, setBoardHash] = useState<string | null>(null);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [sessions, setSessions] = useState<FgSessionItem[]>([]);
  const [photographers, setPhotographers] = useState<string[]>([]);
  const [selectedYear, setSelectedYear] = useState<number>(2027);
  const [selectedFg, setSelectedFg] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<'all' | Region>('all');
  const [statusFilter, setStatusFilter] = useState<'upcoming' | 'editing' | 'all'>('upcoming');
  const [isLoading, setIsLoading] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string>('');

  const loadSchedule = async (pinOverride?: string) => {
    setIsLoading(true);
    try {
      const pinToUse = (pinOverride ?? verifiedPin).trim();
      const [apiRes, cloudBoard] = await Promise.all([
        fetch('/api/fg/schedule', { credentials: 'include' }).catch(() => null),
        pinToUse ? fetchFgBoardByPin(pinToUse).catch(() => null) : Promise.resolve(null)
      ]);

      if (cloudBoard) {
        setIsAuthed(true);
        setBoardHash(cloudBoard.boardHash);
        setSelectedYear(cloudBoard.selectedYear);
        setPhotographers(cloudBoard.photographers);
        setSessions(cloudBoard.sessions as FgSessionItem[]);
        return;
      }

      if (apiRes && apiRes.status === 401 && !cloudBoard) {
        setIsAuthed(false);
        return;
      }
      if (!apiRes || !apiRes.ok) return;
      const data = (await apiRes.json()) as {
        ok?: boolean;
        selectedYear?: number;
        photographers?: string[];
        sessions?: FgSessionItem[];
      };
      if (data.ok) {
        setIsAuthed(true);
        if (typeof data.selectedYear === 'number') setSelectedYear(data.selectedYear);
        if (Array.isArray(data.photographers)) setPhotographers(data.photographers);
        if (Array.isArray(data.sessions)) setSessions(data.sessions);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetch('/api/fg/session', { credentials: 'include' })
      .then(res => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean } | null) => {
        if (data?.authenticated || verifiedPin) {
          setIsAuthed(true);
          void loadSchedule();
        }
      })
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const cleanPin = pinInput.trim();
    if (!cleanPin) {
      setLoginError('Enter the Photographer Team Access Code first.');
      return;
    }

    if (previewData) {
      setIsAuthed(true);
      setSelectedYear(new Date().getFullYear());
      setPhotographers(previewData.photographers);
      setSessions(
        previewData.clients
          .filter(c => c.status !== 'cancelled')
          .map(c => ({
            id: c.id,
            order_id: c.order_id,
            client_name: c.client_name,
            booking_year: c.booking_year,
            region_id: c.region_id,
            campus: c.campus,
            photo_location: c.photo_location,
            photo_date: c.photo_date,
            session_time: c.session_time,
            package_name: c.package_name,
            edit_quota: c.edit_quota,
            photographer: c.photographer,
            status: c.status,
            notes: c.notes,
            drive_folder_url: c.drive_folder_url,
            selected_photo_ids: c.selected_photo_ids || [],
            editing_deadline: c.editing_deadline
          }))
      );
      setPinInput('');
      return;
    }

    setIsLoggingIn(true);
    try {
      const [apiRes, cloudBoard] = await Promise.all([
        fetch('/api/fg/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ pin: cleanPin })
        }).catch(() => null),
        fetchFgBoardByPin(cleanPin).catch(() => null)
      ]);

      const apiData = apiRes
        ? ((await apiRes.json().catch(() => null)) as { ok?: boolean; error?: string } | null)
        : null;

      if (cloudBoard) {
        setIsAuthed(true);
        setVerifiedPin(cleanPin);
        setBoardHash(cloudBoard.boardHash);
        setSelectedYear(cloudBoard.selectedYear);
        setPhotographers(cloudBoard.photographers);
        setSessions(cloudBoard.sessions as FgSessionItem[]);
        setPinInput('');
        return;
      }

      if (!apiRes || !apiRes.ok || !apiData?.ok) {
        setLoginError(apiData?.error || 'Incorrect photographer team access code.');
        return;
      }

      setIsAuthed(true);
      setVerifiedPin(cleanPin);
      setPinInput('');
      await loadSchedule(cleanPin);
    } catch {
      setLoginError('Failed to connect to the server.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    setIsAuthed(false);
    setVerifiedPin('');
    setBoardHash(null);
    setSessions([]);
    await fetch('/api/fg/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
  };

  const handleFieldAction = async (
    clientId: string,
    action: 'mark_photo_session' | 'mark_jpg_uploaded',
    photographerName: string
  ) => {
    setActionBusyId(clientId);
    setFeedbackBanner('');
    const fgName = selectedFg !== 'all' ? selectedFg : photographerName;
    try {
      let updatedAny = false;
      if (boardHash) {
        try {
          await submitFgUpdateToFirestore({
            boardHash,
            clientId,
            action,
            fgName
          });
          updatedAny = true;
        } catch {
          // Fallback to server route below
        }
      }

      if (previewData) updatedAny = true;
      const res = previewData ? null : await fetch('/api/fg/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          clientId,
          action,
          fgName
        })
      }).catch(() => null);

      if (res?.ok || updatedAny) {
        const nextStatus: BookingStatus =
          action === 'mark_photo_session' ? 'photo_session' : 'file_uploaded';
        setSessions(prev =>
          prev.map(s => (s.id === clientId ? { ...s, status: nextStatus } : s))
        );
        setFeedbackBanner(
          action === 'mark_photo_session'
            ? 'Session status updated to 02 Photo Session.'
            : 'JPG upload status reported to Admin (03 Photo Gallery).'
        );
        if (res?.ok && !boardHash) {
          await loadSchedule();
        }
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const filteredSessions = useMemo(() => {
    return sessions
      .filter(s => {
        if (s.booking_year !== selectedYear) return false;
        if (regionFilter !== 'all' && s.region_id !== regionFilter) return false;
        if (selectedFg !== 'all' && s.photographer !== selectedFg) return false;
        if (statusFilter === 'upcoming') {
          return (
            s.status === 'confirmed' ||
            s.status === 'photo_session' ||
            s.status === 'file_uploaded'
          );
        }
        if (statusFilter === 'editing') {
          return (
            s.status === 'selection_pending' ||
            s.status === 'selection_submitted' ||
            s.status === 'editing'
          );
        }
        return true;
      })
      .sort((a, b) => (a.photo_date || '').localeCompare(b.photo_date || ''));
  }, [sessions, selectedYear, regionFilter, selectedFg, statusFilter]);

  if (!isAuthed) {
    return (
      <div className="min-h-screen bestari-canvas-bg text-[#2B1F27] flex flex-col items-center justify-center p-4 font-['DM_Sans'] antialiased">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-12 h-12 rounded-xl bg-[#FFFFFF] border border-[#D9577F]/40 flex items-center justify-center text-[#C23F69] shadow-lg">
              <Camera className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-semibold tracking-wide text-[#2B1F27] font-the-season">
              Analogi Pict Photographer &amp; Editor Team
            </h1>
            <p className="text-xs text-[#6F5A66]">
              Field Portal for Photographers (No Financial Data)
            </p>
          </div>

          <div className="p-6 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl shadow-2xl space-y-4">
            {loginError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#A8335A]">
                  Photographer Team Access Code
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#9C8792] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    value={pinInput}
                    onChange={e => setPinInput(e.target.value)}
                    placeholder={previewData ? "Preview: type any code" : "Enter the team access code"}
                    className="w-full pl-10 pr-4 py-2.5 bg-[#FFF9FB] border border-[#F1DDE5] rounded-xl text-sm text-[#2B1F27] placeholder-[#9C8792] focus:outline-none focus:border-[#D9577F]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-2.5 px-4 bg-[#D9577F] hover:bg-[#EE89A8] text-[#FFFFFF] text-sm font-bold rounded-xl shadow-lg disabled:opacity-60"
              >
                {isLoggingIn ? 'Verifying...' : 'Open Field Schedule'}
              </button>
            </form>

            <button
              type="button"
              onClick={onExitPortal}
              className="w-full py-2 px-3 rounded-xl bg-[#FFF9FB] hover:bg-[#FFFFFF] border border-[#F1DDE5] text-xs text-[#6F5A66] hover:text-[#2B1F27] flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bestari-canvas-bg text-[#2B1F27] font-['DM_Sans'] antialiased pb-12">
      <header className="sticky top-0 z-20 bg-[#FFF9FB]/90 backdrop-blur-md border-b border-[#F1DDE5]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src={BRAND.images.logo} alt="Analogi Pict logo" className="w-10 h-10 rounded-2xl shadow-[0_8px_20px_-8px_rgba(217,87,127,0.6)]" />
            <div>
              <h1 className="text-base font-bold text-[#2B1F27]">Photographer &amp; Editor Portal</h1>
              <p className="text-[11px] text-[#6F5A66]">
                Field Schedule &amp; Selected Photo Codes ({selectedYear})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => void loadSchedule()}
              className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] hover:bg-[#FCEEF3] border border-[#F1DDE5] text-xs text-[#A8335A] flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] hover:bg-[#FCEEF3] border border-[#F1DDE5] text-xs text-[#2B1F27] flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5 text-[#C23F69]" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 space-y-5">
        {feedbackBanner && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2 text-xs text-emerald-600">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedbackBanner}</span>
          </div>
        )}

        {/* Filter Bar */}
        <div className="p-4 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedFg}
              onChange={e => setSelectedFg(e.target.value)}
              className="px-3 py-2 bg-[#FFF9FB] border border-[#F1DDE5] rounded-xl text-xs text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
            >
              <option value="all">All Photographers ({sessions.length})</option>
              {photographers.map(fg => (
                <option key={fg} value={fg}>
                  {fg}
                </option>
              ))}
            </select>

            <select
              value={regionFilter}
              onChange={e => setRegionFilter(e.target.value as 'all' | Region)}
              className="px-3 py-2 bg-[#FFF9FB] border border-[#F1DDE5] rounded-xl text-xs text-[#2B1F27] focus:outline-none focus:border-[#D9577F]"
            >
              <option value="all">All Areas</option>
              <option value="malang">Malang</option>
              <option value="surabaya">Surabaya</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'upcoming', label: 'Session Schedule & Uploads' },
                { id: 'editing', label: 'Edit Queue & Photo Codes' },
                { id: 'all', label: 'All' }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#D9577F] text-[#FFFFFF] border-[#D9577F]'
                    : 'bg-[#FFF9FB] text-[#6F5A66] border-[#F1DDE5] hover:text-[#2B1F27]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Session Cards */}
        {filteredSessions.length === 0 ? (
          <div className="p-10 text-center bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl text-xs text-[#6F5A66]">
            No active schedule or tasks for the selected filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSessions.map(s => {
              const meta = getStatusDetails(s.status);
              return (
                <div
                  key={s.id}
                  className="p-4 sm:p-5 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF9FB] border border-[#F1DDE5] font-mono text-xs font-bold text-[#A8335A]">
                        <CalendarDays className="w-3.5 h-3.5 text-[#C23F69]" />
                        {formatDateIndo(s.photo_date)}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF9FB] border border-[#F1DDE5] font-mono text-xs text-[#2B1F27]">
                        <Clock className="w-3.5 h-3.5 text-[#C23F69]" />
                        {s.session_time || '-'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <span className="text-xs font-semibold text-[#C23F69]">
                      FG: {s.photographer || 'Unassigned'}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-[#2B1F27]">
                      {s.client_name}{' '}
                      <span className="font-mono text-xs font-normal text-[#6F5A66]">
                        ({s.order_id})
                      </span>
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6F5A66]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#C23F69]" />
                        {s.campus} · {s.photo_location || '-'} ({s.region_id.toUpperCase()})
                      </span>
                      <span>
                        Package: <strong className="text-[#2B1F27]">{s.package_name}</strong> (Quota{' '}
                        {s.edit_quota} edit)
                      </span>
                    </div>
                    {s.notes && (
                      <p className="text-xs text-[#A8335A]/90 italic pt-0.5">
                        Notes: &ldquo;{s.notes}&rdquo;
                      </p>
                    )}
                  </div>

                  {s.selected_photo_ids.length > 0 && (
                    <div className="p-3 bg-[#FFF9FB] border border-[#F1DDE5] rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#A8335A]">
                        <span className="inline-flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-[#C23F69]" />
                          Client's Selected Photo Codes ({s.selected_photo_ids.length})
                        </span>
                        {s.editing_deadline && (
                          <span className="font-mono text-amber-600">
                            Deadline: {formatDateIndo(s.editing_deadline)}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-[#6F5A66] break-words">
                        {s.selected_photo_ids.join(', ')}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F1DDE5]/70">
                    <div className="flex flex-wrap items-center gap-2">
                      {(s.drive_jpg_folder_url || s.drive_folder_url) && (
                        <a
                          href={s.drive_jpg_folder_url || s.drive_folder_url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-[#FFF9FB] hover:bg-[#FCEEF3] border border-[#F1DDE5] text-xs font-semibold text-[#A8335A] inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#C23F69]" />
                          <span>Open Drive JPG Folder</span>
                        </a>
                      )}
                      {s.drive_edited_folder_url && (
                        <a
                          href={s.drive_edited_folder_url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-[#FFF9FB] hover:bg-[#FCEEF3] border border-[#F1DDE5] text-xs font-semibold text-[#2B1F27] inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#C23F69]" />
                          <span>Edited Folder</span>
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {s.status === 'confirmed' && (
                        <button
                          type="button"
                          disabled={actionBusyId === s.id}
                          onClick={() =>
                            void handleFieldAction(s.id, 'mark_photo_session', s.photographer)
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-100 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50"
                        >
                          Start Session (02)
                        </button>
                      )}
                      {(s.status === 'confirmed' || s.status === 'photo_session') && (
                        <button
                          type="button"
                          disabled={actionBusyId === s.id}
                          onClick={() =>
                            void handleFieldAction(s.id, 'mark_jpg_uploaded', s.photographer)
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#D9577F] hover:bg-[#EE89A8] text-[#FFFFFF] text-xs font-bold disabled:opacity-50"
                        >
                          JPG Upload Done (03)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
