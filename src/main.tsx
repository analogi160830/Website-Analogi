import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import './index.css';
import { IS_PREVIEW } from './config/brand';

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.VITE_PREVIEW_MODE !== 'true'
) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    {IS_PREVIEW && (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[100] px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur border border-[#F1DDE5] shadow-lg text-[11px] font-semibold text-[#6F5A66] pointer-events-none whitespace-nowrap">
      Preview · sample data, saved only in this browser
      </div>
    )}
  </ErrorBoundary>
);
