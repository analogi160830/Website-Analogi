import { ClientBooking, Transaction } from '../types';
import { getStatusDetails, formatDateIndo } from './formatters';

// Minimal zero-dependency ZIP writer (STORE method with standard CRC32) for native .xlsx generation
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBytes(entries: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression: STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

function escXml(val: string | number | undefined | null): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIdx1: number): string {
  let n = colIdx1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

interface CellSpec {
  v?: string | number;
  f?: string; // Excel formula without leading '='
  s?: number; // Style index
}

function buildCellXml(rowIdx: number, colIdx: number, cell: CellSpec): string {
  const ref = `${colLetter(colIdx)}${rowIdx}`;
  const sAttr = cell.s !== undefined ? ` s="${cell.s}"` : '';
  if (cell.f) {
    const vTag = cell.v !== undefined ? `<v>${escXml(cell.v)}</v>` : '';
    return `<c r="${ref}"${sAttr}><f>${escXml(cell.f)}</f>${vTag}</c>`;
  }
  if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    return `<c r="${ref}"${sAttr}><v>${cell.v}</v></c>`;
  }
  const text = cell.v === undefined || cell.v === null ? '' : String(cell.v);
  if (!text) {
    return `<c r="${ref}"${sAttr}/>`;
  }
  return `<c r="${ref}" t="inlineStr"${sAttr}><is><t>${escXml(text)}</t></is></c>`;
}

interface RowSpec {
  row: number;
  height?: number;
  cells: Record<number, CellSpec>;
}

function buildWorksheetXml(
  rows: RowSpec[],
  colWidths: number[],
  merges: string[] = [],
  freezePane?: { xSplit?: number; ySplit?: number }
): string {
  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const sheetViews = freezePane
    ? `<sheetViews><sheetView workbookViewId="0"><pane${freezePane.xSplit ? ` xSplit="${freezePane.xSplit}"` : ''}${freezePane.ySplit ? ` ySplit="${freezePane.ySplit}"` : ''} topLeftCell="${colLetter((freezePane.xSplit || 0) + 1)}${(freezePane.ySplit || 0) + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';

  const sortedRows = [...rows].sort((a, b) => a.row - b.row);
  const rowsXml = sortedRows
    .map(r => {
      const hAttr = r.height ? ` ht="${r.height}" customHeight="1"` : '';
      const colNums = Object.keys(r.cells)
        .map(Number)
        .sort((a, b) => a - b);
      const cellsXml = colNums.map(c => buildCellXml(r.row, c, r.cells[c])).join('');
      return `<row r="${r.row}"${hAttr}>${cellsXml}</row>`;
    })
    .join('');

  const mergesXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
      : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    sheetViews +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rowsXml}</sheetData>` +
    mergesXml +
    '</worksheet>'
  );
}

