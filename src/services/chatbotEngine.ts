import type { ChatbotFaqItem } from '../types/index.ts';

export const FAQ_CONFIDENCE_THRESHOLD = 75;
export const FAQ_TIE_MARGIN = 12;

/**
 * Built-in 0-token FAQ knowledge base for the Analogi Pict Client Portal.
 * Admins can promote doubtful questions from the log into custom FAQs via Settings.
 */
export const DEFAULT_CHATBOT_FAQS: ChatbotFaqItem[] = [
  {
    id: 'faq-select-photos',
    category: 'Gallery & Selection',
    question: 'How do I select photos for editing?',
    answer:
      'Open your Client Portal and go to Stage 03 (Photo Selection). Tap your favorite shots up to your package quota, review the selected photo codes, and slide the confirmation button to send your list to our editors.',
    keywords: [
      'how',
      'select',
      'choose',
      'pick',
      'photo',
      'photos',
      'selection',
      'list',
      'edit',
      'quota',
      'gallery',
      'cara',
      'pilih',
      'memilih',
      'seleksi',
      'setor',
      'kuota',
      'galeri'
    ]
  },
  {
    id: 'faq-delivery-time',
    category: 'Timeline & Progress',
    question: 'When will my preview or edited photos be ready?',
    answer:
      'Preview photos (JPG) are usually uploaded to Google Drive within 1–3 days after your session. Once you submit your selection list, editing typically takes 7–14 business days depending on the graduation queue. Live progress always shows in your Client Portal.',
    keywords: [
      'when',
      'ready',
      'finish',
      'finished',
      'done',
      'eta',
      'timeline',
      'progress',
      'edit',
      'editing',
      'preview',
      'kapan',
      'terbit',
      'selesai',
      'estimasi',
      'lama'
    ]
  },
  {
    id: 'faq-drive-retention',
    category: 'Google Drive & Storage',
    question: 'How long is my Google Drive link active?',
    answer:
      'After final edited photos are released, your Google Drive folder stays active for 7 days. Please download and back up all files to your personal device before the retention window expires.',
    keywords: [
      'drive',
      'gdrive',
      'link',
      'folder',
      'retention',
      'expire',
      'expires',
      'expired',
      'active',
      'long',
      'delete',
      'deleted',
      'download',
      'backup',
      'batas',
      'akses',
      'hapus',
      'simpan'
    ]
  },
  {
    id: 'faq-final-payment',
    category: 'Payment',
    question: 'How do I pay my remaining balance?',
    answer:
      'Final payment is due no later than D-1 before your photo session. You can check your exact remaining balance and bank transfer details inside your Client Portal or your confirmation message, then send proof of transfer to Admin on WhatsApp.',
    keywords: [
      'pay',
      'payment',
      'balance',
      'remaining',
      'final',
      'transfer',
      'bank',
      'deposit',
      'dp',
      'invoice',
      'bayar',
      'pembayaran',
      'pelunasan',
      'lunas',
      'rekening',
      'sisa'
    ]
  },
  {
    id: 'faq-reschedule',
    category: 'Schedule & Package',
    question: 'Can I reschedule, change location, or upgrade my package?',
    answer:
      'Yes! You can submit a change request directly from your Client Portal (Stage 01/02) up to D-7 before the session, or message Admin on WhatsApp to check photographer availability.',
    keywords: [
      'reschedule',
      'change',
      'move',
      'schedule',
      'date',
      'time',
      'location',
      'upgrade',
      'package',
      'cancel',
      'ubah',
      'ganti',
      'pindah',
      'jadwal',
      'tanggal',
      'jam',
      'lokasi',
      'paket',
      'batal'
    ]
  },
  {
    id: 'faq-portal-login',
    category: 'Portal Access',
    question: 'How do I sign in if I forgot my Client ID or PIN?',
    answer:
      'Click "Sign in with Google" using the email address saved on your booking. If your email is not linked yet or you forgot your Client ID / PIN, please reach out to Admin on WhatsApp for assistance.',
    keywords: [
      'login',
      'sign',
      'portal',
      'forgot',
      'pin',
      'id',
      'code',
      'google',
      'gmail',
      'email',
      'access',
      'masuk',
      'lupa',
      'kode',
      'akses'
    ]
  },
  {
    id: 'faq-raw-files',
    category: 'Gallery & Selection',
    question: 'Do I get all unedited preview JPG photos?',
    answer:
      'Yes, all preview JPG shots from your session are shared in your Google Drive folder for selection. The photos included in your package quota will receive full color grading and retouching by the Analogi Pict team.',
    keywords: [
      'raw',
      'jpg',
      'unedited',
      'original',
      'all',
      'files',
      'preview',
      'mentah',
      'semua',
      'asli',
      'foto'
    ]
  },
  {
    id: 'faq-revise-selection',
    category: 'Gallery & Selection',
    question: 'Can I change my photo selection after submitting?',
    answer:
      'Submitted lists are locked once queued for editing. If you spotted an urgent mistake before editing starts, contact Admin on WhatsApp right away so we can check if it can still be adjusted.',
    keywords: [
      'revise',
      'revision',
      'wrong',
      'mistake',
      'replace',
      'change',
      'locked',
      'submitted',
      'selection',
      'list',
      'revisi',
      'salah',
      'kunci',
      'terkunci'
    ]
  }
];

