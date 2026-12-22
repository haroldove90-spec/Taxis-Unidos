import React, { useEffect, useRef } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import { Car, Crosshair } from 'lucide-react';
import { RouteLayer, type RouteMetrics } from './RouteLayer';
import type { GeoPoint, TaxiUnit } from '../types';

export const DEFAULT_MAP_CENTER: GeoPoint = { lat: 27.6784, lng: -105.1714 }; // Ciudad Camargo, Chihuahua

interface TaxiLiveMapProps {
  center: GeoPoint;
  focusTarget?: GeoPoint | null;
  focusNonce?: number;
  userLocation?: GeoPoint | null;
  origin: GeoPoint | null;
  destination: GeoPoint | null;
  units: TaxiUnit[];
  highlightedUnitNumber?: number | null;
  driverSelfUnitNumber?: number | null;
  routeOrigin?: GeoPoint | null;
  routeDestination?: GeoPoint | null;
  routeStrokeColor?: string;
  onRouteCalculated?: (metrics: RouteMetrics) => void;
  onMapClick?: (point: GeoPoint) => void;
  pickingHint?: string | null;
  onRecenter?: () => void;
}

const CameraController: React.FC<{
  target: GeoPoint | null | undefined;
  nonce: number;
  center: GeoPoint;
  userLocation: GeoPoint | null;
}> = ({ target, nonce, center, userLocation }) => {
  const map = useMap();
  const lastNonceRef = useRef(0);
  const userLocationCenteredRef = useRef(false);
  const initialCenterDoneRef = useRef(false);

  useEffect(() => {
    if (!map) return;

    // 1. Explicit pan requests via focusNonce
    if (target && nonce > 0 && nonce !== lastNonceRef.current) {
      lastNonceRef.current = nonce;
      map.panTo(target);
      const currentZoom = map.getZoom();
      if (!currentZoom || currentZoom < 15) {
        map.setZoom(16);
      }
      return;
    }

    // 2. Automatic pan as soon as live userLocation resolves
    if (userLocation && !userLocationCenteredRef.current) {
      userLocationCenteredRef.current = true;
      map.panTo(userLocation);
      const currentZoom = map.getZoom();
      if (!currentZoom || currentZoom < 15) {
        map.setZoom(16);
      }
      return;
    }

    // 3. Fallback initial pan to center on mount
    if (!initialCenterDoneRef.current && center) {
      initialCenterDoneRef.current = true;
      map.panTo(center);
      const currentZoom = map.getZoom();
      if (!currentZoom || currentZoom < 13) {
        map.setZoom(14);
      }
    }
  }, [map, target, nonce, center, userLocation]);

  return null;
};

export const TaxiLiveMap: React.FC<TaxiLiveMapProps> = ({
  center,
  focusTarget,
  focusNonce = 0,
  userLocation = null,
  origin,
  destination,
  units,
  highlightedUnitNumber = null,
  driverSelfUnitNumber = null,
  routeOrigin,
  routeDestination,
  routeStrokeColor = '#000000',
  onRouteCalculated,
  onMapClick,
  pickingHint = null,
  onRecenter,
}) => {
  const handleMapClick = (event: MapMouseEvent) => {
    if (!onMapClick || !event.detail.latLng) return;
    onMapClick({
      lat: event.detail.latLng.lat,
      lng: event.detail.latLng.lng,
    });
  };

  const visibleUnits = units.filter(
    (u) =>
      u.location !== null &&
      (u.status !== 'offline' ||
        u.unitNumber === highlightedUnitNumber ||
        u.unitNumber === driverSelfUnitNumber)
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-neutral-100">
      <GoogleMap
        defaultCenter={center}
        defaultZoom={15}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={handleMapClick}
        className="w-full h-full"
      >
        <CameraController
          target={focusTarget}
          nonce={focusNonce}
          center={center}
          userLocation={userLocation}
        />


        {/* Route Polyline (Modern Routes API) */}
        <RouteLayer
          origin={routeOrigin ?? null}
          destination={routeDestination ?? null}
          strokeColor={routeStrokeColor}
          onRouteCalculated={onRouteCalculated}
        />

        {/* Live Passenger GPS Blue Dot */}
        {userLocation && (
          <AdvancedMarker position={userLocation} title="Tu ubicación actual" zIndex={25}>
            <div className="relative flex items-center justify-center">
              <div className="w-9 h-9 rounded-full bg-blue-500/20 flex items-center justify-center">
                <div className="w-4 h-4 rounded-full bg-blue-600 border-[2.5px] border-white shadow-md" />
              </div>
            </div>
          </AdvancedMarker>
        )}

        {/* Passenger Origin Marker */}
        {origin && (
          <AdvancedMarker position={origin} title="Origen del pasajero" zIndex={30}>
            <div className="flex flex-col items-center">
              <div className="px-2 py-0.5 mb-1 rounded-md bg-black text-white text-[11px] font-semibold shadow-md whitespace-nowrap">
                Origen
              </div>
              <div className="w-5 h-5 rounded-full bg-black border-[3px] border-white shadow-lg" />
            </div>
          </AdvancedMarker>
        )}

        {/* Destination Marker */}
        {destination && (
          <AdvancedMarker position={destination} title="Destino" zIndex={35}>
            <div className="flex flex-col items-center">
              <div className="px-2 py-0.5 mb-1 rounded-md bg-[#EB2026] text-white text-[11px] font-semibold shadow-md whitespace-nowrap">
                Destino
              </div>
              <div className="w-5 h-5 rounded-xs bg-[#EB2026] border-[3px] border-white shadow-lg" />
            </div>
          </AdvancedMarker>
        )}

        {/* Real-Time Taxi Unit Markers (Units 1 to 6) */}
        {visibleUnits.map((unit) => {
          if (!unit.location) return null;
          const isHighlighted =
            unit.unitNumber === highlightedUnitNumber ||
            unit.unitNumber === driverSelfUnitNumber;
          return (
            <AdvancedMarker
              key={unit.unitNumber}
              position={{ lat: unit.location.lat, lng: unit.location.lng }}
              title={`Unidad ${unit.unitNumber}${unit.driverName ? ` · ${unit.driverName}` : ''}`}
              zIndex={isHighlighted ? 50 : 20}
            >
              <div className="flex flex-col items-center">
                <div
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border-2 border-white shadow-lg font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                    isHighlighted
                      ? 'bg-[#EB2026] text-white scale-110'
                      : 'bg-black text-white'
                  }`}
                >
                  <Car className="w-3.5 h-3.5 shrink-0" />
                  <span>U{unit.unitNumber}</span>
                </div>
                <div
                  className={`w-2.5 h-2.5 rotate-45 -mt-1.5 border-r-2 border-b-2 border-white ${
                    isHighlighted ? 'bg-[#EB2026]' : 'bg-black'
                  }`}
                />
              </div>
            </AdvancedMarker>
          );
        })}
      </GoogleMap>

      {/* Map Picking Banner */}
      {pickingHint && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-black text-white text-xs sm:text-sm font-semibold shadow-lg whitespace-nowrap">
          {pickingHint}
        </div>
      )}

      {/* Recenter GPS Button */}
      {onRecenter && (
        <button
          type="button"
          onClick={onRecenter}
          className="absolute bottom-4 right-3 z-20 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white border border-neutral-200 text-black shadow-md hover:bg-neutral-50 active:scale-[0.97] transition-all cursor-pointer"
          title="Centrar mapa"
          aria-label="Centrar mapa"
        >
          <Crosshair className="w-5 h-5" />
        </button>
      )}
    </div>
  );
};
