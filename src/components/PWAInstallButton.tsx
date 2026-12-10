import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Installa Zio Enzuccio TV come app"
        className="tv-focusable min-h-[40px] px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#252D3A] hover:bg-[#2F3A4B] border border-sky-400/35 text-sky-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 text-sky-400 shrink-0" />
        <span className="hidden sm:inline">Installa App</span>
        <span className="sm:hidden">App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Come installare Zio Enzuccio TV su iPhone o iPad"
          className="tv-focusable min-h-[40px] px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#252D3A] hover:bg-[#2F3A4B] border border-sky-400/35 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-sky-400 shrink-0" />
          <span>App</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Installa Zio Enzuccio TV su iOS"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#1F2530] border border-[#2E3746] p-5 shadow-2xl text-sky-100">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-blue-400">Installa su iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Chiudi guida"
                  className="p-1.5 rounded-lg text-sky-300/75 hover:bg-[#2A3342] hover:text-sky-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-sky-200/90 list-decimal list-inside">
                <li>
                  Tocca il pulsante <strong className="text-sky-300 inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 inline" /> Condividi</strong> nella barra di Safari.
                </li>
                <li>
                  Scorri in basso e seleziona <strong className="text-sky-300">Aggiungi alla schermata Home</strong>.
                </li>
                <li>
                  Conferma con <strong className="text-sky-300">Aggiungi</strong> per avere l&apos;icona di Zio Enzuccio TV.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-500 text-sky-50 text-sm font-semibold transition-colors"
              >
                Ho capito
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
