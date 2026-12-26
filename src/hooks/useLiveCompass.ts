import { useCallback, useEffect, useRef, useState } from 'react';
import { CompassSource } from '../types/hiking';
import { normalizeAngleDeg, smoothCompassHeading } from '../utils/antiLostNav';

export type CompassPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported';

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationEventConstructorWithPerm {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export interface LiveCompassState {
  headingDeg: number;
  source: CompassSource;
  hasMagnetometer: boolean;
  permissionState: CompassPermissionState;
  requestCompassPermission: () => Promise<boolean>;
  manualHeadingDeg: number | null;
  setManualHeadingDeg: (deg: number | null) => void;
}

/**
 * Unified cross-platform live compass hook:
 * 1. Hardware magnetometer (`deviceorientationabsolute` / iOS `webkitCompassHeading`) with circular low-pass smoothing.
 * 2. Manual heading override (for desktop testing / calibration when magnetometer is absent).
 * 3. Fallback to GPS movement bearing (`gpsHeadingDeg`).
 */
export function useLiveCompass(
  gpsHeadingDeg: number | null,
  enabled = true,
  batterySaver = false
): LiveCompassState {
  const [sensorHeading, setSensorHeading] = useState<number | null>(null);
  const [manualHeadingDeg, setManualHeadingDeg] = useState<number | null>(null);
  const [permissionState, setPermissionState] = useState<CompassPermissionState>(() => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return 'unsupported';
    }
    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPerm;
    const isTouchOrAppleMobile =
      (typeof navigator !== 'undefined' &&
        (navigator.maxTouchPoints > 0 || /iPhone|iPad|iPod/i.test(navigator.userAgent)));
    if (typeof ctor.requestPermission === 'function' && isTouchOrAppleMobile) {
      return 'prompt';
    }
    return 'unknown';
  });

  const smoothRef = useRef<number | null>(null);
  const lastEmitRef = useRef<number>(0);

  const handleOrientation = useCallback(
    (event: DeviceOrientationEvent) => {
      const now = Date.now();
      // Throttle UI updates in battery saver mode (every 450ms vs 120ms normal)
      const minGapMs = batterySaver ? 450 : 120;
      if (now - lastEmitRef.current < minGapMs) return;

      const evt = event as DeviceOrientationEventWithWebkit;
      let rawHeading: number | null = null;

      if (typeof evt.webkitCompassHeading === 'number' && Number.isFinite(evt.webkitCompassHeading)) {
        rawHeading = normalizeAngleDeg(evt.webkitCompassHeading);
      } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
        // Screen orientation compensation where available
        const screenAngle =
          typeof window !== 'undefined' && window.screen?.orientation?.angle
            ? window.screen.orientation.angle
            : 0;
        rawHeading = normalizeAngleDeg(360 - event.alpha + screenAngle);
      }

      if (rawHeading === null) return;
      lastEmitRef.current = now;

      const smoothed = smoothCompassHeading(smoothRef.current, rawHeading, batterySaver ? 0.42 : 0.28);
      smoothRef.current = smoothed;
      setSensorHeading(Math.round(smoothed));
      setPermissionState('granted');
    },
    [batterySaver]
  );

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    if (permissionState === 'prompt' || permissionState === 'denied' || permissionState === 'unsupported') {
      return;
    }

    const onAbs = (e: Event) => handleOrientation(e as DeviceOrientationEvent);
    const onStd = (e: DeviceOrientationEvent) => handleOrientation(e);

    window.addEventListener('deviceorientationabsolute', onAbs, true);
    window.addEventListener('deviceorientation', onStd, true);

    return () => {
      window.removeEventListener('deviceorientationabsolute', onAbs, true);
      window.removeEventListener('deviceorientation', onStd, true);
    };
  }, [enabled, permissionState, handleOrientation]);

  const requestCompassPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      setPermissionState('unsupported');
      return false;
    }
    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPerm;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        if (res === 'granted') {
          setPermissionState('granted');
          return true;
        }
        setPermissionState('denied');
        return false;
      } catch {
        setPermissionState('denied');
        return false;
      }
    }
    setPermissionState('granted');
    return true;
  }, []);

  const hasMagnetometer = sensorHeading !== null;
  const headingDeg =
    manualHeadingDeg !== null
      ? normalizeAngleDeg(manualHeadingDeg)
      : sensorHeading !== null
      ? sensorHeading
      : gpsHeadingDeg !== null
      ? normalizeAngleDeg(gpsHeadingDeg)
      : 0;

  const source: CompassSource =
    manualHeadingDeg !== null
      ? 'simulasi'
      : sensorHeading !== null
      ? 'magnetometer'
      : 'gps-course';

  return {
    headingDeg: Math.round(headingDeg),
    source,
    hasMagnetometer,
    permissionState,
    requestCompassPermission,
    manualHeadingDeg,
    setManualHeadingDeg,
  };
}
