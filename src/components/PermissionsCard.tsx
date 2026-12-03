import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Bell, Check, MapPin } from 'lucide-react';

type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export const PermissionsCard: React.FC = () => {
  const [locationState, setLocationState] = useState<PermState>('prompt');
  const [notifState, setNotifState] = useState<PermState>('prompt');
  const [motionState, setMotionState] = useState<PermState>('prompt');
  const [feedback, setFeedback] = useState<string | null>(null);

  const refreshStates = useCallback(async () => {
    if (typeof navigator === 'undefined') return;

    // Location permission
    if (!('geolocation' in navigator)) {
      setLocationState('unsupported');
    } else if ('permissions' in navigator && navigator.permissions.query) {
      try {
        const res = await navigator.permissions.query({
          name: 'geolocation' as PermissionName,
        });
        setLocationState(res.state as PermState);
        res.onchange = () => setLocationState(res.state as PermState);
      } catch {
        setLocationState('prompt');
      }
    }

    // Notification permission
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifState(
        Notification.permission === 'default'
          ? 'prompt'
          : (Notification.permission as PermState)
      );
    } else {
      setNotifState('unsupported');
    }

    // Motion sensors
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionState('unsupported');
    } else {
      const dm = DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<string>;
      };
      if (typeof dm.requestPermission === 'function') {
        setMotionState('prompt');
      } else {
        setMotionState('granted');
      }
    }
  }, []);

  useEffect(() => {
    void refreshStates();
  }, [refreshStates]);

  const requestLocation = () => {
    setFeedback(null);
    if (!('geolocation' in navigator)) {
      setLocationState('unsupported');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        setLocationState('granted');
        setFeedback('Location (GPS) permission enabled for distance & theft tracking.');
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setLocationState('denied');
          setFeedback(
            'Location was blocked. Allow Location in Chrome Site Settings (lock icon in address bar → Permissions → Location).'
          );
        } else {
          setFeedback('Waiting for GPS signal. Try moving near a window or outdoors.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const requestNotifications = async () => {
    setFeedback(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifState('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      const mapped: PermState = result === 'default' ? 'prompt' : (result as PermState);
      setNotifState(mapped);
      if (mapped === 'granted') {
        setFeedback('Notifications enabled for Theft Alerts and Reserve Fuel warnings.');
      } else if (mapped === 'denied') {
        setFeedback('Notifications blocked. Enable them in browser/app notification settings.');
      }
    } catch {
      setFeedback('Could not request notification permission in this browser view.');
    }
  };

  const requestMotion = async () => {
    setFeedback(null);
    const dm = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    if (typeof dm.requestPermission === 'function') {
      try {
        const res = await dm.requestPermission();
        setMotionState(res === 'granted' ? 'granted' : 'denied');
        setFeedback(
          res === 'granted'
            ? 'Motion sensors enabled for Stride mode.'
            : 'Motion sensor permission denied.'
        );
      } catch {
        setMotionState('denied');
      }
    } else {
      setMotionState('granted');
      setFeedback('Motion sensors are ready in this browser.');
    }
  };

  const renderStatusAction = (
    state: PermState,
    onRequest: () => void,
    label: string
  ) => {
    if (state === 'granted') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
          <Check className="w-4 h-4" />
          Allowed
        </span>
      );
    }
    if (state === 'unsupported') {
      return (
        <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
          Unavailable
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={onRequest}
        className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          state === 'denied'
            ? 'border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
            : 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90'
        }`}
      >
        {state === 'denied' ? 'Blocked — Retry' : label}
      </button>
    );
  };

  return (
    <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] p-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Device Permissions
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Enable these permissions for live GPS kilometers, theft alerts, and stride counting.
        </p>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
        <div className="py-3 first:pt-0 flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Location (GPS)
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Measures route kilometers and monitors parked car geofence.
              </div>
            </div>
          </div>
          {renderStatusAction(locationState, requestLocation, 'Allow Location')}
        </div>

        <div className="py-3 flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Bell className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Alert Notifications
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Sends Theft Watch and Reserve Fuel alerts.
              </div>
            </div>
          </div>
          {renderStatusAction(notifState, requestNotifications, 'Allow Alerts')}
        </div>

        <div className="py-3 last:pb-0 flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Motion Sensors
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Counts indoor strides when GPS is unavailable.
              </div>
            </div>
          </div>
          {renderStatusAction(motionState, requestMotion, 'Allow Motion')}
        </div>
      </div>

      {feedback && (
        <p className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/60 rounded-xl px-3.5 py-2.5">
          {feedback}
        </p>
      )}

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1 border-t border-slate-100 dark:border-slate-800/80">
        Note: On Android web shortcuts, Android App Info only displays Notifications — Location and Motion permissions are stored inside Chrome&apos;s Site Settings until you package the app for Google Play.
      </p>
    </section>
  );
};
