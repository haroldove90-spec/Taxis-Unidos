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

// Default fallback to Ciudad Camargo, Chihuahua if offline/no coordinates
const CAMARGO_DEFAULT = { lat: 27.6784, lng: -105.1714 };

/**
 * High-reliability geolocation hook for Mobile (iOS/Android) and Desktop browsers.
 * - Always prioritizes real satellite GPS coordinates (enableHighAccuracy).
 * - Accepts fast initial network/Wi-Fi fix without locking out later high-precision GPS fixes.
 * - Never lets temporary IP estimates overwrite or block true hardware GPS.
 * - Handles browser permission denials with clear instructional status.
 */
export function useGeolocation({ enabled, onFix }: UseGeolocationOptions) {
  const [position, setPosition] = useState<GeolocationFix | null>(null);
  const [status, setStatus] = useState<GeolocationStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [permissionDenied, setPermissionDenied] = useState(false);

  const statusRef = useRef(status);
  statusRef.current = status;

  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;

  const hasGpsFixRef = useRef(false);
  const bestAccuracyRef = useRef<number>(Infinity);

  const emitFix = useCallback((fix: GeolocationFix) => {
    // If we already have a high precision GPS fix (< 50m), don't downgrade to an IP fix
    if (fix.source === 'ip' && hasGpsFixRef.current) {
      return;
    }

    if (fix.source === 'gps') {
      hasGpsFixRef.current = true;
    }

    // Keep track of best accuracy
    if (typeof fix.accuracy === 'number' && fix.accuracy > 0) {
      bestAccuracyRef.current = Math.min(bestAccuracyRef.current, fix.accuracy);
    }

    setPosition(fix);
    setStatus('active');
    setErrorMessage('');
    setPermissionDenied(false);
    onFixRef.current?.(fix);
  }, []);

  const fetchIpLocationFallback = useCallback(async () => {
    // Only call fallback if no real GPS fix has been obtained
    if (hasGpsFixRef.current) return false;

    try {
      const res = await fetch('/api/ip-location');
      if (res.ok) {
        const data = (await res.json()) as { lat?: number; lng?: number; accuracy?: number };
        if (
          typeof data.lat === 'number' &&
          typeof data.lng === 'number' &&
          !hasGpsFixRef.current
        ) {
          emitFix({
            lat: data.lat,
            lng: data.lng,
            heading: null,
            accuracy: data.accuracy || 3000,
            timestamp: Date.now(),
            source: 'ip',
          });
          return true;
        }
      }
    } catch {
      // ignore
    }

    // Last resort fallback: Ciudad Camargo, Chihuahua
    if (!hasGpsFixRef.current) {
      emitFix({
        lat: CAMARGO_DEFAULT.lat,
        lng: CAMARGO_DEFAULT.lng,
        heading: null,
        accuracy: 5000,
        timestamp: Date.now(),
        source: 'ip',
      });
    }
    return false;
  }, [emitFix]);

  const requestNow = useCallback(() => {
    setStatus('locating');
    setErrorMessage('');

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      setErrorMessage('Este dispositivo o navegador no soporta geolocalización.');
      void fetchIpLocationFallback();
      return;
    }

    // 1. Fast path: low-accuracy / cached network position (completes almost instantaneously)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!hasGpsFixRef.current) {
          emitFix({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            heading: pos.coords.heading ?? null,
            accuracy: pos.coords.accuracy ?? null,
            timestamp: pos.timestamp,
            source: 'network',
          });
        }
      },
      () => {
        // Fallback silently if cached position not available
      },
      { enableHighAccuracy: false, timeout: 4000, maximumAge: 180000 }
    );

    // 2. High-accuracy GPS request in parallel (up to 12s for mobile cold start)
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
          setPermissionDenied(true);
          setErrorMessage(
            'Permiso de ubicación bloqueado en el navegador. Haz clic en el candado 🔒 de la barra de direcciones y selecciona "Permitir ubicación".'
          );
          void fetchIpLocationFallback();
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatus('unavailable');
          setErrorMessage(
            'Señal de GPS no disponible en este momento. Verifica que la "Ubicación" de tu teléfono esté encendida.'
          );
          if (!hasGpsFixRef.current) {
            void fetchIpLocationFallback();
          }
        } else if (err.code === err.TIMEOUT) {
          if (!hasGpsFixRef.current) {
            void fetchIpLocationFallback();
          }
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
    );

    // 3. Generous fallback timer: only if no fix at all after 6 seconds
    const fallbackTimer = setTimeout(() => {
      if (!hasGpsFixRef.current && statusRef.current !== 'active') {
        void fetchIpLocationFallback();
      }
    }, 6000);

    return () => clearTimeout(fallbackTimer);
  }, [emitFix, fetchIpLocationFallback]);

  useEffect(() => {
    if (!enabled) return;

    // Trigger immediate detection on mount
    const cleanupTimer = requestNow();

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
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus('denied');
          setPermissionDenied(true);
          setErrorMessage(
            'Permiso de ubicación bloqueado. Toca el candado 🔒 en tu navegador y activa la ubicación.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 15000,
      }
    );

    // Listen for browser permission status change (e.g., user toggles permission in settings)
    let permStatus: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (permStatus?.state === 'granted') {
        setPermissionDenied(false);
        requestNow();
      } else if (permStatus?.state === 'denied') {
        setStatus('denied');
        setPermissionDenied(true);
      }
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((ps) => {
          permStatus = ps;
          if (ps.state === 'denied') {
            setPermissionDenied(true);
            setStatus('denied');
          }
          ps.addEventListener('change', handlePermChange);
        })
        .catch(() => {});
    }

    return () => {
      cleanupTimer?.();
      navigator.geolocation.clearWatch(watchId);
      permStatus?.removeEventListener('change', handlePermChange);
    };
  }, [enabled, requestNow, emitFix]);

  return {
    position,
    status,
    errorMessage,
    permissionDenied,
    requestNow,
  };
}
