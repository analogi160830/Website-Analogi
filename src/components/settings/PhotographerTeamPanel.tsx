import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarOff,
  Check,
  Copy,
  Edit3,
  KeyRound,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Trash2
} from 'lucide-react';
import type { PhotographerProfile, PhotographerProfiles } from '../../types';
import { isValidEmail } from '../../services/fgAutomation';
import { formatWhatsappDisplay, isValidWhatsapp } from '../../utils/adminContact';

export interface FgAutomationStatusView {
  running: boolean;
  lastRunAt: string | null;
  authExpired: boolean;
  calendarScopeMissing: boolean;
  calendarError: string | null;
  /** Server menolak memberi kunci papan Portal FG. */
  boardKeyMissing?: boolean;
}

interface PhotographerTeamPanelProps {
  photographers: string[];
  profiles: PhotographerProfiles;
  isDriveConnected: boolean;
  driveUserEmail?: string | null;
  automationStatus: FgAutomationStatusView;
  onAddPhotographer: (name: string, profile?: PhotographerProfile) => boolean;
  onUpdatePhotographer: (oldName: string, newName: string) => boolean;
  onUpdatePhotographerProfile: (name: string, profile: PhotographerProfile) => void;
  onDeletePhotographer: (name: string) => void;
  onReconnectGoogle: () => void;
  onRunAutomationNow: () => void;
}

interface ProfileDraft {
  name: string;
  nickname: string;
  email: string;
  whatsapp: string;
  portal_password: string;
  calendar_enabled: boolean;
  fee_per_hour: string;
  half_hour_mode: 'percent_50' | 'fixed';
  fee_half_hour_fixed: string;
}

const emptyDraft: ProfileDraft = {
  name: '',
  nickname: '',
  email: '',
  whatsapp: '',
  portal_password: '',
  calendar_enabled: true,
  fee_per_hour: '',
  half_hour_mode: 'percent_50',
  fee_half_hour_fixed: ''
};

function getStoredFgPassword(profile?: PhotographerProfile): string {
  const raw = profile?.portal_password || profile?.password || '';
  return raw.trim();
}

function generateFgPassword(fgName: string, usedLower: Set<string>): string {
  const firstWord = (fgName || 'FG')
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9]/g, '');
  const base = firstWord
    ? firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase()
    : 'Fg';
  for (let i = 0; i < 40; i++) {
    const num = Math.floor(10 + Math.random() * 90);
    const candidate = `${base}${num}`;
    if (!usedLower.has(candidate.toLowerCase())) {
      usedLower.add(candidate.toLowerCase());
      return candidate;
    }
  }
  const fallback = `${base}${String(Date.now()).slice(-3)}`;
  usedLower.add(fallback.toLowerCase());
  return fallback;
}

