import React, { useEffect, useState } from 'react';
import { Sparkles, Plus, Trash2, RefreshCw, CheckCircle2 } from 'lucide-react';
import type { ChatbotDoubtLog, ChatbotFaqItem } from '../../types';
import { supabase } from '../../lib/supabase';

export const ChatbotFaqLogPanel: React.FC = () => {
  const [doubtLogs, setDoubtLogs] = useState<ChatbotDoubtLog[]>([]);
  const [customFaqs, setCustomFaqs] = useState<ChatbotFaqItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [draftQuestion, setDraftQuestion] = useState('');
  const [draftAnswer, setDraftAnswer] = useState('');
  const [draftKeywords, setDraftKeywords] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        headers.Authorization = `Bearer ${data.session.access_token}`;
      }
    }
    return headers;
  };

  const loadLogs = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/chatbot-logs', {
        headers,
        credentials: 'include'
      });
      if (!res.ok) {
        setErrorMsg(`Unable to load chatbot logs (HTTP ${res.status}).`);
        return;
      }
      const data = (await res.json()) as {
        doubtLogs?: ChatbotDoubtLog[];
        customFaqs?: ChatbotFaqItem[];
      };
      setDoubtLogs(Array.isArray(data.doubtLogs) ? data.doubtLogs : []);
      setCustomFaqs(Array.isArray(data.customFaqs) ? data.customFaqs : []);
    } catch {
      setErrorMsg('Failed to contact server for chatbot logs.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftQuestion.trim() || !draftAnswer.trim() || isSaving) return;
    setIsSaving(true);
    setErrorMsg('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/chatbot-promote-faq', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          logId: promotingId || undefined,
          question: draftQuestion.trim(),
          answer: draftAnswer.trim(),
          keywords: draftKeywords
        })
      });
      if (!res.ok) {
        setErrorMsg('Failed to save custom FAQ.');
        return;
      }
      const data = (await res.json()) as {
        doubtLogs?: ChatbotDoubtLog[];
        customFaqs?: ChatbotFaqItem[];
      };
      setDoubtLogs(Array.isArray(data.doubtLogs) ? data.doubtLogs : doubtLogs);
      setCustomFaqs(Array.isArray(data.customFaqs) ? data.customFaqs : customFaqs);
      setPromotingId(null);
      setDraftQuestion('');
      setDraftAnswer('');
      setDraftKeywords('');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/chatbot-logs/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
        credentials: 'include'
      });
      if (res.ok) {
        setDoubtLogs(prev => prev.filter(l => l.id !== id));
      }
    } catch {
      // ignore delete error
    }
  };

  return (
    <div className="rounded-3xl bg-white/85 backdrop-blur-md border border-[#CBE2FA] p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[#EBF5FF] border border-[#CBE2FA] flex items-center justify-center text-[#1C73E8]">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#0E2440]">Client Portal Chatbot &amp; FAQ Log</h3>
            <p className="text-xs text-[#5B7A9E]">
              Review unanswered client questions and promote them into 0-token instant FAQs.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F5FAFF] hover:bg-[#EBF5FF] border border-[#CBE2FA] text-xs font-semibold text-[#1458BA] transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
          {errorMsg}
        </div>
      )}

      {/* Add / Promote FAQ Form */}
      <form onSubmit={e => void handleSaveFaq(e)} className="p-4 rounded-2xl bg-[#F5FAFF] border border-[#CBE2FA] space-y-2.5">
        <div className="text-xs font-bold text-[#0E2440]">
          {promotingId ? 'Promote Question to Custom FAQ' : 'Add Custom Instant FAQ'}
        </div>
        <input
          value={draftQuestion}
          onChange={e => setDraftQuestion(e.target.value)}
          placeholder="Client question (e.g. Can I bring props to the session?)"
          className="w-full h-9 px-3 rounded-xl bg-white border border-[#CBE2FA] text-xs text-[#0E2440] placeholder:text-[#8AA2BE] focus:outline-none focus:ring-2 focus:ring-[#1C73E8]/25"
        />
        <textarea
          value={draftAnswer}
          onChange={e => setDraftAnswer(e.target.value)}
          rows={2}
          placeholder="Concise answer shown immediately to clients..."
          className="w-full p-3 rounded-xl bg-white border border-[#CBE2FA] text-xs text-[#0E2440] placeholder:text-[#8AA2BE] focus:outline-none focus:ring-2 focus:ring-[#1C73E8]/25"
        />
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={draftKeywords}
            onChange={e => setDraftKeywords(e.target.value)}
            placeholder="Keywords (comma separated, optional)"
            className="flex-1 h-9 px-3 rounded-xl bg-white border border-[#CBE2FA] text-xs text-[#0E2440] placeholder:text-[#8AA2BE] focus:outline-none focus:ring-2 focus:ring-[#1C73E8]/25"
          />
          <button
            type="submit"
            disabled={isSaving || !draftQuestion.trim() || !draftAnswer.trim()}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white text-xs font-bold transition-colors disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" />
            Save FAQ
          </button>
        </div>
      </form>

      {/* Doubt Log */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-[#0E2440]">
          Low-Confidence Questions ({doubtLogs.length})
        </div>
        {doubtLogs.length === 0 ? (
          <div className="text-xs text-[#6C86A6] bg-[#FBFDFF] border border-[#E4EFFB] rounded-xl px-3.5 py-3">
            No logged questions yet. Unmatched client chatbot questions will appear here.
          </div>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {doubtLogs.map(log => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white border border-[#DCEBFB]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#0E2440]">{log.question}</div>
                  <div className="text-[10px] text-[#6C86A6] mt-0.5">
                    Score {log.top_score} · {log.reason === 'ambiguous_tie' ? 'Ambiguous' : 'Low match'}
                    {log.ai_answered ? ' · Answered by AI' : ''}
                    {log.promoted_faq_id ? ' · Promoted' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {log.promoted_faq_id ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      Done
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPromotingId(log.id);
                        setDraftQuestion(log.question);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#EBF5FF] hover:bg-[#D9ECFF] text-[#1458BA] text-[10px] font-semibold"
                    >
                      Make FAQ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteLog(log.id)}
                    aria-label="Delete log"
                    className="p-1.5 rounded-lg text-[#6C86A6] hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Custom FAQs */}
      {customFaqs.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-[#E4EFFB]">
          <div className="text-xs font-bold text-[#0E2440]">Custom FAQs ({customFaqs.length})</div>
          <div className="space-y-1.5">
            {customFaqs.map(f => (
              <div key={f.id} className="px-3.5 py-2 rounded-xl bg-[#F5FAFF] border border-[#DCEBFB]">
                <div className="text-xs font-semibold text-[#0E2440]">{f.question}</div>
                <div className="text-[11px] text-[#435E7E] mt-0.5">{f.answer}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
