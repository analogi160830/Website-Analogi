import type { PackagePlan, Region } from '../types';

export interface ParsedBookingDraft {
  id: string;
  clientName: string;
  campus: string;
  photoLocation: string;
  photoDate: string;
  rawDateText: string;
  sessionTime: string;
  packageQuery: string;
  packageId: string;
  region: Region;
  regionDetected: 'auto' | 'default';
  phone: string;
  email: string;
  instagram: string;
  notes: string;
  status: 'ready' | 'sending' | 'saved' | 'error';
  errorMsg?: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  peb: 2,
  februari: 2,
  pebruari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  ags: 8,
  agust: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oct: 10,
  oktober: 10,
  october: 10,
  nov: 11,
  nop: 11,
  november: 11,
  nopember: 11,
  des: 12,
  dec: 12,
  desember: 12,
  december: 12
};

const SURABAYA_CAMPUS_PATTERNS = [
  /\bunair\b/i,
  /airlangga/i,
  /\bits\b/i,
  /sepuluh\s+nopember/i,
  /\bunesa\b/i,
  /negeri\s+surabaya/i,
  /upn\s*(veteran)?\s*(jatim|jawa\s*timur)/i,
  /\buinsa\b/i,
  /sunan\s+ampel/i,
  /\bubaya\b/i,
  /universitas\s+surabaya/i,
  /\bpetra\b/i,
  /\bciputra\b/i,
  /\bum\s*surabaya\b/i,
  /\bumsurabaya\b/i,
  /hang\s+tuah/i,
  /\bunitomo\b/i,
  /dr\.?\s*soetomo/i,
  /\buntag\s+surabaya\b/i,
  /\bunusa\b/i,
  /nahdlatul\s+ulama\s+surabaya/i,
  /wijaya\s+kusuma/i,
  /\buwks\b/i,
  /widya\s+mandala/i,
  /\bstiesia\b/i,
  /\bperbanas\b/i,
  /\bpens\b/i,
  /\bppns\b/i,
  /poltekkes\s+surabaya/i,
  /\bstikom\b/i,
  /\bnarotama\b/i,
  /bhayangkara/i,
  /\bubhara\b/i,
  /trunojoyo/i,
  /\bumsida\b/i,
  /sidoarjo/i,
  /\bumg\b/i,
  /gresik/i,
  /\bsurabaya\b/i
];

const MALANG_CAMPUS_PATTERNS = [
  /\bub\b/i,
  /brawijaya/i,
  /\bum\b(?!\s*surabaya)/i,
  /negeri\s+malang/i,
  /\bumm\b/i,
  /muhammadiyah\s+malang/i,
  /\buin\s*malang\b/i,
  /\buinma\b/i,
  /maulana\s+malik\s+ibrahim/i,
  /\bpolinema\b/i,
  /poltekkes\s+malang/i,
  /\bunisma\b/i,
  /islam\s+malang/i,
  /\bunmer\b/i,
  /merdeka\s+malang/i,
  /\bitn\b/i,
  /\bunikama\b/i,
  /kanjuruhan/i,
  /\buniga\b/i,
  /gajayana/i,
  /ma\s*chung/i,
  /widyagama/i,
  /tribhuwana/i,
  /\bunitri\b/i,
  /\bstiki\b/i,
  /binus\s+malang/i,
  /asia\s+malang/i,
  /\bunidha\b/i,
  /budi\s+utomo/i,
  /\buibu\b/i,
  /\bmalang\b/i,
  /\bbatu\b/i
];

export function detectCampusRegion(campus: string): {
  region: Region;
  detected: 'auto' | 'default';
} {
  const clean = (campus || '').trim();
  if (!clean) return { region: 'malang', detected: 'default' };
  if (SURABAYA_CAMPUS_PATTERNS.some(rx => rx.test(clean))) {
    return { region: 'surabaya', detected: 'auto' };
  }
  if (MALANG_CAMPUS_PATTERNS.some(rx => rx.test(clean))) {
    return { region: 'malang', detected: 'auto' };
  }
  return { region: 'malang', detected: 'default' };
}

