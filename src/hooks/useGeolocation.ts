import { useCallback, useEffect, useRef, useState } from 'react';

export interface GeolocationFix {
  lat: number;
  lng: number;
  heading: number | null;
  accuracy: number | null;
  timestamp: number;
  source?: 'gps' | 'network' | 'ip';
}

export type GeolocationStatus = 'idle' | 'locating' | 'active' | 'denied' | 'unavailable';

interface UseGeolocationOptions {
  enabled: boolean;
  onFix?: (fix: GeolocationFix) => void;
}

/**
 * High-reliability geolocation hook for Mobile & Desktop.
 * 1. Checks fast cached/network Wi-Fi position (completes in < 200ms).
 * 2. In parallel, starts precise GPS watchPosition.
 * 3. If hardware GPS times out or is denied, falls back to server IP geolocation in < 2s.
 */
export function useGeolocation({ enabled, onFix }: UseGeolocationOptions) {
  const [position, setPosition] = useState<GeolocationFix | null>(null);
  const [status, setStatus] = useState<GeolocationStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;

  const hasFixRef = useRef(false);

  const emitFix = useCallback((fix: GeolocationFix) => {
    hasFixRef.current = true;
    setPosition(fix);
    setStatus('active');
    setErrorMessage('');
    onFixRef.current?.(fix);
  }, []);

  const fetchIpLocationFallback = useCallback(async () => {
    try {
      const res = await fetch('/api/ip-location');
      if (res.ok) {
        const data = (await res.json()) as { lat?: number; lng?: number; accuracy?: number };
        if (typeof data.lat === 'number' && typeof data.lng === 'number' && !hasFixRef.current) {
          emitFix({
            lat: data.lat,
            lng: data.lng,
            heading: null,
            accuracy: data.accuracy || 2000,
            timestamp: Date.now(),
            source: 'ip',
          });
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }, [emitFix]);

  const requestNow = useCallback(() => {
    setStatus('locating');
    setErrorMessage('');

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      void fetchIpLocationFallback();
      return;
    }

    // 1. Fast path: low-accuracy / cached network position (completes almost instantaneously)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        emitFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading ?? null,
          accuracy: pos.coords.accuracy ?? null,
          timestamp: pos.timestamp,
          source: 'network',
        });
      },
      () => {
        // Fallback silently if cached position not available
      },
      { enableHighAccuracy: false, timeout: 3500, maximumAge: 300000 }
    );

    // 2. High-accuracy GPS request in parallel
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        emitFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading ?? null,
          accuracy: pos.coords.accuracy ?? null,
          timestamp: pos.timestamp,
          source: 'gps',
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus('denied');
          setErrorMessage('Permiso de GPS no concedido. Usando ubicación de red.');
          void fetchIpLocationFallback();
        } else if (!hasFixRef.current) {
          void fetchIpLocationFallback();
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );

    // 3. Fallback timer: if after 2200ms no fix has arrived, request IP location
    setTimeout(() => {
      if (!hasFixRef.current) {
        void fetchIpLocationFallback();
      }
    }, 2200);
  }, [emitFix, fetchIpLocationFallback]);

  useEffect(() => {
    if (!enabled) return;

    // Trigger immediate detection on mount
    requestNow();

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }

    // Continuous watchPosition for live tracking & accuracy refinement
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        emitFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading ?? null,
          accuracy: pos.coords.accuracy ?? null,
          timestamp: pos.timestamp,
          source: 'gps',
        });
      },
      () => {
        // Ignore transient watch errors
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
    );

    // Listen for browser permission grant
    let permStatus: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (permStatus?.state === 'granted') {
        requestNow();
      }
    };
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((ps) => {
          permStatus = ps;
          ps.addEventListener('change', handlePermChange);
        })
        .catch(() => {});
    }

    return () => {
      navigator.geolocation.clearWatch(watchId);
      permStatus?.removeEventListener('change', handlePermChange);
    };
  }, [enabled, requestNow, emitFix]);

  return {
    position,
    status,
    errorMessage,
    requestNow,
  };
}