// Style indices matching STYLES_XML below
const S = {
  DEFAULT: 0,
  BANNER_CREAM: 1, // BESTARI 2026 warm cream banner (18pt bold)
  BANNER_NAVY: 2, // Navy #263442 white bold (14pt)
  TBL_HEADER_NAVY: 3, // Table header navy #263442 white bold
  TBL_HEADER_PEACH: 4, // Income header peach #FBD3C1 dark brown bold
  CELL_DATA: 5, // Normal bordered cell
  CELL_ZEBRA: 6, // Soft zebra bordered cell (#F8FAFC)
  CELL_CURRENCY: 7, // Rupiah bordered cell
  CELL_CURRENCY_ZEBRA: 8, // Rupiah zebra bordered cell
  CELL_CENTER: 9, // Centered bordered cell
  CELL_CENTER_ZEBRA: 10, // Centered zebra bordered cell
  TOTAL_LABEL: 11, // Total row label (#F1F5F9 bold)
  TOTAL_CURRENCY: 12, // Total row Rupiah (#F1F5F9 bold)
  TOTAL_NUM: 13, // Total row count (#F1F5F9 bold centered)
  KPI_GREEN_VAL: 14, // KPI Revenue value (#ECFDF5 emerald bold 14pt Rp)
  KPI_BLUE_VAL: 15, // KPI Clients value (#EFF6FF blue bold 14pt)
  KPI_GOLD_VAL: 16, // KPI Avg value (#FEF9E7 gold bold 14pt)
  KPI_PURPLE_VAL: 17, // KPI Lunas value (#F5F3FF purple bold 14pt)
  KPI_LABEL: 18, // KPI subtitle label (#F8FAFC muted bold 9pt)
  ST_CONFIRMED: 19, // 01 Blue #DBEAFE
  ST_SESSION: 20, // 02 Violet #EDE9FE
  ST_GALLERY: 21, // 03 Yellow #FEF08A
  ST_SELECTION: 22, // 04 Sky #E0F2FE
  ST_EDITING: 23, // 05 Amber/Orange #FED7AA
  ST_FINAL: 24, // 06 Teal #CCFBF1
  ST_FINISHED: 25, // 07 Green #BBF7D0
  ST_CANCELLED: 26, // Cancelled Rose #FFE4E6
  PAY_LUNAS: 27, // LUNAS Green #DCFCE7
  PAY_DP: 28, // DP Gold #FEF3C7
  SUBTITLE_CREAM: 29 // Subtitle warm cream
} as const;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="&quot;Rp &quot;#,##0"/>
  </numFmts>
  <fonts count="14">
    <font><sz val="10"/><color rgb="FF1E293B"/><name val="Calibri"/></font>
    <font><b/><sz val="18"/><color rgb="FF1E1B18"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF7C2D12"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF065F46"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF1E40AF"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF92400E"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF5B21B6"/><name val="Calibri"/></font>
    <font><b/><sz val="9"/><color rgb="FF64748B"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF166534"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF92400E"/><name val="Calibri"/></font>
    <font><sz val="10"/><color rgb="FF6B6156"/><name val="Calibri"/></font>
  </fonts>
  <fills count="21">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF7F4"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF263442"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFBD3C1"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF9E7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF5F3FF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEDE9FE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF08A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE0F2FE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFED7AA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFCCFBF1"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFBBF7D0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFE4E6"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="30">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="8" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="9" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="10" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="12" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="13" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="14" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="15" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="16" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="11" fillId="17" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="18" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="11" fillId="19" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="12" fillId="20" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="13" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