const SLANG_MAP: Record<string, string> = {
  yg: 'yang',
  ga: 'tidak',
  gak: 'tidak',
  ngga: 'tidak',
  nggak: 'tidak',
  gk: 'tidak',
  tdk: 'tidak',
  brp: 'berapa',
  kpn: 'kapan',
  gmn: 'gimana',
  gimana: 'bagaimana',
  bgmn: 'bagaimana',
  dl: 'download',
  donlot: 'download',
  unduh: 'download',
  gdrive: 'drive',
  jd: 'jadi',
  sdh: 'sudah',
  udh: 'sudah',
  blm: 'belum',
  tf: 'transfer',
  rek: 'rekening',
  wa: 'whatsapp',
  mins: 'minutes',
  pic: 'photo',
  pics: 'photo',
  photos: 'photo',
  resched: 'reschedule'
};

const STOPWORDS = new Set([
  'the',
  'is',
  'are',
  'a',
  'an',
  'to',
  'of',
  'in',
  'on',
  'for',
  'my',
  'i',
  'me',
  'we',
  'our',
  'you',
  'your',
  'can',
  'do',
  'does',
  'will',
  'be',
  'it',
  'that',
  'this',
  'hi',
  'hello',
  'hey',
  'please',
  'yang',
  'di',
  'ke',
  'dari',
  'dan',
  'atau',
  'untuk',
  'dengan',
  'ini',
  'itu',
  'saya',
  'kak',
  'min',
  'halo',
  'hai',
  'tolong',
  'dong',
  'ya',
  'yah',
  'nih',
  'sih',
  'kah',
  'apa',
  'apakah',
  'bisa',
  'mau',
  'tanya',
  'nya'
]);

const SYNONYM_GROUPS: Array<{ canonical: string; terms: string[] }> = [
  { canonical: 'ready', terms: ['ready', 'finish', 'finished', 'done', 'release', 'released', 'eta', 'terbit', 'keluar', 'jadi', 'selesai', 'beres', 'siap', 'rilis', 'turun'] },
  { canonical: 'drive', terms: ['drive', 'gdrive', 'folder', 'link', 'tautan', 'cloud'] },
  { canonical: 'download', terms: ['download', 'unduh', 'simpan', 'save', 'backup', 'ambil'] },
  { canonical: 'expire', terms: ['expire', 'expires', 'expired', 'retention', 'delete', 'deleted', 'batas', 'kadaluarsa', 'hangus', 'hapus', 'terhapus', 'hilang', 'tenggat', 'aktif', 'lama'] },
  { canonical: 'select', terms: ['select', 'selection', 'choose', 'pick', 'pilih', 'memilih', 'seleksi', 'pilihan', 'list', 'setor', 'kirim'] },
  { canonical: 'pay', terms: ['pay', 'payment', 'balance', 'remaining', 'final', 'bayar', 'pembayaran', 'pelunasan', 'lunas', 'dp', 'deposit', 'transfer', 'rekening', 'bank', 'tagihan', 'biaya', 'sisa'] },
  { canonical: 'schedule', terms: ['schedule', 'reschedule', 'jadwal', 'pindah', 'tanggal', 'date', 'jam', 'time', 'waktu', 'sesi', 'session'] },
  { canonical: 'change', terms: ['change', 'ubah', 'ganti', 'rubah', 'revisi', 'revise', 'revision', 'upgrade', 'replace'] },
  { canonical: 'login', terms: ['login', 'sign', 'masuk', 'akses', 'access', 'pin', 'sandi', 'password', 'google', 'gmail', 'email', 'kode', 'code', 'forgot', 'lupa'] },
  { canonical: 'raw', terms: ['raw', 'mentah', 'jpg', 'asli', 'original', 'unedited'] }
];

