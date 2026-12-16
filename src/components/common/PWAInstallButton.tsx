import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        title="Install Analogi Pict as a desktop/phone app"
        className={`flex items-center gap-1.5 rounded-xl bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#1C73E8]/45 text-[#1458BA] font-semibold transition-all whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 text-[#1458BA]" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-1.5 rounded-xl bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#1C73E8]/45 text-[#1458BA] font-semibold transition-all whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-[#1458BA]" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#3A2631]/37 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white/84 backdrop-blur-xl border border-[#CFE3FA] p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0E2440]">
                  Add to iPhone / iPad Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-[#435E7E] hover:text-[#0E2440] rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-[#435E7E] space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <strong className="text-[#0E2440]">Share</strong> button (square with up arrow) in the Safari toolbar.
                </li>
                <li>
                  Scroll down and choose <strong className="text-[#1458BA]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[#0E2440]">Add</strong> to open Analogi Pict like a native app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-[#1C73E8] hover:bg-[#4BA3F7] text-[#FFFFFF] text-xs font-bold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
