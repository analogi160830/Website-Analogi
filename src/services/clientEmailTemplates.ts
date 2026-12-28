import nodemailer from 'nodemailer';
import type { ClientBooking, ClientEmailStage, EmailNotificationLog } from '../types/index.ts';
import { BRAND, BANK_LINE } from '../config/brand.ts';

const DRIVE_RETENTION_DAYS = 7;

export interface SendClientEmailInput {
  stage: ClientEmailStage;
  client: ClientBooking;
  adminWhatsapp?: string;
  portalUrl?: string;
}

const formatRupiah = (amount: number): string => {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  return `Rp${safe.toLocaleString('id-ID')}`;
};

const formatDateLabel = (iso?: string): string => {
  if (!iso) return '-';
  const parsed = new Date(iso.length === 10 ? `${iso}T00:00:00+07:00` : iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta'
  });
};

const addDaysLabel = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return formatDateLabel(d.toISOString());
};

const normalizeWaUrl = (rawWa?: string, prefill?: string): string => {
  const digits = (rawWa || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  const intl = digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('62') ? digits : `62${digits}`;
  const query = prefill ? `?text=${encodeURIComponent(prefill)}` : '';
  return `https://wa.me/${intl}${query}`;
};

const escapeHtml = (input: string): string =>
  input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Link portal yang langsung mengisi ID klien: https://domain/?client_id=006 */
const buildClientPortalLink = (client: ClientBooking, portalUrl?: string): string => {
  if (!portalUrl) return '';
  const id = (client.client_id_display || '').trim();
  try {
    const url = new URL(portalUrl);
    if (id) return `${url.origin}/?client_id=${encodeURIComponent(id)}`;
    return portalUrl;
  } catch {
    return portalUrl;
  }
};

function wrapEmailLayout(opts: {
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  noticeTitle?: string;
  noticeItems?: string[];
  noticeOrdered?: boolean;
  waUrl?: string;
}): string {
  const listTag = opts.noticeOrdered ? 'ol' : 'ul';
  const noticeBlock =
    opts.noticeTitle && opts.noticeItems && opts.noticeItems.length > 0
      ? `
        <div style="margin:20px 0;padding:14px 16px;border-radius:12px;background:#EBF5FF;border:1px solid #CBE2FA;">
          <div style="font-size:13px;font-weight:700;color:#1458BA;margin-bottom:8px;">
            ${escapeHtml(opts.noticeTitle)}
          </div>
          <${listTag} style="margin:0;padding-left:18px;color:#0E2440;font-size:13px;line-height:1.6;">
            ${opts.noticeItems.map(item => `<li style="margin-bottom:4px;">${escapeHtml(item)}</li>`).join('')}
          </${listTag}>
        </div>
      `
      : '';

  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `
        <div style="margin:22px 0 8px;">
          <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#1C73E8;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;">
            ${escapeHtml(opts.ctaLabel)}
          </a>
        </div>
      `
      : '';

  const waBlock = opts.waUrl
    ? `<p style="margin:14px 0 0;font-size:13px;color:#435E7E;">Ada pertanyaan? <a href="${escapeHtml(opts.waUrl)}" style="color:#1C73E8;font-weight:600;text-decoration:none;">Chat admin lewat WhatsApp</a></p>`
    : '';

  return `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px 12px;background:#F2F7FD;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,sans-serif;color:#0E2440;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #CBE2FA;border-radius:18px;overflow:hidden;box-shadow:0 8px 28px rgba(14,36,64,0.06);">
      <div style="padding:20px 26px;background:linear-gradient(135deg,#1C73E8 0%,#5AA8F5 100%);color:#FFFFFF;">
        <div style="font-size:15px;font-weight:700;">${escapeHtml(BRAND.name)}</div>
        <div style="margin-top:4px;font-size:12px;opacity:0.88;">${escapeHtml(BRAND.hashtag)}</div>
      </div>
      <div style="padding:26px;">
        <div style="font-size:12px;font-weight:700;color:#1C73E8;margin-bottom:8px;">
          ${escapeHtml(opts.eyebrow)}
        </div>
        <h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;color:#0E2440;">
          ${escapeHtml(opts.heading)}
        </h1>
        <div style="font-size:14px;line-height:1.65;color:#274263;">
          ${opts.bodyHtml}
        </div>
        ${noticeBlock}
        ${ctaBlock}
        ${waBlock}
      </div>
      <div style="padding:14px 26px;background:#F7FAFF;border-top:1px solid #E4EFFB;font-size:11px;color:#6C86A6;">
        Email ini dikirim otomatis oleh ${escapeHtml(BRAND.name)}, Malang &amp; Surabaya.
      </div>
    </div>
  </body>
</html>`;
}

export function renderClientEmail(input: SendClientEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const { stage, client, adminWhatsapp } = input;
  const portalUrl = buildClientPortalLink(client, input.portalUrl);
  const name = client.client_name || 'Kak';
  const orderId = client.order_id || client.client_id_display || '-';
  const totalPrice = Number(client.total_price || client.package_price || 0);
  const paidAmount = Number(client.paid_amount || 0);
  const remaining = Math.max(0, totalPrice - paidAmount);
  const driveLink = (client.drive_edited_folder_url || client.drive_folder_url || '').trim();
  const waUrl = normalizeWaUrl(
    adminWhatsapp,
    `Halo Admin ${BRAND.name}, saya mau tanya soal pesanan ${orderId} (${name}).`
  );

  if (stage === 'booking_confirmed') {
    const clientId = client.client_id_display || '-';
    const pin = client.portal_pin_display || '-';
    const subject = `Booking Dikonfirmasi (${orderId}) — ${BRAND.name}`;
    const rows: Array<[string, string]> = [
      ['Tanggal foto', formatDateLabel(client.photo_date)],
      ['Jam sesi', client.session_time ? `${client.session_time} WIB` : '-'],
      ['Kampus', client.campus || '-'],
      ['Paket', client.package_name || '-']
    ];
    const bodyHtml = `
      <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(name)}</strong>! 👋</p>
      <p style="margin:0 0 14px;">Terima kasih sudah booking dan membayar DP di <strong>${escapeHtml(BRAND.name)}</strong>. Jadwal kamu sudah aman! 🎓✨</p>
      <table style="width:100%;border-collapse:collapse;background:#F7FAFF;border:1px solid #CBE2FA;border-radius:10px;overflow:hidden;margin:12px 0 16px;font-size:13px;">
        ${rows
          .map(
            ([label, value]) =>
              `<tr><td style="padding:9px 14px;color:#435E7E;border-bottom:1px solid #E4EFFB;">${escapeHtml(label)}</td><td style="padding:9px 14px;text-align:right;font-weight:600;border-bottom:1px solid #E4EFFB;">${escapeHtml(value)}</td></tr>`
          )
          .join('')}
      </table>
      <p style="margin:0 0 10px;">Ini akses <strong>Portal Klien</strong> pribadimu:</p>
      <table style="width:100%;border-collapse:collapse;background:#FFFFFF;border:1px solid #CBE2FA;border-radius:10px;overflow:hidden;margin:0 0 14px;font-size:14px;">
        <tr><td style="padding:10px 14px;color:#435E7E;border-bottom:1px solid #E4EFFB;">🪪 ID Klien</td><td style="padding:10px 14px;text-align:right;font-weight:800;font-size:18px;letter-spacing:0.08em;border-bottom:1px solid #E4EFFB;">${escapeHtml(clientId)}</td></tr>
        <tr><td style="padding:10px 14px;color:#435E7E;">🔐 PIN Akses</td><td style="padding:10px 14px;text-align:right;font-weight:800;font-size:18px;letter-spacing:0.08em;color:#1C73E8;">${escapeHtml(pin)}</td></tr>
      </table>
      <p style="margin:0;">Lewat portal ini kamu bisa memantau jadwal, membuka galeri foto, dan memilih foto yang ingin diedit.</p>
    `;
    const notes = [
      'Jadwal masih bisa diubah paling lambat H-7, selama slot pengganti tersedia.',
      'Pelunasan paling lambat H-1 sebelum sesi foto.',
      'Fotografer kami akan menghubungimu di H-1 untuk koordinasi sesi. Kalau belum dihubungi, kabari admin ya.'
    ];
    const html = wrapEmailLayout({
      eyebrow: `BOOKING DIKONFIRMASI · ${orderId}`,
      heading: 'Jadwal sesi fotomu sudah aman.',
      bodyHtml: `${bodyHtml}`,
      ctaLabel: portalUrl ? 'Buka Portal Klien' : undefined,
      ctaUrl: portalUrl || undefined,
      noticeTitle: 'Beberapa hal yang perlu diingat',
      noticeItems: notes,
      noticeOrdered: true,
      waUrl
    }).replace(
      '</div>\n      <div style="padding:14px 26px;',
      `<p style="margin:18px 0 0;font-size:13px;color:#435E7E;">Simpan baik-baik ID dan PIN portalmu, jangan dibagikan ke orang lain. Semoga sesimu lancar dan jadi pengalaman yang menyenangkan bersama ${escapeHtml(BRAND.name)}! 🤗</p>
      </div>\n      <div style="padding:14px 26px;`
    );
    const text = [
      'BOOKING DIKONFIRMASI!',
      '',
      `Halo ${name}!`,
      '',
      `Terima kasih sudah booking dan membayar DP di ${BRAND.name}. Jadwal kamu sudah aman!`,
      '',
      `Tanggal foto: ${formatDateLabel(client.photo_date)}`,
      `Jam sesi: ${client.session_time ? `${client.session_time} WIB` : '-'}`,
      `Kampus: ${client.campus || '-'}`,
      `Paket: ${client.package_name || '-'}`,
      '',
      'Akses Portal Klien:',
      portalUrl ? `Link: ${portalUrl}` : '',
      `ID Klien: ${clientId}`,
      `PIN Akses: ${pin}`,
      '',
      'Beberapa hal yang perlu diingat:',
      ...notes.map((n, i) => `${i + 1}. ${n}`),
      '',
      'Simpan baik-baik ID dan PIN portalmu.',
      '',
      BRAND.name
    ]
      .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
      .join('\n');
    return { subject, html, text };
  }

  if (stage === 'pelunasan') {
    const subject = `Pengingat Pelunasan (${orderId}) — ${BRAND.name}`;
    const bodyHtml = `
      <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(name)}</strong>,</p>
      <p style="margin:0 0 14px;">Sesi foto wisudamu sudah dekat. Ini ringkasan sisa pembayaran untuk pesanan <strong>${escapeHtml(orderId)}</strong>:</p>
      <table style="width:100%;border-collapse:collapse;background:#F7FAFF;border:1px solid #CBE2FA;border-radius:10px;overflow:hidden;margin:12px 0 16px;font-size:13px;">
        <tr><td style="padding:9px 14px;color:#435E7E;border-bottom:1px solid #E4EFFB;">Total paket</td><td style="padding:9px 14px;text-align:right;font-weight:700;border-bottom:1px solid #E4EFFB;">${escapeHtml(formatRupiah(totalPrice))}</td></tr>
        <tr><td style="padding:9px 14px;color:#435E7E;border-bottom:1px solid #E4EFFB;">Sudah dibayar (DP)</td><td style="padding:9px 14px;text-align:right;font-weight:600;border-bottom:1px solid #E4EFFB;">${escapeHtml(formatRupiah(paidAmount))}</td></tr>
        <tr><td style="padding:10px 14px;color:#0E2440;font-weight:700;">Sisa pelunasan</td><td style="padding:10px 14px;text-align:right;font-weight:800;color:#1C73E8;">${escapeHtml(formatRupiah(remaining))}</td></tr>
      </table>
      <p style="margin:0 0 10px;">Silakan transfer ke <strong>${escapeHtml(BANK_LINE)}</strong>, lalu unggah bukti transfernya di Portal Klien lewat tombol di bawah.</p>
      <p style="margin:0;">Fotografer akan menghubungimu paling lambat pukul 20.00 WIB sehari sebelum sesi untuk memastikan detailnya.</p>
    `;
    const html = wrapEmailLayout({
      eyebrow: `PELUNASAN · ${orderId}`,
      heading: 'Ringkasan pelunasan sesi fotomu.',
      bodyHtml,
      ctaLabel: portalUrl ? 'Kirimkan Bukti Pelunasan' : undefined,
      ctaUrl: portalUrl || undefined,
      waUrl
    });
    const text = `Halo ${name},\n\nRingkasan pelunasan pesanan ${orderId}:\nTotal paket: ${formatRupiah(totalPrice)}\nSudah dibayar: ${formatRupiah(paidAmount)}\nSisa pelunasan: ${formatRupiah(remaining)}\n\nTransfer ke ${BANK_LINE}, lalu unggah bukti transfer di Portal Klien${portalUrl ? `: ${portalUrl}` : '.'}\n\nFotografer akan menghubungimu paling lambat pukul 20.00 WIB sehari sebelum sesi.\n\n${BRAND.name}`;
    return { subject, html, text };
  }

  if (stage === 'foto_siap') {
    const subject = `Foto Wisudamu Siap Dipilih! (${orderId})`;
    const bodyHtml = `
      <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(name)}</strong>,</p>
      <p style="margin:0 0 12px;">Kabar baik! Foto pratinjau dari sesimu (<strong>${escapeHtml(orderId)}</strong>) sudah diunggah dan bisa dilihat sekarang.</p>
      <p style="margin:0;">Buka Portal Klien (atau folder Google Drive) untuk melihat galeri, lalu kirim kode foto favoritmu sesuai kuota edit (<strong>${client.edit_quota || 0} foto</strong>).</p>
    `;
    const html = wrapEmailLayout({
      eyebrow: `FOTO SIAP · ${orderId}`,
      heading: 'Saatnya memilih foto favoritmu.',
      bodyHtml,
      ctaLabel: portalUrl ? 'Buka Portal Klien' : driveLink ? 'Buka Folder Google Drive' : undefined,
      ctaUrl: portalUrl || driveLink || undefined,
      noticeTitle: 'Langkah selanjutnya',
      noticeItems: [
        'Masuk ke Portal Klien dengan Google atau ID Klien + PIN.',
        `Pilih maksimal ${client.edit_quota || 0} foto favorit untuk diedit.`,
        'Cek lagi daftar pilihanmu sebelum dikonfirmasi.'
      ],
      noticeOrdered: true,
      waUrl
    });
    const text = `Halo ${name},\n\nFoto wisudamu (${orderId}) sudah siap dipilih! Kuota edit: ${client.edit_quota || 0} foto.\n${portalUrl ? `Portal Klien: ${portalUrl}\n` : ''}${driveLink ? `Google Drive: ${driveLink}\n` : ''}\n${BRAND.name}`;
    return { subject, html, text };
  }

  if (stage === 'progres_edit') {
    const subject = `Pilihan Foto Diterima, Sedang Diedit (${orderId})`;
    const deadlineInfo = client.editing_deadline
      ? `Perkiraan selesai sekitar <strong>${escapeHtml(formatDateLabel(client.editing_deadline))}</strong>.`
      : 'Editor kami sedang memproses foto pilihanmu sesuai antrean.';
    const bodyHtml = `
      <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(name)}</strong>,</p>
      <p style="margin:0 0 12px;">Pilihan foto untuk pesanan <strong>${escapeHtml(orderId)}</strong> sudah kami terima dan sekarang masuk tahap <strong>editing</strong>.</p>
      <p style="margin:0;">${deadlineInfo} Kami akan mengabarimu begitu hasil editnya siap diunduh.</p>
    `;
    const html = wrapEmailLayout({
      eyebrow: `SEDANG DIEDIT · ${orderId}`,
      heading: 'Foto favoritmu sedang diedit.',
      bodyHtml,
      ctaLabel: portalUrl ? 'Pantau di Portal Klien' : undefined,
      ctaUrl: portalUrl || undefined,
      waUrl
    });
    const text = `Halo ${name},\n\nFoto pilihanmu (${orderId}) sedang diedit.${client.editing_deadline ? ` Perkiraan selesai: ${formatDateLabel(client.editing_deadline)}.` : ''}\n\n${BRAND.name}`;
    return { subject, html, text };
  }

  const expiresLabel = client.final_access_expires_at
    ? formatDateLabel(client.final_access_expires_at)
    : addDaysLabel(DRIVE_RETENTION_DAYS);
  const subject = `Hasil Edit Foto Wisudamu Sudah Siap! (${orderId})`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">Halo <strong>${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 12px;">Semua foto pilihan dari sesimu (<strong>${escapeHtml(orderId)}</strong>) sudah selesai diedit dan siap diunduh, bersama invoice PDF, di folder Google Drive-mu.</p>
  `;
  const html = wrapEmailLayout({
    eyebrow: `EDITING SELESAI · ${orderId}`,
    heading: 'Hasil edit fotomu siap diunduh.',
    bodyHtml,
    ctaLabel: driveLink ? 'Buka Folder Google Drive' : portalUrl ? 'Buka Portal Klien' : undefined,
    ctaUrl: driveLink || portalUrl || undefined,
    noticeTitle: `Penting: folder Drive aktif ${DRIVE_RETENTION_DAYS} hari`,
    noticeItems: [
      `Folder Google Drive-mu aktif selama ${DRIVE_RETENTION_DAYS} hari mulai sekarang (sampai ${expiresLabel}).`,
      'Segera unduh dan simpan semua file ke perangkatmu sendiri.',
      'Setelah masa aktif berakhir, file akan dihapus dari Drive.'
    ],
    waUrl
  });
  const text = `Halo ${name},\n\nHasil edit foto wisudamu (${orderId}) sudah siap diunduh!\n${driveLink ? `Google Drive: ${driveLink}\n` : ''}\nPenting: folder Drive aktif ${DRIVE_RETENTION_DAYS} hari (sampai ${expiresLabel}). Segera unduh dan simpan file-filenya.\n\n${BRAND.name}`;
  return { subject, html, text };
}

export async function dispatchClientEmail(
  input: SendClientEmailInput
): Promise<EmailNotificationLog> {
  const nowIso = new Date().toISOString();
  const toEmail = (input.client.email || input.client.fg_workflow?._client_email || '').trim();

  if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    return {
      stage: input.stage,
      status: 'skipped',
      sent_at: nowIso,
      error: 'Email klien kosong atau tidak valid.'
    };
  }

  const rendered = renderClientEmail(input);
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const gmailUser = (process.env.GMAIL_USER || BRAND.adminEmail || '').trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();

  if (resendKey) {
    try {
      const fromAddress = (
        process.env.EMAIL_FROM || `${BRAND.name} <noreply@analogipict.com>`
      ).trim();
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail],
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text
        })
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        return {
          stage: input.stage,
          status: 'failed',
          to: toEmail,
          sent_at: nowIso,
          provider: 'resend',
          error: `Resend HTTP ${res.status}: ${errBody.slice(0, 140)}`
        };
      }
      return {
        stage: input.stage,
        status: 'sent',
        to: toEmail,
        sent_at: nowIso,
        provider: 'resend'
      };
    } catch (err) {
      return {
        stage: input.stage,
        status: 'failed',
        to: toEmail,
        sent_at: nowIso,
        provider: 'resend',
        error: err instanceof Error ? err.message : 'Failed to send email via Resend.'
      };
    }
  }

  if (!gmailUser || !gmailPass) {
    return {
      stage: input.stage,
      status: 'failed',
      to: toEmail,
      sent_at: nowIso,
      provider: 'gmail',
      error: 'GMAIL_USER / GMAIL_APP_PASSWORD is not configured on the server.'
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailPass
      }
    });
    await transporter.sendMail({
      from: `${BRAND.name} <${gmailUser}>`,
      to: toEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text
    });
    return {
      stage: input.stage,
      status: 'sent',
      to: toEmail,
      sent_at: nowIso,
      provider: 'gmail'
    };
  } catch (err) {
    return {
      stage: input.stage,
      status: 'failed',
      to: toEmail,
      sent_at: nowIso,
      provider: 'gmail',
      error: err instanceof Error ? err.message : 'Failed to send email via Gmail SMTP.'
    };
  }
}
