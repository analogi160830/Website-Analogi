import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, CheckCircle2, Phone, RefreshCw } from 'lucide-react';
import type { ClientBooking, Transaction } from '../../types';
import { supabase } from '../../lib/supabase';
import { BANK_LINE } from '../../config/brand';
import { buildWhatsAppLink, formatRupiah } from '../../utils/formatters';

/** Harus sama dengan PAYMENT_PROOF_METHOD di useBestariStore. */
const PROOF_METHOD = 'Transfer receipt (Client Portal)';
const proofKey = (clientId: string) => `analogi_payment_proof_${clientId}`;

/**
 * Status bukti pelunasan untuk Portal Klien. Dianggap "sudah kirim" bila ada salah satu:
 * tanda di perangkat ini, transaksi dari portal, data bukti di klien (mode lokal),
 * atau catatan di tabel payment_proofs (dicek lewat RPC tanpa membuka gambar).
 */
export function usePaymentProofStatus(
  client: ClientBooking | null | undefined,
  cardHash: string | null,
  transactions: Transaction[] | null | undefined
) {
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    let local: string | null = null;
    try {
      local = localStorage.getItem(proofKey(client.id));
    } catch {
      local = null;
    }
    const fromTx = (transactions || []).find(
      t => t.client_id === client.id && t.payment_method === PROOF_METHOD
    );
    const fromClient = client.fg_workflow?.payment_proof?.submitted_at;
    const known = local || fromClient || fromTx?.created_at || null;
    setSubmittedAt(known);
    if (known || !supabase || !cardHash) return;

    let cancelled = false;
    void supabase
      .rpc('payment_proof_status', { p_card_hash: cardHash })
      .then(({ data }) => {
        const at = (data as { submitted_at?: string | null } | null)?.submitted_at;
        if (!cancelled && at) setSubmittedAt(at);
      });
    return () => {
      cancelled = true;
    };
  }, [client?.id, client?.fg_workflow?.payment_proof?.submitted_at, cardHash, transactions]);

  const markSubmitted = (at: string) => {
    setSubmittedAt(at);
    if (!client) return;
    try {
      localStorage.setItem(proofKey(client.id), at);
    } catch {
      /* abaikan */
    }
  };

  return { submittedAt, markSubmitted };
}

/** Perkecil foto sebelum dikirim (maks. 1600 px, JPEG) agar cepat di jaringan HP. */
async function compressImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the photo.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('This file is not a supported image.'));
    el.src = dataUrl;
  });
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

interface PortalPaymentProofProps {
  client: ClientBooking;
  cardHash: string | null;
  remainingBalance: number;
  adminWaNumber: string;
  submittedAt: string | null;
  onSubmitted: (at: string) => void;
}

export const PortalPaymentProof: React.FC<PortalPaymentProofProps> = ({
  client,
  cardHash,
  remainingBalance,
  adminWaNumber,
  submittedAt,
  onSubmitted
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');

  if (submittedAt) {
    return (
      <div className="rounded-[18px] border border-[#CFE3FA] bg-white p-4 sm:p-5 space-y-3" role="status">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-full bg-[#EAF4FF] text-[#1C73E8] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-[#0E2440]">Transfer is being verified</p>
            <p className="text-[13.5px] text-[#435E7E] leading-relaxed mt-1">
              Thank you for completing your payment. Your photographer will contact you by 8 PM WIB the day
              before your session. If you haven&apos;t heard from them by then, please confirm with the admin.
            </p>
          </div>
        </div>
        <a
          href={buildWhatsAppLink(
            adminWaNumber,
            `Hello Admin, I am ${client.client_name} (${client.order_id}). I have uploaded my final payment receipt in the Client Portal.`
          )}
          target="_blank"
          rel="noreferrer"
          className="w-full min-h-[44px] rounded-[14px] border border-[#CFE3FA] bg-[#F4F9FF] hover:bg-[#EAF4FF] text-[13px] font-semibold text-[#0E2440] flex items-center justify-center gap-2 transition-colors"
        >
          <Phone className="w-4 h-4" aria-hidden="true" />
          <span>Confirm with the admin</span>
        </a>
      </div>
    );
  }

  const handleFile = async (file: File | undefined) => {
    setError('');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose a photo or screenshot of your transfer receipt (JPG or PNG).');
      return;
    }
    try {
      setPreview(await compressImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the photo.');
    }
  };

  const handleSend = async () => {
    if (!preview || isSending) return;
    setIsSending(true);
    setError('');
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 45000);
      let res: Response;
      try {
        res = await fetch('/api/portal/payment-proof', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ clientId: client.id, cardHash, image: preview }),
          signal: controller.signal
        });
      } catch (err) {
        throw new Error(
          err instanceof DOMException && err.name === 'AbortError'
            ? 'The upload took too long. Check your connection and try again.'
            : 'Could not reach the server. Check your connection and try again.'
        );
      } finally {
        window.clearTimeout(timer);
      }
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; submittedAt?: string; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not send your receipt. Please try again.');
      }
      onSubmitted(data.submittedAt || new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your receipt. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="rounded-[18px] border border-[#CFE3FA] bg-white p-4 sm:p-5 space-y-3.5">
      <div>
        <p className="text-[15px] font-bold text-[#0E2440]">Send your final payment proof</p>
        <p className="text-[13px] text-[#435E7E] leading-relaxed mt-1">
          Transfer <strong className="text-[#0E2440]">{formatRupiah(remainingBalance)}</strong> to{' '}
          <strong className="text-[#0E2440]">{BANK_LINE}</strong>, then upload a photo or screenshot of the
          receipt here.
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label="Choose transfer receipt photo"
        onChange={e => void handleFile(e.target.files?.[0])}
      />

      {preview ? (
        <div className="space-y-2.5">
          <img
            src={preview}
            alt="Selected transfer receipt"
            className="w-full max-h-[320px] object-contain rounded-[14px] border border-[#DCEBFA] bg-[#F4F9FF]"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isSending}
              className="min-h-[46px] rounded-[14px] border border-[#CFE3FA] bg-white hover:bg-[#F4F9FF] text-[13px] font-semibold text-[#0E2440] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Change photo</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={isSending}
              className="min-h-[46px] rounded-[14px] bg-[#1C73E8] hover:bg-[#1458BA] text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70"
            >
              {isSending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{isSending ? 'Sending...' : 'Send payment proof'}</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full min-h-[96px] rounded-[16px] border-[1.5px] border-dashed border-[#9CC4F2] bg-[#F4F9FF] hover:bg-[#EAF4FF] text-[#1458BA] flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <ImagePlus className="w-6 h-6" aria-hidden="true" />
          <span className="text-[13.5px] font-semibold">Choose receipt photo</span>
          <span className="text-[11.5px] text-[#6C86A6]">JPG or PNG · screenshot from m-banking is fine</span>
        </button>
      )}

      {error && (
        <p className="text-[12.5px] text-rose-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