const TERM_TO_CANONICAL = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group.terms) {
    TERM_TO_CANONICAL.set(term, group.canonical);
  }
}

export function normalizeChatText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeWithSynonyms(raw: string): string[] {
  const normalized = normalizeChatText(raw);
  if (!normalized) return [];
  const rawTokens = normalized.split(' ');
  const out: string[] = [];
  for (const rawTok of rawTokens) {
    const mapped = SLANG_MAP[rawTok] || rawTok;
    if (!mapped || mapped.length < 2 || STOPWORDS.has(mapped)) continue;
    const canonical = TERM_TO_CANONICAL.get(mapped) || mapped;
    out.push(canonical);
  }
  return Array.from(new Set(out));
}

export interface FaqEvaluationResult {
  matched: boolean;
  topScore: number;
  secondScore: number;
  normalized: string;
  reason?: 'low_score' | 'ambiguous_tie';
  topFaq?: ChatbotFaqItem;
}

function scoreFaqCandidate(queryTokens: string[], normalizedQuery: string, faq: ChatbotFaqItem): number {
  if (queryTokens.length === 0) return 0;

  const faqKeywordTokens = new Set<string>([
    ...tokenizeWithSynonyms(faq.question),
    ...faq.keywords.flatMap(k => tokenizeWithSynonyms(k))
  ]);

  if (faqKeywordTokens.size === 0) return 0;

  const normalizedFaqQ = normalizeChatText(faq.question);
  if (normalizedQuery === normalizedFaqQ) return 100;
  if (normalizedFaqQ.includes(normalizedQuery) && normalizedQuery.length >= 12) return 92;
  if (normalizedQuery.includes(normalizedFaqQ) && normalizedFaqQ.length >= 12) return 90;

  let hitCount = 0;
  let strongDirectHits = 0;
  const rawFaqKeywords = new Set(faq.keywords.map(k => TERM_TO_CANONICAL.get(k.toLowerCase()) || k.toLowerCase()));

  for (const qt of queryTokens) {
    if (faqKeywordTokens.has(qt)) {
      hitCount += 1;
      if (rawFaqKeywords.has(qt)) {
        strongDirectHits += 1;
      }
    }
  }

  if (hitCount === 0) return 0;

  const queryCoverage = hitCount / queryTokens.length;
  const keywordBoost = Math.min(1, strongDirectHits / Math.min(3, queryTokens.length));

  let score = Math.round(queryCoverage * 68 + keywordBoost * 27);

  if (queryTokens.length === 1 && (queryTokens[0] === 'photo' || queryTokens[0] === 'foto' || queryTokens[0] === 'edit')) {
    score = Math.min(score, 52);
  } else if (hitCount >= 2 && queryCoverage >= 0.65) {
    score = Math.min(98, score + 6);
  }

  return Math.max(0, Math.min(100, score));
}

export function evaluateFaqConfidence(
  question: string,
  customFaqs: ChatbotFaqItem[] = []
): FaqEvaluationResult {
  const normalized = normalizeChatText(question);
  const queryTokens = tokenizeWithSynonyms(question);
  const allFaqs = [...customFaqs, ...DEFAULT_CHATBOT_FAQS];

  const scored = allFaqs
    .map(faq => ({
      faq,
      score: scoreFaqCandidate(queryTokens, normalized, faq)
    }))
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  const topScore = top?.score || 0;
  const secondScore = second?.score || 0;

  if (!top || topScore < FAQ_CONFIDENCE_THRESHOLD) {
    return {
      matched: false,
      topScore,
      secondScore,
      normalized,
      reason: 'low_score',
      topFaq: top?.faq
    };
  }

  if (second && topScore - secondScore < FAQ_TIE_MARGIN && topScore < 95) {
    return {
      matched: false,
      topScore,
      secondScore,
      normalized,
      reason: 'ambiguous_tie',
      topFaq: top.faq
    };
  }

  return {
    matched: true,
    topScore,
    secondScore,
    normalized,
    topFaq: top.faq
  };
}
