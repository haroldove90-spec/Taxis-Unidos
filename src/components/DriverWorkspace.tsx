import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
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
  Users,
  X,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';
import { RideStatusTracker } from './RideStatusTracker';
import { DEFAULT_MAP_CENTER, TaxiLiveMap } from './TaxiLiveMap';
import { NotificationsView } from './NotificationsView';
import { NotificationToast } from './NotificationToast';
import { AdminFareSettingsView } from './AdminFareSettingsView';
import { PhotoUploadField } from './PhotoUploadField';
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
  const [editAvatarUrl, setEditAvatarUrl] = useState(profile.avatarUrl || '');
  const [editTaxiPhotoUrl, setEditTaxiPhotoUrl] = useState(profile.taxiPhotoUrl || '');
  const [editPlatePhotoUrl, setEditPlatePhotoUrl] = useState(profile.platePhotoUrl || '');
  const [editInePhotoUrl, setEditInePhotoUrl] = useState(profile.inePhotoUrl || '');
  const [editLicensePhotoUrl, setEditLicensePhotoUrl] = useState(profile.licensePhotoUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Fleet monitoring and 30s countdown state
  const [showFleetDetails, setShowFleetDetails] = useState(false);
  const [responseSecondsLeft, setResponseSecondsLeft] = useState(30);

  const lastSentRef = useRef<number>(0);
  const centeredOnceRef = useRef<boolean>(false);
  const hasCenteredHardwareGpsRef = useRef<boolean>(false);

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

  // FIFO Queue: Available units without active ride, ordered by availableSince timestamp (oldest first)
  const availableQueue = useMemo(() => {
    const now = Date.now();
    return state.units
      .filter((u) => {
        if (u.status !== 'available' || u.activeRideId) return false;
        // Current driver unit is always kept in queue if open
        if (u.unitNumber === profile.unitNumber) return true;
        // Other units must have reported an update in the last 10 minutes
        return now - (u.updatedAt || 0) < 10 * 60 * 1000;
      })
      .sort((a, b) => {
        const timeA = a.availableSince ?? a.updatedAt;
        const timeB = b.availableSince ?? b.updatedAt;
        if (timeA !== timeB) return timeA - timeB;
        return a.unitNumber - b.unitNumber;
      });
  }, [state.units, profile.unitNumber]);

  // Current driver's position in queue (1, 2, 3...)
  const myQueueIndex = useMemo(() => {
    const idx = availableQueue.findIndex((u) => u.unitNumber === profile.unitNumber);
    return idx >= 0 ? idx + 1 : null;
  }, [availableQueue, profile.unitNumber]);

  // Fleet monitoring stats for colleagues
  const fleetStats = useMemo(() => {
    const available = availableQueue.length;
    const inTrip = state.units.filter((u) => u.status === 'busy' || u.activeRideId).length;
    const offline = state.units.filter((u) => u.status === 'offline').length;
    const activeTotal = available + inTrip;
    return { available, inTrip, offline, activeTotal };
  }, [availableQueue, state.units]);

  // Request assigned specifically to this driver based on FIFO queue turn
  const topRequest = useMemo(() => {
    if (activeRide || myUnit?.status !== 'available') return null;

    for (const ride of state.rides) {
      if (ride.status !== 'searching') continue;
      if (ride.rejectedByUnits.includes(profile.unitNumber)) continue;

      // Find the first unit in availableQueue that has NOT rejected this ride
      const nextEligibleUnit = availableQueue.find(
        (u) => !ride.rejectedByUnits.includes(u.unitNumber)
      );

      // If the eligible unit is THIS driver, offer it!
      if (nextEligibleUnit && nextEligibleUnit.unitNumber === profile.unitNumber) {
        return ride;
      }
    }
    return null;
  }, [activeRide, myUnit?.status, state.rides, availableQueue, profile.unitNumber]);

  // Ride in queue currently offered to someone ahead in turn
  const pendingQueueRide = useMemo(() => {
    if (activeRide || topRequest || myUnit?.status !== 'available') return null;

    for (const ride of state.rides) {
      if (ride.status !== 'searching') continue;
      if (ride.rejectedByUnits.includes(profile.unitNumber)) continue;

      const nextEligibleUnit = availableQueue.find(
        (u) => !ride.rejectedByUnits.includes(u.unitNumber)
      );

      if (nextEligibleUnit && nextEligibleUnit.unitNumber !== profile.unitNumber) {
        return {
          ride,
          offeredToUnit: nextEligibleUnit.unitNumber,
        };
      }
    }
    return null;
  }, [activeRide, topRequest, myUnit?.status, state.rides, availableQueue, profile.unitNumber]);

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

      // Always re-center immediately when a true hardware GPS fix arrives
      if (fix.source === 'gps' && !hasCenteredHardwareGpsRef.current) {
        hasCenteredHardwareGpsRef.current = true;
        centeredOnceRef.current = true;
        setFocusTarget({ lat: fix.lat, lng: fix.lng });
        setFocusNonce((n) => n + 1);
      } else if (!centeredOnceRef.current) {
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

  // 30-second response countdown when a ride is offered to this unit (auto-pass to next available unit in queue)
  useEffect(() => {
    if (!topRequest) {
      setResponseSecondsLeft(30);
      return;
    }

    setResponseSecondsLeft(30);
    const interval = setInterval(() => {
      setResponseSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          void handleReject(topRequest.id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [topRequest?.id]);

  // Auto-pass countdown for pendingQueueRide if colleague ahead does not respond within 30 seconds
  const [pendingWaitSecondsLeft, setPendingWaitSecondsLeft] = useState(30);

  useEffect(() => {
    if (!pendingQueueRide) {
      setPendingWaitSecondsLeft(30);
      return;
    }

    const rideCreated = pendingQueueRide.ride.createdAt;
    const turnsPassed = pendingQueueRide.ride.rejectedByUnits.length;
    const turnStartedAt = rideCreated + turnsPassed * 30000;
    const initialRemaining = Math.max(0, Math.min(30, Math.ceil((turnStartedAt + 30000 - Date.now()) / 1000)));

    setPendingWaitSecondsLeft(initialRemaining > 0 ? initialRemaining : 30);

    const interval = setInterval(() => {
      setPendingWaitSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          // Colleague ahead did not respond in time! Pass to next unit in queue
          void onRejectRide(pendingQueueRide.ride.id, pendingQueueRide.offeredToUnit);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [pendingQueueRide?.ride.id, pendingQueueRide?.offeredToUnit, onRejectRide]);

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
      badgeCount: topRequest ? 1 : 0,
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
  const mapCenter = driverGeo.position
    ? { lat: driverGeo.position.lat, lng: driverGeo.position.lng }
    : myUnit?.location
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
            <div className="p-4 sm:p-6 pb-48 lg:pb-24 space-y-5 flex-1">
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

              {/* Monitor de Flotilla y Turnos de Guardia (FIFO) */}
              <div className="rounded-2xl border border-neutral-200 bg-[#F7F7F8] p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-black text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Users className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-black">
                        Turnos y Colegas en Línea
                      </h3>
                      <p className="text-[11px] text-neutral-500">
                        {fleetStats.activeTotal} {fleetStats.activeTotal === 1 ? 'taxi conectado' : 'taxis conectados'} · {fleetStats.available} disponibles
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFleetDetails((v) => !v)}
                    className="text-xs font-bold text-neutral-700 hover:text-black flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-neutral-200 hover:bg-neutral-100 cursor-pointer transition-colors"
                  >
                    <span>{showFleetDetails ? 'Ocultar' : 'Ver Colegas'}</span>
                    {showFleetDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Driver's personal Queue Position Banner */}
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                  activeRide
                    ? 'bg-blue-50 border-blue-200 text-blue-950'
                    : isAvailable
                      ? myQueueIndex === 1
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950 shadow-xs'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-neutral-100 border-neutral-200 text-neutral-600'
                }`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                      activeRide
                        ? 'bg-blue-600 text-white'
                        : isAvailable
                          ? myQueueIndex === 1
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-amber-600 text-white'
                          : 'bg-neutral-400 text-white'
                    }`}>
                      {activeRide ? '🚕' : isAvailable ? `#${myQueueIndex}` : '⏸'}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {activeRide
                          ? 'En servicio con cliente'
                          : isAvailable
                            ? myQueueIndex === 1
                              ? '🏆 Eres el Turno #1 — Próximo en recibir viaje'
                              : `Tu Turno: Posición #${myQueueIndex} en la fila`
                            : 'Modo Ocupado (Sin turno asignado)'}
                      </p>
                      <p className="text-[11px] opacity-80 truncate">
                        {activeRide
                          ? 'Al finalizar viaje pasarás al final de la fila de disponibles'
                          : isAvailable
                            ? myQueueIndex === 1
                              ? 'Cualquier nueva solicitud te llegará a ti primero'
                              : `Esperando turno · ${myQueueIndex! - 1} ${myQueueIndex! - 1 === 1 ? 'colega adelante' : 'colegas adelante'}`
                            : 'Activa "DISPONIBLE" para tomar turno en la fila'}
                      </p>
                    </div>
                  </div>

                  {isAvailable && myQueueIndex && (
                    <span className="font-mono text-xs font-black px-2 py-0.5 rounded-full bg-white/80 border border-current shrink-0">
                      {myQueueIndex} / {availableQueue.length}
                    </span>
                  )}
                </div>

                {/* Notice when a trip is being offered to a colleague ahead */}
                {pendingQueueRide && (
                  <div className="p-3 rounded-xl bg-neutral-900 text-white text-xs space-y-2 shadow-sm border border-neutral-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-spin" />
                        <span className="font-semibold truncate">
                          Viaje en cola ofrecido a <strong>Unidad {pendingQueueRide.offeredToUnit}</strong>
                        </span>
                      </span>
                      <span className="font-mono text-xs font-bold text-emerald-400 shrink-0">
                        ${pendingQueueRide.ride.estimatedFare} MXN
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-300">
                      <span>
                        Pasa a tu turno en <strong className="text-amber-400 font-mono font-bold">{pendingWaitSecondsLeft}s</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => void onRejectRide(pendingQueueRide.ride.id, pendingQueueRide.offeredToUnit)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-bold border border-amber-500/30 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        Pasar a mi turno
                      </button>
                    </div>
                  </div>
                )}

                {/* Expandable Colleagues List */}
                {showFleetDetails && (
                  <div className="pt-2 border-t border-neutral-200 space-y-2">
                    <p className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                      Estado de la Flotilla (Orden de Turno)
                    </p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {state.units.map((unit) => {
                        const queuePos = availableQueue.findIndex((u) => u.unitNumber === unit.unitNumber);
                        const isMe = unit.unitNumber === profile.unitNumber;
                        const isUnitAvailable = unit.status === 'available' && !unit.activeRideId;
                        const isUnitBusy = unit.status === 'busy' || Boolean(unit.activeRideId);

                        return (
                          <div
                            key={unit.unitNumber}
                            className={`flex items-center justify-between gap-2 p-2 rounded-xl text-xs border ${
                              isMe
                                ? 'bg-red-50/80 border-[#EB2026]/40 font-semibold'
                                : 'bg-white border-neutral-200'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-6 h-6 rounded-md flex items-center justify-center font-mono font-bold text-[11px] ${
                                isUnitAvailable
                                  ? 'bg-emerald-600 text-white'
                                  : isUnitBusy
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-neutral-300 text-neutral-700'
                              }`}>
                                {unit.unitNumber}
                              </span>
                              <div className="min-w-0">
                                <p className="font-bold text-black truncate">
                                  Unidad {unit.unitNumber} {isMe && '(Tú)'}
                                  {unit.driverName && <span className="font-normal text-neutral-600 ml-1">· {unit.driverName}</span>}
                                </p>
                                <p className="text-[10px] text-neutral-500">
                                  Placa: {unit.plate || `TU-${unit.unitNumber}0${unit.unitNumber}`}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isUnitAvailable ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                                  Turno #{queuePos + 1}
                                </span>
                              ) : isUnitBusy ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                                  En viaje
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-200 text-neutral-600 font-medium text-[10px]">
                                  Pausado
                                </span>
                              )}

                              {unit.driverPhone && !isMe && (
                                <a
                                  href={`https://wa.me/${formatCleanPhone(unit.driverPhone)}?text=${encodeURIComponent(
                                    `Hola colega de Unidad ${unit.unitNumber}, te contacto desde la app Taxis Unidos.`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors"
                                  title="Enviar WhatsApp al colega"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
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
                  {notifications.some(
                    (n) =>
                      n.title.toLowerCase().includes('pagado') &&
                      n.body.includes(completedReceipt.passengerName)
                  ) ? (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>✓ El pasajero confirmó el pago de ${completedReceipt.estimatedFare} MXN en efectivo</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-400 text-xs">
                      <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                      <span>Esperando confirmación de pago del pasajero...</span>
                    </div>
                  )}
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
                      <p className="font-mono text-xs text-neutral-700 font-semibold">
                        {formatDisplayPhone(activeRide.passengerPhone)}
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
                    <span className="text-xs font-black text-[#EB2026] uppercase tracking-wide flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#EB2026] animate-ping" />
                      <span>🏆 ES TU TURNO · Turno #1 en fila</span>
                    </span>
                    <span className="font-mono text-2xl font-bold text-black tabular-nums">
                      ${topRequest.estimatedFare}{' '}
                      <span className="text-xs font-sans font-semibold text-neutral-500">
                        {FARE_CONFIG.currency}
                      </span>
                    </span>
                  </div>

                  {/* 30s Countdown timer bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs text-amber-800 font-semibold">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 animate-spin text-amber-600" />
                        <span>Tienes {responseSecondsLeft}s para responder (o pasará al siguiente colega)</span>
                      </span>
                      <span className="font-mono font-bold">{responseSecondsLeft}s</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-neutral-200 overflow-hidden">
                      <div
                        className="h-full bg-[#EB2026] transition-all duration-1000 ease-linear rounded-full"
                        style={{ width: `${(responseSecondsLeft / 30) * 100}%` }}
                      />
                    </div>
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
                      <span>Pasar turno a colega</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleAccept(topRequest)}
                      className="min-h-[50px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Aceptar viaje</span>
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

          {/* Floating Actions Dock: Positioned cleanly above mobile bottom navigation bar */}
          {(topRequest || activeRide) && (
            <div className="fixed inset-x-3 bottom-[72px] sm:bottom-20 lg:bottom-6 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[460px] z-50 pointer-events-auto">
              {/* Case 1: Incoming Request Floating Card */}
              {!activeRide && topRequest && (
                <div className="rounded-2xl bg-black text-white p-4 shadow-2xl border-2 border-[#EB2026] animate-bounce-short space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#EB2026] animate-ping" />
                      <span className="text-xs font-black uppercase tracking-wider text-[#EB2026]">
                        🏆 ES TU TURNO · Turno #1 en fila
                      </span>
                    </div>
                    <span className="font-mono text-2xl font-bold tabular-nums text-white">
                      ${topRequest.estimatedFare}{' '}
                      <span className="text-xs font-sans font-semibold text-neutral-400">
                        {FARE_CONFIG.currency}
                      </span>
                    </span>
                  </div>

                  {/* 30-second response countdown bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono text-amber-300">
                      <span className="flex items-center gap-1 font-sans font-bold">
                        <Clock className="w-3.5 h-3.5 animate-spin text-amber-400" />
                        <span>Tienes {responseSecondsLeft}s para responder o pasará a colega</span>
                      </span>
                      <span>{responseSecondsLeft}s</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all duration-1000 ease-linear rounded-full"
                        style={{ width: `${(responseSecondsLeft / 30) * 100}%` }}
                      />
                    </div>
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
                      className="min-h-[52px] rounded-xl border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <X className="w-4 h-4 text-neutral-400" />
                      <span>Pasar turno</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleAccept(topRequest)}
                      className="min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.98] text-white font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-xl shadow-red-900/50 cursor-pointer transition-transform"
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
              {incomingRequests.map((ride) => {
                const nextEligibleUnit = availableQueue.find(
                  (u) => !ride.rejectedByUnits.includes(u.unitNumber)
                );
                const isMyTurnForThisRide = nextEligibleUnit?.unitNumber === profile.unitNumber;

                return (
                  <article
                    key={ride.id}
                    className={`rounded-2xl bg-white border p-5 space-y-4 flex flex-col justify-between shadow-xs ${
                      isMyTurnForThisRide ? 'border-[#EB2026] ring-2 ring-[#EB2026]/20' : 'border-neutral-200'
                    }`}
                  >
                    <div className="space-y-3">
                      {isMyTurnForThisRide ? (
                        <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                            <span>🏆 Es tu turno para aceptar</span>
                          </span>
                          <span className="font-mono text-emerald-700">⏳ {responseSecondsLeft}s</span>
                        </div>
                      ) : (
                        <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between">
                          <span className="flex items-center gap-1.5 truncate">
                            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span className="truncate">
                              Turno ofrecido a <strong>Unidad {nextEligibleUnit?.unitNumber || 'Colega'}</strong>
                            </span>
                          </span>
                          <span className="font-semibold shrink-0">Tu turno: #{myQueueIndex ?? '-'}</span>
                        </div>
                      )}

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
                        disabled={busyAction || !isMyTurnForThisRide}
                        onClick={() => void handleReject(ride.id)}
                        className="min-h-[46px] rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 disabled:opacity-50 text-black font-semibold text-sm cursor-pointer disabled:cursor-not-allowed"
                      >
                        Pasar turno
                      </button>
                      <button
                        type="button"
                        disabled={busyAction || Boolean(activeRide) || !isMyTurnForThisRide}
                        onClick={() => void handleAccept(ride)}
                        className="min-h-[46px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:bg-neutral-300 disabled:text-neutral-500 text-white font-bold text-sm cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isMyTurnForThisRide ? 'Aceptar viaje' : 'Esperando turno'}
                      </button>
                    </div>
                  </article>
                );
              })}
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
              {editAvatarUrl ? (
                <div className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#EB2026] bg-neutral-800 shrink-0 shadow-md">
                  <img
                    src={editAvatarUrl}
                    alt={editDriverName || 'Chofer'}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-0 right-0 bg-[#EB2026] text-white text-[9px] font-mono font-bold px-1 rounded-tl-md">
                    U{profile.unitNumber}
                  </span>
                </div>
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#EB2026] text-white flex flex-col items-center justify-center font-mono font-bold shrink-0">
                  <span className="text-[10px] leading-none">UNIDAD</span>
                  <span className="text-lg leading-tight">{profile.unitNumber}</span>
                </div>
              )}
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
                  avatarUrl: editAvatarUrl,
                  taxiPhotoUrl: editTaxiPhotoUrl,
                  platePhotoUrl: editPlatePhotoUrl,
                  inePhotoUrl: editInePhotoUrl,
                  licensePhotoUrl: editLicensePhotoUrl,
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

            {/* Sección de 5 Fotografías y Documentos */}
            <div className="border-t border-neutral-200 pt-4 space-y-3.5">
              <div>
                <span className="block text-sm font-extrabold text-black uppercase tracking-wider">
                  Fotografías y Documentos del Chofer
                </span>
                <p className="text-xs text-neutral-500">
                  El cliente podrá ver tu foto, tu taxi y tu placa. Tus documentos oficiales son privados.
                </p>
              </div>

              {/* 1. Foto de Perfil */}
              <PhotoUploadField
                id="edit-photo-avatar"
                label="1. Foto de Perfil (Rostro)"
                description="Foto visible al pasajero para que te reconozca."
                isConfidential={false}
                value={editAvatarUrl}
                onChange={setEditAvatarUrl}
              />

              {/* 2. Foto del Taxi */}
              <PhotoUploadField
                id="edit-photo-taxi"
                label="2. Foto del Taxi (Vehículo exterior)"
                description="Foto visible al pasajero para identificar el automóvil en la calle."
                isConfidential={false}
                value={editTaxiPhotoUrl}
                onChange={setEditTaxiPhotoUrl}
              />

              {/* 3. Foto de las Placas */}
              <PhotoUploadField
                id="edit-photo-plate"
                label="3. Foto de las Placas"
                description="Foto visible al pasajero para verificar la placa antes de abordar."
                isConfidential={false}
                value={editPlatePhotoUrl}
                onChange={setEditPlatePhotoUrl}
              />

              {/* 4. INE / Pasaporte */}
              <PhotoUploadField
                id="edit-photo-ine"
                label="4. Identificación Oficial (INE / Pasaporte)"
                description="Documento privado. Únicamente para control y validación de la empresa."
                isConfidential={true}
                value={editInePhotoUrl}
                onChange={setEditInePhotoUrl}
              />

              {/* 5. Licencia de Conducir */}
              <PhotoUploadField
                id="edit-photo-license"
                label="5. Licencia de Conducir Vigente"
                description="Documento privado. Únicamente para control y validación de la empresa."
                isConfidential={true}
                value={editLicensePhotoUrl}
                onChange={setEditLicensePhotoUrl}
              />
            </div>

            {profileSaved && (
              <p className="text-sm font-semibold text-green-700 bg-green-50 p-3 rounded-xl border border-green-200">
                ✓ Perfil de chofer y fotos guardadas correctamente. Tu número de WhatsApp y fotos públicas están sincronizados.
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
          units={state.units}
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
