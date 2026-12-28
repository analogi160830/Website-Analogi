import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, Sparkles, X, CheckCircle2 } from 'lucide-react';
import type { ClientBooking } from '../../types';
import { evaluateFaqConfidence } from '../../services/chatbotEngine';
import { useAdminWhatsapp } from '../../utils/adminContact';
import { buildWhatsAppLink } from '../../utils/formatters';
import { BRAND } from '../../config/brand';

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  source?: 'faq' | 'ai' | 'fallback';
  score?: number;
  time: string;
}

interface ClientChatbotDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  client?: ClientBooking | null;
}

const QUICK_FAQ_CHIPS = [
  'Bagaimana cara memilih foto?',
  'Berapa lama link Drive aktif?',
  'Kapan fotoku siap?',
  'Bagaimana cara melunasi?'
];

const formatTimeNow = () =>
  new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

export const ClientChatbotDrawer: React.FC<ClientChatbotDrawerProps> = ({
  isOpen,
  onClose,
  client
}) => {
  const adminWa = useAdminWhatsapp();
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [aiRemaining, setAiRemaining] = useState<number>(5);
  const [sessionId] = useState(() => `sess-${Math.random().toString(36).slice(2, 10)}`);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'bot',
      source: 'faq',
      text: `Hai! Pilih topik cepat di atas atau tanyakan apa saja soal jadwal sesi, galeri pemilihan foto, atau masa aktif Google Drive.`,
      time: formatTimeNow()
    }
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  if (!isOpen) return null;

  const sendQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      time: formatTimeNow()
    };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsSending(true);

    try {
      const clientContext = client
        ? {
            client_name: client.client_name,
            order_id: client.order_id,
            status: client.status,
            photo_date: client.photo_date,
            package_name: client.package_name,
            payment_status: client.payment_status
          }
        : undefined;

      const res = await fetch('/api/portal/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ question: trimmed, sessionId, clientContext })
      });

      if (res.ok) {
        const data = (await res.json()) as {
          source?: 'faq' | 'ai' | 'fallback';
          score?: number;
          answer?: string;
          aiRemaining?: number;
        };
        if (typeof data.aiRemaining === 'number') {
          setAiRemaining(data.aiRemaining);
        }
        setMessages(prev => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: 'bot',
            source: data.source || 'faq',
            score: data.score,
            text:
              data.answer ||
              'Silakan ketuk tombol WhatsApp Admin di bawah supaya tim kami bisa langsung membantu.',
            time: formatTimeNow()
          }
        ]);
        return;
      }

      // Offline/static fallback: run 0-token FAQ engine locally in the browser
      const localEval = evaluateFaqConfidence(trimmed);
      setMessages(prev => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          source: localEval.matched ? 'faq' : 'fallback',
          score: localEval.topScore,
          text:
            localEval.matched && localEval.topFaq
              ? localEval.topFaq.answer
              : 'Asisten sedang tidak bisa dihubungi. Silakan chat Admin lewat WhatsApp di bawah.',
          time: formatTimeNow()
        }
      ]);
    } catch {
      const localEval = evaluateFaqConfidence(trimmed);
      setMessages(prev => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          source: localEval.matched ? 'faq' : 'fallback',
          score: localEval.topScore,
          text:
            localEval.matched && localEval.topFaq
              ? localEval.topFaq.answer
              : 'Koneksi bermasalah saat mengirim pesan. Ketuk WhatsApp Admin di bawah untuk bantuan cepat.',
          time: formatTimeNow()
        }
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const waPrefill = client
    ? `Halo Admin ${BRAND.name}, saya butuh bantuan untuk pesanan ${client.order_id} (${client.client_name}).`
    : `Halo Admin ${BRAND.name}, saya butuh bantuan soal Portal Klien.`;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:justify-end bg-[#0E2440]/35 backdrop-blur-xs p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Asisten Portal Klien"
        className="w-full sm:w-[400px] h-[82vh] sm:h-[600px] max-h-[90vh] bg-white border border-[#CBE2FA] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-[#1C73E8] to-[#5AA8F5] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold leading-tight">Asisten {BRAND.shortName}</h3>
              <p className="text-[11px] text-white/85">FAQ instan · sisa {aiRemaining} jawaban AI</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup asisten"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick FAQ chips */}
        <div className="px-3.5 py-2.5 border-b border-[#E4EFFB] bg-[#F5FAFF] flex gap-1.5 overflow-x-auto shrink-0">
          {QUICK_FAQ_CHIPS.map(chip => (
            <button
              key={chip}
              type="button"
              disabled={isSending}
              onClick={() => void sendQuestion(chip)}
              className="whitespace-nowrap px-2.5 py-1.5 rounded-full bg-white border border-[#CBE2FA] text-[11px] font-semibold text-[#1458BA] hover:bg-[#EBF5FF] transition-colors disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 bg-[#FBFDFF]">
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                  msg.role === 'user'
                    ? 'bg-[#1C73E8] text-white rounded-br-sm'
                    : 'bg-white border border-[#D8E9FC] text-[#0E2440] rounded-bl-sm'
                }`}
              >
                {msg.role === 'bot' && msg.source && (
                  <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[#5B7A9E]">
                    {msg.source === 'faq' ? (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                        <span>FAQ instan</span>
                      </>
                    ) : msg.source === 'ai' ? (
                      <>
                        <Sparkles className="w-3 h-3 text-[#1C73E8]" />
                        <span>Jawaban AI</span>
                      </>
                    ) : (
                      <>
                        <MessageCircle className="w-3 h-3 text-amber-500" />
                        <span>Perlu bantuan admin</span>
                      </>
                    )}
                  </div>
                )}
                <p className="whitespace-pre-line">{msg.text}</p>
              </div>
              <span className="mt-1 px-1 text-[10px] text-[#7D97B6]">{msg.time}</span>
            </div>
          ))}
          {isSending && (
            <div className="flex items-start">
              <div className="px-3.5 py-2 rounded-2xl bg-white border border-[#D8E9FC] text-xs text-[#5B7A9E]">
                Mencari jawaban…
              </div>
            </div>
          )}
          <div ref={listEndRef} />
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-[#E4EFFB] bg-white space-y-2 shrink-0">
          <form
            onSubmit={e => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Tanya soal jadwal, Drive, pembayaran…"
              className="flex-1 h-10 px-3.5 rounded-xl bg-[#F5FAFF] border border-[#CBE2FA] text-xs text-[#0E2440] placeholder:text-[#8AA2BE] focus:outline-none focus:ring-2 focus:ring-[#1C73E8]/30 focus:border-[#1C73E8]"
            />
            <button
              type="submit"
              disabled={isSending || !input.trim()}
              aria-label="Kirim pesan"
              className="h-10 w-10 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white flex items-center justify-center transition-colors disabled:opacity-45"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          {adminWa && (
            <a
              href={buildWhatsAppLink(adminWa, waPrefill)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-9 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Chat Admin lewat WhatsApp
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
