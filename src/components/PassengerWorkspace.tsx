import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Car,
  CheckCircle2,
  Clock,
  Eye,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  Phone,
  ShieldCheck,
  User,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import { PlaceSearchInput } from './PlaceSearchInput';
import { RideStatusTracker } from './RideStatusTracker';
import { DEFAULT_MAP_CENTER, TaxiLiveMap } from './TaxiLiveMap';
import { NotificationsView } from './NotificationsView';
import { NotificationToast } from './NotificationToast';
import type { RouteMetrics } from './RouteLayer';
import type { AppNotification, SoundType } from '../lib/notifications';

import { useGeolocation, type GeolocationFix } from '../hooks/useGeolocation';
import {
  calculateDynamicFare,
  DEFAULT_FARE_SETTINGS,
  FARE_CONFIG,
  RIDE_STATUS_LABELS,
  type DispatchState,
  type GeoPoint,
  type PassengerProfile,
  type PlaceLocation,
  type Ride,
} from '../types';

const DEFAULT_DISPATCH_WA =
  (import.meta.env.VITE_DISPATCH_WHATSAPP as string | undefined) || '5216567926915';

interface PassengerWorkspaceProps {
  profile: PassengerProfile;
  state: DispatchState;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  toastNotification: AppNotification | null;
  onDismissToast: () => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotifications: () => void;
  onUpdateProfile: (next: PassengerProfile) => void;
  onCreateRide: (payload: {
    passengerId: string;
    passengerName: string;
    passengerPhone: string;
    origin: PlaceLocation;
    destination: PlaceLocation;
    distanceKm: number;
    durationMin: number;
    estimatedFare: number;
  }) => Promise<Ride>;
  onCancelRide: (rideId: string) => Promise<Ride>;
  onPushNotification?: (
    title: string,
    body: string,
    type: SoundType,
    role: 'passenger' | 'driver' | 'all'
  ) => void;
  onConfirmPayment?: (
    rideId: string,
    passengerName: string,
    fare: number,
    unitNumber?: number | null
  ) => void;
  onLogout: () => void;
}

function formatCleanPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '5216567926915';
  if (digits.length === 10) {
    return `521${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('52') && !digits.startsWith('521')) {
    return `521${digits.slice(2)}`;
  }
  return digits;
}

function formatDisplayPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '+52 1 656 792 6915';
  if (digits.length === 10) {
    return `+52 1 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 13 && digits.startsWith('521')) {
    return `+52 1 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith('52')) {
    return `+52 1 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return phone.startsWith('+') ? phone : `+${phone}`;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PassengerWorkspace: React.FC<PassengerWorkspaceProps> = ({
  profile,
  state,
  notifications,
  unreadNotificationsCount,
  toastNotification,
  onDismissToast,
  onMarkAllNotificationsRead,
  onClearNotifications,
  onUpdateProfile,
  onCreateRide,
  onCancelRide,
  onPushNotification,
  onConfirmPayment,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'ride' | 'history' | 'notifications' | 'whatsapp' | 'profile'>('ride');

  // Origin & Destination state
  const [originText, setOriginText] = useState('');
  const [originPlace, setOriginPlace] = useState<PlaceLocation | null>(null);
  const [destText, setDestText] = useState('');
  const [destPlace, setDestPlace] = useState<PlaceLocation | null>(null);

  const [pickingMode, setPickingMode] = useState<'origin' | 'destination' | null>(null);
  const [locating, setLocating] = useState(false);
  const [mapCenter, setMapCenter] = useState<GeoPoint>(DEFAULT_MAP_CENTER);
  const [focusTarget, setFocusTarget] = useState<GeoPoint | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);

  // Route & fixed fare state
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);
  const [requestError, setRequestError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [dismissedCompletedRideId, setDismissedCompletedRideId] = useState<string | null>(null);
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState<{ url: string; title: string } | null>(null);

  // Profile editor state
  const [editName, setEditName] = useState(profile.name);
  const [editPhone, setEditPhone] = useState(profile.phone);
  const [profileSaved, setProfileSaved] = useState(false);

  // WhatsApp central dispatch number (derived from realtime state.settings, fallback to local/default)
  const currentCentralWa = state.settings?.dispatchWhatsApp || DEFAULT_FARE_SETTINGS.dispatchWhatsApp;
  const [dispatchWa, setDispatchWa] = useState(() => {
    return localStorage.getItem('taxis_unidos_wa_number') || currentCentralWa;
  });

  // Keep WhatsApp number synced when admin updates it in Supabase
  useEffect(() => {
    if (state.settings?.dispatchWhatsApp) {
      setDispatchWa(state.settings.dispatchWhatsApp);
    }
  }, [state.settings?.dispatchWhatsApp]);

  const myRides = useMemo(
    () => state.rides.filter((r) => r.passengerId === profile.id),
    [state.rides, profile.id]
  );

  const activeRide = useMemo(() => {
    const inProgress = myRides.find((r) =>
      ['searching', 'en_route', 'arrived', 'in_progress'].includes(r.status)
    );
    if (inProgress) return inProgress;

    const latestCompleted = myRides[0];
    if (
      latestCompleted &&
      latestCompleted.status === 'completed' &&
      latestCompleted.id !== dismissedCompletedRideId &&
      latestCompleted.completedAt &&
      Date.now() - latestCompleted.completedAt < 1000 * 60 * 15
    ) {
      return latestCompleted;
    }
    return null;
  }, [myRides, dismissedCompletedRideId]);

  const assignedUnit = useMemo(() => {
    if (!activeRide?.assignedUnitNumber) return null;
    return state.units.find((u) => u.unitNumber === activeRide.assignedUnitNumber) ?? null;
  }, [activeRide, state.units]);

  const availableUnitsCount = useMemo(
    () => state.units.filter((u) => u.status === 'available').length,
    [state.units]
  );

  const fareResult = useMemo(() => {
    if (!routeMetrics) return null;
    return calculateDynamicFare(
      routeMetrics.distanceKm,
      routeMetrics.durationMin,
      state.settings || DEFAULT_FARE_SETTINGS
    );
  }, [routeMetrics, state.settings]);

  const estimatedFare = fareResult?.fare ?? null;

  const userEditedOriginRef = useRef(false);
  const autoFilledOriginRef = useRef(false);
  const pendingManualLocateRef = useRef(false);

  // Reverse geocode via server proxy to avoid CORS CF1
  const reverseGeocode = useCallback(async (lat: number, lng: number): Promise<string> => {
    try {
      const res = await fetch(`/api/reverse-geocode?lat=${lat}&lng=${lng}`);
      if (res.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      const data = (await res.json()) as { address?: string };
      return data.address || `Mi ubicación actual (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
    } catch {
      return `Mi ubicación actual (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
    }
  }, []);

  const applyOriginFromCoords = useCallback(
    async (lat: number, lng: number) => {
      setLocating(true);
      setOriginPlace({
        address: 'Mi ubicación actual',
        lat,
        lng,
      });
      setMapCenter({ lat, lng });
      setFocusTarget({ lat, lng });
      setFocusNonce((n) => n + 1);
      const address = await reverseGeocode(lat, lng);
      setOriginPlace({ address, lat, lng });
      setOriginText(address);
      setLocating(false);
    },
    [reverseGeocode]
  );

  const lastSourceRef = useRef<'gps' | 'network' | 'ip' | null>(null);

  const handlePassengerGpsFix = useCallback(
    (fix: GeolocationFix) => {
      setMapCenter({ lat: fix.lat, lng: fix.lng });

      // Auto-populate Origin on first fix, manual locate, or when refining from IP/network to real GPS
      const isBetterGpsRefinement =
        fix.source === 'gps' && lastSourceRef.current !== 'gps' && !userEditedOriginRef.current;

      const shouldPopulate =
        pendingManualLocateRef.current ||
        (!autoFilledOriginRef.current && !userEditedOriginRef.current) ||
        isBetterGpsRefinement;

      lastSourceRef.current = fix.source || null;

      if (shouldPopulate) {
        autoFilledOriginRef.current = true;
        pendingManualLocateRef.current = false;
        void applyOriginFromCoords(fix.lat, fix.lng);
      }
    },
    [applyOriginFromCoords]
  );

  const geo = useGeolocation({
    enabled: true,
    onFix: handlePassengerGpsFix,
  });

  // Guarantee origin auto-fill & map auto-center when location fix resolves
  useEffect(() => {
    if (geo.position && !autoFilledOriginRef.current && !userEditedOriginRef.current) {
      autoFilledOriginRef.current = true;
      setMapCenter({ lat: geo.position.lat, lng: geo.position.lng });
      void applyOriginFromCoords(geo.position.lat, geo.position.lng);
    }
  }, [geo.position, applyOriginFromCoords]);

  const handleUseCurrentLocation = useCallback(() => {
    setRequestError('');
    userEditedOriginRef.current = false;
    pendingManualLocateRef.current = true;
    if (geo.position) {
      void applyOriginFromCoords(geo.position.lat, geo.position.lng);
    }
    geo.requestNow();
  }, [geo, applyOriginFromCoords]);


  const handleMapClick = useCallback(
    async (point: GeoPoint) => {
      if (!pickingMode) return;
      const mode = pickingMode;
      setPickingMode(null);
      const address = await reverseGeocode(point.lat, point.lng);
      if (mode === 'origin') {
        userEditedOriginRef.current = true;
        setOriginPlace({ address, lat: point.lat, lng: point.lng });
        setOriginText(address);
      } else {
        setDestPlace({ address, lat: point.lat, lng: point.lng });
        setDestText(address);
      }
      setFocusTarget(point);
      setFocusNonce((n) => n + 1);
    },
    [pickingMode, reverseGeocode]
  );

  const handleConfirmRide = async () => {
    if (!originPlace || !destPlace) {
      setRequestError('Selecciona tanto el origen como el destino para calcular tu tarifa fija.');
      return;
    }
    const distanceKm = routeMetrics?.distanceKm ?? 2.5;
    const durationMin = routeMetrics?.durationMin ?? 8;
    const fare =
      estimatedFare ??
      calculateDynamicFare(distanceKm, durationMin, state.settings || DEFAULT_FARE_SETTINGS).fare;

    setSubmitting(true);
    setRequestError('');
    try {
      await onCreateRide({
        passengerId: profile.id,
        passengerName: profile.name,
        passengerPhone: profile.phone,
        origin: {
          ...originPlace,
          address: originText.trim() || originPlace.address,
        },
        destination: {
          ...destPlace,
          address: destText.trim() || destPlace.address,
        },
        distanceKm,
        durationMin,
        estimatedFare: fare,
      });
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'No se pudo solicitar el taxi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelActiveRide = async () => {
    if (!activeRide) return;
    setCancelling(true);
    setRequestError('');
    try {
      await onCancelRide(activeRide.id);
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'No se pudo cancelar el viaje.');
    } finally {
      setCancelling(false);
    }
  };

  const handlePayCashAndFinish = (ride: Ride) => {
    setDismissedCompletedRideId(ride.id);
    setOriginText('');
    setOriginPlace(null);
    setDestText('');
    setDestPlace(null);
    setRouteMetrics(null);

    if (onConfirmPayment) {
      onConfirmPayment(ride.id, ride.passengerName, ride.estimatedFare, ride.assignedUnitNumber);
    } else if (onPushNotification) {
      onPushNotification(
        '¡Gracias por su preferencia!',
        `Tu viaje con Grupo Taxis Unidos ha concluido. Has pagado $${ride.estimatedFare} MXN en efectivo. ¡Fue un placer atenderte!`,
        'trip_completed',
        'passenger'
      );
      onPushNotification(
        '💵 ¡Viaje Pagado en Efectivo!',
        `El cliente ${ride.passengerName} confirmó el pago de $${ride.estimatedFare} MXN en efectivo${
          ride.assignedUnitNumber ? ` (Unidad ${ride.assignedUnitNumber})` : ''
        }. ¡Cobro completado con éxito!`,
        'trip_completed',
        'driver'
      );
    }
  };

  const whatsappMessage = useMemo(() => {
    const lines = [
      'Hola Taxis Unidos, deseo solicitar un taxi:',
      `• Pasajero: ${profile.name} (${profile.phone})`,
      `• Origen: ${originText.trim() || 'Por confirmar'}`,
      `• Destino: ${destText.trim() || 'Por confirmar'}`,
    ];
    if (estimatedFare && routeMetrics) {
      lines.push(
        `• Tarifa estimada: $${estimatedFare} ${FARE_CONFIG.currency} (${routeMetrics.distanceKm} km · ${routeMetrics.durationMin} min)`
      );
    }
    return lines.join('\n');
  }, [profile.name, profile.phone, originText, destText, estimatedFare, routeMetrics]);

  const whatsappUrl = `https://wa.me/${formatCleanPhone(dispatchWa)}?text=${encodeURIComponent(
    whatsappMessage
  )}`;

  const navItems: NavItem[] = [
    { id: 'ride', label: 'Pedir Taxi', icon: Navigation },
    { id: 'history', label: 'Mis Viajes', icon: History },
    {
      id: 'notifications',
      label: 'Notificaciones',
      icon: Bell,
      badgeCount: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
    },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { id: 'profile', label: 'Perfil', icon: User },
  ];

  // Determine which route to draw on the map
  const mapOrigin = activeRide ? activeRide.origin : originPlace;
  const mapDest = activeRide ? activeRide.destination : destPlace;

  // When driver is en_route, draw route from driver's live GPS to passenger origin; otherwise draw origin -> destination
  const liveRouteOrigin =
    activeRide && activeRide.status === 'en_route' && assignedUnit?.location
      ? { lat: assignedUnit.location.lat, lng: assignedUnit.location.lng }
      : mapOrigin;
  const liveRouteDestination =
    activeRide && activeRide.status === 'en_route' && assignedUnit?.location
      ? activeRide.origin
      : mapDest;

  return (
    <AppShell
      roleLabel="Cliente"
      userSubtitle={profile.name}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={(id) => setActiveTab(id as typeof activeTab)}
      onLogout={onLogout}
    >
      <NotificationToast
        notification={toastNotification}
        onDismiss={onDismissToast}
        onClick={() => setActiveTab('notifications')}
      />

      {activeTab === 'ride' && (
        <div className="flex-1 flex flex-col lg:grid lg:grid-cols-[430px_1fr] w-full lg:h-[calc(100vh-3.5rem)]">
          {/* Map Area (Bounded cleanly on Mobile/Tablet so it NEVER overlaps content below) */}
          <div className="order-1 lg:order-2 relative h-[36vh] min-h-[210px] max-h-[340px] sm:h-[42vh] sm:max-h-[380px] lg:h-full lg:max-h-none w-full shrink-0 overflow-hidden">
            <TaxiLiveMap
              center={mapCenter}
              focusTarget={focusTarget}
              focusNonce={focusNonce}
              userLocation={
                geo.position ? { lat: geo.position.lat, lng: geo.position.lng } : null
              }
              origin={mapOrigin}
              destination={mapDest}
              units={state.units}
              highlightedUnitNumber={activeRide?.assignedUnitNumber ?? null}
              routeOrigin={liveRouteOrigin}
              routeDestination={liveRouteDestination}
              routeStrokeColor={activeRide?.status === 'en_route' ? '#EB2026' : '#000000'}
              onRouteCalculated={!activeRide ? setRouteMetrics : undefined}
              onMapClick={(pt) => void handleMapClick(pt)}
              pickingHint={
                pickingMode === 'origin'
                  ? 'Toca el mapa para fijar tu punto de Origen'
                  : pickingMode === 'destination'
                    ? 'Toca el mapa para fijar tu Destino'
                    : null
              }
              onRecenter={() => {
                const target =
                  assignedUnit?.location ||
                  (geo.position ? { lat: geo.position.lat, lng: geo.position.lng } : null) ||
                  mapOrigin ||
                  mapCenter;
                setFocusTarget({ lat: target.lat, lng: target.lng });
                setFocusNonce((n) => n + 1);
              }}
            />
          </div>

          {/* Control Panel (Below map on Mobile/Tablet, Left Full-Height Sidebar on Desktop) */}
          <div className="order-2 lg:order-1 relative z-10 flex-1 bg-white border-t lg:border-t-0 lg:border-r border-neutral-200 flex flex-col lg:h-full lg:overflow-y-auto">
            <div className="p-4 sm:p-6 pb-36 lg:pb-12 space-y-5 flex-1">
              {!activeRide ? (
                <>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-extrabold text-black tracking-tight">
                      ¿A dónde vamos hoy?
                    </h1>
                    <p className="mt-1 text-xs sm:text-sm text-neutral-500">
                      {availableUnitsCount > 0
                        ? `${availableUnitsCount} ${availableUnitsCount === 1 ? 'unidad disponible' : 'unidades disponibles'} de 6 en servicio`
                        : '6 unidades en flota · Solicita tu viaje o pide por WhatsApp'}
                    </p>

                    {(geo.status === 'locating' || locating) && !originPlace && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-neutral-600">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EB2026]" />
                        <span>Detectando tu ubicación actual por GPS...</span>
                      </p>
                    )}

                    {geo.permissionDenied ? (
                      <div className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1.5">
                        <div className="flex items-center gap-1.5 font-bold text-amber-900">
                          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>Permiso de ubicación bloqueado en el navegador</span>
                        </div>
                        <p className="text-amber-800 leading-relaxed">
                          Para detectar tu calle exacta, toca el icono de candado 🔒 en la barra superior de tu navegador y activa <strong>"Permitir ubicación"</strong>.
                        </p>
                        <button
                          type="button"
                          onClick={handleUseCurrentLocation}
                          className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs cursor-pointer transition-colors"
                        >
                          Ya lo activé, Reintentar GPS
                        </button>
                      </div>
                    ) : geo.errorMessage && !originPlace ? (
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#EB2026]">
                        <span>{geo.errorMessage}</span>
                        <button
                          type="button"
                          onClick={handleUseCurrentLocation}
                          className="font-bold underline whitespace-nowrap cursor-pointer"
                        >
                          Reintentar
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-3.5">
                    <PlaceSearchInput
                      id="ride-origin"
                      label="Origen"
                      placeholder={
                        geo.status === 'locating' || locating
                          ? 'Detectando tu ubicación GPS...'
                          : 'Escribe tu dirección o referencia'
                      }
                      value={originText}
                      onChangeText={(txt) => {
                        userEditedOriginRef.current = true;
                        setOriginText(txt);
                        if (!txt.trim()) {
                          setOriginPlace(null);
                          setRouteMetrics(null);
                        }
                      }}
                      onSelectPlace={(place) => {
                        userEditedOriginRef.current = true;
                        setOriginPlace(place);
                        setFocusTarget({ lat: place.lat, lng: place.lng });
                        setFocusNonce((n) => n + 1);
                      }}
                      onUseCurrentLocation={handleUseCurrentLocation}
                      locating={locating || geo.status === 'locating'}
                      onPickOnMap={() =>
                        setPickingMode((m) => (m === 'origin' ? null : 'origin'))
                      }
                      isPickingOnMap={pickingMode === 'origin'}
                      biasCenter={mapCenter}
                      dotColor="black"
                    />

                    {/* Location detection status / Manual fallback option */}
                    <div className="flex items-center justify-between text-xs px-1 -mt-1">
                      {userEditedOriginRef.current ? (
                        <>
                          <span className="text-neutral-500 flex items-center gap-1">
                            <span>✏️ Ubicación manual</span>
                          </span>
                          <button
                            type="button"
                            onClick={handleUseCurrentLocation}
                            className="inline-flex items-center gap-1 font-bold text-[#EB2026] hover:underline cursor-pointer"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>Volver a GPS automático</span>
                          </button>
                        </>
                      ) : originPlace ? (
                        <>
                          <span className="text-emerald-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>GPS detectado automáticamente</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              userEditedOriginRef.current = true;
                              setOriginText('');
                              setOriginPlace(null);
                              setRouteMetrics(null);
                              const el = document.getElementById('ride-origin');
                              el?.focus();
                            }}
                            className="font-bold text-neutral-600 hover:text-black underline cursor-pointer"
                          >
                            ✏️ Poner ubicación manual
                          </button>
                        </>
                      ) : (
                        <div className="w-full flex items-center justify-between">
                          <span className="text-neutral-500">
                            {geo.status === 'locating' || locating
                              ? 'Detectando GPS automáticamente...'
                              : '¿Deseas escribir tu dirección?'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              userEditedOriginRef.current = true;
                              const el = document.getElementById('ride-origin');
                              el?.focus();
                            }}
                            className="font-bold text-neutral-700 hover:text-black underline cursor-pointer"
                          >
                            Escribir manual
                          </button>
                        </div>
                      )}
                    </div>

                    <PlaceSearchInput
                      id="ride-destination"
                      label="Destino"
                      placeholder="¿Cuál es tu destino?"
                      value={destText}
                      onChangeText={(txt) => {
                        setDestText(txt);
                        if (!txt.trim()) {
                          setDestPlace(null);
                          setRouteMetrics(null);
                        }
                      }}
                      onSelectPlace={(place) => {
                        setDestPlace(place);
                        setFocusTarget({ lat: place.lat, lng: place.lng });
                        setFocusNonce((n) => n + 1);
                      }}
                      onPickOnMap={() =>
                        setPickingMode((m) => (m === 'destination' ? null : 'destination'))
                      }
                      isPickingOnMap={pickingMode === 'destination'}
                      biasCenter={originPlace || mapCenter}
                      dotColor="red"
                    />
                  </div>

                  {/* Automatic Fixed Fare Estimate */}
                  {originPlace && destPlace && estimatedFare !== null && routeMetrics && (
                    <div className="rounded-2xl border border-neutral-200 bg-[#F7F7F8] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
                            <Car className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-black">Taxis Unidos Estándar</p>
                            <p className="text-xs text-neutral-600 font-mono tabular-nums">
                              {routeMetrics.distanceKm} km · {routeMetrics.durationMin} min aprox.
                            </p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-neutral-500">Tarifa fija</p>
                          <p className="font-mono text-2xl font-bold text-black tabular-nums">
                            ${estimatedFare}
                            <span className="text-xs font-sans font-semibold text-neutral-500 ml-1">
                              {FARE_CONFIG.currency}
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-neutral-500">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>Pago en efectivo al finalizar</span>
                          {fareResult?.isNightRate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                              <Moon className="w-3 h-3" /> Tarifa nocturna (+{Math.round(((state.settings?.nightMultiplier ?? 1.2) - 1) * 100)}%)
                            </span>
                          )}
                          {fareResult?.isPeakRate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                              <Zap className="w-3 h-3" /> Alta demanda ({state.settings?.peakMultiplier}x)
                            </span>
                          )}
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-neutral-600">
                          Base ${state.settings?.baseFare ?? 35} · ${state.settings?.perKm ?? 12}/km · ${state.settings?.perMin ?? 2.5}/min
                        </span>
                      </div>
                    </div>
                  )}

                  {requestError && (
                    <p role="alert" className="text-sm font-medium text-[#EB2026]">
                      {requestError}
                    </p>
                  )}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      disabled={submitting || !originPlace || !destPlace}
                      onClick={() => void handleConfirmRide()}
                      className="w-full min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:bg-neutral-300 disabled:text-neutral-500 active:scale-[0.99] text-white font-bold text-base transition-all cursor-pointer"
                    >
                      {submitting
                        ? 'Solicitando taxi...'
                        : estimatedFare
                          ? `Confirmar y Pedir Taxi · $${estimatedFare} ${FARE_CONFIG.currency}`
                          : 'Selecciona origen y destino'}
                    </button>

                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[48px] rounded-xl border border-black bg-white hover:bg-neutral-100 text-black font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 text-[#EB2026]" />
                      <span>Pedir taxi por WhatsApp ({formatDisplayPhone(dispatchWa)})</span>
                    </a>
                  </div>
                </>
              ) : (
                /* Active Trip Tracking View */
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h1 className="text-xl font-extrabold text-black">
                        {activeRide.status === 'searching' && 'Buscando tu taxi...'}
                        {activeRide.status === 'en_route' &&
                          `Unidad ${activeRide.assignedUnitNumber} en camino`}
                        {activeRide.status === 'arrived' &&
                          `Unidad ${activeRide.assignedUnitNumber} llegó a tu ubicación`}
                        {activeRide.status === 'in_progress' && 'Viaje en curso'}
                        {activeRide.status === 'completed' && 'Viaje finalizado'}
                      </h1>
                      <p className="text-xs text-neutral-500 font-mono tabular-nums mt-0.5">
                        {activeRide.distanceKm} km · {activeRide.durationMin} min · Tarifa fija $
                        {activeRide.estimatedFare} {FARE_CONFIG.currency}
                      </p>
                    </div>
                  </div>

                  {/* 5-Step Status Bar */}
                  <RideStatusTracker status={activeRide.status} />

                  {/* Assigned Unit & Driver Card */}
                  {activeRide.assignedUnitNumber ? (
                    <div className="rounded-2xl border border-neutral-200 bg-[#F7F7F8] p-4 space-y-3">
                      {(() => {
                        const driverAvatar = activeRide.driverAvatarUrl || assignedUnit?.avatarUrl || null;
                        const taxiPhoto = activeRide.taxiPhotoUrl || assignedUnit?.taxiPhotoUrl || null;
                        const platePhoto = activeRide.platePhotoUrl || assignedUnit?.platePhotoUrl || null;

                        return (
                          <>
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {driverAvatar ? (
                                  <div className="relative w-13 h-13 rounded-2xl overflow-hidden border-2 border-[#EB2026] bg-neutral-900 shrink-0 shadow-md">
                                    <img
                                      src={driverAvatar}
                                      alt={activeRide.driverName || 'Chofer'}
                                      className="w-full h-full object-cover"
                                    />
                                    <span className="absolute bottom-0 right-0 bg-[#EB2026] text-white text-[9px] font-mono font-bold px-1 rounded-tl-md">
                                      U{activeRide.assignedUnitNumber}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="w-12 h-12 rounded-xl bg-[#EB2026] text-white flex flex-col items-center justify-center shrink-0 font-mono font-bold tabular-nums">
                                    <span className="text-[10px] leading-none font-sans">UNIDAD</span>
                                    <span className="text-lg leading-tight">
                                      {activeRide.assignedUnitNumber}
                                    </span>
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-base font-bold text-black truncate">
                                    {activeRide.driverName || 'Chofer asignado'}
                                  </p>
                                  <p className="text-xs text-neutral-600">
                                    Unidad {activeRide.assignedUnitNumber} de 6 · Placa{' '}
                                    <span className="font-mono font-semibold text-black">
                                      {assignedUnit?.plate || `TU-${activeRide.assignedUnitNumber}0${activeRide.assignedUnitNumber}`}
                                    </span>
                                  </p>
                                  <p className="text-xs font-semibold text-neutral-800 flex items-center gap-1.5 mt-1">
                                    <Phone className="w-3.5 h-3.5 text-[#EB2026] shrink-0" />
                                    <span>Tel / WhatsApp:</span>
                                    <span className="font-mono font-bold text-black">
                                      {formatDisplayPhone(activeRide.driverPhone || assignedUnit?.driverPhone || state.settings?.dispatchWhatsApp || '5216567926915')}
                                    </span>
                                  </p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-mono text-xl font-bold text-black tabular-nums">
                                  ${activeRide.estimatedFare}
                                </span>
                                <span className="block text-[11px] text-neutral-500">Efectivo</span>
                              </div>
                            </div>

                            {/* Fila de Fotos Verificadas del Taxi y Placas (Permitidas para el cliente) */}
                            {(taxiPhoto || platePhoto) && (
                              <div className="pt-2 border-t border-neutral-200">
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 flex items-center gap-1">
                                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Vehículo y Placas Verificadas</span>
                                  </span>
                                  <span className="text-[10px] text-neutral-400">Toca para ampliar</span>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  {taxiPhoto && (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPhotoPreview({ url: taxiPhoto, title: `Taxi de Unidad ${activeRide.assignedUnitNumber}` })}
                                      className="group rounded-xl border border-neutral-200 overflow-hidden bg-white hover:border-black p-1 text-left flex items-center gap-2 cursor-pointer transition-all shadow-xs"
                                    >
                                      <div className="w-11 h-11 rounded-lg bg-neutral-100 overflow-hidden shrink-0">
                                        <img src={taxiPhoto} alt="Taxi" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                      </div>
                                      <div className="min-w-0 pr-1">
                                        <span className="block text-[10px] font-bold uppercase text-neutral-500">Taxi</span>
                                        <span className="text-xs font-semibold text-black truncate flex items-center gap-1">
                                          <Eye className="w-3 h-3 text-[#EB2026]" /> Ver foto
                                        </span>
                                      </div>
                                    </button>
                                  )}
                                  {platePhoto && (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPhotoPreview({ url: platePhoto, title: `Placa oficial: ${assignedUnit?.plate || `TU-${activeRide.assignedUnitNumber}`}` })}
                                      className="group rounded-xl border border-neutral-200 overflow-hidden bg-white hover:border-black p-1 text-left flex items-center gap-2 cursor-pointer transition-all shadow-xs"
                                    >
                                      <div className="w-11 h-11 rounded-lg bg-neutral-100 overflow-hidden shrink-0">
                                        <img src={platePhoto} alt="Placas" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                      </div>
                                      <div className="min-w-0 pr-1">
                                        <span className="block text-[10px] font-bold uppercase text-neutral-500">Placas</span>
                                        <span className="text-xs font-semibold text-black truncate flex items-center gap-1">
                                          <Eye className="w-3 h-3 text-[#EB2026]" /> Ver foto
                                        </span>
                                      </div>
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })()}

                      {assignedUnit?.location ? (
                        <p className="text-xs text-neutral-600 flex items-center gap-1.5">
                          <Navigation className="w-3.5 h-3.5 text-[#EB2026]" />
                          <span>Rastreo GPS de la unidad activo en el mapa</span>
                        </p>
                      ) : (
                        <p className="text-xs text-neutral-500">
                          Esperando señal GPS en vivo de la Unidad {activeRide.assignedUnitNumber}...
                        </p>
                      )}

                      {(() => {
                        const directDriverPhone = activeRide.driverPhone?.trim() || assignedUnit?.driverPhone?.trim();
                        const contactPhone = directDriverPhone || state.settings?.dispatchWhatsApp || '5216567926915';
                        const isDirect = Boolean(directDriverPhone);
                        const cleanPhone = formatCleanPhone(contactPhone);
                        const displayPhone = formatDisplayPhone(contactPhone);
                        return (
                          <div className="space-y-2 pt-1">
                            <div className="bg-white rounded-xl p-3 border border-neutral-200 flex items-center justify-between gap-3 shadow-xs">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-green-50 text-green-700 flex items-center justify-center shrink-0">
                                  <Phone className="w-4 h-4 text-green-600" />
                                </div>
                                <div className="min-w-0">
                                  <span className="text-[11px] font-bold text-neutral-500 block uppercase tracking-wide">
                                    {isDirect ? 'Teléfono / WhatsApp Chofer:' : 'WhatsApp Central:'}
                                  </span>
                                  <span className="font-mono text-base font-extrabold text-black block tracking-tight">
                                    {displayPhone}
                                  </span>
                                </div>
                              </div>
                              <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">
                                {isDirect ? 'Directo Chofer' : 'Central'}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <a
                                href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                                  isDirect
                                    ? `Hola ${activeRide.driverName || 'Chofer'}, soy ${profile.name}, tu pasajero del viaje en Unidad ${activeRide.assignedUnitNumber}.`
                                    : `Hola Central Taxis Unidos, soy ${profile.name}, tengo asignada la Unidad ${activeRide.assignedUnitNumber} para mi viaje.`
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[48px] rounded-xl bg-black text-white text-xs font-semibold flex items-center justify-center gap-2 hover:bg-neutral-800 transition-colors px-2 shadow-xs"
                              >
                                <MessageCircle className="w-4 h-4 text-green-400 shrink-0" />
                                <div className="text-left leading-tight truncate">
                                  <span className="block font-bold truncate">Enviar WhatsApp</span>
                                  <span className="block text-[10px] text-neutral-300 font-mono truncate">
                                    {displayPhone}
                                  </span>
                                </div>
                              </a>
                              <a
                                href={`tel:${cleanPhone}`}
                                className="min-h-[48px] rounded-xl border border-neutral-300 bg-white text-black text-xs font-semibold flex items-center justify-center gap-2 hover:bg-neutral-50 transition-colors px-2"
                              >
                                <Phone className="w-4 h-4 text-[#EB2026] shrink-0" />
                                <div className="text-left leading-tight truncate">
                                  <span className="block font-bold truncate">Llamar Chofer</span>
                                  <span className="block text-[10px] text-neutral-500 font-mono truncate">
                                    {displayPhone}
                                  </span>
                                </div>
                              </a>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-neutral-200 bg-[#F7F7F8] p-4 flex items-center gap-3">
                      <Clock className="w-5 h-5 text-[#EB2026] shrink-0" />
                      <p className="text-sm text-neutral-700">
                        Notificando a las unidades disponibles de Grupo Taxis Unidos...
                      </p>
                    </div>
                  )}

                  {/* Trip Route Summary */}
                  <div className="space-y-3 border-t border-neutral-200 pt-4">
                    <div className="flex items-start gap-3">
                      <span className="w-2.5 h-2.5 rounded-full bg-black mt-1.5 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs text-neutral-500 block">Origen</span>
                        <p className="text-sm font-medium text-black leading-snug">
                          {activeRide.origin.address}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#EB2026] mt-1.5 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs text-neutral-500 block">Destino</span>
                        <p className="text-sm font-medium text-black leading-snug">
                          {activeRide.destination.address}
                        </p>
                      </div>
                    </div>
                  </div>

                  {requestError && (
                    <p role="alert" className="text-sm font-medium text-[#EB2026]">
                      {requestError}
                    </p>
                  )}

                  {/* Cancel Before Boarding OR Completed CTA */}
                  {['searching', 'en_route', 'arrived'].includes(activeRide.status) && (
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => void handleCancelActiveRide()}
                      className="w-full min-h-[48px] rounded-xl border border-[#EB2026] text-[#EB2026] hover:bg-[#EB2026]/5 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>{cancelling ? 'Cancelando...' : 'Cancelar viaje'}</span>
                    </button>
                  )}

                  {activeRide.status === 'completed' && (
                    <div className="rounded-2xl bg-black text-white p-5 space-y-3">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <CheckCircle2 className="w-5 h-5 text-[#EB2026]" />
                        <span>Llegaste a tu destino</span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span className="text-sm text-neutral-300">Total a pagar en efectivo</span>
                        <span className="font-mono text-2xl font-bold tabular-nums">
                          ${activeRide.estimatedFare} {FARE_CONFIG.currency}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-400">
                        El viaje se pagará en efectivo directamente al chofer.
                      </p>
                      <button
                        type="button"
                        onClick={() => handlePayCashAndFinish(activeRide)}
                        className="w-full min-h-[48px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] text-white font-bold text-sm transition-colors cursor-pointer"
                      >
                        💵 Pagar viaje en efectivo
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Floating Arrival & Cash Payment Modal */}
          {activeRide && activeRide.status === 'completed' && (
            <div className="fixed inset-x-3 bottom-[72px] sm:bottom-20 lg:bottom-6 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[460px] z-50 animate-bounce-short">
              <div className="rounded-3xl bg-black text-white p-5 sm:p-6 shadow-2xl border-2 border-[#EB2026] space-y-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#EB2026] text-white flex items-center justify-center shrink-0 shadow-lg shadow-red-900/50">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#EB2026]">
                      GRUPO TAXIS UNIDOS
                    </span>
                    <h2 className="text-xl font-black text-white">¡Llegaste a tu destino!</h2>
                  </div>
                </div>

                <div className="rounded-2xl bg-neutral-900 border border-neutral-800 p-4 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-neutral-400 font-semibold uppercase tracking-wider">
                      Total a pagar en efectivo
                    </span>
                    <span className="font-mono text-3xl font-black text-white tabular-nums">
                      ${activeRide.estimatedFare}{' '}
                      <span className="text-sm font-sans font-semibold text-neutral-400">
                        {FARE_CONFIG.currency}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    El viaje se pagará en efectivo directamente al chofer{' '}
                    <strong>
                      {activeRide.driverName || (activeRide.assignedUnitNumber ? `de la Unidad ${activeRide.assignedUnitNumber}` : '')}
                    </strong>.
                  </p>
                </div>

                <div className="space-y-1.5 text-xs text-neutral-400 border-t border-neutral-800 pt-3">
                  <div className="flex items-center gap-2 truncate">
                    <span className="w-2 h-2 rounded-full bg-neutral-400 shrink-0" />
                    <span className="truncate">
                      <strong className="text-white">Origen:</strong> {activeRide.origin.address}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 truncate">
                    <span className="w-2 h-2 rounded-xs bg-[#EB2026] shrink-0" />
                    <span className="truncate">
                      <strong className="text-white">Destino:</strong> {activeRide.destination.address}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handlePayCashAndFinish(activeRide)}
                  className="w-full min-h-[56px] rounded-2xl bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.98] text-white font-black text-base flex items-center justify-center gap-2.5 shadow-xl shadow-red-900/40 transition-transform cursor-pointer"
                >
                  <span>💵 PAGAR VIAJE EN EFECTIVO</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-black">Mis Viajes</h1>
            <p className="text-sm text-neutral-500 mt-0.5">
              Historial de viajes solicitados con Taxis Unidos
            </p>
          </div>

          {myRides.length === 0 ? (
            <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center space-y-3">
              <MapPin className="w-8 h-8 text-neutral-400 mx-auto" />
              <p className="text-base font-semibold text-black">Aún no tienes viajes registrados</p>
              <button
                type="button"
                onClick={() => setActiveTab('ride')}
                className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#EB2026] text-white font-semibold text-sm hover:bg-[#C8191E] cursor-pointer"
              >
                Solicitar mi primer taxi
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {myRides.map((ride) => (
                <article
                  key={ride.id}
                  className="rounded-2xl bg-white border border-neutral-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                      <span className="font-bold text-black">
                        {RIDE_STATUS_LABELS[ride.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTime(ride.createdAt)}</span>
                      {ride.assignedUnitNumber && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-black">
                            Unidad {ride.assignedUnitNumber} ({ride.driverName})
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-black truncate">
                      De: {ride.origin.address}
                    </p>
                    <p className="text-sm text-neutral-700 truncate">
                      A: {ride.destination.address}
                    </p>
                  </div>

                  <div className="sm:text-right shrink-0 flex sm:flex-col items-baseline justify-between border-t sm:border-t-0 pt-3 sm:pt-0 border-neutral-100">
                    <span className="font-mono text-xl font-bold text-black tabular-nums">
                      ${ride.estimatedFare} {FARE_CONFIG.currency}
                    </span>
                    <span className="font-mono text-xs text-neutral-500 tabular-nums">
                      {ride.distanceKm} km · {ride.durationMin} min
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'notifications' && (
        <NotificationsView
          notifications={notifications}
          onMarkAllAsRead={onMarkAllNotificationsRead}
          onClearAll={onClearNotifications}
          userRole="passenger"
        />
      )}

      {activeTab === 'whatsapp' && (
        <div className="w-full max-w-2xl mx-auto p-4 sm:p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-black">Contacto por WhatsApp</h1>
            <p className="text-sm text-neutral-500 mt-0.5">
              Comunícate con tu chofer asignado o directamente con la central de Taxis Unidos.
            </p>
          </div>

          {/* Active Assigned Driver Card in WhatsApp Tab */}
          {activeRide && activeRide.assignedUnitNumber && (() => {
            const driverPhoneRaw = activeRide.driverPhone?.trim() || assignedUnit?.driverPhone?.trim() || '5216567926915';
            const driverCleanPhone = formatCleanPhone(driverPhoneRaw);
            const driverDisplayPhone = formatDisplayPhone(driverPhoneRaw);
            const driverName = activeRide.driverName || assignedUnit?.driverName || `Chofer Unidad ${activeRide.assignedUnitNumber}`;
            const driverMsg = `Hola ${driverName}, soy ${profile.name}, tu pasajero del viaje en Unidad ${activeRide.assignedUnitNumber}.`;

            const driverAvatar = activeRide.driverAvatarUrl || assignedUnit?.avatarUrl || null;
            const taxiPhoto = activeRide.taxiPhotoUrl || assignedUnit?.taxiPhotoUrl || null;
            const platePhoto = activeRide.platePhotoUrl || assignedUnit?.platePhotoUrl || null;

            return (
              <div className="rounded-2xl bg-black text-white p-5 space-y-4 shadow-lg border-2 border-[#EB2026]">
                <div className="flex items-center justify-between gap-3 border-b border-neutral-800 pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {driverAvatar ? (
                      <div className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#EB2026] bg-neutral-900 shrink-0 shadow-md">
                        <img
                          src={driverAvatar}
                          alt={driverName}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-0 right-0 bg-[#EB2026] text-white text-[9px] font-mono font-bold px-1 rounded-tl-md">
                          U{activeRide.assignedUnitNumber}
                        </span>
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#EB2026] text-white flex flex-col items-center justify-center shrink-0 font-mono font-bold">
                        <span className="text-[10px] leading-none font-sans">UNIDAD</span>
                        <span className="text-lg leading-tight">{activeRide.assignedUnitNumber}</span>
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-xs text-neutral-400 font-medium block">
                        Chofer asignado a tu viaje
                      </span>
                      <h2 className="text-lg font-bold text-white truncate">{driverName}</h2>
                      <p className="text-xs text-neutral-400">
                        Placa: {assignedUnit?.plate || `TU-${activeRide.assignedUnitNumber}0${activeRide.assignedUnitNumber}`}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold border border-emerald-500/30 shrink-0">
                    Viaje Activo
                  </span>
                </div>

                {/* Miniaturas de fotos de vehículo y placa */}
                {(taxiPhoto || platePhoto) && (
                  <div className="bg-neutral-900/90 rounded-xl p-3 border border-neutral-800 space-y-2">
                    <span className="text-[11px] font-bold uppercase text-neutral-400 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Fotos oficiales de la unidad asignada</span>
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {taxiPhoto && (
                        <button
                          type="button"
                          onClick={() => setSelectedPhotoPreview({ url: taxiPhoto, title: `Taxi de Unidad ${activeRide.assignedUnitNumber}` })}
                          className="rounded-xl border border-neutral-700 bg-neutral-800 hover:border-white p-1 text-left flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-black">
                            <img src={taxiPhoto} alt="Taxi" className="w-full h-full object-cover" />
                          </div>
                          <span className="text-xs font-bold text-neutral-200 truncate flex items-center gap-1">
                            <Eye className="w-3 h-3 text-[#EB2026]" /> Ver Taxi
                          </span>
                        </button>
                      )}
                      {platePhoto && (
                        <button
                          type="button"
                          onClick={() => setSelectedPhotoPreview({ url: platePhoto, title: `Placa oficial: ${assignedUnit?.plate || `TU-${activeRide.assignedUnitNumber}`}` })}
                          className="rounded-xl border border-neutral-700 bg-neutral-800 hover:border-white p-1 text-left flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-black">
                            <img src={platePhoto} alt="Placas" className="w-full h-full object-cover" />
                          </div>
                          <span className="text-xs font-bold text-neutral-200 truncate flex items-center gap-1">
                            <Eye className="w-3 h-3 text-[#EB2026]" /> Ver Placa
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="bg-neutral-900 rounded-xl p-3.5 border border-neutral-800 space-y-1">
                  <span className="text-xs text-neutral-400 block font-medium">
                    Número de teléfono / WhatsApp directo del chofer:
                  </span>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-xl font-extrabold text-white tracking-wide">
                      {driverDisplayPhone}
                    </p>
                    <span className="text-[11px] text-green-400 font-sans font-semibold">
                      ✓ Disponible para chat
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={`https://wa.me/${driverCleanPhone}?text=${encodeURIComponent(driverMsg)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[50px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <MessageCircle className="w-5 h-5 text-white" />
                    <span>WhatsApp al Chofer ({driverDisplayPhone})</span>
                  </a>
                  <a
                    href={`tel:${driverCleanPhone}`}
                    className="min-h-[50px] rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors border border-neutral-700"
                  >
                    <Phone className="w-5 h-5 text-[#EB2026]" />
                    <span>Llamar Chofer ({driverDisplayPhone})</span>
                  </a>
                </div>
              </div>
            );
          })()}

          {/* Central Dispatch WhatsApp Card */}
          <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-black">Central de Taxis Unidos</h2>
              <p className="text-xs text-neutral-500">
                Pide un taxi por WhatsApp o solicita asistencia con el despachador central.
              </p>
            </div>

            <div>
              <label htmlFor="wa-dispatch" className="block text-sm font-semibold text-black mb-1.5">
                Número de WhatsApp de la Central (con código de país)
              </label>
              <input
                id="wa-dispatch"
                type="tel"
                value={dispatchWa}
                onChange={(e) => {
                  setDispatchWa(e.target.value);
                  localStorage.setItem('taxis_unidos_wa_number', e.target.value);
                }}
                className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 font-mono text-base text-black focus:outline-none focus:border-black"
              />
              <p className="text-xs text-neutral-500 mt-1.5">
                Número oficial sincronizado por el administrador:{' '}
                <span className="font-mono font-bold text-black">
                  {formatDisplayPhone(state.settings?.dispatchWhatsApp || dispatchWa || '+52 1 656 792 6915')}
                </span>
              </p>
            </div>

            <div>
              <span className="block text-sm font-semibold text-black mb-1.5">
                Vista previa del mensaje
              </span>
              <pre className="whitespace-pre-wrap rounded-xl bg-[#F7F7F8] border border-neutral-200 p-4 text-sm text-neutral-800 font-sans">
                {whatsappMessage}
              </pre>
            </div>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] text-white font-bold text-base flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              <span>Abrir WhatsApp con Central ({formatDisplayPhone(dispatchWa)})</span>
            </a>
          </div>
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="w-full max-w-xl mx-auto p-4 sm:p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-black">Mi Perfil de Cliente</h1>
            <p className="text-sm text-neutral-500 mt-0.5">
              Tus datos se guardan en este dispositivo para pedir taxis al instante.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editName.trim() || !editPhone.trim()) return;
              onUpdateProfile({
                ...profile,
                name: editName.trim(),
                phone: editPhone.trim(),
              });
              setProfileSaved(true);
              window.setTimeout(() => setProfileSaved(false), 2500);
            }}
            className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4"
          >
            <div>
              <label htmlFor="edit-p-name" className="block text-sm font-semibold text-black mb-1.5">
                Nombre completo
              </label>
              <input
                id="edit-p-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={80}
                className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 text-base text-black focus:outline-none focus:border-black"
                placeholder="Ej. María López"
              />
            </div>

            <div>
              <label htmlFor="edit-p-phone" className="block text-sm font-semibold text-black mb-1.5">
                Número de WhatsApp para contacto con el chofer
              </label>
              <input
                id="edit-p-phone"
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                maxLength={25}
                className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 font-mono text-base text-black focus:outline-none focus:border-black"
                placeholder="Ej. 52 1 55 1234 5678"
              />
              <p className="text-xs text-neutral-500 mt-1.5">
                El chofer de tu unidad asignada podrá pulsar el botón de WhatsApp para comunicarse contigo durante la recogida y viaje.
              </p>
            </div>

            {profileSaved && (
              <p className="text-sm font-semibold text-green-700 bg-green-50 p-3 rounded-xl border border-green-200">
                ✓ Perfil actualizado correctamente. Tus datos y WhatsApp están guardados.
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[50px] rounded-xl bg-black hover:bg-neutral-800 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Guardar cambios
            </button>
          </form>
        </div>
      )}

      {/* Modal Lightbox para Ampliar Fotografías del Taxi y Placas */}
      {selectedPhotoPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedPhotoPreview(null)}
        >
          <div
            className="relative max-w-lg w-full bg-black rounded-3xl overflow-hidden border border-neutral-700 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white">
              <h3 className="text-sm font-bold truncate flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>{selectedPhotoPreview.title}</span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPhotoPreview(null)}
                className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden bg-neutral-900 max-h-[70vh] flex items-center justify-center">
              <img
                src={selectedPhotoPreview.url}
                alt={selectedPhotoPreview.title}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
            </div>
            <p className="text-[11px] text-neutral-400 text-center">
              Fotografía oficial registrada en Grupo Taxis Unidos
            </p>
          </div>
        </div>
      )}
    </AppShell>
  );
};