export function parseIndoDateToIso(raw: string): string {
  const text = (raw || '').trim();
  if (!text) return '';

  const isoMatch = text.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const dmyNum = text.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmyNum) {
    const [, d, m, yRaw] = dmyNum;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const namedMatch = text.match(/(\d{1,2})\s+([a-zA-Z]+)\s+(\d{2,4})/);
  if (namedMatch) {
    const day = Number(namedMatch[1]);
    const monthKey = namedMatch[2].toLowerCase().replace(/[^a-z]/g, '');
    const month = MONTH_MAP[monthKey];
    const yearRaw = namedMatch[3];
    const year = yearRaw.length === 2 ? Number(`20${yearRaw}`) : Number(yearRaw);
    if (month && day >= 1 && day <= 31 && year >= 2020 && year <= 2035) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return '';
}

function normalizePhone(raw: string): string {
  const cleaned = (raw || '').replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+62')) return `0${cleaned.slice(3)}`;
  if (cleaned.startsWith('62') && cleaned.length >= 10) return `0${cleaned.slice(2)}`;
  return cleaned;
}

function normalizeInstagram(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === '-') return '';
  const withoutUrl = trimmed
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/[/?#].*$/, '')
    .trim();
  if (!withoutUrl) return '';
  return withoutUrl.startsWith('@') ? withoutUrl : `@${withoutUrl}`;
}

export function matchPackageForRegion(
  query: string,
  region: Region,
  packages: PackagePlan[]
): string {
  const activeRegionPkgs = packages.filter(p => p.is_active !== false && p.region === region);
  const pool =
    activeRegionPkgs.length > 0 ? activeRegionPkgs : packages.filter(p => p.is_active !== false);
  if (pool.length === 0) return '';

  const q = (query || '').trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  if (!q) return pool[0].id;

  const direct = pool.find(p => {
    const name = p.name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
    return name === q || name.includes(q) || q.includes(name);
  });
  if (direct) return direct.id;

  const qTokens = q.split(' ').filter(Boolean);
  let bestPkg = pool[0];
  let bestScore = 0;
  for (const pkg of pool) {
    const pTokens = pkg.name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const hits = qTokens.filter(t => pTokens.some(pt => pt.includes(t) || t.includes(pt))).length;
    if (hits > bestScore) {
      bestScore = hits;
      bestPkg = pkg;
    }
  }
  return bestPkg.id;
}

const FOOTER_STOP_PATTERNS = [
  /untuk\s+pembayaran\s+dp/i,
  /transfer\s+bisa\s+dikirim/i,
  /mohon\s+konfirmasi\s+segera/i,
  /salam\s+hangat/i,
  /^terima\s*kasih/i,
  /^thank\s*you/i,
  /to\s+secure\s+your\s+slot/i
];

type FieldKey =
  | 'clientName'
  | 'campus'
  | 'photoLocation'
  | 'photoDate'
  | 'sessionTime'
  | 'packageQuery'
  | 'phone'
  | 'email'
  | 'instagram'
  | 'notes';

const FIELD_LINE_REGEX =
  /^\s*(?:[*_~•\-📌👉\s]*)(nama\s*klien|nama\s*lengkap|client\s*name|full\s*name|nama|name|kampus|campus|univ(?:ersit(?:as|y))?|lokasi\s*foto|lokasi\s*\/?\s*spot|photo\s*location|lokasi|location|tanggal\s*foto|tgl\s*foto|photo\s*date|tanggal|date|jam\s*sesi|session\s*time|jam|time|waktu|paket\s*foto|package|paket|no\.?\s*hp|no\.?\s*wa|phone|whatsapp|wa|hp|e-?mail|instagram|ig|catatan|notes?)\s*[*_~]*\s*:\s*(.*)$/i;

function mapFieldKey(rawLabel: string): FieldKey | null {
  const k = rawLabel.toLowerCase().replace(/\s+/g, ' ').trim();
  if (k === 'nama klien' || k === 'nama lengkap' || k === 'client name' || k === 'full name' || k === 'nama' || k === 'name') return 'clientName';
  if (k === 'kampus' || k === 'campus' || k.startsWith('univ')) return 'campus';
  if (k.startsWith('lokasi') || k.includes('location')) return 'photoLocation';
  if (k.startsWith('tanggal') || k.startsWith('tgl') || k.includes('date')) return 'photoDate';
  if (k.startsWith('jam') || k === 'waktu' || k.includes('time')) return 'sessionTime';
  if (k.startsWith('paket') || k === 'package') return 'packageQuery';
  if (k.includes('hp') || k.includes('wa') || k === 'whatsapp' || k === 'phone') return 'phone';
  if (k === 'email' || k === 'e-mail') return 'email';
  if (k === 'instagram' || k === 'ig') return 'instagram';
  if (k === 'catatan' || k.startsWith('note')) return 'notes';
  return null;
}

function splitRawChatBlocks(rawText: string): string[] {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: string[][] = [];
  let current: string[] = [];
  let currentHasName = false;

  for (const line of lines) {
    const isHeaderMarker = /booking\s+(analogi|bestari)\s+reservasi|new\s+booking/i.test(line);
    const fieldMatch = line.match(FIELD_LINE_REGEX);
    const isNameLine = Boolean(fieldMatch && mapFieldKey(fieldMatch[1]) === 'clientName');

    if ((isHeaderMarker && currentHasName) || (isNameLine && currentHasName)) {
      blocks.push(current);
      current = [line];
      currentHasName = isNameLine;
    } else {
      current.push(line);
      if (isNameLine) currentHasName = true;
    }
  }
  if (current.length > 0 && currentHasName) {
    blocks.push(current);
  }

  return blocks.map(b => b.join('\n')).filter(Boolean);
}

export function parseBookingChatBatch(
  rawText: string,
  packages: PackagePlan[]
): ParsedBookingDraft[] {
  const blocks = splitRawChatBlocks(rawText);
  return blocks.map((block, idx) => {
    const fields: Record<FieldKey, string> = {
      clientName: '',
      campus: '',
      photoLocation: '',
      photoDate: '',
      sessionTime: '',
      packageQuery: '',
      phone: '',
      email: '',
      instagram: '',
      notes: ''
    };

    const noteLines: string[] = [];
    let activeField: FieldKey | null = null;
    let hitFooter = false;

    for (const rawLine of block.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;

      if (FOOTER_STOP_PATTERNS.some(rx => rx.test(line))) {
        hitFooter = true;
        activeField = null;
        continue;
      }
      if (hitFooter) continue;

      const match = line.match(FIELD_LINE_REGEX);
      if (match) {
        const key = mapFieldKey(match[1]);
        const value = match[2].trim();
        if (key) {
          activeField = key;
          if (key === 'notes') {
            if (value) noteLines.push(value);
          } else {
            fields[key] = value;
          }
          continue;
        }
      }

      if (activeField === 'notes') {
        noteLines.push(line);
      }
    }

    const { region, detected } = detectCampusRegion(fields.campus);
    const packageId = matchPackageForRegion(fields.packageQuery, region, packages);

    return {
      id: `draft-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      clientName: fields.clientName,
      campus: fields.campus,
      photoLocation: fields.photoLocation,
      photoDate: parseIndoDateToIso(fields.photoDate),
      rawDateText: fields.photoDate,
      sessionTime: fields.sessionTime,
      packageQuery: fields.packageQuery,
      packageId,
      region,
      regionDetected: detected,
      phone: normalizePhone(fields.phone),
      email: fields.email.trim().toLowerCase(),
      instagram: normalizeInstagram(fields.instagram),
      notes: noteLines.join('\n').trim(),
      status: 'ready'
    };
  });
}
