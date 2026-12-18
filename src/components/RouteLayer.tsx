import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import type { GeoPoint } from '../types';

export interface RouteMetrics {
  distanceKm: number;
  durationMin: number;
  usedFallback?: boolean;
}

interface RouteLayerProps {
  origin: GeoPoint | null;
  destination: GeoPoint | null;
  strokeColor?: string;
  onRouteCalculated?: (metrics: RouteMetrics) => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Modern Routes API renderer using static google.maps.routes.Route.computeRoutes()
 * and route.createPolylines() with strict loop & quota protection.
 * Reference: https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio
 */
export const RouteLayer = ({
  origin,
  destination,
  strokeColor = '#000000',
  onRouteCalculated,
}: RouteLayerProps) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const callbackRef = useRef(onRouteCalculated);
  callbackRef.current = onRouteCalculated;

  const originLat = origin?.lat ?? null;
  const originLng = origin?.lng ?? null;
  const destLat = destination?.lat ?? null;
  const destLng = destination?.lng ?? null;

  useEffect(() => {
    if (
      !map ||
      originLat === null ||
      originLng === null ||
      destLat === null ||
      destLng === null
    ) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      return;
    }

    if (!routesLib) {
      return;
    }

    const requestKey = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${destLat.toFixed(5)},${destLng.toFixed(5)}:${strokeColor}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          const fallbackKm = Math.max(0.8, Math.round(haversineKm({ lat: originLat, lng: originLng }, { lat: destLat, lng: destLng }) * 1.25 * 10) / 10);
          callbackRef.current?.({
            distanceKm: fallbackKm,
            durationMin: Math.max(4, Math.round(fallbackKm * 2.4)),
            usedFallback: true,
          });
          return;
        }

        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor,
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (route.viewport) {
          map.fitBounds(route.viewport, { top: 64, right: 48, bottom: 64, left: 48 });
        }

        const distanceKm =
          typeof route.distanceMeters === 'number'
            ? Math.round((route.distanceMeters / 1000) * 100) / 100
            : Math.round(
                haversineKm({ lat: originLat, lng: originLng }, { lat: destLat, lng: destLng }) *
                  1.25 *
                  100
              ) / 100;

        const durationMin =
          typeof route.durationMillis === 'number'
            ? Math.max(2, Math.round(route.durationMillis / 60000))
            : Math.max(4, Math.round(distanceKm * 2.4));

        callbackRef.current?.({ distanceKm, durationMin });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        const text = String(error ?? '');
        if (
          text.includes('RESOURCE_EXHAUSTED') ||
          text.includes('OVER_QUERY_LIMIT') ||
          text.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Route computation failed:', error);

        // Straight-line fallback polyline & estimate so user can still book if Routes quota reached
        const fallbackKm =
          Math.round(
            haversineKm({ lat: originLat, lng: originLng }, { lat: destLat, lng: destLng }) *
              1.25 *
              100
          ) / 100;
        const safeKm = Math.max(0.8, fallbackKm);
        callbackRef.current?.({
          distanceKm: safeKm,
          durationMin: Math.max(4, Math.round(safeKm * 2.4)),
          usedFallback: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, strokeColor]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};
