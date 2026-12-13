import React, { useEffect, useState } from 'react';
import {
  Camera,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Sparkles,
  Cloud,
  CalendarDays,
  GraduationCap,
  X,
  MapPin
} from 'lucide-react';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { BRAND, IS_PREVIEW } from '../../config/brand';
import { signInAdminWithGoogleSupabase } from '../../services/supabaseSync';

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
  const logoSrc = customLogo?.trim() || BRAND.images.logo;
  const taglineText = customTagline?.trim() || BRAND.tagline;
  const heroSrc = customHeroImage?.trim() || BRAND.images.hero;

  const [error, setError] = useState('');
  const [showPasswordLogin, setShowPasswordLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordSubmitting, setIsPasswordSubmitting] = useState(false);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsPasswordSubmitting(true);
    if (IS_PREVIEW) {
      // Pratinjau statis (tanpa server): kredensial sementara analogi / analogi123
      if (username.trim() === 'analogi' && password === 'analogi123') {
        onLoginSuccess();
      } else {
        setError('Incorrect username or password.');
      }
      setIsPasswordSubmitting(false);
      return;
    }
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password })
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        onLoginSuccess();
      } else {
        setError(data.error || 'Sign-in failed.');
      }
    } catch {
      setError('Failed to connect to the server.');
    } finally {
      setIsPasswordSubmitting(false);
    }
  };
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  // Form login admin disembunyikan di balik tombol kecil; halaman depan fokus ke klien.
  const [showAdmin, setShowAdmin] = useState(false);

  // Matikan bokeh global di halaman depan supaya tampilannya bersih (efek foto + percikan sudah cukup).
  useEffect(() => {
    document.body.classList.add('booking-calm');
    return () => document.body.classList.remove('booking-calm');
  }, []);

  useEffect(() => {
    if (!showAdmin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAdmin(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showAdmin]);

  const handleGoogleAdminLogin = async () => {
    if (IS_PREVIEW) {
      onLoginSuccess();
      return;
    }
    setError('');
    setIsGoogleSubmitting(true);
    try {
      await signInAdminWithGoogleSupabase();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.';
      setError(msg);
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bestari-canvas-bg text-[#2B1F27] font-['DM_Sans'] antialiased">
      <div className="relative z-10 min-h-screen max-w-6xl mx-auto px-5 sm:px-8 flex flex-col">
        {/* Brand */}
        <header className="pt-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={logoSrc}
              alt={`${BRAND.name} logo`}
              className="w-11 h-11 rounded-2xl object-cover shadow-[0_8px_20px_-8px_rgba(217,87,127,0.6)]"
            />
            <div>
              <p className="text-lg font-extrabold tracking-tight font-display leading-tight">{BRAND.name}</p>
              <p className="text-[11px] text-[#8A7480] leading-tight">{taglineText}</p>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/70 border border-[#F1DDE5] text-[11px] font-semibold text-[#6F5A66]">
            <MapPin className="w-3.5 h-3.5 text-[#D9577F]" /> Malang &amp; Surabaya
          </span>
        </header>

        <main className="flex-1 grid lg:grid-cols-[1.05fr_1fr] items-center gap-10 lg:gap-14 py-10 lg:py-14">
          {/* Copy + two doors */}
          <div className="order-2 lg:order-1">
            <div className="hero-rise flex items-center gap-3" style={{ animationDelay: '0.1s' }}>
              <span className="h-px w-10 bg-[#D9577F]" />
              <span className="text-[11px] sm:text-xs font-bold tracking-[0.32em] uppercase text-[#C23F69]">
                Graduation Photography
              </span>
            </div>
            <h1
              className="hero-rise mt-5 font-display font-extrabold leading-[1.02] tracking-[-0.035em] text-[#1F1720] text-[clamp(2.5rem,6vw,4.4rem)]"
              style={{ animationDelay: '0.22s' }}
            >
              You did it.
            </h1>
            <p
              className="hero-rise font-['Playfair_Display'] italic font-medium leading-[1.05] text-[clamp(2.5rem,6vw,4.4rem)] bg-gradient-to-r from-[#D9577F] via-[#E86F96] to-[#B98AE8] bg-clip-text text-transparent pb-2"
              style={{ animationDelay: '0.34s' }}
            >
              Let&apos;s frame it.
            </p>
            <p className="hero-rise mt-4 max-w-md text-[15px] leading-relaxed text-[#5E4B56]" style={{ animationDelay: '0.46s' }}>
              Honest, warm graduation portraits for the day you worked so hard for. Book your session in a few
              minutes, then follow every step of your photos in your own client portal.
            </p>

            <div className="hero-rise mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl" style={{ animationDelay: '0.6s' }}>
              <button
                type="button"
                onClick={onOpenPublicBooking}
                className="group text-left p-5 rounded-3xl bg-gradient-to-br from-[#E2628B] to-[#EE89A8] text-white shadow-[0_22px_44px_-22px_rgba(217,87,127,0.95)] transition-all hover:-translate-y-0.5"
              >
                <span className="text-[10px] font-bold uppercase tracking-[0.26em] text-white/80">Ready to book?</span>
                <span className="mt-2.5 flex items-center gap-2.5">
                  <CalendarDays className="w-6 h-6" />
                  <span className="text-xl font-extrabold tracking-tight">Book a Session</span>
                </span>
                <span className="mt-2 block text-[13px] text-white/85 leading-snug">
                  Choose a package, schedule, and location. A Rp 100.000 deposit locks in your date.
                </span>
                <span className="mt-4 inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-widest">
                  Start Reservation
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenClientPortal}
                className="portal-glow group relative text-left p-5 rounded-3xl bg-white/90 backdrop-blur-md transition-all hover:-translate-y-0.5"
              >
                <span className="text-[10px] font-bold uppercase tracking-[0.26em] text-[#A8335A]">Already a client?</span>
                <span className="mt-2.5 flex items-center gap-2.5">
                  <GraduationCap className="w-6 h-6 text-[#C23F69]" />
                  <span className="text-xl font-extrabold tracking-tight text-[#2B1F27]">Client Portal</span>
                </span>
                <span className="mt-2 block text-[13px] text-[#5E4B56] leading-snug">
                  Track progress, choose your photos, and download your results with your Client ID &amp; PIN.
                </span>
                <span className="mt-4 inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-widest text-[#C23F69]">
                  <Sparkles className="w-4 h-4" />
                  Open Portal
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </span>
              </button>
            </div>
          </div>

          {/* Photo collage — ganti file di public/images/analogi/ atau lewat Admin Customization */}
          <div className="order-1 lg:order-2 relative h-[340px] sm:h-[440px] lg:h-[540px]" aria-hidden="true">
            <div className="absolute left-0 top-0 w-[68%] h-[88%] rounded-[32px] overflow-hidden ring-[6px] ring-white shadow-[0_30px_70px_-30px_rgba(150,60,95,0.55)]">
              <div
                className="banner-kenburns w-full h-full bg-cover"
                style={{ backgroundImage: `url("${heroSrc}")`, backgroundPosition: '50% 30%' }}
              />
            </div>
            <div className="absolute right-0 top-[8%] w-[44%] h-[40%] rounded-[26px] overflow-hidden ring-[6px] ring-white shadow-xl rotate-[3deg]">
              <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${BRAND.images.bannerSide1}')` }} />
            </div>
            <div className="absolute right-[4%] bottom-0 w-[46%] h-[36%] rounded-[26px] overflow-hidden ring-[6px] ring-white shadow-xl -rotate-[2deg]">
              <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${BRAND.images.bannerSide2}')` }} />
            </div>
            <div className="absolute left-[6%] bottom-[2%] px-4 py-2.5 rounded-2xl bg-white/90 backdrop-blur border border-white shadow-lg">
              <p className="text-[11px] font-semibold text-[#8A7480]">Class of {new Date().getFullYear()}</p>
              <p className="text-sm font-extrabold text-[#2B1F27] font-display">{BRAND.hashtag}</p>
            </div>
          </div>
        </main>

        {/* Footer: internal access kept small */}
        <footer className="pb-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#6F5A66]">
          <p>
            {BRAND.name} · {BRAND.hashtag}
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <PWAInstallButton compact />
            <button type="button" onClick={onOpenFgPortal} className="flex items-center gap-1.5 hover:text-[#2B1F27] transition-colors">
              <Camera className="w-3.5 h-3.5" />
              <span>Photographer Portal</span>
            </button>
            <button type="button" onClick={() => setShowAdmin(true)} className="flex items-center gap-1.5 hover:text-[#2B1F27] transition-colors">
              <Lock className="w-3.5 h-3.5" />
              <span>Admin Sign In</span>
            </button>
          </div>
        </footer>
      </div>

      {/* Login admin (muncul hanya setelah klik "Masuk Admin") */}
      {showAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3A2631]/40 backdrop-blur-sm"
          onClick={e => {
            if (e.target === e.currentTarget) setShowAdmin(false);
          }}
        >
          <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto p-6 sm:p-7 bg-[#FFFFFF] border border-[#F1DDE5] rounded-2xl shadow-2xl space-y-5">
            <button
              type="button"
              onClick={() => setShowAdmin(false)}
              aria-label="Close"
              className="absolute right-3 top-3 p-1.5 rounded-lg text-[#6F5A66] hover:text-[#2B1F27] hover:bg-[#FFFFFF]"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="space-y-1 border-b border-[#F1DDE5] pb-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#2B1F27]">
                <Lock className="w-4 h-4 text-[#C23F69]" />
                <h2>Admin Access Verification</h2>
              </div>
              <p className="text-xs text-[#6F5A66] leading-relaxed">
                Sign in with the Admin Google account to access the real-time cloud database across devices.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Primary Google Cloud Admin Login */}
            <button
              type="button"
              onClick={handleGoogleAdminLogin}
              disabled={isGoogleSubmitting}
              className="w-full py-2.5 px-4 bg-[#D9577F] hover:bg-[#EE89A8] text-[#FFFFFF] text-sm font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg whitespace-nowrap disabled:opacity-60 transition-colors"
            >
              <Cloud className="w-4 h-4" />
              <span>
                {isGoogleSubmitting ? 'Connecting to Cloud...' : 'Sign in as Admin with Google'}
              </span>
            </button>

            <div className="pt-1">
              {!showPasswordLogin ? (
                <button
                  type="button"
                  onClick={() => setShowPasswordLogin(true)}
                  className="w-full text-center text-[11px] font-semibold text-[#8A7480] hover:text-[#C23F69]"
                >
                  Use username &amp; password instead
                </button>
              ) : (
                <form onSubmit={handlePasswordLogin} className="space-y-2.5 pt-3 border-t border-[#F1DDE5]">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A7480]">
                    Or sign in with username
                  </p>
                  <input
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="Username"
                    autoComplete="username"
                    className="w-full px-3.5 py-2.5 bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl text-sm focus:outline-none focus:border-[#D9577F]"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Password"
                    autoComplete="current-password"
                    className="w-full px-3.5 py-2.5 bg-[#FFF7FA] border border-[#F1DDE5] rounded-xl text-sm focus:outline-none focus:border-[#D9577F]"
                  />
                  <button
                    type="submit"
                    disabled={isPasswordSubmitting || !username || !password}
                    className="w-full py-2.5 text-sm font-bold text-[#2B1F27] bg-white hover:bg-[#FCEEF3] border border-[#EAD5DE] rounded-xl disabled:opacity-50"
                  >
                    {isPasswordSubmitting ? 'Signing in...' : 'Sign In'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};