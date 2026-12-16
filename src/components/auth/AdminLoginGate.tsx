import React, { useState } from 'react';
import {
  Camera,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  KeyRound,
  CalendarPlus,
  X,
  MapPin,
  Sun,
  Sparkles
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { signInAdminWithGoogleSupabase } from '../../services/supabaseSync';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { BRAND, IS_PREVIEW } from '../../config/brand';

interface AdminLoginGateProps {
  onLoginSuccess: () => void;
  onOpenClientPortal: () => void;
  onOpenPublicBooking: () => void;
  onOpenFgPortal: () => void;
  customLogo?: string;
  customTagline?: string;
  customHeroImage?: string;
}

export const AdminLoginGate: React.FC<AdminLoginGateProps> = ({
  onLoginSuccess,
  onOpenClientPortal,
  onOpenPublicBooking,
  onOpenFgPortal,
  customLogo,
  customTagline,
  customHeroImage
}) => {
  const taglineText = customTagline?.trim() || BRAND.tagline;
  const heroSrc = customHeroImage?.trim() || BRAND.images.hero;

  const [showAdminModal, setShowAdminModal] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Masukkan username dan password admin terlebih dahulu.');
      return;
    }

    if (IS_PREVIEW) {
      if (username.trim() === 'analogi' && password === 'analogi123') {
        onLoginSuccess();
        return;
      }
      setError('Username atau password tidak sesuai.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username: username.trim(), password })
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Username atau password tidak sesuai.');
        setIsSubmitting(false);
        return;
      }
      onLoginSuccess();
    } catch {
      setError('Gagal terhubung ke server autentikasi. Coba lagi.');
      setIsSubmitting(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    if (IS_PREVIEW) {
      onLoginSuccess();
      return;
    }
    if (!supabase) {
      setError('Supabase belum dikonfigurasi pada deployment ini.');
      return;
    }
    setError('');
    setIsGoogleSubmitting(true);
    try {
      await signInAdminWithGoogleSupabase();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Login Google dibatalkan atau gagal diproses.'
      );
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-x-clip flex flex-col justify-between font-ui-inter antialiased text-white">
      {/* Bright Sky-Blue Cloud Backdrop with ~6% dreamy blur */}
      <div
        aria-hidden="true"
        className="fixed inset-[-24px] -z-20 bg-cover bg-center scale-105"
        style={{
          backgroundImage: `url('${BRAND.images.skyCloudsBg}')`,
          filter: 'blur(6px) saturate(1.08)'
        }}
      />
      {/* Airy cerulean daylight atmospheric veil */}
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(24, 86, 158, 0.30) 0%, rgba(74, 148, 224, 0.14) 45%, rgba(16, 62, 122, 0.36) 100%)'
        }}
      />
      <div aria-hidden="true" className="hero-lightsweep fixed inset-0 -z-10 pointer-events-none opacity-65" />

      {/* FLOATING SEMI-TRANSPARENT TOP BAR (Reference Signature Layout) */}
      <header className="relative z-20 w-full px-4 sm:px-8 pt-5 sm:pt-7">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          {/* Left Location Pill */}
          <div className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/18 backdrop-blur-xl border border-white/30 text-[11px] font-semibold tracking-[0.12em] uppercase text-white/95 shadow-sm">
            <MapPin className="w-3.5 h-3.5 text-[#FDE68A]" aria-hidden="true" />
            <span>MALANG · SURABAYA</span>
          </div>

          {/* Center Floating Semi-Transparent Sky-Glass Capsule Nav Bar */}
          <nav
            aria-label="Navigasi halaman utama"
            className="mx-auto md:mx-0 inline-flex items-center gap-1 sm:gap-1.5 p-1.5 rounded-full bg-[#0F3568]/34 backdrop-blur-2xl border border-white/35 shadow-[0_14px_34px_-12px_rgba(12,50,104,0.45)]"
          >
            <div className="w-8 h-8 rounded-full bg-white/90 border border-white overflow-hidden flex items-center justify-center text-[#1C73E8] shrink-0">
              {customLogo ? (
                <img src={customLogo} alt={BRAND.name} className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </div>

            <button
              type="button"
              data-no-scale
              onClick={onOpenPublicBooking}
              className="px-3 sm:px-4 h-8 rounded-full text-xs sm:text-[13px] font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            >
              Book Session
            </button>

            <button
              type="button"
              data-no-scale
              onClick={onOpenClientPortal}
              className="px-3 sm:px-4 h-8 rounded-full text-xs sm:text-[13px] font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            >
              Client Portal
            </button>

            <button
              type="button"
              data-no-scale
              onClick={onOpenFgPortal}
              className="hidden sm:inline-flex items-center px-3.5 h-8 rounded-full text-[13px] font-medium text-white/90 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            >
              Portal FG
            </button>

            <button
              type="button"
              data-no-scale
              onClick={() => setShowAdminModal(true)}
              className="ml-0.5 inline-flex items-center gap-1.5 px-3.5 sm:px-4 h-8 rounded-full bg-white hover:bg-[#F4F9FF] text-[#113D75] text-xs sm:text-[13px] font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-[#1C73E8]" aria-hidden="true" />
              <span>Admin</span>
            </button>
          </nav>

          {/* Right Daylight Badge */}
          <div className="hidden md:flex items-center gap-2">
            <PWAInstallButton compact />
            <div className="w-9 h-9 rounded-full bg-white/85 border border-white flex items-center justify-center text-amber-500 shadow-sm">
              <Sun className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
        </div>
      </header>

      {/* CENTER HERO */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-14">
        <div className="w-full max-w-4xl mx-auto text-center">
          {/* Eyebrow */}
          <div
            className="hero-rise inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/18 backdrop-blur-md border border-white/35 text-[11px] font-semibold tracking-[0.18em] uppercase text-white/95 shadow-xs"
            style={{ animationDelay: '0.08s' }}
          >
            <span className="w-2 h-2 rounded-full bg-[#FDE68A]" />
            <span>GRADUATION PHOTOGRAPHY · {BRAND.name.toUpperCase()}</span>
          </div>

          {/* Editorial Headline (Reference Typography Mood) */}
          <h1
            className="hero-rise mt-6 font-editorial font-medium leading-[1.02] tracking-[-0.02em] text-white drop-shadow-[0_6px_28px_rgba(12,50,104,0.28)] text-[clamp(2.8rem,7.2vw,5.4rem)]"
            style={{ animationDelay: '0.18s' }}
          >
            {BRAND.name}
          </h1>
          <p
            className="hero-rise mt-2 font-editorial italic font-normal leading-[1.15] text-[#FFF7DF] drop-shadow-[0_4px_20px_rgba(12,50,104,0.24)] text-[clamp(1.7rem,4.2vw,3.1rem)]"
            style={{ animationDelay: '0.28s' }}
          >
            {taglineText}
          </p>
          <p
            className="hero-rise mt-4 max-w-xl mx-auto text-sm sm:text-[15.5px] text-white/92 leading-relaxed font-medium drop-shadow-[0_2px_10px_rgba(12,50,104,0.25)]"
            style={{ animationDelay: '0.38s' }}
          >
            Booking sesi foto wisuda dalam hitungan menit, pantau progres galeri JPG &amp; editing real-time melalui Client Portal pribadi.
          </p>

          {/* Frosted Glass Action Cards */}
          <div
            className="hero-rise mt-9 sm:mt-11 grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 max-w-3xl mx-auto text-left"
            style={{ animationDelay: '0.48s' }}
          >
            {/* Card 1: Public Booking */}
            <button
              type="button"
              onClick={onOpenPublicBooking}
              className="group relative p-6 rounded-3xl bg-white/82 hover:bg-white/94 backdrop-blur-2xl border border-white/90 shadow-[0_22px_50px_-20px_rgba(12,52,110,0.4)] transition-all hover:-translate-y-1 cursor-pointer text-left"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#EAF4FF] border border-[#C6E0FA] flex items-center justify-center text-[#1C73E8]">
                  <CalendarPlus className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF4FF] text-[#1458BA] text-[10.5px] font-bold uppercase tracking-wider">
                  <Sparkles className="w-3 h-3" /> Reservasi
                </span>
              </div>
              <h2 className="mt-4 font-display-figtree text-lg sm:text-xl font-bold text-[#0E2440]">
                Book Graduation Session
              </h2>
              <p className="mt-1.5 text-xs sm:text-[13px] text-[#435E7E] leading-relaxed">
                Pilih wilayah Malang atau Surabaya, cek katalog paket &amp; add-on, dan kunci jadwal wisudamu sekarang.
              </p>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#1C73E8] group-hover:gap-2.5 transition-all">
                <span>Isi Formulir Booking</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>

            {/* Card 2: Client Portal */}
            <button
              type="button"
              onClick={onOpenClientPortal}
              className="portal-glow group relative p-6 rounded-3xl bg-white/86 hover:bg-white/96 backdrop-blur-2xl border border-white transition-all hover:-translate-y-1 cursor-pointer text-left"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#1C73E8] flex items-center justify-center text-white shadow-sm">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div className="w-14 h-10 rounded-xl overflow-hidden border border-[#D4E6FA] shadow-xs shrink-0">
                  <img
                    src={heroSrc}
                    alt="Preview galeri wisuda"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <h2 className="mt-4 font-display-figtree text-lg sm:text-xl font-bold text-[#0E2440]">
                Client Portal &amp; Gallery
              </h2>
              <p className="mt-1.5 text-xs sm:text-[13px] text-[#435E7E] leading-relaxed">
                Masuk dengan Order ID &amp; PIN untuk memilih foto edit, mengunduh galeri JPG &amp; hasil edit, serta cek invoice.
              </p>
              <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#1C73E8] group-hover:gap-2.5 transition-all">
                <span>Buka Portal Klien</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>
          </div>
        </div>
      </main>

      {/* SUBTLE FOOTER BAR */}
      <footer className="relative z-10 px-4 sm:px-8 pb-6 pt-2">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-white/85">
          <span>
            © {new Date().getFullYear()} {BRAND.name} · {BRAND.hashtag}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenFgPortal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-md border border-white/30 text-white font-semibold cursor-pointer transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Portal Tim FG</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAdminModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-md border border-white/30 text-white font-semibold cursor-pointer transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Admin Studio</span>
            </button>
          </div>
        </div>
      </footer>

      {/* ADMIN LOGIN MODAL */}
      {showAdminModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Login Admin Studio"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A2548]/45 backdrop-blur-md"
        >
          <div className="relative w-full max-w-md rounded-3xl bg-white/95 backdrop-blur-2xl border border-white shadow-[0_26px_64px_-18px_rgba(12,50,104,0.45)] p-6 sm:p-7 text-[#0E2440] space-y-5">
            <button
              type="button"
              onClick={() => {
                setShowAdminModal(false);
                setError('');
              }}
              aria-label="Tutup dialog login"
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-[#F1F7FF] hover:bg-[#E2F0FF] flex items-center justify-center text-[#435E7E] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1.5 pr-8">
              <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#1C73E8]">
                <Lock className="w-3.5 h-3.5" />
                <span>Admin Workspace</span>
              </div>
              <h2 className="font-display-figtree text-xl font-bold text-[#0E2440]">
                Masuk ke {BRAND.name}
              </h2>
              <p className="text-xs text-[#435E7E] leading-relaxed">
                Masuk dengan akun Google Admin untuk sinkronisasi cloud Supabase, Google Drive &amp; Calendar, atau gunakan username &amp; password.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                <span>{error}</span>
              </div>
            )}

            {/* Primary Google Cloud Admin Login */}
            <button
              type="button"
              onClick={handleGoogleAdminLogin}
              disabled={isGoogleSubmitting}
              className="w-full py-3 px-4 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white text-sm font-bold flex items-center justify-center gap-2.5 shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.44 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.11A12 12 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.29V6.6H1.26a12 12 0 0 0 0 10.8l4.01-3.11z" />
                <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.6l4.01 3.11c.95-2.85 3.6-4.96 6.73-4.96z" />
              </svg>
              <span>{isGoogleSubmitting ? 'Menghubungkan Google...' : 'Masuk dengan Google Admin'}</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-[#DDEBFB] w-full" />
              <span className="px-3 text-[11px] font-medium text-[#7F98B5] bg-white whitespace-nowrap">
                atau login lokal
              </span>
              <div className="border-t border-[#DDEBFB] w-full" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="relative">
                <User className="w-4 h-4 text-[#7F98B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Username Admin"
                  autoComplete="username"
                  className="w-full pl-10 pr-4 py-2.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-sm text-[#0E2440] placeholder-[#7F98B5] focus:outline-none focus:border-[#1C73E8] focus:bg-white"
                />
              </div>

              <div className="relative">
                <Lock className="w-4 h-4 text-[#7F98B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Password"
                  autoComplete="current-password"
                  className="w-full pl-10 pr-10 py-2.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-sm text-[#0E2440] placeholder-[#7F98B5] focus:outline-none focus:border-[#1C73E8] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7F98B5] hover:text-[#1C73E8] cursor-pointer"
                  aria-label="Toggle password"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#EAF4FF] hover:bg-[#D8ECFF] border border-[#BFDDFB] text-[#1458BA] text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <span>{isSubmitting ? 'Memverifikasi...' : 'Masuk dengan Username'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};