function statusStyleFor(status: ClientBooking['status']): number {
  switch (status) {
    case 'confirmed':
      return S.ST_CONFIRMED;
    case 'photo_session':
      return S.ST_SESSION;
    case 'file_uploaded':
      return S.ST_GALLERY;
    case 'selection_pending':
    case 'selection_submitted':
      return S.ST_SELECTION;
    case 'editing':
      return S.ST_EDITING;
    case 'final_access':
      return S.ST_FINAL;
    case 'completed':
      return S.ST_FINISHED;
    case 'cancelled':
      return S.ST_CANCELLED;
    default:
      return S.CELL_CENTER;
  }
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

function sortClientsChronologically(list: ClientBooking[]): ClientBooking[] {
  return [...list].sort((a, b) => {
    const dateCmp = (a.photo_date || '9999-12-31').localeCompare(b.photo_date || '9999-12-31');
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (a.session_time || '99:99').localeCompare(b.session_time || '99:99');
    if (timeCmp !== 0) return timeCmp;
    return (a.client_name || '').localeCompare(b.client_name || '', 'id', { sensitivity: 'base' });
  });
}

export function buildBestariWorkbookBytes(
  allClients: ClientBooking[],
  selectedYear: number,
  _transactions?: Transaction[]
): Uint8Array {
  const yearClients = sortClientsChronologically(
    allClients.filter(c => {
      if (c.status === 'cancelled') return false;
      const photoYear = Number((c.photo_date || '').slice(0, 4));
      return photoYear === selectedYear || c.booking_year === selectedYear;
    })
  );
  const activeClients = yearClients.length > 0 ? yearClients : sortClientsChronologically(allClients);

  // ---- SHEET 1: SUMMARY (Rekapan Tahunan Berwarna) ----
  const monthlyStats = MONTH_NAMES.map((name, mIdx) => {
    const inMonth = activeClients.filter(c => {
      const m = Number((c.photo_date || c.booking_date || '').slice(5, 7));
      return m === mIdx + 1;
    });
    const income = inMonth.reduce((sum, c) => sum + Number(c.total_price || c.package_price || 0), 0);
    return { name, count: inMonth.length, income };
  });

  const totalRevenue = activeClients.reduce(
    (sum, c) => sum + Number(c.total_price || c.package_price || 0),
    0
  );
  const totalClients = activeClients.length;
  const activeMonths = Math.max(1, monthlyStats.filter(m => m.count > 0).length);
  const avgPerMonth = (totalClients / activeMonths).toFixed(1).replace('.', ',');
  const lunasCount = activeClients.filter(c => c.payment_status === 'PAID').length;

  const fgCounts = new Map<string, number>();
  const campusCounts = new Map<string, number>();
  activeClients.forEach(c => {
    const fgs =
      Array.isArray(c.sessions) && c.sessions.length > 0
        ? c.sessions.map(s => (s.photographer || '').trim()).filter(Boolean)
        : [(c.photographer || '').trim()].filter(Boolean);
    fgs.forEach(fg => {
      if (fg && fg.toLowerCase() !== 'unassigned') {
        fgCounts.set(fg, (fgCounts.get(fg) || 0) + 1);
      }
    });
    const camp = (c.campus || '').trim();
    if (camp) campusCounts.set(camp, (campusCounts.get(camp) || 0) + 1);
  });

  const topFgs = Array.from(fgCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const topCampuses = Array.from(campusCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const summaryRows: RowSpec[] = [
    {
      row: 2,
      height: 36,
      cells: {
        2: { v: `ANALOGI PICT · REPORT ${selectedYear}`, s: S.BANNER_CREAM },
        3: { s: S.BANNER_CREAM },
        4: { s: S.BANNER_CREAM },
        5: { s: S.BANNER_CREAM },
        6: { s: S.BANNER_CREAM },
        7: { s: S.BANNER_CREAM },
        8: { s: S.BANNER_CREAM },
        9: { s: S.BANNER_CREAM },
        10: { s: S.BANNER_CREAM }
      }
    },
    {
      row: 4,
      height: 30,
      cells: {
        2: { v: totalRevenue, f: 'SUM(D9:D20)', s: S.KPI_GREEN_VAL },
        3: { s: S.KPI_GREEN_VAL },
        4: { v: totalClients, f: 'SUM(C9:C20)', s: S.KPI_BLUE_VAL },
        6: { v: `${avgPerMonth} Clients / Month`, s: S.KPI_GOLD_VAL },
        7: { s: S.KPI_GOLD_VAL },
        9: { v: `${lunasCount} / ${totalClients} PAID`, s: S.KPI_PURPLE_VAL },
        10: { s: S.KPI_PURPLE_VAL }
      }
    },
    {
      row: 5,
      height: 20,
      cells: {
        2: { v: 'TOTAL REVENUE', s: S.KPI_LABEL },
        3: { s: S.KPI_LABEL },
        4: { v: 'TOTAL CLIENT', s: S.KPI_LABEL },
        6: { v: 'AVERAGE CLIENT', s: S.KPI_LABEL },
        7: { s: S.KPI_LABEL },
        9: { v: 'PAYMENT STATUS', s: S.KPI_LABEL },
        10: { s: S.KPI_LABEL }
      }
    },
    {
      row: 7,
      height: 26,
      cells: {
        2: { v: 'I N C O M E   B U L A N A N', s: S.TBL_HEADER_PEACH },
        3: { s: S.TBL_HEADER_PEACH },
        4: { s: S.TBL_HEADER_PEACH },
        6: { v: 'TOP 5 PHOTOGRAPHER', s: S.TBL_HEADER_NAVY },
        7: { s: S.TBL_HEADER_NAVY },
        9: { v: 'TOP 5 CAMPUS', s: S.TBL_HEADER_NAVY },
        10: { s: S.TBL_HEADER_NAVY }
      }
    },
    {
      row: 8,
      height: 22,
      cells: {
        2: { v: 'Month', s: S.TBL_HEADER_NAVY },
        3: { v: 'Clients', s: S.TBL_HEADER_NAVY },
        4: { v: 'Total Income', s: S.TBL_HEADER_NAVY },
        6: { v: 'Photographer', s: S.TOTAL_LABEL },
        7: { v: 'Client', s: S.TOTAL_NUM },
        9: { v: 'Campus', s: S.TOTAL_LABEL },
        10: { v: 'Client', s: S.TOTAL_NUM }
      }
    }
  ];

  monthlyStats.forEach((m, idx) => {
    const rNum = 9 + idx;
    const isAlt = idx % 2 === 1;
    const cells: Record<number, CellSpec> = {
      2: { v: m.name, s: isAlt ? S.CELL_ZEBRA : S.CELL_DATA },
      3: { v: m.count, s: isAlt ? S.CELL_CENTER_ZEBRA : S.CELL_CENTER },
      4: { v: m.income, s: isAlt ? S.CELL_CURRENCY_ZEBRA : S.CELL_CURRENCY }
    };
    if (idx < topFgs.length) {
      cells[6] = { v: topFgs[idx][0], s: isAlt ? S.CELL_ZEBRA : S.CELL_DATA };
      cells[7] = { v: topFgs[idx][1], s: isAlt ? S.CELL_CENTER_ZEBRA : S.CELL_CENTER };
    }
    if (idx < topCampuses.length) {
      cells[9] = { v: topCampuses[idx][0], s: isAlt ? S.CELL_ZEBRA : S.CELL_DATA };
      cells[10] = { v: topCampuses[idx][1], s: isAlt ? S.CELL_CENTER_ZEBRA : S.CELL_CENTER };
    }
    summaryRows.push({ row: rNum, height: 21, cells });
  });

  summaryRows.push({
    row: 21,
    height: 24,
    cells: {
      2: { v: 'TOTAL', s: S.TOTAL_LABEL },
      3: { v: totalClients, f: 'SUM(C9:C20)', s: S.TOTAL_NUM },
      4: { v: totalRevenue, f: 'SUM(D9:D20)', s: S.TOTAL_CURRENCY }
    }
  });

  const summaryXml = buildWorksheetXml(
    summaryRows,
    [3, 18, 15, 22, 4, 22, 12, 4, 24, 12],
    ['B2:J2', 'B4:C4', 'B5:C5', 'F4:G4', 'F5:G5', 'I4:J4', 'I5:J5', 'B7:D7', 'F7:G7', 'I7:J7']
  );

  // ---- SHEET 2: DATA_ORDER (Database Klien Berwarna) ----
  const lastDataRow = Math.max(5, 4 + activeClients.length);
  const dataOrderRows: RowSpec[] = [
    {
      row: 1,
      height: 30,
      cells: {
        1: { v: `ANALOGI PICT SCHEDULE ${selectedYear}`, s: S.BANNER_NAVY },
        2: { s: S.BANNER_NAVY },
        3: { s: S.BANNER_NAVY },
        4: { s: S.BANNER_NAVY },
        5: { s: S.BANNER_NAVY },
        6: { s: S.BANNER_NAVY },
        7: { s: S.BANNER_NAVY },
        8: { s: S.BANNER_NAVY },
        9: { s: S.BANNER_NAVY },
        10: { s: S.BANNER_NAVY },
        11: { s: S.BANNER_NAVY },
        12: { s: S.BANNER_NAVY },
        13: { v: 'TOTAL REVENUE', s: S.TBL_HEADER_PEACH },
        14: { v: totalRevenue, f: `SUM(N5:N${lastDataRow})`, s: S.KPI_GREEN_VAL },
        15: { s: S.KPI_GREEN_VAL },
        16: { s: S.KPI_GREEN_VAL }
      }
    },
    {
      row: 2,
      height: 20,
      cells: {
        1: {
          v: `Exported from the Analogi Pict web · Total ${activeClients.length} active clients`,
          s: S.SUBTITLE_CREAM
        }
      }
    },
    {
      row: 4,
      height: 26,
      cells: {
        1: { v: 'Order ID', s: S.TBL_HEADER_NAVY },
        2: { v: 'Status', s: S.TBL_HEADER_NAVY },
        3: { v: 'Booked On', s: S.TBL_HEADER_NAVY },
        4: { v: 'Photo Date', s: S.TBL_HEADER_NAVY },
        5: { v: 'Time', s: S.TBL_HEADER_NAVY },
        6: { v: 'Package', s: S.TBL_HEADER_NAVY },
        7: { v: 'Client Name', s: S.TBL_HEADER_NAVY },
        8: { v: 'Campus', s: S.TBL_HEADER_NAVY },
        9: { v: 'Photo Location', s: S.TBL_HEADER_NAVY },
        10: { v: 'Photographer', s: S.TBL_HEADER_NAVY },
        11: { v: 'No HP', s: S.TBL_HEADER_NAVY },
        12: { v: 'Instagram', s: S.TBL_HEADER_NAVY },
        13: { v: 'Payment', s: S.TBL_HEADER_NAVY },
        14: { v: 'Price', s: S.TBL_HEADER_NAVY },
        15: { v: 'Paid', s: S.TBL_HEADER_NAVY },
        16: { v: 'Remaining', s: S.TBL_HEADER_NAVY }
      }
    }
  ];

  activeClients.forEach((c, idx) => {
    const rNum = 5 + idx;
    const isAlt = idx % 2 === 1;
    const baseText = isAlt ? S.CELL_ZEBRA : S.CELL_DATA;
    const baseCenter = isAlt ? S.CELL_CENTER_ZEBRA : S.CELL_CENTER;
    const baseCurr = isAlt ? S.CELL_CURRENCY_ZEBRA : S.CELL_CURRENCY;
    const totalPrice = Number(c.total_price || c.package_price || 0);
    const paidAmount = Number(c.paid_amount || 0);
    const remaining = Math.max(0, totalPrice - paidAmount);

    dataOrderRows.push({
      row: rNum,
      height: 22,
      cells: {
        1: { v: c.order_id, s: baseCenter },
        2: { v: getStatusDetails(c.status).label, s: statusStyleFor(c.status) },
        3: { v: c.booking_date ? formatDateIndo(c.booking_date) : '-', s: baseCenter },
        4: { v: c.photo_date ? formatDateIndo(c.photo_date) : '-', s: baseCenter },
        5: { v: c.session_time || '-', s: baseCenter },
        6: { v: c.package_name || '-', s: baseText },
        7: { v: c.client_name || '-', s: baseText },
        8: { v: c.campus || '-', s: baseText },
        9: { v: c.photo_location || '-', s: baseText },
        10: { v: c.photographer || 'Unassigned', s: baseText },
        11: { v: c.phone || '-', s: baseText },
        12: { v: c.instagram || '-', s: baseText },
        13: {
          v: c.payment_status === 'PAID' ? 'PAID' : 'DP',
          s: c.payment_status === 'PAID' ? S.PAY_LUNAS : S.PAY_DP
        },
        14: { v: totalPrice, s: baseCurr },
        15: { v: paidAmount, s: baseCurr },
        16: { v: remaining, s: baseCurr }
      }
    });
  });

  const dataOrderXml = buildWorksheetXml(
    dataOrderRows,
    [16, 22, 15, 15, 16, 18, 24, 18, 24, 18, 16, 16, 13, 16, 16, 16],
    ['A1:L1', 'N1:P1', 'A2:P2'],
    { ySplit: 4 }
  );

  // ---- SHEET 3: DASHBOARD (Jadwal Mendatang & Antrean Editing) ----
  const todayIso = new Date().toISOString().split('T')[0];
  const upcomingSessions = activeClients
    .filter(c => (c.photo_date || '') >= todayIso && (c.status === 'confirmed' || c.status === 'photo_session'))
    .slice(0, 60);
  const editingQueue = activeClients
    .filter(c => c.status === 'editing' || c.status === 'selection_submitted')
    .sort((a, b) => (a.editing_deadline || '9999-12-31').localeCompare(b.editing_deadline || '9999-12-31'))
    .slice(0, 60);

  const dashboardRows: RowSpec[] = [
    {
      row: 2,
      height: 32,
      cells: {
        1: { v: `Dashboard Analogi Pict ${selectedYear} · Session Schedule & Editing Deadlines`, s: S.BANNER_CREAM },
        2: { s: S.BANNER_CREAM },
        3: { s: S.BANNER_CREAM },
        4: { s: S.BANNER_CREAM },
        5: { s: S.BANNER_CREAM },
        6: { s: S.BANNER_CREAM },
        7: { s: S.BANNER_CREAM },
        8: { s: S.BANNER_CREAM },
        9: { s: S.BANNER_CREAM },
        10: { s: S.BANNER_CREAM },
        11: { s: S.BANNER_CREAM },
        12: { s: S.BANNER_CREAM },
        13: { s: S.BANNER_CREAM },
        14: { s: S.BANNER_CREAM }
      }
    },
    {
      row: 4,
      height: 25,
      cells: {
        1: { v: 'Photo Date', s: S.TBL_HEADER_NAVY },
        2: { v: 'Time', s: S.TBL_HEADER_NAVY },
        3: { v: 'Client Name', s: S.TBL_HEADER_NAVY },
        4: { v: 'Campus', s: S.TBL_HEADER_NAVY },
        5: { v: 'Photo Location', s: S.TBL_HEADER_NAVY },
        6: { v: 'Photographer', s: S.TBL_HEADER_NAVY },
        7: { v: 'Package', s: S.TBL_HEADER_NAVY },
        9: { v: 'Deadline Edit', s: S.TBL_HEADER_PEACH },
        10: { v: 'Client Name', s: S.TBL_HEADER_NAVY },
        11: { v: 'Campus', s: S.TBL_HEADER_NAVY },
        12: { v: 'Package', s: S.TBL_HEADER_NAVY },
        13: { v: 'Quota', s: S.TBL_HEADER_NAVY },
        14: { v: 'Status', s: S.TBL_HEADER_NAVY }
      }
    }
  ];

  const maxDashRows = Math.max(upcomingSessions.length, editingQueue.length, 1);
  for (let i = 0; i < maxDashRows; i++) {
    const rNum = 5 + i;
    const isAlt = i % 2 === 1;
    const tStyle = isAlt ? S.CELL_ZEBRA : S.CELL_DATA;
    const cStyle = isAlt ? S.CELL_CENTER_ZEBRA : S.CELL_CENTER;
    const cells: Record<number, CellSpec> = {};

    const up = upcomingSessions[i];
    if (up) {
      cells[1] = { v: up.photo_date ? formatDateIndo(up.photo_date) : '-', s: cStyle };
      cells[2] = { v: up.session_time || '-', s: cStyle };
      cells[3] = { v: up.client_name, s: tStyle };
      cells[4] = { v: up.campus, s: tStyle };
      cells[5] = { v: up.photo_location || '-', s: tStyle };
      cells[6] = { v: up.photographer || 'Unassigned', s: tStyle };
      cells[7] = { v: up.package_name, s: tStyle };
    }

    const ed = editingQueue[i];
    if (ed) {
      cells[9] = { v: ed.editing_deadline ? formatDateIndo(ed.editing_deadline) : '-', s: cStyle };
      cells[10] = { v: ed.client_name, s: tStyle };
      cells[11] = { v: ed.campus, s: tStyle };
      cells[12] = { v: ed.package_name, s: tStyle };
      cells[13] = { v: ed.edit_quota || 0, s: cStyle };
      cells[14] = { v: getStatusDetails(ed.status).label, s: statusStyleFor(ed.status) };
    }

    if (Object.keys(cells).length > 0) {
      dashboardRows.push({ row: rNum, height: 22, cells });
    }
  }

  const dashboardXml = buildWorksheetXml(
    dashboardRows,
    [15, 15, 22, 16, 22, 16, 16, 3, 15, 22, 16, 16, 10, 20],
    ['A2:N2'],
    { ySplit: 4 }
  );

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="SUMMARY" sheetId="1" r:id="rId1"/>
    <sheet name="DATA_ORDER" sheetId="2" r:id="rId2"/>
    <sheet name="DASHBOARD" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return buildZipBytes([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: STYLES_XML },
    { name: 'xl/worksheets/sheet1.xml', content: summaryXml },
    { name: 'xl/worksheets/sheet2.xml', content: dataOrderXml },
    { name: 'xl/worksheets/sheet3.xml', content: dashboardXml }
  ]);
}

export function downloadBestariExcelReport(
  clients: ClientBooking[],
  selectedYear: number,
  transactions?: Transaction[]
): void {
  const bytes = buildBestariWorkbookBytes(clients, selectedYear, transactions);
  const blob = new Blob([bytes as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `AnalogiPict-Schedule-Report-${selectedYear}-${new Date().toISOString().split('T')[0]}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}
