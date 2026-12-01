import React, { useSyncExternalStore } from 'react';
import { Loader2 } from 'lucide-react';
import { getServerStatus, subscribeServerStatus } from '../services/serverStatus';

// Small floating notice shown while the backend is waking up or a request is being retried.
export const ServerStatusBanner: React.FC = () => {
  const status = useSyncExternalStore(subscribeServerStatus, getServerStatus);
  if (status === 'ok') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed z-[70] bottom-4 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:max-w-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-start gap-3 bg-slate-900 text-white border border-slate-700 shadow-2xl rounded-2xl px-4 py-3">
        <Loader2 className="w-5 h-5 shrink-0 mt-0.5 animate-spin text-indigo-300" />
        <div className="text-xs leading-relaxed">
          {status === 'retrying' ? (
            <>
              <p className="font-bold text-sm">Can't reach the server yet</p>
              <p className="text-slate-300">Trying again automatically. Your data is safe — nothing is lost.</p>
            </>
          ) : (
            <>
              <p className="font-bold text-sm">Waking up the server…</p>
              <p className="text-slate-300">
                The first load after a quiet period can take up to a minute. It will continue by itself.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
