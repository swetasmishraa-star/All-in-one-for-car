import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'card' | 'compact';
  showShareWhenInstalled?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'card',
  showShareWhenInstalled = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!showGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGuide]);

  if (isInstalled && !showShareWhenInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleShareUrl = async () => {
    if (!canNativeShare) {
      await handleCopyUrl();
      return;
    }
    try {
      await navigator.share({
        title: 'KiloTrack — Kilometer & Car Tracker',
        text: 'Open KiloTrack to measure kilometers, track fuel mileage, and monitor car security.',
        url: appUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleAction}
          className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isInstallable ? 'Install App' : 'Download & Shortcut'}
        </button>
      ) : (
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {isInstalled
                    ? 'App Link & Shortcut'
                    : 'Download KiloTrack & Create App Shortcut'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-lg">
                  {isInstalled
                    ? 'KiloTrack is installed on this device. Copy or share the link below to open it on another phone.'
                    : isInstallable
                    ? 'Install KiloTrack directly as a standalone app shortcut on your home screen or desktop with offline support.'
                    : 'Copy the link below to open in Safari or Chrome and add a home screen or desktop shortcut.'}
                </p>
              </div>
            </div>

            {!isInstalled && (
              <button
                type="button"
                onClick={handleAction}
                className="min-h-[44px] px-5 py-2.5 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {isInstallable ? 'Install App Shortcut' : 'Add Shortcut Guide'}
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
            <input
              type="text"
              readOnly
              aria-label="KiloTrack app download link"
              value={appUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-transparent px-2 py-1.5 font-mono-tabular text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="flex-1 sm:flex-initial min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Link
                  </>
                )}
              </button>
              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleShareUrl}
                  className="flex-1 sm:flex-initial min-h-[38px] px-3.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcut-guide-title"
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3
                id="shortcut-guide-title"
                className="text-lg font-semibold text-slate-900 dark:text-white"
              >
                Download &amp; Create Shortcut
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close shortcut guide"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isInIframe && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200">
                  Embedded preview windows block direct app installation. Copy the link below and open it directly in Chrome or Safari.
                </div>
              )}

              {isIOS ? (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 space-y-1.5">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    iPhone &amp; iPad (Safari)
                  </div>
                  <p>1. Open the copied link directly in Safari.</p>
                  <p>2. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</p>
                  <p>3. Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</p>
                </div>
              ) : (
                <>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 space-y-1.5">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Android (Chrome)
                    </div>
                    <p>1. Open the link directly in Chrome (disable Desktop site if enabled).</p>
                    <p>2. Tap the <strong>⋮ menu</strong> → <strong>Add to Home screen</strong>.</p>
                    <p>3. Tap <strong>Create shortcut</strong> (or <strong>Install</strong> on your shared public URL).</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 space-y-1.5">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Desktop (Chrome / Edge)
                    </div>
                    <p>Open the link in its own tab, then click the <strong>Install</strong> icon in the address bar or <strong>⋮ → Cast, save, and share → Create shortcut</strong>.</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 space-y-1.5">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      iPhone (Safari)
                    </div>
                    <p>Open in Safari, tap <strong>Share</strong>, then tap <strong>Add to Home Screen</strong>.</p>
                  </div>
                </>
              )}

              <div className="pt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Link Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Copy App Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      Offline mode · Distance data saved locally
    </div>
  );
};
