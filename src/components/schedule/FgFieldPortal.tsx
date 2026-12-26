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
  AlertTriangle,
  LogOut,
  RefreshCw,
  Image as ImageIcon,
  ChevronRight,
  ChevronDown,
  MessageCircle,
  Copy,
  Check,
  Phone,
  Instagram,
  Package,
  FolderOpen,
  UploadCloud,
  User
} from 'lucide-react';
import { BookingStatus, Region } from '../../types';
import {
  formatDateIndo,
  getStatusDetails,
  sortPhotoCodesAscending,
  shouldAutoStartPhotoSession
} from '../../utils/formatters';
import {
  buildEditListText,
  buildFgClientChatText,
  buildFgClientWaLink,
  formatSessionTimeLabel,
  normalizeIsoDate,
  todayIsoInStudioZone
} from '../../utils/fgMessages';
import { PWAInstallButton } from '../common/PWAInstallButton';
import {
  fetchAllFgSessionsAsAdmin,
  fetchFgBoardByHash,
  fetchFgBoardByPassword,
  submitFgUpdateToSupabase as submitFgUpdateToFirestore,
  type FgFieldAction,
  type FgSessionCardDoc
} from '../../services/supabaseSync';

type FgSessionItem = FgSessionCardDoc & { region_id: Region; status: BookingStatus };

interface FgFieldPortalProps {
  onExitPortal: () => void;
}

const FG_NAME_STORAGE_KEY = 'bestari_fg_selected_name_v1';
/** Hash kode akses tim (bukan kodenya) agar FG tidak perlu login ulang saat membuka link dari Calendar. */
const FG_BOARD_STORAGE_KEY = 'bestari_fg_board_v1';

