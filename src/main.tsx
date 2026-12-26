import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { AmbientFx } from './components/common/AmbientFx.tsx';
import { detectEntryRoute } from './entries/routes';
import './index.css';

// Tiap halaman hanya mengunduh kodenya sendiri. Klien yang membuka Portal Klien
// atau Form Reservasi tidak ikut mengunduh kode dashboard admin.
const entries = {
  portal: lazy(() => import('./entries/PortalEntry')),
  booking: lazy(() => import('./entries/BookingEntry')),
  fg: lazy(() => import('./entries/FgEntry')),
  root: lazy(() => import('./entries/RootEntry'))
};
const Entry = entries[detectEntryRoute()];

// Service worker (mode aplikasi & cache) didaftarkan setelah halaman selesai dimuat,
// agar tidak berebut sinyal dengan halaman yang sedang dibuka klien.
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.VITE_PREVIEW_MODE !== 'true'
) {
  const register = () => window.setTimeout(() => registerSW({ immediate: true }), 3000);
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AmbientFx />
    <Suspense
      fallback={
        <div className="min-h-screen bestari-canvas-bg flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-[#1C73E8]/30 border-t-[#1C73E8] animate-spin" />
        </div>
      }
    >
      <Entry />
    </Suspense>
  </ErrorBoundary>
);
