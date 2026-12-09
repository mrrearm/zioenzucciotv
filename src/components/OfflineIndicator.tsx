import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-4 right-4 sm:right-auto z-50 flex items-center gap-2 rounded-xl bg-[#1F2530]/95 border border-sky-400/40 px-3.5 py-2 text-xs font-semibold text-sky-200 shadow-xl backdrop-blur-md"
      style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom, 0px))' }}
    >
      <WifiOff className="w-4 h-4 text-sky-400 shrink-0" />
      <span>Connessione assente · Riconnessione automatica in attesa</span>
    </div>
  );
};
