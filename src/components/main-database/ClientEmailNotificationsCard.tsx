import React, { useEffect, useState } from 'react';
import { Mail, RefreshCw, CheckCircle2, AlertCircle, MinusCircle, Send } from 'lucide-react';
import type { ClientBooking, ClientEmailStage, EmailNotificationLog } from '../../types';

interface ClientEmailNotificationsCardProps {
  client: ClientBooking;
  onUpdateEmail: (email: string) => void;
  onSendEmail: (clientId: string, stage: ClientEmailStage) => Promise<EmailNotificationLog | null>;
}

const EMAIL_STAGES: Array<{ stage: ClientEmailStage; label: string; desc: string }> = [
  {
    stage: 'booking_confirmed',
    label: '1. Booking Confirmed + Portal Access',
    desc: 'Automatic: when the admin accepts the booking request · Client ID, PIN, notes'
  },
  {
    stage: 'pelunasan',
    label: '2. Final Payment Reminder',
    desc: 'Automatic: D-1 at 12:00 WIB if unpaid · upload-proof button'
  },
  {
    stage: 'foto_siap',
    label: '3. Photos Ready (Selection)',
    desc: 'Automatic: when the client enters 03 Photo Gallery'
  },
  {
    stage: 'edit_selesai',
    label: '4. Edited Ready + 7-Day Notice',
    desc: 'Automatic: when the client enters 06 Final Access'
  }
];

const formatShortDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
};

export const ClientEmailNotificationsCard: React.FC<ClientEmailNotificationsCardProps> = ({
  client,
  onUpdateEmail,
  onSendEmail
}) => {
  const [emailInput, setEmailInput] = useState(
    client.email || client.fg_workflow?._client_email || ''
  );
  const [sendingStage, setSendingStage] = useState<ClientEmailStage | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setEmailInput(client.email || client.fg_workflow?._client_email || '');
    setFeedback(null);
  }, [client.id, client.email, client.fg_workflow?._client_email]);

  const emailLogs = client.fg_workflow?.email_logs || {};

  const handleSaveEmail = () => {
    const cleaned = emailInput.trim().toLowerCase();
    onUpdateEmail(cleaned);
    setFeedback({
      ok: true,
      text: cleaned ? 'Client email saved.' : 'Client email cleared.'
    });
  };

  const handleSend = async (stage: ClientEmailStage) => {
    setSendingStage(stage);
    setFeedback(null);
    try {
      const log = await onSendEmail(client.id, stage);
      if (log?.status === 'sent') {
        setFeedback({ ok: true, text: `Email sent to ${log.to || emailInput}.` });
      } else if (log?.status === 'skipped') {
        setFeedback({ ok: false, text: log.error || 'Add a client email first.' });
      } else {
        setFeedback({ ok: false, text: log?.error || 'Failed to send email.' });
      }
    } finally {
      setSendingStage(null);
    }
  };

  return (
    <div className="rounded-2xl bg-[#F5FAFF] border border-[#CBE2FA] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-xl bg-[#EBF5FF] border border-[#CBE2FA] flex items-center justify-center text-[#1C73E8]">
          <Mail className="w-4 h-4" />
        </div>
        <div>
          <h4 className="text-xs font-bold text-[#0E2440]">Automated Email Notifications</h4>
          <p className="text-[11px] text-[#5B7A9E]">
            Used for Google Portal Login and 4 automatic client emails.
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <input
          type="email"
          value={emailInput}
          onChange={e => setEmailInput(e.target.value)}
          placeholder="client@gmail.com"
          className="flex-1 h-9 px-3 rounded-xl bg-white border border-[#CBE2FA] text-xs text-[#0E2440] placeholder:text-[#8AA2BE] focus:outline-none focus:ring-2 focus:ring-[#1C73E8]/25 focus:border-[#1C73E8]"
        />
        <button
          type="button"
          onClick={handleSaveEmail}
          className="h-9 px-3 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white text-xs font-semibold transition-colors"
        >
          Save
        </button>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-xl text-[11px] font-medium border ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="space-y-2">
        {EMAIL_STAGES.map(item => {
          const log = emailLogs[item.stage];
          const isSending = sendingStage === item.stage;
          return (
            <div
              key={item.stage}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-[#DCEBFB]"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0E2440] truncate">{item.label}</div>
                <div className="text-[10px] text-[#6C86A6] truncate">{item.desc}</div>
                {log && (
                  <div className="mt-1 flex items-center gap-1 text-[10px]">
                    {log.status === 'sent' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Sent {formatShortDate(log.sent_at)}
                      </span>
                    ) : log.status === 'failed' ? (
                      <span className="inline-flex items-center gap-1 text-rose-600 font-semibold" title={log.error}>
                        <AlertCircle className="w-3 h-3" />
                        Failed {log.error ? `· ${log.error.slice(0, 42)}` : ''}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-600 font-semibold">
                        <MinusCircle className="w-3 h-3" />
                        Skipped
                      </span>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={isSending}
                onClick={() => void handleSend(item.stage)}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EBF5FF] hover:bg-[#D9ECFF] border border-[#CBE2FA] text-[11px] font-semibold text-[#1458BA] transition-colors disabled:opacity-50"
              >
                {isSending ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <Send className="w-3 h-3" />
                )}
                {log?.status === 'sent' ? 'Resend' : 'Send'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