function readStoredBoardHash(): string {
  try {
    return localStorage.getItem(FG_BOARD_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function storeBoardHash(hash: string | null) {
  try {
    if (hash) localStorage.setItem(FG_BOARD_STORAGE_KEY, hash);
    else localStorage.removeItem(FG_BOARD_STORAGE_KEY);
  } catch {
    // abaikan
  }
}
const ALL_FG = 'all';

function isAssigned(name?: string): boolean {
  const n = (name || '').trim().toLowerCase();
  return n !== '' && n !== 'unassigned';
}

function isRawPending(s: FgSessionItem): boolean {
  return (
    (s.status === 'editing' || s.status === 'selection_submitted') &&
    (s.selected_photo_ids || []).length > 0 &&
    s.fg_detail?.raw?.status !== 'complete'
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // lanjut ke cara cadangan
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  return ok;
}

export const FgFieldPortal: React.FC<FgFieldPortalProps> = ({ onExitPortal }) => {
  const [isAuthed, setIsAuthed] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [verifiedPin, setVerifiedPin] = useState('');
  const [boardHash, setBoardHash] = useState<string | null>(null);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [sessions, setSessions] = useState<FgSessionItem[]>([]);
  const [photographers, setPhotographers] = useState<string[]>([]);
  const today = todayIsoInStudioZone();
  const [selectedDate, setSelectedDate] = useState<string>(() => today);
  const [selectedFg, setSelectedFg] = useState<string>(() => {
    try {
      return localStorage.getItem(FG_NAME_STORAGE_KEY) || ALL_FG;
    } catch {
      return ALL_FG;
    }
  });
  const [isLoading, setIsLoading] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [openClientId, setOpenClientId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('client');
    } catch {
      return null;
    }
  });
  const [deepLinkApplied, setDeepLinkApplied] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmJpgId, setConfirmJpgId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lockedFgName, setLockedFgName] = useState<string | null>(null);

  const applyBoard = (data: {
    photographers?: string[];
    sessions?: FgSessionCardDoc[];
    fgName?: string;
    lockedFg?: boolean;
  }) => {
    if (Array.isArray(data.photographers)) setPhotographers(data.photographers);
    if (Array.isArray(data.sessions)) setSessions(data.sessions as FgSessionItem[]);
    if (data.lockedFg && data.fgName) {
      setLockedFgName(data.fgName);
      setSelectedFg(data.fgName);
    } else if (data.lockedFg === false) {
      setLockedFgName(null);
    }
  };

  /** Muat jadwal; mengembalikan true bila data berhasil didapat dari salah satu sumber. */
  const loadSchedule = async (pinOverride?: string, hashOverride?: string): Promise<boolean> => {
    setIsLoading(true);
    try {
      const pinToUse = (pinOverride ?? verifiedPin).trim();
      const hashToUse = hashOverride ?? readStoredBoardHash() ?? boardHash;
      const [apiRes, cloudBoard] = await Promise.all([
        fetch('/api/fg/schedule', { credentials: 'include' }).catch(() => null),
        pinToUse
          ? fetchFgBoardByPassword(pinToUse).catch(() => null)
          : hashToUse
          ? fetchFgBoardByHash(hashToUse).catch(() => null)
          : Promise.resolve(null)
      ]);

      if (cloudBoard) {
        setIsAuthed(true);
        setBoardHash(cloudBoard.boardHash);
        const cloudPassHash =
          'passHash' in cloudBoard && typeof cloudBoard.passHash === 'string'
            ? cloudBoard.passHash
            : null;
        const persistHash =
          cloudPassHash ||
          hashOverride ||
          (cloudBoard.lockedFg ? readStoredBoardHash() : null) ||
          cloudBoard.boardHash;
        storeBoardHash(persistHash);
        applyBoard(cloudBoard);
        return true;
      }
      if (!apiRes || !apiRes.ok) return false;
      const data = (await apiRes.json()) as {
        ok?: boolean;
        photographers?: string[];
        sessions?: FgSessionCardDoc[];
      };
      if (data.ok) {
        setIsAuthed(true);
        applyBoard({ ...data, lockedFg: false });
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Saat portal dibuka: pakai akses tersimpan di perangkat, atau otomatis buka mode Admin bila sedang login Admin.
  useEffect(() => {
    const storedHash = readStoredBoardHash();
    void (async () => {
      if (storedHash) {
        const ok = await loadSchedule(undefined, storedHash);
        if (ok) return;
        storeBoardHash(null);
      }

      const adminBoard = await fetchAllFgSessionsAsAdmin().catch(() => null);
      if (adminBoard && adminBoard.sessions.length >= 0 && adminBoard.boardHash) {
        setIsAuthed(true);
        setBoardHash(adminBoard.boardHash);
        applyBoard({ ...adminBoard, lockedFg: false });
        return;
      }

      const sessionRes = await fetch('/api/fg/session', { credentials: 'include' })
        .then(res => (res.ok ? (res.json() as Promise<{ authenticated?: boolean }>) : null))
        .catch(() => null);
      if (!sessionRes?.authenticated) return;
      const ok = await loadSchedule(undefined, storedHash);
      if (!ok) {
        storeBoardHash(null);
        setIsAuthed(false);
      }
    })();
  }, []);

  // Tautan dari Google Calendar (?client=...) langsung membuka detail klien tersebut
  useEffect(() => {
    if (deepLinkApplied || !openClientId || sessions.length === 0) return;
    const target =
      sessions.find(s => s.id === openClientId) ||
      sessions.find(s => s.id.startsWith(`${openClientId}::`));
    if (target) {
      if (target.id !== openClientId) setOpenClientId(target.id);
      if (!lockedFgName && isAssigned(target.photographer)) {
        setSelectedFg(target.photographer);
      }
    } else {
      setOpenClientId(null);
    }
    setDeepLinkApplied(true);
  }, [sessions, openClientId, deepLinkApplied, lockedFgName]);

  useEffect(() => {
    try {
      if (selectedFg && !lockedFgName) localStorage.setItem(FG_NAME_STORAGE_KEY, selectedFg);
    } catch {
      // abaikan
    }
  }, [selectedFg, lockedFgName]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const cleanPin = pinInput.trim();
    if (!cleanPin) {
      setLoginError('Enter your photographer portal password first.');
      return;
    }

    setIsLoggingIn(true);
    try {
      // 1. Cek langsung ke Supabase (mendukung password pribadi per-FG case-insensitive & PIN tim dari env FG_ACCESS_PIN)
      const cloudBoard = await fetchFgBoardByPassword(cleanPin).catch(() => null);
      if (cloudBoard) {
        setIsAuthed(true);
        setVerifiedPin(cleanPin);
        setBoardHash(cloudBoard.boardHash);
        storeBoardHash(cloudBoard.passHash || cloudBoard.boardHash);
        applyBoard(cloudBoard);
        setPinInput('');
        return;
      }

      // 2. Fallback ke server lokal (/api/fg/login untuk PIN tim dari env FG_ACCESS_PIN)
      const apiRes = await fetch('/api/fg/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ pin: cleanPin })
      }).catch(() => null);

      const apiData = apiRes
        ? ((await apiRes.json().catch(() => null)) as { ok?: boolean; error?: string } | null)
        : null;

      if (!apiRes || !apiRes.ok || !apiData?.ok) {
        setLoginError(
          apiData?.error ||
            'Incorrect photographer portal password. Use the password from your Calendar invite or contact the admin.'
        );
        return;
      }

      setIsAuthed(true);
      setVerifiedPin(cleanPin);
      setLockedFgName(null);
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
    setLockedFgName(null);
    setBoardHash(null);
    storeBoardHash(null);
    setSessions([]);
    setOpenClientId(null);
    await fetch('/api/fg/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
  };

  const handleFieldAction = async (s: FgSessionItem, action: FgFieldAction) => {
    setActionBusyId(s.id);
    setFeedbackBanner(null);
    const fgName = selectedFg && selectedFg !== ALL_FG ? selectedFg : s.photographer;
    try {
      let updatedAny = false;
      if (boardHash) {
        try {
          await submitFgUpdateToFirestore({ boardHash, clientId: s.id, action, fgName });
          updatedAny = true;
        } catch {
          // lanjut ke jalur server di bawah
        }
      }

      const res = await fetch('/api/fg/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ clientId: s.id, action, fgName })
      }).catch(() => null);

      if (res?.ok || updatedAny) {
        const nowIso = new Date().toISOString();
        setSessions(prev =>
          prev.map(item => {
            if (item.id !== s.id) return item;
            if (action === 'mark_photo_session') return { ...item, status: 'photo_session' };
            if (action === 'mark_jpg_uploaded') return { ...item, status: 'file_uploaded' };
            const prevRaw = item.fg_detail?.raw;
            return {
              ...item,
              fg_detail: {
                ...(item.fg_detail || {}),
                raw: {
                  status: prevRaw?.status || 'waiting',
                  expected: prevRaw?.expected ?? item.selected_photo_ids.length,
                  found: prevRaw?.found || 0,
                  missing: prevRaw?.missing || item.selected_photo_ids,
                  ...prevRaw,
                  fg_reported_at: nowIso,
                  fg_reported_by: fgName
                }
              }
            };
          })
        );
        setFeedbackBanner({
          ok: true,
          text:
            action === 'mark_photo_session'
              ? 'Session status updated to 02 Photo Session.'
              : action === 'mark_jpg_uploaded'
              ? 'JPG reported as done. The client gallery opens (03 Photo Gallery) once the admin is online.'
              : 'RAW report sent. The system matches the RAW folder with the edit list when the admin is online; results appear here after Refresh.'
        });
        if (res?.ok && !boardHash) await loadSchedule();
      } else {
        setFeedbackBanner({ ok: false, text: 'Failed to send the status. Check your connection and try again.' });
      }
    } finally {
      setActionBusyId(null);
      setConfirmJpgId(null);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    if (await copyText(text)) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const fgOptions = useMemo(() => {
    const parseEntry = (raw: string): { name: string; label: string; email?: string } => {
      const trimmed = raw.trim();
      const match = trimmed.match(/^(.+?)\s*\(([^()]+@[^()]+)\)$/);
      if (match) {
        const name = match[1].trim();
        const email = match[2].trim();
        return { name, email, label: `${name} (${email})` };
      }
      return { name: trimmed, label: trimmed };
    };

    const map = new Map<string, { name: string; label: string; email?: string }>();
    photographers.forEach(raw => {
      if (!isAssigned(raw)) return;
      const parsed = parseEntry(raw);
      if (!isAssigned(parsed.name)) return;
      const existing = map.get(parsed.name);
      if (!existing || (!existing.email && parsed.email)) {
        map.set(parsed.name, parsed);
      }
    });
    sessions.forEach(s => {
      if (!isAssigned(s.photographer)) return;
      const parsed = parseEntry(s.photographer);
      if (!isAssigned(parsed.name)) return;
      if (!map.has(parsed.name)) {
        map.set(parsed.name, parsed);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [photographers, sessions]);

  const [fgNowMs, setFgNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setFgNowMs(Date.now()), 30 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveSessions = useMemo(
    () =>
      sessions.map(s =>
        shouldAutoStartPhotoSession(s, fgNowMs)
          ? { ...s, status: 'photo_session' as const }
          : s
      ),
    [sessions, fgNowMs]
  );

  const mySessions = useMemo(
    () =>
      effectiveSessions.filter(s =>
        selectedFg === ALL_FG ? true : selectedFg ? s.photographer === selectedFg : false
      ),
    [effectiveSessions, selectedFg]
  );

  const groups = useMemo(() => {
    const byDate = (a: FgSessionItem, b: FgSessionItem) =>
      (a.photo_date || '').localeCompare(b.photo_date || '');
    const rawPending = mySessions.filter(isRawPending).sort((a, b) =>
      (a.fg_detail?.selection_submitted_at || '').localeCompare(b.fg_detail?.selection_submitted_at || '')
    );
    const dateFiltered = selectedDate
      ? mySessions.filter(s => (s.photo_date || '').slice(0, 10) === selectedDate)
      : mySessions;
    const upcoming = dateFiltered
      .filter(s => s.status === 'confirmed' || s.status === 'photo_session')
      .sort(byDate);
    const waitingClient = dateFiltered
      .filter(s => s.status === 'file_uploaded' || s.status === 'selection_pending')
      .sort(byDate);
    const used = new Set([...rawPending, ...upcoming, ...waitingClient].map(s => s.id));
    const history = dateFiltered.filter(s => !used.has(s.id)).sort((a, b) => byDate(b, a));
    return { rawPending, upcoming, waitingClient, history, dateFilteredCount: dateFiltered.length };
  }, [mySessions, selectedDate]);

  const openClient = effectiveSessions.find(s => s.id === openClientId) || null;

  // ------------------------------------------------------------------ Login
  if (!isAuthed) {
    return (
      <div className="min-h-screen bestari-canvas-bg text-[#0E2440] flex flex-col items-center justify-center p-4 font-['DM_Sans'] antialiased">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-12 h-12 rounded-xl bg-white border border-[#1C73E8]/40 flex items-center justify-center text-[#1458BA] shadow-lg">
              <Camera className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-semibold tracking-wide text-[#0E2440] font-the-season">
              Analogi Pict Photographer &amp; Editor Team
            </h1>
            <p className="text-xs text-[#435E7E]">Field Portal for Photographers (No Financial Data)</p>
          </div>

          <div className="p-6 bg-white border border-[#CFE3FA] rounded-2xl shadow-2xl space-y-4">
            {loginError && (
              <div className="p-3 bg-rose-50 border border-rose-200/70 rounded-xl flex items-start gap-2 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1458BA]">Photographer Team Access Code</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6C86A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    value={pinInput}
                    onChange={e => setPinInput(e.target.value)}
                    placeholder="Enter the team access code"
                    className="w-full pl-10 pr-4 py-2.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-sm text-[#0E2440] placeholder-[#435E7E] focus:outline-none focus:border-[#1C73E8]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-2.5 px-4 bg-[#1C73E8] hover:bg-[#1458BA] text-white text-sm font-bold rounded-xl shadow-lg disabled:opacity-60"
              >
                {isLoggingIn ? 'Verifying...' : 'Open Field Schedule'}
              </button>
            </form>

            <button
              type="button"
              onClick={onExitPortal}
              className="w-full py-2 px-3 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs text-[#6C86A6] hover:text-[#0E2440] flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const header = (
    <header className="sticky top-0 z-20 sky-topbar-glass backdrop-blur-md border-b border-[#CFE3FA]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white border border-[#1C73E8]/40 flex items-center justify-center text-[#1458BA] shrink-0">
            <Camera className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-[#0E2440] truncate">Photographer &amp; Editor Portal</h1>
            <p className="text-[11px] text-[#435E7E] truncate">
              {selectedFg && selectedFg !== ALL_FG ? selectedFg : 'Schedule & field tasks'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => void loadSchedule()}
            className="px-3 py-1.5 rounded-lg bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs text-[#1458BA] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="px-3 py-1.5 rounded-lg bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs text-[#0E2440] flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5 text-[#1458BA]" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );

  const banner = feedbackBanner && (
    <div
      className={`p-3.5 rounded-xl flex items-start gap-2 text-xs border ${
        feedbackBanner.ok
          ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
          : 'bg-rose-50 border-rose-200 text-rose-700'
      }`}
    >
      {feedbackBanner.ok ? (
        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
      ) : (
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
      )}
      <span>{feedbackBanner.text}</span>
    </div>
  );

  // ------------------------------------------------------------------ Detail klien
  if (openClient) {
    const s = openClient;
    const meta = getStatusDetails(s.status);
    const detail = s.fg_detail || {};
    const raw = detail.raw;
    const fgName = s.photographer || selectedFg;
    const waLink = buildFgClientWaLink({ ...s, phone: detail.phone }, fgName);
    const chatText = buildFgClientChatText(s, fgName);
    const codes = sortPhotoCodesAscending(s.selected_photo_ids || []);
    const rawPending = isRawPending(s);
    const rawFolder = detail.drive_raw_folder_url || s.drive_folder_url;
    const missingSet = new Set((raw?.missing || []).map(c => c.toLowerCase()));
    const showMissing = Boolean(raw && raw.status !== 'waiting' && raw.status !== 'complete');

    const Row: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) => (
      <div className="flex justify-between gap-4 py-1.5 border-b border-[#CFE3FA]/60 last:border-0">
        <span className="text-[#435E7E] shrink-0">{label}</span>
        <span className="text-[#0E2440] text-right break-words min-w-0">{value || '-'}</span>
      </div>
    );

    const LinkButton: React.FC<{ href?: string; label: string; highlight?: boolean }> = ({
      href,
      label,
      highlight
    }) =>
      href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-2 ${
            highlight
              ? 'bg-emerald-50 border-emerald-200 text-emerald-600 hover:bg-emerald-100'
              : 'bg-[#F4F9FF] border-[#CFE3FA] text-[#1458BA] hover:bg-[#EAF4FF]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <FolderOpen className="w-3.5 h-3.5" />
            {label}
          </span>
          <ExternalLink className="w-3.5 h-3.5 opacity-70" />
        </a>
      ) : (
        <div className="px-3 py-2 rounded-xl border border-[#CFE3FA]/60 text-xs text-[#435E7E] bg-[#F4F9FF]/60">
          {label} (not available yet)
        </div>
      );

    return (
      <div className="min-h-screen bestari-canvas-bg text-[#0E2440] font-['DM_Sans'] antialiased pb-12">
        {header}
        <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 space-y-4 text-xs">
          <button
            type="button"
            onClick={() => {
              setOpenClientId(null);
              setConfirmJpgId(null);
            }}
            className="inline-flex items-center gap-1.5 text-[#1458BA] hover:text-[#0E2440] font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to client list
          </button>

          {banner}

          <section className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#0E2440]">{s.client_name}</h2>
                <p className="text-[#435E7E] font-mono">{s.order_id}</p>
              </div>
              <span
                className={`px-2 py-1 rounded-md border text-[11px] font-semibold ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
              >
                {meta.label}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F9FF] border border-[#CFE3FA] font-mono font-bold text-[#1458BA]">
                <CalendarDays className="w-3.5 h-3.5 text-[#1458BA]" />
                {formatDateIndo(s.photo_date)}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F9FF] border border-[#CFE3FA] font-mono">
                <Clock className="w-3.5 h-3.5 text-[#1458BA]" />
                {formatSessionTimeLabel(s.session_time)}
              </span>
            </div>

            {/* Aksi utama sesuai tahap */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {waLink ? (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  Chat Client on WhatsApp
                </a>
              ) : (
                <div className="px-3 py-2.5 rounded-xl border border-[#CFE3FA] text-[#6C86A6] text-center">
                  No client WhatsApp number yet
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleCopy('chat', chatText)}
                className="px-3 py-2.5 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#1458BA] font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {copiedKey === 'chat' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copiedKey === 'chat' ? 'Format chat tersalin' : 'Copy Chat Format'}
              </button>

              {(s.status === 'confirmed' || s.status === 'photo_session') &&
                (confirmJpgId === s.id ? (
                  <div className="sm:col-span-2 p-3 rounded-xl bg-amber-50/90 border border-amber-200 space-y-2">
                    <p className="text-amber-700">
                      Make sure <b>all</b> JPGs have finished uploading to the JPG subfolder. Once you press this, the gallery opens for the client.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={actionBusyId === s.id}
                        onClick={() => void handleFieldAction(s, 'mark_jpg_uploaded')}
                        className="px-3 py-2 rounded-lg bg-[#1C73E8] hover:bg-[#1458BA] text-white font-bold disabled:opacity-50"
                      >
                        Yes, all JPGs are uploaded
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmJpgId(null)}
                        className="px-3 py-2 rounded-lg bg-[#F4F9FF] border border-[#CFE3FA] text-[#6C86A6]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmJpgId(s.id)}
                    className="sm:col-span-2 px-3 py-2.5 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white font-bold"
                  >
                    JPG Upload Done (03)
                  </button>
                ))}
              {rawPending && (
                <button
                  type="button"
                  disabled={actionBusyId === s.id}
                  onClick={() => void handleFieldAction(s, 'mark_raw_uploaded')}
                  className="sm:col-span-2 px-3 py-2.5 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <UploadCloud className="w-4 h-4" />
                  RAW Upload Done
                </button>
              )}
            </div>
          </section>

          {/* Tugas RAW */}
          {(s.selected_photo_ids || []).length > 0 && (
            <section
              className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
                rawPending ? 'bg-rose-50 border-rose-200' : 'bg-white border-[#CFE3FA]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#1458BA]" />
                  Client Edit List ({codes.length} photos)
                </h3>
                {s.editing_deadline && (
                  <span className="font-mono text-amber-600">Deadline edit: {formatDateIndo(s.editing_deadline)}</span>
                )}
              </div>
              <p className="text-[#435E7E]">
                Submitted by client: <b className="text-[#0E2440]">{formatDateIndo(detail.selection_submitted_at)}</b>
              </p>

              {raw?.status === 'complete' ? (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    All RAW files are complete ({raw.expected}/{raw.expected})
                    {raw.completed_by === 'manual' ? ', marked by the admin.' : ', detected automatically.'}
                  </span>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0E2440]">RAW progress in the folder</span>
                    <span className="font-mono font-bold text-[#1458BA]">
                      {raw?.found || 0}/{raw?.expected || codes.length}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white overflow-hidden">
                    <div
                      className="h-full bg-[#1C73E8]"
                      style={{
                        width: `${Math.round(((raw?.found || 0) / Math.max(1, raw?.expected || codes.length)) * 100)}%`
                      }}
                    />
                  </div>
                  <p className="text-[#435E7E] leading-relaxed">
                    Upload RAW files with their <b>original camera names</b> to the RAW subfolder. The system matches file names (ignoring extensions) with the list below.
                    {raw?.checked_at
                      ? ` Last checked ${new Date(raw.checked_at).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}.`
                      : ''}
                  </p>
                  {raw?.fg_reported_at && (
                    <p className="text-emerald-600">
                      You reported RAW uploaded on{' '}
                      {new Date(raw.fg_reported_at).toLocaleString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                      .
                    </p>
                  )}
                  {raw?.error && <p className="text-amber-600">System note: {raw.error}</p>}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <LinkButton href={rawFolder} label="Open RAW Folder (upload here)" highlight />
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      'codes',
                      buildEditListText({
                        clientName: s.client_name,
                        campus: s.campus,
                        submittedAt: detail.selection_submitted_at,
                        codes
                      })
                    )
                  }
                  className="px-3 py-2 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#1458BA] font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  {copiedKey === 'codes' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'codes' ? 'Daftar edit tersalin' : 'Copy Edit List'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {codes.map(code => {
                  const isMissing = showMissing && missingSet.has(code.toLowerCase());
                  const isDone = raw?.status === 'complete' || (showMissing && !isMissing);
                  return (
                    <span
                      key={code}
                      className={`px-2 py-1 rounded-md border font-mono text-[11px] ${
                        isMissing
                          ? 'bg-rose-50 border-rose-200 text-rose-700'
                          : isDone
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                          : 'bg-[#F4F9FF] border-[#CFE3FA] text-[#1458BA]'
                      }`}
                    >
                      {code}
                    </span>
                  );
                })}
              </div>
              {showMissing && (
                <p className="text-[#435E7E]">Red = not in the RAW folder yet, green = detected.</p>
              )}
            </section>
          )}

          {/* Data dari form klien */}
          <section className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-2">
            <h3 className="font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
              <User className="w-4 h-4 text-[#1458BA]" />
              Client Form Details
            </h3>
            <div>
              <Row
                label="WhatsApp"
                value={
                  detail.phone ? (
                    <a href={`tel:${detail.phone}`} className="inline-flex items-center gap-1 text-[#1458BA] underline">
                      <Phone className="w-3 h-3" />
                      {detail.phone}
                    </a>
                  ) : undefined
                }
              />
              <Row
                label="Instagram"
                value={
                  detail.instagram ? (
                    <span className="inline-flex items-center gap-1">
                      <Instagram className="w-3 h-3" />
                      {detail.instagram}
                    </span>
                  ) : undefined
                }
              />
              <Row label="Campus" value={s.campus} />
              <Row
                label="Location / spot"
                value={
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#1458BA]" />
                    {s.photo_location || '-'}
                  </span>
                }
              />
              <Row label="Area" value={s.region_id === 'surabaya' ? 'Surabaya' : 'Malang'} />
              <Row
                label="Package"
                value={
                  <span className="inline-flex items-center gap-1">
                    <Package className="w-3 h-3 text-[#1458BA]" />
                    {s.package_name} (quota {s.edit_quota} edit)
                  </span>
                }
              />
              <Row label="Add-on" value={(detail.addons || []).join(', ') || undefined} />
              <Row label="Concept notes" value={s.notes} />
            </div>
          </section>

          {/* Folder Drive */}
          <section className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-2">
            <h3 className="font-bold text-[#1458BA] uppercase tracking-wider flex items-center gap-1.5">
              <FolderOpen className="w-4 h-4 text-[#1458BA]" />
              Client Google Drive Folder
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <LinkButton href={s.drive_folder_url} label="Client Main Folder" />
              <LinkButton href={s.drive_jpg_folder_url} label="Subfolder JPG" />
              <LinkButton href={detail.drive_raw_folder_url} label="Subfolder RAW" highlight />
              <LinkButton href={s.drive_edited_folder_url} label="Subfolder Edited" />
            </div>
          </section>
        </main>
      </div>
    );
  }

  // ------------------------------------------------------------------ Daftar klien
  const renderRow = (s: FgSessionItem, variant: 'raw' | 'normal' = 'normal') => {
    const meta = getStatusDetails(s.status);
    const raw = s.fg_detail?.raw;
    const total = raw?.expected || (s.selected_photo_ids || []).length;
    const isToday = normalizeIsoDate(s.photo_date) === today;
    return (
      <button
        key={s.id}
        type="button"
        onClick={() => {
          setOpenClientId(s.id);
          setFeedbackBanner(null);
          window.scrollTo({ top: 0 });
        }}
        className={`w-full text-left p-3.5 rounded-2xl border flex items-center gap-3 transition-colors ${
          variant === 'raw'
            ? 'bg-rose-50 border-rose-200 hover:bg-rose-100'
            : 'bg-white border-[#CFE3FA] hover:bg-[#EAF4FF]'
        }`}
      >
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-sm text-[#0E2440] truncate">{s.client_name}</span>
            {isToday && (
              <span className="px-1.5 py-0.5 rounded bg-[#1C73E8] text-white text-[10px] font-bold">TODAY</span>
            )}
          </div>
          <div className="text-[11px] text-[#6C86A6] flex flex-wrap gap-x-3 gap-y-0.5">
            <span>{formatDateIndo(s.photo_date)}</span>
            <span>{formatSessionTimeLabel(s.session_time)}</span>
            <span className="truncate">{s.campus}</span>
            {selectedFg === ALL_FG && <span className="text-[#1458BA]">FG: {s.photographer || '-'}</span>}
          </div>
          {variant === 'raw' ? (
            <div className="text-[11px] font-semibold text-rose-700">
              RAW {raw?.found || 0}/{total} · list disetor {formatDateIndo(s.fg_detail?.selection_submitted_at)}
              {raw?.fg_reported_at ? ' · reported' : ''}
            </div>
          ) : (
            <span
              className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
            >
              {meta.label}
            </span>
          )}
        </div>
        <ChevronRight className="w-4 h-4 text-[#6C86A6] shrink-0" />
      </button>
    );
  };

  const Section: React.FC<{ title: string; count: number; children: React.ReactNode; tone?: 'raw' }> = ({
    title,
    count,
    children,
    tone
  }) =>
    count > 0 ? (
      <section className="space-y-2">
        <h2
          className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
            tone === 'raw' ? 'text-rose-600' : 'text-[#1458BA]'
          }`}
        >
          {tone === 'raw' && <AlertTriangle className="w-3.5 h-3.5" />}
          {title} ({count})
        </h2>
        <div className="space-y-2">{children}</div>
      </section>
    ) : null;

  return (
    <div className="min-h-screen bestari-canvas-bg text-[#0E2440] font-['DM_Sans'] antialiased pb-12">
      {header}
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 space-y-5 text-xs">
        {banner}

        <div className="p-4 bg-white border border-[#CFE3FA] rounded-2xl space-y-3">
          <div className="space-y-1.5">
            <label className="block font-semibold text-[#1458BA]">Photo Session Date</label>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                aria-label="Choose a session date"
                className="flex-1 min-w-[160px] px-3 py-2.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-sm text-[#0E2440] focus:outline-none focus:border-[#1C73E8] [color-scheme:dark]"
              />
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                  selectedDate === today
                    ? 'bg-[#1C73E8] text-white border-[#1C73E8]'
                    : 'bg-white text-[#435E7E] hover:text-[#0E2440] border-[#CFE3FA]'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                  selectedDate === ''
                    ? 'bg-[#1C73E8] text-white border-[#1C73E8]'
                    : 'bg-white text-[#435E7E] hover:text-[#0E2440] border-[#CFE3FA]'
                }`}
              >
                All
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-semibold text-[#1458BA]">Photographer</label>
            {lockedFgName ? (
              <div className="w-full px-3.5 py-2.5 bg-[#F4F9FF] border border-[#1C73E8]/40 rounded-xl flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-[#0E2440]">
                  <Lock className="w-3.5 h-3.5 text-[#1458BA] shrink-0" />
                  <span>{lockedFgName}</span>
                </span>
                <span className="text-[11px] text-[#435E7E]">Only my sessions</span>
              </div>
            ) : (
              <select
                value={selectedFg}
                onChange={e => setSelectedFg(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-sm text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
              >
                <option value={ALL_FG}>All photographers</option>
                {fgOptions.map(fg => (
                  <option key={fg.name} value={fg.name}>
                    {fg.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {groups.rawPending.length === 0 && groups.dateFilteredCount === 0 ? (
          <div className="p-8 text-center bg-white border border-[#CFE3FA] rounded-2xl text-[#435E7E] space-y-3">
            <p>
              {selectedDate
                ? `No photo sessions scheduled on ${formatDateIndo(selectedDate)} to ${
                    selectedFg === ALL_FG ? 'team' : selectedFg
                  }.`
                : `No clients scheduled for ${selectedFg === ALL_FG ? 'team' : selectedFg}.`}
            </p>
            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className="px-4 py-2 rounded-xl bg-[#1C73E8]/15 hover:bg-[#1458BA]/25 border border-[#1C73E8]/40 text-[#1458BA] font-semibold"
              >
                See All Dates
              </button>
            )}
          </div>
        ) : (
          <>
            <Section title="Pending RAW Uploads" count={groups.rawPending.length} tone="raw">
              {groups.rawPending.map(s => renderRow(s, 'raw'))}
            </Section>
            <Section
              title={
                selectedDate
                  ? `Sessions · ${formatDateIndo(selectedDate)}`
                  : 'Upcoming Sessions'
              }
              count={groups.upcoming.length}
            >
              {groups.upcoming.map(s => renderRow(s))}
            </Section>
            <Section title="Waiting for Client Photo Picks" count={groups.waitingClient.length}>
              {groups.waitingClient.map(s => renderRow(s))}
            </Section>
            {selectedDate && groups.upcoming.length === 0 && groups.waitingClient.length === 0 && groups.history.length === 0 && (
              <div className="p-5 text-center bg-white border border-[#CFE3FA] rounded-2xl text-[#435E7E] space-y-2.5">
                <p>No photo sessions on {formatDateIndo(selectedDate)}.</p>
                <button
                  type="button"
                  onClick={() => setSelectedDate('')}
                  className="px-3.5 py-1.5 rounded-xl bg-[#1C73E8]/15 hover:bg-[#1458BA]/25 border border-[#1C73E8]/40 text-[#1458BA] font-semibold"
                >
                  See All Dates
                </button>
              </div>
            )}
            {groups.history.length > 0 && (
              <section className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowHistory(v => !v)}
                  className="text-[11px] font-bold uppercase tracking-wider text-[#435E7E] flex items-center gap-1.5"
                >
                  {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  History &amp; Done ({groups.history.length})
                </button>
                {showHistory && <div className="space-y-2">{groups.history.map(s => renderRow(s))}</div>}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};
