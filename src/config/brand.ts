/**
 * ANALOGI PICT — BRAND & BUSINESS CONFIG
 * ------------------------------------------------------------------
 * Satu tempat untuk identitas studio. Data bank sengaja dibaca dari
 * environment variable (Vercel → Settings → Environment Variables),
 * jadi kamu tidak perlu mengubah kode saat rekening sudah siap:
 *
 *   VITE_BANK_NAME            contoh: BCA
 *   VITE_BANK_ACCOUNT_NUMBER  contoh: 1234567890
 *   VITE_BANK_ACCOUNT_HOLDER  contoh: Shinta Permata Sari
 *   VITE_ADMIN_EMAIL          email Google admin (juga dipakai di schema.sql)
 *
 * Setelah mengubah env di Vercel, lakukan Redeploy.
 */

function readEnv(key: string): string {
  let value: unknown;
  try {
    value = (import.meta as any).env?.[key];
  } catch {
    value = undefined;
  }
  if (!value && typeof process !== 'undefined' && process.env) {
    value = process.env[key];
  }
  return typeof value === 'string' ? value.trim() : '';
}

/** Mode pratinjau statis: tanpa server & database, semua data hanya di browser. */
export const IS_PREVIEW = readEnv('VITE_PREVIEW_MODE') === 'true';

let BASE = '/';
try {
  BASE = ((import.meta as any).env?.BASE_URL as string) || '/';
} catch {
  BASE = '/';
}

const bankName = readEnv('VITE_BANK_NAME') || 'Bank (to be announced)';
const accountNumber = readEnv('VITE_BANK_ACCOUNT_NUMBER') || '0000000000';
const accountHolder = readEnv('VITE_BANK_ACCOUNT_HOLDER') || 'Analogi Pict';

export const BRAND = {
  name: 'Analogi Pict',
  shortName: 'Analogi',
  tagline: "You Did It. Let's Frame It.",
  hashtag: '#YouDidItLetsFrameIt',
  /** Prefix nomor order, mis. AP001-120127 */
  orderPrefix: 'AP',
  /** Prefix kode foto di galeri, mis. AP-001 */
  photoCodePrefix: 'AP',
  depositAmount: 100000,
  adminEmail: (readEnv('VITE_ADMIN_EMAIL') || 'admin@analogipict.com').toLowerCase(),
  bank: {
    name: bankName,
    accountNumber,
    accountHolder,
    isPlaceholder: !readEnv('VITE_BANK_ACCOUNT_NUMBER')
  },
  /**
   * Foto sementara. Ganti file di public/images/analogi/ dengan nama yang
   * SAMA, maka foto di seluruh web ikut berganti tanpa mengubah kode.
   */
  images: {
    hero: `${BASE}images/analogi/hero.jpg`,
    banner: `${BASE}images/analogi/banner.jpg`,
    bannerSide1: `${BASE}images/analogi/banner-side-1.jpg`,
    bannerSide2: `${BASE}images/analogi/banner-side-2.jpg`,
    portal: `${BASE}images/analogi/portal.jpg`,
    logo: `${BASE}images/analogi/logo.svg`,
    skyCloudsBg: `${BASE}images/analogi/sky-clouds-bg.jpg`
  }
} as const;

/** Contoh: "BCA 1234567890 a/n Shinta Permata Sari" */
export const BANK_LINE = `${BRAND.bank.name} ${BRAND.bank.accountNumber} a/n ${BRAND.bank.accountHolder}`;

/** Struktur data kustomisasi tampilan yang diatur dari menu Admin Customization */
export interface BrandCustomization {
  tagline: string;
  /** Data URL hasil crop & kompresi logo vendor (kosong = pakai BRAND.images.logo) */
  logoImage: string;
  /** Data URL hasil crop & kompresi foto utama Home (kosong = pakai BRAND.images.hero) */
  heroImage: string;
}

export const DEFAULT_BRAND_CUSTOMIZATION: BrandCustomization = {
  tagline: BRAND.tagline,
  logoImage: '',
  heroImage: ''
};

/** Patokan rasio & ukuran kompresi otomatis (HTML5 Canvas) agar web tetap ringan */
export const CUSTOM_IMAGE_SPECS = {
  logo: {
    aspect: 1, // 1:1 (persegi/bulat)
    maxWidth: 256,
    maxHeight: 256,
    mimeType: 'image/webp' as const,
    quality: 0.85
  },
  hero: {
    aspect: 16 / 9, // 16:9 (landscape untuk foto Home)
    maxWidth: 1280,
    maxHeight: 720,
    mimeType: 'image/webp' as const,
    quality: 0.82
  }
} as const;