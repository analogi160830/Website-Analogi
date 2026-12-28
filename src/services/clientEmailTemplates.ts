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
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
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

function wrapEmailLayout(opts: {
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  noticeTitle?: string;
  noticeItems?: string[];
  waUrl?: string;
}): string {
  const noticeBlock =
    opts.noticeTitle && opts.noticeItems && opts.noticeItems.length > 0
      ? `
        <div style="margin:20px 0;padding:14px 16px;border-radius:12px;background:#EBF5FF;border:1px solid #CBE2FA;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;color:#1458BA;margin-bottom:8px;text-transform:uppercase;">
            ${escapeHtml(opts.noticeTitle)}
          </div>
          <ul style="margin:0;padding-left:18px;color:#0E2440;font-size:13px;line-height:1.6;">
            ${opts.noticeItems.map(item => `<li style="margin-bottom:4px;">${escapeHtml(item)}</li>`).join('')}
          </ul>
        </div>
      `
      : '';

  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `
        <div style="margin:22px 0 8px;">
          <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#1C73E8;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;">
            ${escapeHtml(opts.ctaLabel)}
          </a>
        </div>
      `
      : '';

  const waBlock = opts.waUrl
    ? `<p style="margin:14px 0 0;font-size:12px;color:#435E7E;">Need help? <a href="${escapeHtml(opts.waUrl)}" style="color:#1C73E8;font-weight:600;text-decoration:none;">Chat with Admin on WhatsApp</a></p>`
    : '';

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#F2F7FD;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,sans-serif;color:#0E2440;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #CBE2FA;border-radius:18px;overflow:hidden;box-shadow:0 8px 28px rgba(14,36,64,0.06);">
      <div style="padding:20px 26px;background:linear-gradient(135deg,#1C73E8 0%,#5AA8F5 100%);color:#FFFFFF;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;opacity:0.9;text-transform:uppercase;">${escapeHtml(BRAND.name)}</div>
        <div style="margin-top:4px;font-size:12px;opacity:0.88;">${escapeHtml(BRAND.hashtag)}</div>
      </div>
      <div style="padding:26px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;color:#1C73E8;text-transform:uppercase;margin-bottom:8px;">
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
        This is an automated update from ${escapeHtml(BRAND.name)} · Malang &amp; Surabaya.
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
  const { stage, client, adminWhatsapp, portalUrl } = input;
  const name = client.client_name || 'Client';
  const orderId = client.order_id || client.client_id_display || '-';
  const totalPrice = Number(client.total_price || client.package_price || 0);
  const paidAmount = Number(client.paid_amount || 0);
  const remaining = Math.max(0, totalPrice - paidAmount);
  const driveLink = (client.drive_edited_folder_url || client.drive_folder_url || '').trim();
  const waUrl = normalizeWaUrl(
    adminWhatsapp,
    `Hi ${BRAND.name} Admin, I have a question regarding order ${orderId} (${name}).`
  );

  if (stage === 'pelunasan') {
    const subject = `Final Payment Reminder (${orderId}) — ${BRAND.name}`;
    const bodyHtml = `
      <p style="margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>,</p>
      <p style="margin:0 0 14px;">Here is a quick summary of your remaining balance for your graduation photo session (<strong>${escapeHtml(orderId)}</strong>):</p>
      <table style="width:100%;border-collapse:collapse;background:#F7FAFF;border:1px solid #CBE2FA;border-radius:10px;overflow:hidden;margin:12px 0 16px;font-size:13px;">
        <tr><td style="padding:9px 14px;color:#435E7E;border-bottom:1px solid #E4EFFB;">Package Total</td><td style="padding:9px 14px;text-align:right;font-weight:700;border-bottom:1px solid #E4EFFB;">${escapeHtml(formatRupiah(totalPrice))}</td></tr>
        <tr><td style="padding:9px 14px;color:#435E7E;border-bottom:1px solid #E4EFFB;">Paid (Deposit)</td><td style="padding:9px 14px;text-align:right;font-weight:600;border-bottom:1px solid #E4EFFB;">${escapeHtml(formatRupiah(paidAmount))}</td></tr>
        <tr><td style="padding:10px 14px;color:#0E2440;font-weight:700;">Remaining Balance</td><td style="padding:10px 14px;text-align:right;font-weight:800;color:#1C73E8;">${escapeHtml(formatRupiah(remaining))}</td></tr>
      </table>
      <p style="margin:0 0 10px;">Please transfer to <strong>${escapeHtml(BANK_LINE)}</strong>, then upload your transfer receipt in the Client Portal using the button below.</p>
      <p style="margin:0;">Your photographer will contact you by 8 PM WIB the day before your session to confirm the details.</p>
    `;
    const html = wrapEmailLayout({
      eyebrow: `FINAL PAYMENT · ${orderId}`,
      heading: 'Final payment summary for your session.',
      bodyHtml,
      ctaLabel: portalUrl ? 'Send Payment Proof' : undefined,
      ctaUrl: portalUrl || undefined,
      waUrl
    });
    const text = `Hi ${name},\n\nFinal payment summary for order ${orderId}:\nPackage Total: ${formatRupiah(totalPrice)}\nPaid: ${formatRupiah(paidAmount)}\nRemaining Balance: ${formatRupiah(remaining)}\n\nTransfer to ${BANK_LINE}, then upload your transfer receipt in the Client Portal${portalUrl ? `: ${portalUrl}` : '.'}\n\n${BRAND.name}`;
    return { subject, html, text };
  }

  if (stage === 'foto_siap') {
    const subject = `Your Graduation Photos Are Ready for Selection! (${orderId})`;
    const bodyHtml = `
      <p style="margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>,</p>
      <p style="margin:0 0 12px;">Great news! The preview photos from your session (<strong>${escapeHtml(orderId)}</strong>) have been uploaded and are ready to view.</p>
      <p style="margin:0;">Open your Client Portal (or Google Drive folder) to browse the gallery and submit your favorite photo codes according to your editing quota (<strong>${client.edit_quota || 0} photos</strong>).</p>
    `;
    const html = wrapEmailLayout({
      eyebrow: `PHOTOS READY · ${orderId}`,
      heading: 'Time to pick your favorite shots.',
      bodyHtml,
      ctaLabel: portalUrl ? 'Open Client Portal' : driveLink ? 'Open Google Drive Folder' : undefined,
      ctaUrl: portalUrl || driveLink || undefined,
      noticeTitle: 'NEXT STEPS',
      noticeItems: [
        'Sign in to your Client Portal using Google or your Client ID + PIN.',
        `Select up to ${client.edit_quota || 0} favorite photos for our editing queue.`,
        'Double-check your selection list before confirming.'
      ],
      waUrl
    });
    const text = `Hi ${name},\n\nYour graduation photos (${orderId}) are ready for selection! Editing quota: ${client.edit_quota || 0} photos.\n${portalUrl ? `Client Portal: ${portalUrl}\n` : ''}${driveLink ? `Google Drive: ${driveLink}\n` : ''}\n${BRAND.name}`;
    return { subject, html, text };
  }

  if (stage === 'progres_edit') {
    const subject = `Selection Received — Now in Editing (${orderId})`;
    const deadlineInfo = client.editing_deadline
      ? `Estimated completion around <strong>${escapeHtml(formatDateLabel(client.editing_deadline))}</strong>.`
      : 'Our editors are now processing your selected photos in queue.';
    const bodyHtml = `
      <p style="margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>,</p>
      <p style="margin:0 0 12px;">We have received your photo selection for order <strong>${escapeHtml(orderId)}</strong> and it is now in the <strong>Editing</strong> stage.</p>
      <p style="margin:0;">${deadlineInfo} We will notify you as soon as your edited photos are ready to download.</p>
    `;
    const html = wrapEmailLayout({
      eyebrow: `EDITING IN PROGRESS · ${orderId}`,
      heading: 'Your favorite photos are being edited.',
      bodyHtml,
      ctaLabel: portalUrl ? 'Track Progress in Portal' : undefined,
      ctaUrl: portalUrl || undefined,
      waUrl
    });
    const text = `Hi ${name},\n\nYour selected photos (${orderId}) are now in Editing.${client.editing_deadline ? ` Estimated completion: ${formatDateLabel(client.editing_deadline)}.` : ''}\n\n${BRAND.name}`;
    return { subject, html, text };
  }

  const expiresLabel = client.final_access_expires_at
    ? formatDateLabel(client.final_access_expires_at)
    : addDaysLabel(DRIVE_RETENTION_DAYS);
  const subject = `Your Edited Graduation Photos Are Ready! (${orderId})`;
  const bodyHtml = `
    <p style="margin:0 0 12px;">Hi <strong>${escapeHtml(name)}</strong>,</p>
    <p style="margin:0 0 12px;">All selected photos from your session (<strong>${escapeHtml(orderId)}</strong>) have been edited and are ready to download along with your PDF invoice inside your Google Drive folder.</p>
  `;
  const html = wrapEmailLayout({
    eyebrow: `EDITING COMPLETED · ${orderId}`,
    heading: 'Your edited photos are ready to download.',
    bodyHtml,
    ctaLabel: driveLink ? 'Open Google Drive Folder' : portalUrl ? 'Open Client Portal' : undefined,
    ctaUrl: driveLink || portalUrl || undefined,
    noticeTitle: `IMPORTANT · ${DRIVE_RETENTION_DAYS}-DAY DRIVE RETENTION`,
    noticeItems: [
      `Your Google Drive folder stays active for ${DRIVE_RETENTION_DAYS} days from now (until ${expiresLabel}).`,
      'Please download and back up all files to your personal device right away.',
      'After the retention window ends, files are removed from Drive to free up storage.'
    ],
    waUrl
  });
  const text = `Hi ${name},\n\nYour edited graduation photos (${orderId}) are ready to download!\n${driveLink ? `Google Drive: ${driveLink}\n` : ''}\nImportant: Your Drive folder stays active for ${DRIVE_RETENTION_DAYS} days (until ${expiresLabel}). Please download and back up your files soon.\n\n${BRAND.name}`;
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
      error: 'Client email is empty or invalid.'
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
