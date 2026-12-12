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
        className={`flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] hover:bg-[#FCEEF3] border border-[#D9577F]/45 text-[#A8335A] font-semibold transition-all whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 text-[#C23F69]" />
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
          className={`flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] hover:bg-[#FCEEF3] border border-[#D9577F]/45 text-[#A8335A] font-semibold transition-all whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-[#C23F69]" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#3A2631]/37 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#FFFFFF] border border-[#F1DDE5] p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#2B1F27]">
                  Add to iPhone / iPad Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-[#6F5A66] hover:text-[#2B1F27] rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-[#6F5A66] space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <strong className="text-[#2B1F27]">Share</strong> button (square with up arrow) in the Safari toolbar.
                </li>
                <li>
                  Scroll down and choose <strong className="text-[#A8335A]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[#2B1F27]">Add</strong> to open Analogi Pict like a native app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-[#D9577F] hover:bg-[#EE89A8] text-[#FFFFFF] text-xs font-bold"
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
