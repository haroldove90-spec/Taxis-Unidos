import { useCallback, useEffect, useRef, useState } from 'react';

export interface GeolocationFix {
  lat: number;
  lng: number;
  heading: number | null;
  accuracy: number | null;
  timestamp: number;
}

export type GeolocationStatus = 'idle' | 'locating' | 'active' | 'denied' | 'unavailable';

interface UseGeolocationOptions {
  enabled: boolean;
  onFix?: (fix: GeolocationFix) => void;
}

/**
 * Reliable mobile + desktop geolocation hook.
 * Performs an immediate fix (high-accuracy with automatic network-accuracy fallback)
 * and maintains continuous watchPosition updates while enabled.
 */
export function useGeolocation({ enabled, onFix }: UseGeolocationOptions) {
  const [position, setPosition] = useState<GeolocationFix | null>(null);
  const [status, setStatus] = useState<GeolocationStatus>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;

  const emitFix = useCallback((coords: GeolocationCoordinates, timestamp: number) => {
    const fix: GeolocationFix = {
      lat: coords.latitude,
      lng: coords.longitude,
      heading: typeof coords.heading === 'number' && Number.isFinite(coords.heading) ? coords.heading : null,
      accuracy: typeof coords.accuracy === 'number' && Number.isFinite(coords.accuracy) ? coords.accuracy : null,
      timestamp,
    };
    setPosition(fix);
    setStatus('active');
    setErrorMessage('');
    onFixRef.current?.(fix);
  }, []);

  const handleGeoError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setStatus('denied');
      setErrorMessage(
        'Permiso de ubicación denegado. Activa el GPS en tu navegador para detectar tu posición.'
      );
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setStatus('unavailable');
      setErrorMessage('Señal GPS no disponible en este momento. Puedes marcar tu punto en el mapa.');
    } else {
      setStatus('unavailable');
      setErrorMessage('Tiempo de espera agotado al buscar GPS. Intenta de nuevo o toca el mapa.');
    }
  }, []);

  const requestNow = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      setErrorMessage('Este dispositivo no soporta geolocalización GPS.');
      return;
    }

    setStatus('locating');
    setErrorMessage('');

    navigator.geolocation.getCurrentPosition(
      (pos) => emitFix(pos.coords, pos.timestamp),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          handleGeoError(err);
          return;
        }
        // Fallback to fast network/WiFi accuracy when high-accuracy GPS times out indoors
        navigator.geolocation.getCurrentPosition(
          (pos) => emitFix(pos.coords, pos.timestamp),
          (fallbackErr) => handleGeoError(fallbackErr),
          { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
        );
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 15000 }
    );
  }, [emitFix, handleGeoError]);

  useEffect(() => {
    if (!enabled) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      setErrorMessage('Este dispositivo no soporta geolocalización GPS.');
      return;
    }

    // 1. Trigger immediate fast fix right on mount/enable
    requestNow();

    // 2. Keep tracking live movement continuously
    const watchId = navigator.geolocation.watchPosition(
      (pos) => emitFix(pos.coords, pos.timestamp),
      (err) => {
        // Only surface permission denied from watch; transient timeouts are retried automatically
        if (err.code === err.PERMISSION_DENIED) {
          handleGeoError(err);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
    );

    // 3. Auto-recover if the user grants GPS permission in browser settings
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
        .catch(() => {
          // Permissions API not supported on all iOS Safari versions
        });
    }

    return () => {
      navigator.geolocation.clearWatch(watchId);
      permStatus?.removeEventListener('change', handlePermChange);
    };
  }, [enabled, requestNow, emitFix, handleGeoError]);

  return {
    position,
    status,
    errorMessage,
    requestNow,
  };
}
