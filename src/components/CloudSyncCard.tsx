import React from 'react';
import { User } from 'firebase/auth';
import { Cloud, CloudOff, LogIn, LogOut, RefreshCw } from 'lucide-react';

interface CloudSyncCardProps {
  user: User | null;
  authReady: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  syncError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  compact?: boolean;
}

export const CloudSyncCard: React.FC<CloudSyncCardProps> = ({
  user,
  authReady,
  syncStatus,
  syncError,
  onSignIn,
  onSignOut,
  compact = false,
}) => {
  if (!authReady) {
    return (
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-5 text-xs text-slate-500 dark:text-slate-400">
        Checking cloud sync session...
      </div>
    );
  }

  return (
    <section
      aria-label="Cloud Sync Status"
      className={`rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] ${
        compact ? 'p-4 sm:p-5' : 'p-6'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              user
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {user ? (
              syncStatus === 'syncing' ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <Cloud className="w-5 h-5" />
              )
            ) : (
              <CloudOff className="w-5 h-5" />
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {user ? 'Cloud Sync Active' : 'Cloud Sync (Multi-Device)'}
              </h2>
              {user && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  · {syncStatus === 'syncing' ? 'Syncing...' : 'Synced'}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-xl">
              {user
                ? `Signed in as ${user.email || user.displayName || 'Google User'}. Sign in with this same Google account on another phone to view live car theft coordinates, fuel levels, and kilometer history in real time.`
                : 'Sign in with Google to sync your kilometer history, cars, fuel reserve alerts, and live theft tracking across devices.'}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Sign in with Google
            </button>
          )}
        </div>
      </div>

      {syncError && (
        <p className="mt-3 text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3.5 py-2.5">
          {syncError}
        </p>
      )}
    </section>
  );
};
