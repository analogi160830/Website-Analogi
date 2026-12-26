// Halaman depan: tamu melihat halaman depan ringan; kode dashboard admin
// baru diunduh setelah admin terverifikasi (cookie server atau login Google admin).
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AdminLoginGate } from '../components/auth/AdminLoginGate';
import { ADMIN_EMAIL, supabase } from '../lib/supabase';
import { goTo } from './routes';

const App = lazy(() => import('../App'));

// Logo, tagline, dan foto utama yang diubah admin di Settings (tersimpan di perangkat admin).
function readBrandCustom(): { brand_logo_image?: string; brand_tagline?: string; brand_hero_image?: string } {
  try {
    const raw = localStorage.getItem('bestari_message_templates_v1');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function Loader() {
  return (
    <div className="min-h-screen bestari-canvas-bg flex items-center justify-center">
      <div className="w-8 h-8 rounded-full border-2 border-[#1C73E8]/30 border-t-[#1C73E8] animate-spin" />
    </div>
  );
}

export default function RootEntry() {
  const [state, setState] = useState<'checking' | 'guest' | 'admin'>('checking');
  const [brandCustom] = useState(readBrandCustom);

  useEffect(() => {
    let active = true;
    const isAdminEmail = (email?: string | null) =>
      Boolean(email) && String(email).trim().toLowerCase() === ADMIN_EMAIL;

    void (async () => {
      const [cookieOk, googleOk] = await Promise.all([
        fetch('/api/admin/session', { credentials: 'include' })
          .then(res => (res.ok ? res.json() : null))
          .then((data: { authenticated?: boolean } | null) => Boolean(data?.authenticated))
          .catch(() => false),
        supabase
          ? supabase.auth
              .getSession()
              .then(({ data }) => isAdminEmail(data.session?.user?.email))
              .catch(() => false)
          : Promise.resolve(false)
      ]);
      if (active) setState(cookieOk || googleOk ? 'admin' : 'guest');
    })();

    const listener = supabase?.auth.onAuthStateChange((_event, session) => {
      if (active && isAdminEmail(session?.user?.email)) setState('admin');
    });
    return () => {
      active = false;
      listener?.data.subscription.unsubscribe();
    };
  }, []);

  if (state === 'checking') return <Loader />;

  if (state === 'guest') {
    return (
      <AdminLoginGate
        onLoginSuccess={() => setState('admin')}
        onOpenClientPortal={() => goTo('?portal=1')}
        onOpenPublicBooking={() => goTo('?book=1')}
        onOpenFgPortal={() => goTo('?fg=1')}
        customLogo={brandCustom.brand_logo_image}
        customTagline={brandCustom.brand_tagline}
        customHeroImage={brandCustom.brand_hero_image}
      />
    );
  }

  return (
    <Suspense fallback={<Loader />}>
      <App />
    </Suspense>
  );
}
