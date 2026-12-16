import { jsPDF } from 'jspdf';
import { isTransactionOfClient } from './transactions';
import { AddOnItem, ClientBooking, Transaction } from '../types';
import { formatDateIndoLong, formatRupiah } from './formatters';
import { BRAND, BANK_LINE } from '../config/brand';

export function buildInvoiceNumber(client: ClientBooking): string {
  if (client.invoice_number) return client.invoice_number;
  const cleanOrder = client.order_id.replace(/[^A-Z0-9-]/gi, '').toUpperCase();
  return `INV-AP/${cleanOrder}`;
}

export function buildInvoiceFileName(client: ClientBooking): string {
  const safeName = client.client_name.replace(/[^a-zA-Z0-9\s-]/g, '').trim().replace(/\s+/g, '_');
  const prefix = client.payment_status === 'PAID' ? 'INVOICE_PAID' : 'INVOICE_DP';
  return `${prefix}_${client.order_id}_${safeName}.pdf`;
}

export function generateInvoicePdfBlob(
  client: ClientBooking,
  transactions: Transaction[],
  addons: AddOnItem[] = []
): Blob {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const invoiceNo = buildInvoiceNumber(client);
  const issuedDate = formatDateIndoLong(
    client.invoice_issued_at || new Date().toISOString().split('T')[0]
  );
  const totalBill = client.total_price || client.package_price || 0;
  const isPaidFull = client.payment_status === 'PAID' || client.paid_amount >= totalBill;
  const verifiedPaid = isPaidFull ? totalBill : Math.max(0, client.paid_amount || 0);
  const remainingBill = Math.max(0, totalBill - verifiedPaid);

  // Dark editorial header block
  doc.setFillColor(12, 14, 19);
  doc.rect(0, 0, pageWidth, 44, 'F');

  // Gold accent bar
  doc.setFillColor(197, 165, 114);
  doc.rect(0, 44, pageWidth, 1.5, 'F');

  // Brand title
  doc.setTextColor(197, 165, 114);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('ANALOGI PICT', margin, 19);

  doc.setTextColor(216, 196, 157);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${BRAND.hashtag}  |  ${BRAND.tagline}`, margin, 26);

  doc.setTextColor(160, 165, 175);
  doc.setFontSize(8.5);
  doc.text('Official Proof of Payment & Invoice for Graduation Photography Services', margin, 33);

  // Right header: INVOICE & Status stamp
  doc.setTextColor(242, 241, 237);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('INVOICE', pageWidth - margin, 18, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(216, 196, 157);
  doc.text(invoiceNo, pageWidth - margin, 24, { align: 'right' });

  if (isPaidFull) {
    doc.setFillColor(16, 185, 129);
    doc.roundedRect(pageWidth - margin - 26, 28.5, 26, 8, 2, 2, 'F');
    doc.setTextColor(11, 12, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('PAID', pageWidth - margin - 13, 33.8, { align: 'center' });
  } else {
    doc.setFillColor(245, 158, 11);
    doc.roundedRect(pageWidth - margin - 34, 28.5, 34, 8, 2, 2, 'F');
    doc.setTextColor(11, 12, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('DEPOSIT VERIFIED', pageWidth - margin - 17, 33.8, { align: 'center' });
  }

  // Section 1: Client & Invoice Metadata
  let y = 55;
  doc.setFillColor(248, 247, 244);
  doc.roundedRect(margin, y, contentWidth, 38, 2.5, 2.5, 'F');
  doc.setDrawColor(225, 220, 210);
  doc.roundedRect(margin, y, contentWidth, 38, 2.5, 2.5, 'S');

  doc.setTextColor(120, 115, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('BILLED TO', margin + 5, y + 7);
  doc.text('ORDER & SCHEDULE DETAILS', margin + contentWidth / 2 + 4, y + 7);

  doc.setTextColor(25, 28, 34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(client.client_name, margin + 5, y + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70, 74, 84);
  doc.text(`Campus: ${client.campus}`, margin + 5, y + 20);
  doc.text(`WhatsApp: ${client.phone}`, margin + 5, y + 25.5);
  doc.text(
    `Region: ${client.region_id.toUpperCase()}  |  ID Portal: ${client.client_id_display}`,
    margin + 5,
    y + 31
  );

  // Right column metadata
  const rightColX = margin + contentWidth / 2 + 4;
  doc.text(`No. Order: ${client.order_id}`, rightColX, y + 14);
  doc.text(`Issue Date: ${issuedDate}`, rightColX, y + 20);
  doc.text(
    `Session Schedule: ${formatDateIndoLong(client.photo_date)} (${client.session_time} WIB)`,
    rightColX,
    y + 25.5
  );
  doc.text(
    `Photographer: ${
      client.photographer && client.photographer !== 'Unassigned'
        ? client.photographer
        : 'Analogi Pict Team'
    }`,
    rightColX,
    y + 31
  );

  // Section 2: Line items table
  y += 47;
  doc.setFillColor(23, 26, 32);
  doc.rect(margin, y, contentWidth, 9, 'F');
  doc.setTextColor(216, 196, 157);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('SERVICE DESCRIPTION', margin + 4, y + 6);
  doc.text('DETAILS', margin + 96, y + 6);
  doc.text('NOMINAL', pageWidth - margin - 4, y + 6, { align: 'right' });

  y += 9;
  const rows: Array<{ title: string; detail: string; amount: number }> = [
    {
      title: `Graduation Photo Package — ${client.package_name}`,
      detail: `Quota ${client.edit_quota} Edited Photos (${client.region_id.toUpperCase()})`,
      amount: client.package_price || totalBill
    }
  ];

  let addonRecordedTotal = 0;
  (client.selected_addons || []).forEach(addonName => {
    const matched = addons.find(a => a.name === addonName);
    const price = matched?.price ?? 0;
    addonRecordedTotal += price;
    rows.push({
      title: `Add-on: ${addonName}`,
      detail: matched?.description
        ? matched.description.slice(0, 42) + (matched.description.length > 42 ? '...' : '')
        : 'Additional graduation session service',
      amount: price
    });
  });

  const remainingAddonDiff = totalBill - (client.package_price || 0) - addonRecordedTotal;
  if (remainingAddonDiff > 0) {
    rows.push({
      title: 'Adjustments / Additional Add-ons',
      detail: 'Agreed additional package services',
      amount: remainingAddonDiff
    });
  }

  rows.forEach((row, index) => {
    const rowHeight = 12;
    if (index % 2 === 1) {
      doc.setFillColor(249, 249, 250);
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
    }
    doc.setDrawColor(230, 232, 236);
    doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

    doc.setTextColor(25, 28, 34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(row.title, margin + 4, y + 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 100, 110);
    doc.text(row.detail, margin + 96, y + 7.5);

    doc.setTextColor(25, 28, 34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(row.amount > 0 ? formatRupiah(row.amount) : 'Included', pageWidth - margin - 4, y + 7.5, {
      align: 'right'
    });
    y += rowHeight;
  });

  // Totals box
  y += 6;
  const summaryX = margin + contentWidth - 82;
  doc.setFillColor(248, 247, 244);
  doc.roundedRect(summaryX, y, 82, 28, 2, 2, 'F');
  doc.setDrawColor(197, 165, 114);
  doc.roundedRect(summaryX, y, 82, 28, 2, 2, 'S');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 85, 95);
  doc.text('Total Bill', summaryX + 4, y + 7);
  doc.text(formatRupiah(totalBill), pageWidth - margin - 4, y + 7, { align: 'right' });

  doc.text('Total Verified', summaryX + 4, y + 13.5);
  doc.setTextColor(isPaidFull ? 16 : 180, isPaidFull ? 145 : 115, isPaidFull ? 100 : 15);
  doc.setFont('helvetica', 'bold');
  doc.text(formatRupiah(verifiedPaid), pageWidth - margin - 4, y + 13.5, { align: 'right' });

  doc.setDrawColor(215, 205, 185);
  doc.line(summaryX + 4, y + 17, pageWidth - margin - 4, y + 17);

  doc.setTextColor(20, 24, 30);
  doc.setFontSize(9.5);
  doc.text('Remaining Balance', summaryX + 4, y + 23.5);
  if (isPaidFull) {
    doc.setTextColor(16, 145, 100);
    doc.text('Rp 0 (PAID)', pageWidth - margin - 4, y + 23.5, { align: 'right' });
  } else {
    doc.setTextColor(180, 110, 10);
    doc.text(formatRupiah(remainingBill), pageWidth - margin - 4, y + 23.5, { align: 'right' });
  }

  // Payment history section
  const clientTxs = transactions.filter(
    t => isTransactionOfClient(t, client) && t.status === 'verified'
  );

  y += 38;
  doc.setTextColor(25, 28, 34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Verified Payment History', margin, y);
  y += 4;

  if (clientTxs.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(95, 100, 110);
    doc.text(
      `• Payment verified by Analogi Admin (${formatRupiah(verifiedPaid)})`,
      margin + 2,
      y + 5
    );
    y += 10;
  } else {
    clientTxs.slice(0, 5).forEach(tx => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(70, 74, 84);
      doc.text(
        `• ${formatDateIndoLong(tx.date)} — ${tx.type} (${tx.payment_method})`,
        margin + 2,
        y + 5
      );
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(25, 28, 34);
      doc.text(formatRupiah(tx.amount), pageWidth - margin - 2, y + 5, { align: 'right' });
      y += 6.5;
    });
  }

  // Footer
  const footerY = 266;
  doc.setDrawColor(225, 220, 210);
  doc.line(margin, footerY - 6, pageWidth - margin, footerY - 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(25, 28, 34);
  doc.text('Official Analogi Pict Account:', margin, footerY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(85, 90, 100);
  doc.text(BANK_LINE, margin, footerY + 5);
  doc.text(
    'This document is issued automatically by the Analogi Pict Operational System & is valid as proof of payment.',
    margin,
    footerY + 11
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(150, 120, 70);
  doc.text('Analogi Admin', pageWidth - margin, footerY + 4, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 125, 135);
  doc.text('Electronically Verified', pageWidth - margin, footerY + 9, { align: 'right' });

  return doc.output('blob');
}

export function downloadInvoicePdf(
  client: ClientBooking,
  transactions: Transaction[],
  addons: AddOnItem[] = []
) {
  const blob = generateInvoicePdfBlob(client, transactions, addons);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = buildInvoiceFileName(client);
  link.click();
  URL.revokeObjectURL(url);
}
