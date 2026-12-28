import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ClipboardPaste,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send
} from 'lucide-react';
import type { BookingRequest, PackagePlan, Region } from '../../types';
import { formatRupiah } from '../../utils/formatters';
import {
  matchPackageForRegion,
  parseBookingChatBatch,
  type ParsedBookingDraft
} from '../../utils/bookingChatParser';
import { submitPublicBookingToSupabase } from '../../services/supabaseSync';
import { INITIAL_PACKAGES } from '../../services/mockData';
import { supabase } from '../../lib/supabase';

interface SecretChatImportModalProps {
  isOpen: boolean;
  initialPackages?: PackagePlan[];
  onClose: () => void;
}

export const SecretChatImportModal: React.FC<SecretChatImportModalProps> = ({
  isOpen,
  initialPackages = [],
  onClose
}) => {
  const [packages, setPackages] = useState<PackagePlan[]>(
    initialPackages.length > 0 ? initialPackages : INITIAL_PACKAGES
  );
  const [rawText, setRawText] = useState('');
  const [drafts, setDrafts] = useState<ParsedBookingDraft[]>([]);
  const [isSubmittingAll, setIsSubmittingAll] = useState(false);
  const [globalMsg, setGlobalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    if (initialPackages.length > 0) {
      setPackages(initialPackages);
    }
    void (async () => {
      try {
        if (supabase) {
          const { data } = await supabase.from('packages').select('*').eq('is_active', true);
          if (active && Array.isArray(data) && data.length > 0) {
            setPackages(data as PackagePlan[]);
            return;
          }
        }
        const res = await fetch('/api/public/catalog').catch(() => null);
        if (!active || !res || !res.ok) return;
        const data = (await res.json().catch(() => null)) as { packages?: PackagePlan[] } | null;
        if (Array.isArray(data?.packages) && data.packages.length > 0) {
          setPackages(data.packages);
        }
      } catch {
        // Keep current packages fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [isOpen, initialPackages]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmittingAll) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmittingAll, onClose]);

  const handleRawTextChange = (nextText: string) => {
    setRawText(nextText);
    setGlobalMsg(null);
    if (!nextText.trim()) {
      setDrafts([]);
      return;
    }
    setDrafts(parseBookingChatBatch(nextText, packages));
  };

  const handlePasteFromClipboard = async () => {
    setGlobalMsg(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && clip.trim()) {
        handleRawTextChange(rawText.trim() ? `${rawText.trim()}\n\n${clip.trim()}` : clip.trim());
      } else {
        setGlobalMsg({ type: 'err', text: 'Clipboard is empty. Copy a WhatsApp booking message first.' });
      }
    } catch {
      setGlobalMsg({
        type: 'err',
        text: 'Clipboard access blocked by browser. Paste directly into the text box (Ctrl+V).'
      });
    }
  };

  const patchDraft = (id: string, patch: Partial<ParsedBookingDraft>) => {
    setDrafts(prev =>
      prev.map(d => {
        if (d.id !== id) return d;
        const next: ParsedBookingDraft = { ...d, ...patch, errorMsg: undefined };
        if (patch.region && patch.region !== d.region) {
          next.packageId = matchPackageForRegion(d.packageQuery, patch.region, packages);
          next.regionDetected = 'auto';
        }
        return next;
      })
    );
  };

  const removeDraft = (id: string) => {
    setDrafts(prev => prev.filter(d => d.id !== id));
  };

  const readyCount = useMemo(
    () => drafts.filter(d => d.status === 'ready' || d.status === 'error').length,
    [drafts]
  );

  const submitSingleDraft = async (draft: ParsedBookingDraft): Promise<boolean> => {
    const selectedPkg = packages.find(p => p.id === draft.packageId) || packages[0];
    if (!draft.clientName.trim() || !draft.phone.trim() || !selectedPkg) {
      patchDraft(draft.id, {
        status: 'error',
        errorMsg: 'Name, phone number, and package are required.'
      });
      return false;
    }

    patchDraft(draft.id, { status: 'sending', errorMsg: undefined });

    const reqId = `REQ-CHAT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const bookingPayload: BookingRequest = {
      id: reqId,
      client_name: draft.clientName.trim(),
      phone: draft.phone.trim(),
      email: draft.email?.trim() || undefined,
      instagram: draft.instagram?.trim() || undefined,
      campus: draft.campus.trim() || '-',
      region: draft.region,
      package_id: selectedPkg.id,
      package_name: selectedPkg.name,
      package_price: selectedPkg.price,
      total_price: selectedPkg.price,
      selected_addons: [],
      photo_date: draft.photoDate || undefined,
      session_time: draft.sessionTime.trim() || undefined,
      photo_location: draft.photoLocation.trim() || undefined,
      notes: draft.notes.trim() || undefined,
      dp_verified: false,
      warning_duplicate: false,
      status: 'new',
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
    };

    let saved = false;
    let lastError = '';

    try {
      await submitPublicBookingToSupabase(bookingPayload);
      saved = true;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Supabase insert failed';
    }

    if (!saved) {
      try {
        const res = await fetch('/api/public/booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bookingPayload)
        });
        if (res.ok) {
          saved = true;
        } else {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          lastError = data?.error || `HTTP ${res.status}`;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : lastError || 'Network error';
      }
    }

    if (saved) {
      patchDraft(draft.id, { status: 'saved', errorMsg: undefined });
      return true;
    }

    patchDraft(draft.id, { status: 'error', errorMsg: lastError || 'Failed to save booking.' });
    return false;
  };

  const handleSubmitAll = async () => {
    const queue = drafts.filter(d => d.status === 'ready' || d.status === 'error');
    if (queue.length === 0 || isSubmittingAll) return;

    setIsSubmittingAll(true);
    setGlobalMsg(null);
    let okCount = 0;
    for (const draft of queue) {
      const ok = await submitSingleDraft(draft);
      if (ok) okCount += 1;
    }
    setIsSubmittingAll(false);
    setGlobalMsg({
      type: okCount === queue.length ? 'ok' : 'err',
      text: `Saved ${okCount} of ${queue.length} booking request(s) to Admin Inbox.`
    });
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0E2440]/45 backdrop-blur-xs p-3 sm:p-6"
      onClick={() => !isSubmittingAll && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick WhatsApp Chat Booking Import"
        className="w-full max-w-3xl max-h-[90vh] bg-white border border-[#CBE2FA] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#1C73E8] to-[#5AA8F5] text-white flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-sm sm:text-base font-bold">Quick WhatsApp Booking Import</h2>
            <p className="text-[11px] text-white/85">
              Paste one or more formatted WhatsApp booking chats to send straight to Admin Inbox.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmittingAll}
            onClick={onClose}
            aria-label="Close import modal"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F7FAFF]">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#0E2440]">Raw WhatsApp Chat</label>
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CBE2FA] text-[11px] font-semibold text-[#1458BA] hover:bg-[#EBF5FF] transition-colors"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Paste Clipboard
              </button>
            </div>
            <textarea
              value={rawText}
              onChange={e => handleRawTextChange(e.target.value)}
              rows={5}
              placeholder={'Name: Budi Santoso\nCampus: Universitas Brawijaya\nPhoto Date: 12 Mei 2027\nTime: 08:00 - 09:00\nLocation: Samantha Krida\nPackage: Silver\nPhone: 081234567890\nEmail: budi@gmail.com\nIG: @budi.s'}
              className="w-full p-3 rounded-xl bg-white border border-[#CBE2FA] text-xs text-[#0E2440] placeholder:text-[#8AA2BE] focus:outline-none focus:ring-2 focus:ring-[#1C73E8]/30 focus:border-[#1C73E8] font-mono"
            />
          </div>

          {globalMsg && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                globalMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {globalMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{globalMsg.text}</span>
            </div>
          )}

          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-bold text-[#0E2440]">
                Parsed Bookings ({drafts.length})
              </div>
              {drafts.map(draft => {
                const regionPkgs = packages.filter(p => p.is_active !== false && p.region === draft.region);
                const pkgOptions = regionPkgs.length > 0 ? regionPkgs : packages;
                return (
                  <div
                    key={draft.id}
                    className="p-3.5 rounded-2xl bg-white border border-[#CBE2FA] shadow-xs space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#0E2440]">
                          {draft.clientName || 'Unnamed Client'}
                        </span>
                        {draft.status === 'saved' && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Saved
                          </span>
                        )}
                        {draft.status === 'sending' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EBF5FF] text-[#1458BA] text-[10px] font-bold">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Sending
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isSubmittingAll || draft.status === 'saved'}
                        onClick={() => removeDraft(draft.id)}
                        className="p-1.5 rounded-lg text-[#6C86A6] hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                        aria-label="Remove draft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                      <input
                        value={draft.clientName}
                        onChange={e => patchDraft(draft.id, { clientName: e.target.value })}
                        placeholder="Client Name"
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440]"
                      />
                      <input
                        value={draft.phone}
                        onChange={e => patchDraft(draft.id, { phone: e.target.value })}
                        placeholder="Phone / WhatsApp"
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440]"
                      />
                      <input
                        value={draft.email}
                        onChange={e => patchDraft(draft.id, { email: e.target.value })}
                        placeholder="Email (optional)"
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440]"
                      />
                      <input
                        value={draft.campus}
                        onChange={e => patchDraft(draft.id, { campus: e.target.value })}
                        placeholder="Campus"
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440]"
                      />
                      <input
                        type="date"
                        value={draft.photoDate}
                        onChange={e => patchDraft(draft.id, { photoDate: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440]"
                      />
                      <input
                        value={draft.sessionTime}
                        onChange={e => patchDraft(draft.id, { sessionTime: e.target.value })}
                        placeholder="Session Time"
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440]"
                      />
                      <select
                        value={draft.region}
                        onChange={e => patchDraft(draft.id, { region: e.target.value as Region })}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440]"
                      >
                        <option value="malang">Malang</option>
                        <option value="surabaya">Surabaya</option>
                      </select>
                      <select
                        value={draft.packageId}
                        onChange={e => patchDraft(draft.id, { packageId: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E9FC] bg-[#FBFDFF] text-[#0E2440] sm:col-span-2"
                      >
                        {pkgOptions.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatRupiah(p.price)})
                          </option>
                        ))}
                      </select>
                    </div>

                    {draft.errorMsg && (
                      <div className="text-[11px] font-medium text-rose-600">{draft.errorMsg}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-white border-t border-[#E4EFFB] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={isSubmittingAll}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#CBE2FA] text-xs font-semibold text-[#435E7E] hover:bg-[#F5FAFF]"
          >
            Close
          </button>
          <button
            type="button"
            disabled={isSubmittingAll || readyCount === 0}
            onClick={() => void handleSubmitAll()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white text-xs font-bold transition-colors disabled:opacity-45"
          >
            {isSubmittingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Submit {readyCount > 0 ? `${readyCount} Booking(s)` : 'All'}
          </button>
        </div>
      </div>
    </div>
  );
};