function parseFeeNum(val: string): number {
  const n = Number(String(val || '').replace(/[^0-9]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function validateDraft(d: ProfileDraft): string | null {
  if (!d.name.trim()) return 'Photographer name cannot be empty.';
  if (d.email.trim() && !isValidEmail(d.email)) return 'The email format is not valid.';
  if (d.whatsapp.trim() && !isValidWhatsapp(d.whatsapp)) return 'The WhatsApp number must start with 08 (10–13 digits).';
  if (d.calendar_enabled && !d.email.trim()) return 'Fill in the photographer\'s email if the Google Calendar invite is on.';
  const hourly = parseFeeNum(d.fee_per_hour);
  if (hourly > 0 && d.half_hour_mode === 'fixed' && parseFeeNum(d.fee_half_hour_fixed) <= 0) {
    return 'Enter a fixed amount for 30-minute sessions (or choose 50% of the hourly rate).';
  }
  return null;
}

const inputClass =
  'px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] placeholder-[#435E7E] focus:outline-none focus:border-[#1C73E8] focus:bg-white';

const CalendarToggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
  checked,
  onChange
}) => (
  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[#435E7E] font-medium">
    <input
      type="checkbox"
      checked={checked}
      onChange={e => onChange(e.target.checked)}
      className="w-4 h-4 accent-[#1C73E8]"
    />
    <span>Send Google Calendar invite</span>
  </label>
);

export const PhotographerTeamPanel: React.FC<PhotographerTeamPanelProps> = ({
  photographers,
  profiles,
  isDriveConnected,
  driveUserEmail,
  automationStatus,
  onAddPhotographer,
  onUpdatePhotographer,
  onUpdatePhotographerProfile,
  onDeletePhotographer,
  onReconnectGoogle,
  onRunAutomationNow
}) => {
  const [newDraft, setNewDraft] = useState<ProfileDraft>(emptyDraft);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ProfileDraft>(emptyDraft);
  const [error, setError] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const [copiedPassFg, setCopiedPassFg] = useState<string | null>(null);
  const [generatedFeedback, setGeneratedFeedback] = useState<string | null>(null);

  const collectUsedPasswords = (excludeFg?: string): Set<string> => {
    const used = new Set<string>();
    for (const [fg, prof] of Object.entries(profiles)) {
      if (excludeFg && fg === excludeFg) continue;
      const p = getStoredFgPassword(prof);
      if (p) used.add(p.toLowerCase());
    }
    return used;
  };

  const missingPasswordFgs = photographers.filter(fg => !getStoredFgPassword(profiles[fg]));

  const handleGenerateAllMissing = () => {
    if (missingPasswordFgs.length === 0) return;
    const used = collectUsedPasswords();
    let count = 0;
    for (const fg of missingPasswordFgs) {
      const existing = profiles[fg] || {};
      const nextPass = generateFgPassword(fg, used);
      onUpdatePhotographerProfile(fg, {
        ...existing,
        portal_password: nextPass
      });
      count++;
    }
    setGeneratedFeedback(`${count} photographer portal password(s) created and ready to use.`);
    setTimeout(() => setGeneratedFeedback(null), 4000);
  };

  const handleGenerateSingle = (fg: string) => {
    const used = collectUsedPasswords(fg);
    const existing = profiles[fg] || {};
    const nextPass = generateFgPassword(fg, used);
    onUpdatePhotographerProfile(fg, {
      ...existing,
      portal_password: nextPass
    });
    setSavedName(fg);
    setTimeout(() => setSavedName(null), 2000);
  };

  const handleCopyPassword = async (fg: string, pass: string) => {
    try {
      await navigator.clipboard.writeText(pass);
    } catch {
      // Ignore clipboard denial
    }
    setCopiedPassFg(fg);
    setTimeout(() => {
      setCopiedPassFg(prev => (prev === fg ? null : prev));
    }, 2000);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const problem = validateDraft(newDraft);
    if (problem) {
      setError(problem);
      return;
    }
    const used = collectUsedPasswords();
    const finalPassword =
      newDraft.portal_password.trim() || generateFgPassword(newDraft.name, used);
    const feePerHour = parseFeeNum(newDraft.fee_per_hour);
    const ok = onAddPhotographer(newDraft.name, {
      nickname: newDraft.nickname.trim() || undefined,
      email: newDraft.email,
      whatsapp: newDraft.whatsapp,
      portal_password: finalPassword,
      calendar_enabled: newDraft.calendar_enabled,
      fee_per_hour: feePerHour,
      half_hour_mode: newDraft.half_hour_mode,
      fee_half_hour_fixed:
        newDraft.half_hour_mode === 'fixed' ? parseFeeNum(newDraft.fee_half_hour_fixed) : undefined
    });
    if (!ok) {
      setError('This photographer name is already on the official list.');
      return;
    }
    setNewDraft(emptyDraft);
  };

  const startEdit = (name: string) => {
    const p = profiles[name] || {};
    setEditingName(name);
    setEditDraft({
      name,
      nickname: p.nickname || '',
      email: p.email || '',
      whatsapp: p.whatsapp || '',
      portal_password: getStoredFgPassword(p),
      calendar_enabled: Boolean(p.calendar_enabled),
      fee_per_hour: p.fee_per_hour ? String(p.fee_per_hour) : '',
      half_hour_mode: p.half_hour_mode === 'fixed' ? 'fixed' : 'percent_50',
      fee_half_hour_fixed: p.fee_half_hour_fixed ? String(p.fee_half_hour_fixed) : ''
    });
    setError('');
  };

  const saveEdit = () => {
    if (!editingName) return;
    setError('');
    const problem = validateDraft(editDraft);
    if (problem) {
      setError(problem);
      return;
    }
    const newName = editDraft.name.trim();
    if (newName !== editingName && !onUpdatePhotographer(editingName, newName)) {
      setError('This photographer name is already in use.');
      return;
    }
    const feePerHour = parseFeeNum(editDraft.fee_per_hour);
    onUpdatePhotographerProfile(newName, {
      nickname: editDraft.nickname.trim() || undefined,
      email: editDraft.email,
      whatsapp: editDraft.whatsapp,
      portal_password: editDraft.portal_password.trim() || undefined,
      calendar_enabled: editDraft.calendar_enabled,
      fee_per_hour: feePerHour,
      half_hour_mode: editDraft.half_hour_mode,
      fee_half_hour_fixed:
        editDraft.half_hour_mode === 'fixed' ? parseFeeNum(editDraft.fee_half_hour_fixed) : undefined
    });
    setSavedName(newName);
    setTimeout(() => setSavedName(null), 2000);
    setEditingName(null);
  };

  const calendarUsers = photographers.filter(fg => profiles[fg]?.calendar_enabled && profiles[fg]?.email);
  const needsReconnect = automationStatus.authExpired || automationStatus.calendarScopeMissing;

  return (
    <div className="space-y-4 text-xs">
      {/* Status Google Calendar & otomatisasi FG */}
      <div className="p-4 bg-white border border-[#CFE3FA] rounded-2xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#0E2440] flex items-center gap-1.5">
              <CalendarCheck className="w-4 h-4 text-[#1458BA]" />
              Google Calendar &amp; RAW Checks
            </h3>
            <p className="text-[#435E7E] leading-relaxed max-w-xl">
              Photo session events and RAW upload tasks are created in the admin Google account's calendar
              {driveUserEmail ? ` (${driveUserEmail})` : ''}, then the photographer is invited by email. This runs automatically while the admin web is open and Google is connected; RAW folders are checked every 15 minutes.
            </p>
            <p className="text-[#6C86A6]">
              {calendarUsers.length} of {photographers.length} photographers get Calendar invites ·{' '}
              <span className="text-[#1458BA]">
                {photographers.length - missingPasswordFgs.length} of {photographers.length} photographers have a portal password
              </span>
              {automationStatus.lastRunAt
                ? ` · Last synced ${new Date(automationStatus.lastRunAt).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit'
                  })}.`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={onRunAutomationNow}
              disabled={!isDriveConnected || automationStatus.running}
              className="px-3 py-2 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#1458BA] font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${automationStatus.running ? 'animate-spin' : ''}`} />
              <span>{automationStatus.running ? 'Processing...' : 'Sync Now'}</span>
            </button>
            <button
              type="button"
              onClick={onReconnectGoogle}
              className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 ${
                needsReconnect || !isDriveConnected
                  ? 'bg-[#1C73E8] hover:bg-[#1458BA] text-white'
                  : 'bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#435E7E]'
              }`}
              title="Sign in to Google again to refresh the token & allow Calendar access"
            >
              <span>Reconnect Google</span>
            </button>
          </div>
        </div>

        {automationStatus.boardKeyMissing && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>
              The schedule wasn't sent to the Photographer Portal because the server didn't recognize the admin session. Sign out of the admin web, then sign in again with the admin Google account.
            </span>
          </div>
        )}
        {!isDriveConnected && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <span>
              Google is not connected. Calendar invites, RAW checks, and folder locking wait until the admin connects Google.
            </span>
          </div>
        )}
        {automationStatus.authExpired && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <span>
              The Google session has expired. Click <b>Reconnect Google</b>; the Calendar queue and RAW checks resume automatically.
            </span>
          </div>
        )}
        {automationStatus.calendarScopeMissing && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <span>
              The Google account hasn't allowed Calendar access. Click <b>Reconnect Google</b> then tick the Google Calendar permission on the consent screen.
            </span>
          </div>
        )}
        {automationStatus.calendarError && !automationStatus.calendarScopeMissing && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>Google Calendar: {automationStatus.calendarError}</span>
          </div>
        )}
      </div>

      {/* Daftar & form FG */}
      <div className="p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-4">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-600 rounded-xl">{error}</div>
        )}
        {generatedFeedback && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{generatedFeedback}</span>
          </div>
        )}

        <form onSubmit={handleAdd} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={newDraft.name}
              onChange={e => setNewDraft({ ...newDraft, name: e.target.value })}
              placeholder="Name (shown to clients)"
              className={inputClass}
            />
            <input
              type="text"
              value={newDraft.nickname}
              onChange={e => setNewDraft({ ...newDraft, nickname: e.target.value })}
              placeholder="Admin-only nickname (optional)"
              className={inputClass}
            />
            <input
              type="email"
              value={newDraft.email}
              onChange={e => setNewDraft({ ...newDraft, email: e.target.value })}
              placeholder="Photographer email (for Calendar)"
              className={inputClass}
            />
            <input
              type="tel"
              value={newDraft.whatsapp}
              onChange={e => setNewDraft({ ...newDraft, whatsapp: e.target.value })}
              placeholder="WhatsApp FG (08xx)"
              className={inputClass}
            />
            <input
              type="number"
              min={0}
              step={5000}
              value={newDraft.fee_per_hour}
              onChange={e => setNewDraft({ ...newDraft, fee_per_hour: e.target.value })}
              placeholder="Fee / Hour (Rp) · 0 = Owner"
              className={`${inputClass} font-mono`}
            />
          </div>

          {parseFeeNum(newDraft.fee_per_hour) > 0 && (
            <div className="p-3 bg-white border border-[#1C73E8]/30 rounded-xl flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-semibold text-[#1458BA]">
                30-Minute Session Rule:
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#0E2440]">
                <input
                  type="radio"
                  name="new-half-mode"
                  checked={newDraft.half_hour_mode === 'percent_50'}
                  onChange={() => setNewDraft({ ...newDraft, half_hour_mode: 'percent_50' })}
                  className="accent-[#1C73E8]"
                />
                <span>
                  50% of the hourly rate (Rp{' '}
                  {Math.round(parseFeeNum(newDraft.fee_per_hour) * 0.5).toLocaleString('id-ID')})
                </span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#0E2440]">
                <input
                  type="radio"
                  name="new-half-mode"
                  checked={newDraft.half_hour_mode === 'fixed'}
                  onChange={() => setNewDraft({ ...newDraft, half_hour_mode: 'fixed' })}
                  className="accent-[#1C73E8]"
                />
                <span>Fixed amount:</span>
              </label>
              {newDraft.half_hour_mode === 'fixed' && (
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={newDraft.fee_half_hour_fixed}
                  onChange={e => setNewDraft({ ...newDraft, fee_half_hour_fixed: e.target.value })}
                  placeholder="e.g. 150000"
                  className="w-36 px-2.5 py-1.5 bg-white border border-[#1C73E8]/50 rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                />
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <CalendarToggle
              checked={newDraft.calendar_enabled}
              onChange={v => setNewDraft({ ...newDraft, calendar_enabled: v })}
            />
            <div className="flex flex-wrap items-center gap-2">
              {missingPasswordFgs.length > 0 && (
                <button
                  type="button"
                  onClick={handleGenerateAllMissing}
                  className="px-3.5 py-2 rounded-xl font-semibold text-[#1458BA] bg-white hover:bg-[#EAF4FF] border border-[#1C73E8]/40 flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#1458BA]" />
                  <span>Generate Missing Passwords ({missingPasswordFgs.length})</span>
                </button>
              )}
              <button
                type="submit"
                className="px-4 py-2 rounded-xl font-bold text-white bg-[#1C73E8] hover:bg-[#1458BA] flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Photographer</span>
              </button>
            </div>
          </div>
        </form>

        {(() => {
          const sortedPhotographers = [...photographers].sort((a, b) => {
            const nameCmp = a.trim().localeCompare(b.trim(), 'id', { sensitivity: 'base' });
            if (nameCmp !== 0) return nameCmp;
            const emailA = (profiles[a]?.email || '').trim().toLowerCase();
            const emailB = (profiles[b]?.email || '').trim().toLowerCase();
            return emailA.localeCompare(emailB, 'id', { sensitivity: 'base' });
          });

          const tableColsClass =
            'md:grid md:grid-cols-[36px_minmax(105px,0.9fr)_minmax(95px,0.8fr)_minmax(150px,1.15fr)_minmax(110px,0.85fr)_minmax(130px,0.95fr)_minmax(130px,0.9fr)_128px_72px]';

          return (
            <div className="bg-white border border-[#CFE3FA] rounded-xl overflow-hidden">
              <div
                className={`hidden ${tableColsClass} items-center gap-2.5 px-4 py-3 bg-white border-b border-[#CFE3FA] text-[10.5px] font-medium tracking-wider uppercase text-[#6C86A6]`}
              >
                <span>No</span>
                <span>Photographer Name</span>
                <span>Nickname (admin only)</span>
                <span>Email</span>
                <span>WhatsApp</span>
                <span className="text-[#1458BA]">Fee / Hour</span>
                <span className="text-[#1458BA]">Password Portal FG</span>
                <span>Google Calendar</span>
                <span className="text-right">Actions</span>
              </div>

              <div className="divide-y divide-[#CFE3FA]/50">
                {sortedPhotographers.map((fg, idx) => {
                  const p = profiles[fg] || {};
                  const isEditing = editingName === fg;
                  const calendarOn = Boolean(p.calendar_enabled && p.email);
                  const hourlyFee = Math.max(0, Number(p.fee_per_hour || 0));
                  const fgPass = getStoredFgPassword(p);
                  const halfText =
                    hourlyFee > 0
                      ? p.half_hour_mode === 'fixed' && Number(p.fee_half_hour_fixed || 0) > 0
                        ? `30 mnt: Rp ${Number(p.fee_half_hour_fixed).toLocaleString('id-ID')}`
                        : `30 mnt: 50% (Rp ${Math.round(hourlyFee * 0.5).toLocaleString('id-ID')})`
                      : '';

                  if (isEditing) {
                    const editHourly = parseFeeNum(editDraft.fee_per_hour);
                    return (
                      <div key={fg} className="p-4 bg-white/70 space-y-2.5">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            value={editDraft.name}
                            onChange={e => setEditDraft({ ...editDraft, name: e.target.value })}
                            className={`w-full ${inputClass} border-[#1C73E8]`}
                            placeholder="Photographer name"
                          />
                          <input
                            type="text"
                            value={editDraft.nickname}
                            onChange={e => setEditDraft({ ...editDraft, nickname: e.target.value })}
                            className={`w-full ${inputClass}`}
                            placeholder="Admin-only nickname (optional)"
                          />
                          <input
                            type="email"
                            value={editDraft.email}
                            onChange={e => setEditDraft({ ...editDraft, email: e.target.value })}
                            className={`w-full ${inputClass}`}
                            placeholder="Email FG"
                          />
                          <input
                            type="tel"
                            value={editDraft.whatsapp}
                            onChange={e => setEditDraft({ ...editDraft, whatsapp: e.target.value })}
                            className={`w-full ${inputClass}`}
                            placeholder="WhatsApp FG (08xx)"
                          />
                          <input
                            type="number"
                            min={0}
                            step={5000}
                            value={editDraft.fee_per_hour}
                            onChange={e => setEditDraft({ ...editDraft, fee_per_hour: e.target.value })}
                            className={`w-full ${inputClass} font-mono`}
                            placeholder="Fee / Hour (Rp) · 0 = Owner"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editDraft.portal_password}
                              onChange={e =>
                                setEditDraft({ ...editDraft, portal_password: e.target.value })
                              }
                              className={`flex-1 min-w-0 ${inputClass} font-mono`}
                              placeholder="Password Portal FG"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const used = collectUsedPasswords(editingName || undefined);
                                setEditDraft(prev => ({
                                  ...prev,
                                  portal_password: generateFgPassword(prev.name || fg, used)
                                }));
                              }}
                              className="px-2.5 py-2 rounded-xl bg-white hover:bg-[#EAF4FF] border border-[#1C73E8]/40 text-[#1458BA] font-semibold shrink-0"
                              title="Generate a new random password"
                            >
                              Random
                            </button>
                          </div>
                        </div>

                        {editHourly > 0 && (
                          <div className="p-3 bg-white border border-[#1C73E8]/30 rounded-xl flex flex-wrap items-center gap-3">
                            <span className="text-[11px] font-semibold text-[#1458BA]">
                              30-Minute Session Rule:
                            </span>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#0E2440]">
                              <input
                                type="radio"
                                name={`edit-half-${fg}`}
                                checked={editDraft.half_hour_mode === 'percent_50'}
                                onChange={() => setEditDraft({ ...editDraft, half_hour_mode: 'percent_50' })}
                                className="accent-[#1C73E8]"
                              />
                              <span>
                                50% (Rp {Math.round(editHourly * 0.5).toLocaleString('id-ID')})
                              </span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#0E2440]">
                              <input
                                type="radio"
                                name={`edit-half-${fg}`}
                                checked={editDraft.half_hour_mode === 'fixed'}
                                onChange={() => setEditDraft({ ...editDraft, half_hour_mode: 'fixed' })}
                                className="accent-[#1C73E8]"
                              />
                              <span>Fixed amount:</span>
                            </label>
                            {editDraft.half_hour_mode === 'fixed' && (
                              <input
                                type="number"
                                min={0}
                                step={5000}
                                value={editDraft.fee_half_hour_fixed}
                                onChange={e =>
                                  setEditDraft({ ...editDraft, fee_half_hour_fixed: e.target.value })
                                }
                                placeholder="e.g. 150000"
                                className="w-36 px-2.5 py-1.5 bg-white border border-[#1C73E8]/50 rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                              />
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                          <CalendarToggle
                            checked={editDraft.calendar_enabled}
                            onChange={v => setEditDraft({ ...editDraft, calendar_enabled: v })}
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={saveEdit}
                              className="px-3 py-1.5 rounded-lg bg-[#1C73E8] text-white font-bold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingName(null)}
                              className="px-3 py-1.5 rounded-lg bg-white text-[#435E7E] border border-[#CFE3FA] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={fg}
                      className={`px-4 py-3 hover:bg-[#EAF4FF]/70 transition-colors flex flex-col ${tableColsClass} md:items-center gap-2 md:gap-2.5`}
                    >
                      <div className="flex items-center justify-between gap-3 md:col-span-2 min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-[#1458BA] font-mono tabular-nums text-xs md:w-[36px] md:shrink-0">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-[#0E2440] truncate">{fg}</span>
                            {savedName === fg && (
                              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 md:hidden">
                          <button
                            type="button"
                            onClick={() => startEdit(fg)}
                            className="p-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] text-[#1C73E8] border border-[#CFE3FA] cursor-pointer"
                            title="Edit photographer details"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePhotographer(fg)}
                            className="p-1.5 rounded-lg bg-white hover:bg-rose-100 text-[#435E7E] hover:text-rose-600 border border-[#CFE3FA]"
                            title="Delete Photographer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="min-w-0">
                        {p.nickname ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10.5px] font-medium text-indigo-700 truncate max-w-full">
                            {p.nickname}
                          </span>
                        ) : (
                          <span className="text-[#6C86A6]">-</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3 h-3 text-[#6C86A6] shrink-0" />
                        <span className="truncate">{p.email || 'No email yet'}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3 h-3 text-[#6C86A6] shrink-0" />
                        <span className="truncate">
                          {p.whatsapp ? formatWhatsappDisplay(p.whatsapp) : 'No WhatsApp yet'}
                        </span>
                      </div>

                      <div className="min-w-0">
                        {hourlyFee > 0 ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#1C73E8]/15 border border-[#1C73E8]/35 text-[#0E2440] font-mono font-semibold text-[11px]">
                              Rp {hourlyFee.toLocaleString('id-ID')}/hour
                            </span>
                            <div className="text-[10px] text-[#435E7E] truncate">{halfText}</div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EAF4FF] border border-[#CFE3FA] text-[#435E7E] text-[10.5px] font-medium">
                            Owner / Rp 0
                          </span>
                        )}
                      </div>

                      <div className="min-w-0">
                        {fgPass ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-white border border-[#CFE3FA] font-mono font-semibold text-[11px] text-[#0E2440]">
                              {fgPass}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyPassword(fg, fgPass)}
                              title={`Copy password ${fg}`}
                              className="p-1 rounded-md bg-white hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#435E7E] hover:text-[#0E2440] transition-colors"
                            >
                              {copiedPassFg === fg ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleGenerateSingle(fg)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1C73E8]/15 hover:bg-[#1458BA]/25 border border-[#1C73E8]/40 text-[10.5px] font-semibold text-[#1458BA] transition-colors"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Generate</span>
                          </button>
                        )}
                      </div>

                      <div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${
                            calendarOn
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                              : 'bg-white border-[#CFE3FA] text-[#6C86A6]'
                          }`}
                        >
                          {calendarOn ? <CalendarCheck className="w-3 h-3" /> : <CalendarOff className="w-3 h-3" />}
                          {calendarOn ? 'Invite on' : 'Portal & WA only'}
                        </span>
                      </div>

                      <div className="hidden md:flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(fg)}
                          className="p-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] text-[#1C73E8] border border-[#CFE3FA] cursor-pointer"
                          title="Edit photographer details"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePhotographer(fg)}
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-100 text-[#435E7E] hover:text-rose-600 border border-[#CFE3FA]"
                          title="Delete Photographer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
