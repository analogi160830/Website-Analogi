import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarOff,
  Check,
  Edit3,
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
  email: string;
  whatsapp: string;
  calendar_enabled: boolean;
}

const emptyDraft: ProfileDraft = { name: '', email: '', whatsapp: '', calendar_enabled: true };

function validateDraft(d: ProfileDraft): string | null {
  if (!d.name.trim()) return 'Nama fotografer tidak boleh kosong.';
  if (d.email.trim() && !isValidEmail(d.email)) return 'Format email belum benar.';
  if (d.whatsapp.trim() && !isValidWhatsapp(d.whatsapp)) return 'Nomor WhatsApp harus diawali 08 (10–13 digit).';
  if (d.calendar_enabled && !d.email.trim()) return 'Isi email FG bila undangan Google Calendar diaktifkan.';
  return null;
}

const inputClass =
  'px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] placeholder-[#7F98B5] focus:outline-none focus:border-[#1C73E8] focus:bg-white';

const CalendarToggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
  checked,
  onChange
}) => (
  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[#16529A] font-medium">
    <input
      type="checkbox"
      checked={checked}
      onChange={e => onChange(e.target.checked)}
      className="w-4 h-4 accent-[#1C73E8]"
    />
    <span>Kirim undangan Google Calendar</span>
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

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const problem = validateDraft(newDraft);
    if (problem) {
      setError(problem);
      return;
    }
    const ok = onAddPhotographer(newDraft.name, {
      email: newDraft.email,
      whatsapp: newDraft.whatsapp,
      calendar_enabled: newDraft.calendar_enabled
    });
    if (!ok) {
      setError('Nama fotografer sudah terdaftar di daftar resmi.');
      return;
    }
    setNewDraft(emptyDraft);
  };

  const startEdit = (name: string) => {
    const p = profiles[name] || {};
    setEditingName(name);
    setEditDraft({
      name,
      email: p.email || '',
      whatsapp: p.whatsapp || '',
      calendar_enabled: Boolean(p.calendar_enabled)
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
      setError('Nama fotografer tersebut sudah digunakan.');
      return;
    }
    onUpdatePhotographerProfile(newName, {
      email: editDraft.email,
      whatsapp: editDraft.whatsapp,
      calendar_enabled: editDraft.calendar_enabled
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
      <div className="p-4 bestari-glass rounded-2xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#0E2440] flex items-center gap-1.5">
              <CalendarCheck className="w-4 h-4 text-[#1C73E8]" />
              Google Calendar &amp; Pengecekan RAW
            </h3>
            <p className="text-[#435E7E] leading-relaxed max-w-xl">
              Acara sesi foto dan tugas upload RAW dibuat di kalender akun Google admin
              {driveUserEmail ? ` (${driveUserEmail})` : ''}, lalu FG diundang lewat emailnya. Berjalan
              otomatis selama web admin terbuka dan Google terhubung; folder RAW dicek tiap 15 menit.
            </p>
            <p className="text-[#6C86A6]">
              {calendarUsers.length} dari {photographers.length} FG menerima undangan Calendar.
              {automationStatus.lastRunAt
                ? ` Terakhir berjalan ${new Date(automationStatus.lastRunAt).toLocaleTimeString('id-ID', {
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
              className="px-3 py-2 rounded-xl bg-[#EAF4FF] hover:bg-[#D8ECFF] border border-[#BFDDFB] text-[#1458BA] font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${automationStatus.running ? 'animate-spin' : ''}`} />
              <span>{automationStatus.running ? 'Memproses...' : 'Sinkron Sekarang'}</span>
            </button>
            <button
              type="button"
              onClick={onReconnectGoogle}
              className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer ${
                needsReconnect || !isDriveConnected
                  ? 'bg-[#1C73E8] hover:bg-[#1458BA] text-white shadow-sm'
                  : 'bg-white/90 hover:bg-white border border-[#CFE3FA] text-[#435E7E]'
              }`}
              title="Login ulang Google untuk memperbarui token & menyetujui izin Calendar"
            >
              <span>Hubungkan Ulang Google</span>
            </button>
          </div>
        </div>

        {automationStatus.boardKeyMissing && (
          <div className="p-3 bg-rose-50/90 border border-rose-200 rounded-xl text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>
              Jadwal belum terkirim ke Portal FG karena server tidak mengenali sesi admin. Klik tombol keluar
              (logout) di web admin, lalu login lagi dengan Google admin.
            </span>
          </div>
        )}
        {!isDriveConnected && (
          <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-xl text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <span>
              Google belum terhubung. Undangan Calendar, pengecekan RAW, dan penguncian folder menunggu sampai
              admin menghubungkan Google.
            </span>
          </div>
        )}
        {automationStatus.authExpired && (
          <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-xl text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <span>
              Sesi Google sudah kedaluwarsa. Klik <b>Hubungkan Ulang Google</b>; antrean Calendar dan cek RAW
              akan dilanjutkan otomatis.
            </span>
          </div>
        )}
        {automationStatus.calendarScopeMissing && (
          <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-xl text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <span>
              Akun Google belum memberi izin Calendar. Klik <b>Hubungkan Ulang Google</b> lalu centang izin
              Google Calendar pada halaman persetujuan.
            </span>
          </div>
        )}
        {automationStatus.calendarError && !automationStatus.calendarScopeMissing && (
          <div className="p-3 bg-rose-50/90 border border-rose-200 rounded-xl text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>Google Calendar: {automationStatus.calendarError}</span>
          </div>
        )}
      </div>

      {/* Daftar & form FG */}
      <div className="p-5 bestari-glass rounded-2xl space-y-4">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-medium">{error}</div>
        )}

        <form onSubmit={handleAdd} className="space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={newDraft.name}
              onChange={e => setNewDraft({ ...newDraft, name: e.target.value })}
              placeholder="Nama fotografer baru"
              className={inputClass}
            />
            <input
              type="email"
              value={newDraft.email}
              onChange={e => setNewDraft({ ...newDraft, email: e.target.value })}
              placeholder="Email FG (untuk Calendar)"
              className={inputClass}
            />
            <input
              type="tel"
              value={newDraft.whatsapp}
              onChange={e => setNewDraft({ ...newDraft, whatsapp: e.target.value })}
              placeholder="WhatsApp FG (08xx)"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <CalendarToggle
              checked={newDraft.calendar_enabled}
              onChange={v => setNewDraft({ ...newDraft, calendar_enabled: v })}
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl font-bold text-white bg-[#1C73E8] hover:bg-[#1458BA] flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah FG</span>
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {photographers.map((fg, idx) => {
            const p = profiles[fg] || {};
            const isEditing = editingName === fg;
            const calendarOn = Boolean(p.calendar_enabled && p.email);
            return (
              <div key={fg} className="p-3.5 bg-[#F4F9FF]/85 border border-[#D4E6FA] rounded-xl space-y-2">
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={editDraft.name}
                      onChange={e => setEditDraft({ ...editDraft, name: e.target.value })}
                      className={`w-full ${inputClass} border-[#1C73E8]`}
                      placeholder="Nama fotografer"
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
                    <CalendarToggle
                      checked={editDraft.calendar_enabled}
                      onChange={v => setEditDraft({ ...editDraft, calendar_enabled: v })}
                    />
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="px-3 py-1.5 rounded-lg bg-[#1C73E8] text-white font-bold cursor-pointer"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingName(null)}
                        className="px-3 py-1.5 rounded-lg bg-white text-[#435E7E] border border-[#CFE3FA] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[#1C73E8] font-mono tabular-nums font-bold shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span className="font-semibold text-[#0E2440] truncate">{fg}</span>
                        {savedName === fg && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(fg)}
                          className="p-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] text-[#1C73E8] border border-[#CFE3FA] cursor-pointer"
                          title="Edit data fotografer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePhotographer(fg)}
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-[#6C86A6] hover:text-rose-600 border border-[#CFE3FA] cursor-pointer"
                          title="Hapus FG"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="pl-7 space-y-1 text-[#435E7E]">
                      <div className="flex items-center gap-1.5 truncate">
                        <Mail className="w-3 h-3 text-[#6C86A6] shrink-0" />
                        <span className="truncate">{p.email || 'Email belum diisi'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3 h-3 text-[#6C86A6] shrink-0" />
                        <span>{p.whatsapp ? formatWhatsappDisplay(p.whatsapp) : 'WhatsApp belum diisi'}</span>
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                          calendarOn
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-white border-[#D4E6FA] text-[#6C86A6]'
                        }`}
                      >
                        {calendarOn ? <CalendarCheck className="w-3 h-3" /> : <CalendarOff className="w-3 h-3" />}
                        {calendarOn ? 'Undangan Calendar aktif' : 'Tanpa Calendar (portal & WA)'}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
