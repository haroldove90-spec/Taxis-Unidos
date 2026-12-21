import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Car,
  Check,
  CheckCircle2,
  Crosshair,
  History,
  Inbox,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Power,
  Sliders,
  User,
  X,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import { RideStatusTracker } from './RideStatusTracker';
import { DEFAULT_MAP_CENTER, TaxiLiveMap } from './TaxiLiveMap';
import { NotificationsView } from './NotificationsView';
import { NotificationToast } from './NotificationToast';
import { AdminFareSettingsView } from './AdminFareSettingsView';
import { useGeolocation, type GeolocationFix } from '../hooks/useGeolocation';
import type { AppNotification } from '../lib/notifications';
import {
  FARE_CONFIG,
  RIDE_STATUS_LABELS,
  type AppFareSettings,
  type DispatchState,
  type DriverProfile,
  type GeoPoint,
  type Ride,
  type RideStatus,
  type UnitStatus,
} from '../types';

interface DriverWorkspaceProps {
  profile: DriverProfile;
  state: DispatchState;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  toastNotification: AppNotification | null;
  onDismissToast: () => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotifications: () => void;
  onUpdateProfile: (next: DriverProfile) => Promise<void>;
  onUpdateAppSettings?: (patch: Partial<AppFareSettings>) => Promise<AppFareSettings>;
  onSetUnitStatus: (unitNumber: number, status: UnitStatus) => Promise<void>;

  onSendLocation: (
    unitNumber: number,
    lat: number,
    lng: number,
    heading?: number | null,
    accuracy?: number | null
  ) => Promise<void>;
  onAcceptRide: (
    rideId: string,
    unitNumber: number,
    driverName: string,
    driverPhone: string
  ) => Promise<Ride>;
  onRejectRide: (rideId: string, unitNumber: number) => Promise<void>;
  onUpdateRideStatus: (
    rideId: string,
    unitNumber: number,
    status: RideStatus
  ) => Promise<Ride>;
  onLogout: () => void;
}

function formatCleanPhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DriverWorkspace: React.FC<DriverWorkspaceProps> = ({
  profile,
  state,
  notifications,
  unreadNotificationsCount,
  toastNotification,
  onDismissToast,
  onMarkAllNotificationsRead,
  onClearNotifications,
  onUpdateProfile,
  onUpdateAppSettings,
  onSetUnitStatus,
  onSendLocation,
  onAcceptRide,
  onRejectRide,
  onUpdateRideStatus,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<
    'panel' | 'requests' | 'notifications' | 'history' | 'profile' | 'admin_settings'
  >('panel');
  const isAdmin = profile.username === 'haroldo90';
  const [gpsEnabled, setGpsEnabled] = useState(true);
  const [gpsNotice, setGpsNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [completedReceipt, setCompletedReceipt] = useState<Ride | null>(null);
  const [focusTarget, setFocusTarget] = useState<GeoPoint | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);

  // Driver profile editor state
  const [editDriverName, setEditDriverName] = useState(profile.name);
  const [editDriverPhone, setEditDriverPhone] = useState(profile.phone);
  const [editDriverPlate, setEditDriverPlate] = useState(profile.plate || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  const lastSentRef = useRef<number>(0);
  const centeredOnceRef = useRef<boolean>(false);

  const myUnit = useMemo(
    () => state.units.find((u) => u.unitNumber === profile.unitNumber) ?? state.units[0],
    [state.units, profile.unitNumber]
  );

  const activeRide = useMemo(() => {
    if (!myUnit?.activeRideId) return null;
    return (
      state.rides.find(
        (r) =>
          r.id === myUnit.activeRideId &&
          ['en_route', 'arrived', 'in_progress'].includes(r.status)
      ) ?? null
    );
  }, [myUnit, state.rides]);

  const incomingRequests = useMemo(() => {
    return state.rides.filter(
      (r) => r.status === 'searching' && !r.rejectedByUnits.includes(profile.unitNumber)
    );
  }, [state.rides, profile.unitNumber]);

  const unitHistory = useMemo(() => {
    return state.rides.filter(
      (r) =>
        r.assignedUnitNumber === profile.unitNumber &&
        (r.status === 'completed' || r.status === 'cancelled')
    );
  }, [state.rides, profile.unitNumber]);

  const totalCashToday = useMemo(() => {
    return unitHistory
      .filter((r) => r.status === 'completed')
      .reduce((sum, r) => sum + r.estimatedFare, 0);
  }, [unitHistory]);

  const handleDriverGpsFix = useCallback(
    (fix: GeolocationFix) => {
      const now = Date.now();
      const isFirstFix = lastSentRef.current === 0;
      if (!isFirstFix && now - lastSentRef.current < 2500) {
        return;
      }
      lastSentRef.current = now;
      setGpsNotice('');
      void onSendLocation(
        profile.unitNumber,
        fix.lat,
        fix.lng,
        fix.heading,
        fix.accuracy
      );

      if (!centeredOnceRef.current) {
        centeredOnceRef.current = true;
        setFocusTarget({ lat: fix.lat, lng: fix.lng });
        setFocusNonce((n) => n + 1);
      }
    },
    [profile.unitNumber, onSendLocation]
  );

  const driverGeo = useGeolocation({
    enabled: gpsEnabled,
    onFix: handleDriverGpsFix,
  });

  const handleToggleAvailability = async () => {
    if (!myUnit || activeRide) return;
    setActionError('');
    setBusyAction(true);
    try {
      const nextStatus: UnitStatus = myUnit.status === 'available' ? 'busy' : 'available';
      await onSetUnitStatus(profile.unitNumber, nextStatus);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAccept = async (ride: Ride) => {
    setActionError('');
    setBusyAction(true);
    try {
      await onAcceptRide(ride.id, profile.unitNumber, profile.name, profile.phone);
      setActiveTab('panel');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo aceptar el viaje.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleReject = async (rideId: string) => {
    setActionError('');
    try {
      await onRejectRide(rideId, profile.unitNumber);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo rechazar.');
    }
  };

  const handleStepAdvance = async (nextStatus: RideStatus) => {
    if (!activeRide) return;
    setActionError('');
    setBusyAction(true);
    try {
      const updated = await onUpdateRideStatus(activeRide.id, profile.unitNumber, nextStatus);
      if (nextStatus === 'completed') {
        setCompletedReceipt(updated);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Error actualizando el viaje.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleManualLocationUpdate = async (pt: GeoPoint) => {
    await onSendLocation(profile.unitNumber, pt.lat, pt.lng, null, 15);
    setFocusTarget(pt);
    setFocusNonce((n) => n + 1);
    setGpsNotice('Ubicación de la unidad actualizada en el mapa.');
  };

  const navItems: NavItem[] = [
    { id: 'panel', label: 'Panel Taxi', icon: Navigation },
    {
      id: 'requests',
      label: 'Solicitudes',
      icon: Inbox,
      badgeCount: myUnit?.status === 'available' ? incomingRequests.length : 0,
    },
    {
      id: 'notifications',
      label: 'Notificaciones',
      icon: Bell,
      badgeCount: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
    },
    { id: 'history', label: 'Historial', icon: History },
    { id: 'profile', label: 'Mi Perfil', icon: User },
    ...(isAdmin ? [{ id: 'admin_settings' as const, label: 'Tarifas Admin', icon: Sliders }] : []),
  ];


  const isAvailable = myUnit?.status === 'available';
  const mapCenter = myUnit?.location
    ? { lat: myUnit.location.lat, lng: myUnit.location.lng }
    : activeRide?.origin || DEFAULT_MAP_CENTER;

  // Route shown for driver: when en_route -> from unit GPS to passenger origin; when in_progress -> origin to destination
  const routeOrigin =
    activeRide && activeRide.status === 'en_route' && myUnit?.location
      ? { lat: myUnit.location.lat, lng: myUnit.location.lng }
      : activeRide
        ? activeRide.origin
        : null;
  const routeDestination =
    activeRide && activeRide.status === 'en_route' && myUnit?.location
      ? activeRide.origin
      : activeRide
        ? activeRide.destination
        : null;

  const topRequest = !activeRide && isAvailable ? incomingRequests[0] ?? null : null;

  return (
    <AppShell
      roleLabel={`Unidad ${profile.unitNumber}`}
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

      {activeTab === 'panel' && (
        <div className="flex-1 flex flex-col lg:grid lg:grid-cols-[440px_1fr] w-full lg:h-[calc(100vh-3.5rem)]">
          {/* Live Map (Bounded cleanly on Mobile/Tablet so it NEVER overlaps controls) */}
          <div className="order-1 lg:order-2 relative h-[36vh] min-h-[210px] max-h-[340px] sm:h-[42vh] sm:max-h-[380px] lg:h-full lg:max-h-none w-full shrink-0 overflow-hidden">
            <TaxiLiveMap
              center={mapCenter}
              focusTarget={focusTarget}
              focusNonce={focusNonce}
              userLocation={
                driverGeo.position
                  ? { lat: driverGeo.position.lat, lng: driverGeo.position.lng }
                  : myUnit?.location
                    ? { lat: myUnit.location.lat, lng: myUnit.location.lng }
                    : null
              }
              origin={activeRide?.origin ?? topRequest?.origin ?? null}
              destination={activeRide?.destination ?? topRequest?.destination ?? null}
              units={state.units}
              driverSelfUnitNumber={profile.unitNumber}
              routeOrigin={routeOrigin}
              routeDestination={routeDestination}
              routeStrokeColor={activeRide?.status === 'en_route' ? '#EB2026' : '#000000'}
              onMapClick={(pt) => void handleManualLocationUpdate(pt)}
              onRecenter={() => {
                const target =
                  (driverGeo.position
                    ? { lat: driverGeo.position.lat, lng: driverGeo.position.lng }
                    : null) ||
                  (myUnit?.location
                    ? { lat: myUnit.location.lat, lng: myUnit.location.lng }
                    : null) ||
                  mapCenter;
                setFocusTarget(target);
                setFocusNonce((n) => n + 1);
              }}
            />
          </div>

          {/* Driver Controls & Step-by-Step Workflow */}
          <div className="order-2 lg:order-1 relative z-10 flex-1 bg-white border-t lg:border-t-0 lg:border-r border-neutral-200 flex flex-col lg:h-full lg:overflow-y-auto">
            <div className="p-4 sm:p-6 pb-28 lg:pb-24 space-y-5 flex-1">
              {/* Big Availability Switch */}
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={busyAction || Boolean(activeRide)}
                  onClick={() => void handleToggleAvailability()}
                  className={`w-full min-h-[62px] px-5 rounded-2xl font-display font-bold text-base sm:text-lg flex items-center justify-between transition-all cursor-pointer disabled:opacity-80 ${
                    activeRide
                      ? 'bg-black text-white'
                      : isAvailable
                        ? 'bg-[#EB2026] hover:bg-[#C8191E] text-white'
                        : 'bg-neutral-200 hover:bg-neutral-300 text-black'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Power className="w-5 h-5 shrink-0" />
                    <span>
                      {activeRide
                        ? 'En servicio activo'
                        : isAvailable
                          ? 'DISPONIBLE'
                          : 'OCUPADO (Pausado)'}
                    </span>
                  </span>
                  <span className="text-xs font-sans font-semibold opacity-90 whitespace-nowrap">
                    {activeRide
                      ? `Unidad ${profile.unitNumber}`
                      : isAvailable
                        ? 'Tocar para pausar'
                        : 'Tocar para activar'}
                  </span>
                </button>

                {/* Live GPS Broadcast Bar */}
                <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 px-1">
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    {driverGeo.status === 'locating' && !myUnit?.location ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EB2026] shrink-0" />
                    ) : (
                      <Navigation
                        className={`w-3.5 h-3.5 shrink-0 ${
                          gpsEnabled && myUnit?.location ? 'text-[#EB2026]' : 'text-neutral-400'
                        }`}
                      />
                    )}
                    <span className="truncate">
                      {myUnit?.location
                        ? `GPS en vivo (${myUnit.location.lat.toFixed(4)}, ${myUnit.location.lng.toFixed(4)})`
                        : driverGeo.status === 'locating'
                          ? 'Detectando GPS de tu unidad...'
                          : 'Activa tu GPS o toca el mapa para ubicarte'}
                    </span>
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setGpsEnabled(true);
                        lastSentRef.current = 0;
                        centeredOnceRef.current = false;
                        driverGeo.requestNow();
                        if (driverGeo.position) {
                          setFocusTarget({ lat: driverGeo.position.lat, lng: driverGeo.position.lng });
                          setFocusNonce((n) => n + 1);
                        }
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#EB2026] hover:text-[#C8191E] whitespace-nowrap cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Detectar GPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGpsEnabled((v) => !v)}
                      className="font-semibold text-black hover:text-[#EB2026] whitespace-nowrap cursor-pointer"
                    >
                      {gpsEnabled ? 'Pausar' : 'Activar'}
                    </button>
                  </div>
                </div>

                {driverGeo.permissionDenied && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
                    <p className="font-bold text-amber-900">
                      ⚠️ Permiso de GPS bloqueado en tu navegador
                    </p>
                    <p className="text-amber-800 leading-relaxed">
                      Para transmitir tu ubicación en vivo, toca el candado 🔒 en la barra superior de tu navegador y activa <strong>"Permitir ubicación"</strong>.
                    </p>
                  </div>
                )}

                {(gpsNotice || driverGeo.errorMessage) && !driverGeo.permissionDenied && (
                  <p className="text-xs text-[#EB2026] px-1">
                    {gpsNotice || driverGeo.errorMessage}
                  </p>
                )}
              </div>

              {actionError && (
                <p role="alert" className="text-sm font-medium text-[#EB2026]">
                  {actionError}
                </p>
              )}

              {/* Cash Collection Summary Modal/Card after Completing Ride */}
              {completedReceipt && !activeRide && (
                <div className="rounded-2xl bg-black text-white p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-bold text-base">
                      <CheckCircle2 className="w-5 h-5 text-[#EB2026]" />
                      <span>Viaje finalizado</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCompletedReceipt(null)}
                      className="text-neutral-400 hover:text-white cursor-pointer"
                      aria-label="Cerrar resumen"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="border-y border-white/15 py-4 flex items-baseline justify-between">
                    <span className="text-sm text-neutral-300">Total a cobrar en efectivo</span>
                    <span className="font-mono text-3xl font-bold tabular-nums">
                      ${completedReceipt.estimatedFare} {FARE_CONFIG.currency}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-300">
                    Cliente: {completedReceipt.passengerName} · {completedReceipt.distanceKm} km
                  </p>
                  <button
                    type="button"
                    onClick={() => setCompletedReceipt(null)}
                    className="w-full min-h-[48px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] text-white font-bold text-sm cursor-pointer"
                  >
                    Listo para siguiente viaje
                  </button>
                </div>
              )}

              {/* Active Trip Control (Step by Step) */}
              {activeRide ? (
                <div className="rounded-2xl border border-neutral-200 bg-[#F7F7F8] p-4 sm:p-5 space-y-4">
                  <RideStatusTracker status={activeRide.status} />

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="min-w-0">
                      <span className="text-xs text-neutral-500">Pasajero</span>
                      <h2 className="text-lg font-extrabold text-black truncate">
                        {activeRide.passengerName}
                      </h2>
                      <p className="font-mono text-xs text-neutral-600">
                        {activeRide.passengerPhone}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs text-neutral-500 block">Tarifa fija</span>
                      <span className="font-mono text-2xl font-bold text-black tabular-nums">
                        ${activeRide.estimatedFare}
                      </span>
                      <span className="text-xs text-neutral-500 ml-1">{FARE_CONFIG.currency}</span>
                    </div>
                  </div>

                  {/* Quick Contact: WhatsApp & Call */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={`https://wa.me/${formatCleanPhone(activeRide.passengerPhone)}?text=${encodeURIComponent(
                        `Hola ${activeRide.passengerName}, soy ${profile.name} de Taxis Unidos (Unidad ${profile.unitNumber}). Voy en camino por ti.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[46px] rounded-xl bg-black hover:bg-neutral-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={`tel:${formatCleanPhone(activeRide.passengerPhone)}`}
                      className="min-h-[46px] rounded-xl border border-black bg-white hover:bg-neutral-100 text-black text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                      <span>Llamar</span>
                    </a>
                  </div>

                  {/* Pickup & Dropoff */}
                  <div className="space-y-2.5 border-t border-neutral-200 pt-3">
                    <div className="flex items-start gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-black mt-1.5 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs text-neutral-500 block">Recoger en</span>
                        <p className="text-sm font-semibold text-black leading-snug">
                          {activeRide.origin.address}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#EB2026] mt-1.5 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs text-neutral-500 block">Destino</span>
                        <p className="text-sm font-semibold text-black leading-snug">
                          {activeRide.destination.address}
                        </p>
                      </div>
                    </div>
                    <p className="font-mono text-xs text-neutral-500 tabular-nums">
                      Distancia: {activeRide.distanceKm} km · Tiempo est.: {activeRide.durationMin}{' '}
                      min
                    </p>
                  </div>

                  {/* Step-by-Step Primary Action Button */}
                  <div className="pt-1">
                    {activeRide.status === 'en_route' && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleStepAdvance('arrived')}
                        className="w-full min-h-[54px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.99] text-white font-bold text-base transition-all cursor-pointer"
                      >
                        {busyAction ? 'Actualizando...' : 'Ya llegué'}
                      </button>
                    )}

                    {activeRide.status === 'arrived' && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleStepAdvance('in_progress')}
                        className="w-full min-h-[54px] rounded-xl bg-black hover:bg-neutral-800 active:scale-[0.99] text-white font-bold text-base transition-all cursor-pointer"
                      >
                        {busyAction ? 'Iniciando...' : 'Iniciar viaje'}
                      </button>
                    )}

                    {activeRide.status === 'in_progress' && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleStepAdvance('completed')}
                        className="w-full min-h-[54px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.99] text-white font-bold text-base transition-all cursor-pointer"
                      >
                        {busyAction
                          ? 'Finalizando...'
                          : `Finalizar viaje · Cobrar $${activeRide.estimatedFare} ${FARE_CONFIG.currency}`}
                      </button>
                    )}
                  </div>
                </div>
              ) : topRequest ? (
                /* Incoming Ride Request Card */
                <div className="rounded-2xl border-2 border-[#EB2026] bg-white p-4 sm:p-5 space-y-4 shadow-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#EB2026] uppercase tracking-wide">
                      Nueva solicitud de viaje
                    </span>
                    <span className="font-mono text-2xl font-bold text-black tabular-nums">
                      ${topRequest.estimatedFare}{' '}
                      <span className="text-xs font-sans font-semibold text-neutral-500">
                        {FARE_CONFIG.currency}
                      </span>
                    </span>
                  </div>

                  <div>
                    <p className="text-base font-bold text-black">{topRequest.passengerName}</p>
                    <p className="font-mono text-xs text-neutral-500 tabular-nums">
                      {topRequest.distanceKm} km · {topRequest.durationMin} min estimados
                    </p>
                  </div>

                  <div className="space-y-2 text-sm">
                    <div className="flex items-start gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-black mt-1.5 shrink-0" />
                      <p className="text-black leading-snug">{topRequest.origin.address}</p>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#EB2026] mt-1.5 shrink-0" />
                      <p className="text-neutral-700 leading-snug">
                        {topRequest.destination.address}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleReject(topRequest.id)}
                      className="min-h-[50px] rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-black font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      <span>Rechazar</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleAccept(topRequest)}
                      className="min-h-[50px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Aceptar</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-neutral-200 bg-[#F7F7F8] p-6 text-center space-y-2">
                  <Car className="w-8 h-8 text-neutral-400 mx-auto" />
                  <p className="text-base font-bold text-black">
                    {isAvailable
                      ? 'Esperando solicitudes de pasajeros'
                      : 'Modo Ocupado activado'}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {isAvailable
                      ? 'Cuando un cliente pida un taxi aparecerá aquí automáticamente.'
                      : 'Cambia el interruptor superior a DISPONIBLE para recibir viajes.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Floating Actions Dock: No scrolling needed for Aceptar/Rechazar, Ya Llegué, Iniciar Viaje, or Finalizar Viaje */}
          {(topRequest || activeRide) && (
            <div className="fixed inset-x-3 bottom-3 sm:bottom-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[460px] z-40 pointer-events-auto">
              {/* Case 1: Incoming Request Floating Card */}
              {!activeRide && topRequest && (
                <div className="rounded-2xl bg-black text-white p-4 shadow-2xl border-2 border-[#EB2026] animate-bounce-short space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#EB2026] animate-ping" />
                      <span className="text-xs font-black uppercase tracking-wider text-[#EB2026]">
                        Nueva Solicitud de Viaje
                      </span>
                    </div>
                    <span className="font-mono text-2xl font-bold tabular-nums text-white">
                      ${topRequest.estimatedFare}{' '}
                      <span className="text-xs font-sans font-semibold text-neutral-400">
                        {FARE_CONFIG.currency}
                      </span>
                    </span>
                  </div>

                  <div className="text-xs text-neutral-300 space-y-1">
                    <p className="font-bold text-white text-sm truncate">{topRequest.passengerName}</p>
                    <p className="truncate">
                      📍 <strong className="text-white">Origen:</strong> {topRequest.origin.address}
                    </p>
                    <p className="truncate">
                      🏁 <strong className="text-white">Destino:</strong> {topRequest.destination.address}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleReject(topRequest.id)}
                      className="min-h-[52px] rounded-xl border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <X className="w-4 h-4 text-neutral-400" />
                      <span>Rechazar</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleAccept(topRequest)}
                      className="min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.98] text-white font-black text-base flex items-center justify-center gap-2 shadow-xl shadow-red-900/50 cursor-pointer transition-transform"
                    >
                      <Check className="w-5 h-5 stroke-[3]" />
                      <span>ACEPTAR VIAJE</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Case 2: Active Ride Actions */}
              {activeRide && (
                <div className="space-y-2">
                  {activeRide.status === 'en_route' && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleStepAdvance('arrived')}
                      className="w-full min-h-[58px] px-5 rounded-2xl bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.98] text-white font-black text-lg flex items-center justify-center gap-2.5 shadow-2xl border-2 border-white/20 transition-transform cursor-pointer"
                    >
                      <Navigation className="w-6 h-6 animate-pulse" />
                      <span>{busyAction ? 'Actualizando...' : '📍 YA LLEGUÉ (Avisar al cliente)'}</span>
                    </button>
                  )}

                  {activeRide.status === 'arrived' && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleStepAdvance('in_progress')}
                      className="w-full min-h-[58px] px-5 rounded-2xl bg-black hover:bg-neutral-900 active:scale-[0.98] text-white font-black text-lg flex items-center justify-center gap-2.5 shadow-2xl border-2 border-[#EB2026] transition-transform cursor-pointer"
                    >
                      <Car className="w-6 h-6 text-[#EB2026]" />
                      <span>{busyAction ? 'Iniciando...' : '🚀 INICIAR VIAJE'}</span>
                    </button>
                  )}

                  {activeRide.status === 'in_progress' && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleStepAdvance('completed')}
                      className="w-full min-h-[58px] px-5 rounded-2xl bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.98] text-white font-black text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-2xl border-2 border-white/20 transition-transform cursor-pointer"
                    >
                      <CheckCircle2 className="w-6 h-6" />
                      <span>
                        {busyAction
                          ? 'Finalizando...'
                          : `🏁 LLEGASTE A TU DESTINO · Cobrar $${activeRide.estimatedFare} ${FARE_CONFIG.currency}`}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'requests' && (
        <div className="w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold text-black">Solicitudes Pendientes</h1>
              <p className="text-sm text-neutral-500 mt-0.5">
                Pedidos en tiempo real buscando taxi en Grupo Taxis Unidos
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-black tabular-nums">
              {incomingRequests.length}{' '}
              {incomingRequests.length === 1 ? 'solicitud' : 'solicitudes'}
            </span>
          </div>

          {incomingRequests.length === 0 ? (
            <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center space-y-2">
              <Bell className="w-8 h-8 text-neutral-400 mx-auto" />
              <p className="text-base font-semibold text-black">
                No hay solicitudes pendientes en este momento
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {incomingRequests.map((ride) => (
                <article
                  key={ride.id}
                  className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-black">{ride.passengerName}</h2>
                        <p className="font-mono text-xs text-neutral-500 tabular-nums">
                          {ride.distanceKm} km · {ride.durationMin} min · {formatTime(ride.createdAt)}
                        </p>
                      </div>
                      <span className="font-mono text-2xl font-bold text-[#EB2026] tabular-nums">
                        ${ride.estimatedFare}
                      </span>
                    </div>

                    <div className="space-y-2 text-sm">
                      <p className="text-black">
                        <strong className="font-semibold">Origen:</strong> {ride.origin.address}
                      </p>
                      <p className="text-neutral-700">
                        <strong className="font-semibold">Destino:</strong>{' '}
                        {ride.destination.address}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-neutral-100">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleReject(ride.id)}
                      className="min-h-[46px] rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-black font-semibold text-sm cursor-pointer"
                    >
                      Rechazar
                    </button>
                    <button
                      type="button"
                      disabled={busyAction || Boolean(activeRide)}
                      onClick={() => void handleAccept(ride)}
                      className="min-h-[46px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:bg-neutral-300 text-white font-bold text-sm cursor-pointer"
                    >
                      Aceptar viaje
                    </button>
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
          userRole="driver"
        />
      )}

      {activeTab === 'history' && (
        <div className="w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold text-black">
                Historial · Unidad {profile.unitNumber}
              </h1>
              <p className="text-sm text-neutral-500 mt-0.5">
                Resumen de viajes realizados y cobros en efectivo
              </p>
            </div>
            <div className="rounded-2xl bg-black text-white px-5 py-3">
              <span className="text-xs text-neutral-300 block">Total cobrado en efectivo</span>
              <span className="font-mono text-2xl font-bold tabular-nums">
                ${totalCashToday} {FARE_CONFIG.currency}
              </span>
            </div>
          </div>

          {unitHistory.length === 0 ? (
            <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center space-y-2">
              <MapPin className="w-8 h-8 text-neutral-400 mx-auto" />
              <p className="text-base font-semibold text-black">
                Aún no hay viajes finalizados en Unidad {profile.unitNumber}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {unitHistory.map((ride) => (
                <article
                  key={ride.id}
                  className="rounded-2xl bg-white border border-neutral-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                      <span className="font-bold text-black">
                        {RIDE_STATUS_LABELS[ride.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ride.passengerName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTime(ride.createdAt)}</span>
                    </div>
                    <p className="text-sm font-semibold text-black truncate">
                      De: {ride.origin.address}
                    </p>
                    <p className="text-sm text-neutral-700 truncate">
                      A: {ride.destination.address}
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <span className="font-mono text-xl font-bold text-black tabular-nums block">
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

      {activeTab === 'profile' && (
        <div className="w-full max-w-2xl mx-auto p-4 sm:p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-black">Mi Perfil de Chofer</h1>
            <p className="text-sm text-neutral-500 mt-0.5">
              Administra tu nombre, datos del vehículo y número de WhatsApp para contacto directo con los pasajeros.
            </p>
          </div>

          {/* Driver Badge Summary Card */}
          <div className="rounded-2xl bg-black text-white p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-[#EB2026] text-white flex flex-col items-center justify-center font-mono font-bold shrink-0">
                <span className="text-[10px] leading-none">UNIDAD</span>
                <span className="text-lg leading-tight">{profile.unitNumber}</span>
              </div>
              <div className="min-w-0 truncate">
                <span className="text-xs text-neutral-400 block font-mono">Usuario: {profile.username}</span>
                <p className="text-base font-bold text-white truncate">
                  {editDriverName || profile.name || `Chofer Unidad ${profile.unitNumber}`}
                </p>
                <p className="text-xs text-neutral-300 font-mono">
                  Placa: {editDriverPlate || myUnit?.plate || profile.plate || `TU-${profile.unitNumber}0${profile.unitNumber}`}
                </p>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
                isAvailable ? 'bg-green-600 text-white' : 'bg-neutral-700 text-neutral-300'
              }`}
            >
              {isAvailable ? 'Disponible' : 'Pausado'}
            </span>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editDriverName.trim()) return;
              setSavingProfile(true);
              setActionError('');
              try {
                await onUpdateProfile({
                  ...profile,
                  name: editDriverName.trim(),
                  phone: editDriverPhone.trim(),
                  plate: editDriverPlate.trim(),
                });
                setProfileSaved(true);
                window.setTimeout(() => setProfileSaved(false), 3500);
              } catch (err) {
                setActionError(
                  err instanceof Error ? err.message : 'No se pudo actualizar el perfil.'
                );
              } finally {
                setSavingProfile(false);
              }
            }}
            className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4 shadow-xs"
          >
            <div>
              <label htmlFor="p-driver-name" className="block text-sm font-semibold text-black mb-1.5">
                Nombre completo del chofer
              </label>
              <input
                id="p-driver-name"
                type="text"
                value={editDriverName}
                onChange={(e) => setEditDriverName(e.target.value)}
                maxLength={80}
                className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 text-base text-black focus:outline-none focus:border-black"
                placeholder="Ej. Carlos Mendoza"
              />
            </div>

            <div>
              <label htmlFor="p-driver-phone" className="block text-sm font-semibold text-black mb-1.5">
                Número de WhatsApp para contacto con pasajeros
              </label>
              <input
                id="p-driver-phone"
                type="tel"
                value={editDriverPhone}
                onChange={(e) => setEditDriverPhone(e.target.value)}
                maxLength={25}
                className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 font-mono text-base text-black focus:outline-none focus:border-black"
                placeholder="Ej. 52 1 55 9876 5432"
              />
              <p className="text-xs text-neutral-500 mt-1.5">
                Los clientes verán este número y el botón de WhatsApp cuando les asignes o aceptes su viaje para comunicarse contigo.
              </p>
            </div>

            <div>
              <label htmlFor="p-driver-plate" className="block text-sm font-semibold text-black mb-1.5">
                Placa oficial del taxi
              </label>
              <input
                id="p-driver-plate"
                type="text"
                value={editDriverPlate}
                onChange={(e) => setEditDriverPlate(e.target.value)}
                maxLength={20}
                className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 font-mono text-base text-black uppercase focus:outline-none focus:border-black"
                placeholder="Ej. TU-101"
              />
            </div>

            {profileSaved && (
              <p className="text-sm font-semibold text-green-700 bg-green-50 p-3 rounded-xl border border-green-200">
                ✓ Perfil de chofer guardado correctamente. Tu número de WhatsApp está sincronizado con la base y visible para los clientes.
              </p>
            )}

            {actionError && (
              <p role="alert" className="text-sm font-medium text-[#EB2026]">
                {actionError}
              </p>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full min-h-[50px] rounded-xl bg-black hover:bg-neutral-800 text-white font-bold text-sm transition-colors cursor-pointer"
            >
              {savingProfile ? 'Guardando...' : 'Guardar cambios de perfil'}
            </button>
          </form>
        </div>
      )}

      {activeTab === 'admin_settings' && isAdmin && (
        <AdminFareSettingsView
          settings={state.settings}
          onSave={async (patch) => {
            if (onUpdateAppSettings) {
              await onUpdateAppSettings(patch);
            }
          }}
        />
      )}
    </AppShell>
  );
};
