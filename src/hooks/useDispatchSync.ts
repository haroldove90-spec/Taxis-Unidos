import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  sendSystemNotification,
  type AppNotification,
  type SoundType,
} from '../lib/notifications';
import type {
  AppFareSettings,
  DispatchState,
  PlaceLocation,
  Ride,
  RideStatus,
  TaxiUnit,
  UnitStatus,
} from '../types';
import { DEFAULT_FARE_SETTINGS } from '../types';

const LOCAL_STATE_KEY = 'taxis_unidos_local_dispatch_state';
const NOTIFICATIONS_STORAGE_KEY = 'taxis_unidos_app_notifications';
const SETTINGS_STORAGE_KEY = 'taxis_unidos_app_settings';

function loadSavedSettings(): AppFareSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        return {
          ...DEFAULT_FARE_SETTINGS,
          ...parsed,
        };
      }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_FARE_SETTINGS };
}

function createInitialUnits(): TaxiUnit[] {
  const now = Date.now();
  return [1, 2, 3, 4, 5, 6, 7].map((unitNumber) => ({
    unitNumber,
    driverName: unitNumber === 7 ? 'Haroldo Anguiano' : '',
    driverPhone: '5216567926915',
    plate: unitNumber === 7 ? 'TU-707' : `TU-${unitNumber}0${unitNumber}`,
    status: 'offline' as UnitStatus,
    location: null,
    activeRideId: null,
    availableSince: null,
    updatedAt: now,
  }));
}

function loadLocalState(): DispatchState {
  const savedSettings = loadSavedSettings();
  const defaultPhone = savedSettings.dispatchWhatsApp || '5216567926915';
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DispatchState>;
      if (Array.isArray(parsed.units) && parsed.units.length >= 6 && Array.isArray(parsed.rides)) {
        const hasUnit7 = parsed.units.some((u) => u.unitNumber === 7);
        const resolvedUnits = hasUnit7
          ? parsed.units.map((u) => ({
              ...u,
              driverPhone: u.driverPhone || defaultPhone,
              availableSince: u.availableSince ?? (u.status === 'available' ? u.updatedAt || Date.now() : null),
            }))
          : [
              ...parsed.units.map((u) => ({
                ...u,
                driverPhone: u.driverPhone || defaultPhone,
                availableSince: u.availableSince ?? (u.status === 'available' ? u.updatedAt || Date.now() : null),
              })),
              {
                unitNumber: 7,
                driverName: 'Haroldo Anguiano',
                driverPhone: defaultPhone,
                plate: 'TU-707',
                status: 'offline' as UnitStatus,
                location: null,
                activeRideId: null,
                availableSince: null,
                updatedAt: Date.now(),
              },
            ];
        return {
          units: resolvedUnits,
          rides: parsed.rides,
          settings: parsed.settings ? { ...savedSettings, ...parsed.settings } : savedSettings,
        };
      }
    }
  } catch {
    // ignore
  }
  return { units: createInitialUnits(), rides: [], settings: savedSettings };
}


function saveLocalState(next: DispatchState) {
  try {
    localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function loadSavedNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

interface SupabaseUnitRow {
  unit_number: number;
  driver_name: string;
  driver_phone: string;
  plate: string;
  status: string;
  lat: number | null;
  lng: number | null;
  heading: number | null;
  accuracy: number | null;
  active_ride_id: string | null;
  avatar_url?: string | null;
  taxi_photo_url?: string | null;
  plate_photo_url?: string | null;
  updated_at: string;
}

interface SupabaseRideRow {
  id: string;
  passenger_id: string;
  passenger_name: string;
  passenger_phone: string;
  origin_address: string;
  origin_lat: number;
  origin_lng: number;
  destination_address: string;
  destination_lat: number;
  destination_lng: number;
  distance_km: number;
  duration_min: number;
  estimated_fare: number;
  status: string;
  assigned_unit_number: number | null;
  driver_name: string | null;
  driver_phone: string | null;
  driver_avatar_url?: string | null;
  taxi_photo_url?: string | null;
  plate_photo_url?: string | null;
  rejected_by_units: number[] | null;
  created_at: string;
  accepted_at: string | null;
  arrived_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
}

function mapSupabaseUnit(row: SupabaseUnitRow): TaxiUnit {
  const updatedAtMs = new Date(row.updated_at).getTime() || Date.now();
  // Units that have not sent heartbeat/GPS in > 10 minutes are considered offline
  const isStale =
    (row.status === 'available' || row.status === 'busy') &&
    Date.now() - updatedAtMs > 10 * 60 * 1000;
  const resolvedStatus: UnitStatus = isStale ? 'offline' : ((row.status as UnitStatus) || 'offline');

  return {
    unitNumber: row.unit_number,
    driverName: row.driver_name || '',
    driverPhone: row.driver_phone || '5216567926915',
    plate: row.plate || `TU-${row.unit_number}0${row.unit_number}`,
    status: resolvedStatus,
    location:
      typeof row.lat === 'number' && typeof row.lng === 'number'
        ? {
            lat: row.lat,
            lng: row.lng,
            heading: row.heading,
            accuracy: row.accuracy,
            updatedAt: updatedAtMs,
          }
        : null,
    activeRideId: isStale ? null : row.active_ride_id || null,
    availableSince: resolvedStatus === 'available' ? updatedAtMs : null,
    updatedAt: updatedAtMs,
    avatarUrl: row.avatar_url || null,
    taxiPhotoUrl: row.taxi_photo_url || null,
    platePhotoUrl: row.plate_photo_url || null,
  };
}

function mapSupabaseRide(row: SupabaseRideRow): Ride {
  return {
    id: row.id,
    passengerId: row.passenger_id,
    passengerName: row.passenger_name,
    passengerPhone: row.passenger_phone,
    origin: {
      address: row.origin_address,
      lat: row.origin_lat,
      lng: row.origin_lng,
    },
    destination: {
      address: row.destination_address,
      lat: row.destination_lat,
      lng: row.destination_lng,
    },
    distanceKm: Number(row.distance_km) || 0,
    durationMin: Number(row.duration_min) || 0,
    estimatedFare: Number(row.estimated_fare) || 45,
    status: (row.status as RideStatus) || 'searching',
    assignedUnitNumber: row.assigned_unit_number,
    driverName: row.driver_name,
    driverPhone: row.driver_phone || (row.assigned_unit_number ? '5216567926915' : null),
    driverAvatarUrl: row.driver_avatar_url || null,
    taxiPhotoUrl: row.taxi_photo_url || null,
    platePhotoUrl: row.plate_photo_url || null,
    rejectedByUnits: Array.isArray(row.rejected_by_units) ? row.rejected_by_units : [],
    createdAt: new Date(row.created_at).getTime() || Date.now(),
    acceptedAt: row.accepted_at ? new Date(row.accepted_at).getTime() : null,
    arrivedAt: row.arrived_at ? new Date(row.arrived_at).getTime() : null,
    startedAt: row.started_at ? new Date(row.started_at).getTime() : null,
    completedAt: row.completed_at ? new Date(row.completed_at).getTime() : null,
    cancelledAt: row.cancelled_at ? new Date(row.cancelled_at).getTime() : null,
  };
}

interface SupabaseSettingsRow {
  id: string;
  base_fare: number;
  per_km: number;
  per_min: number;
  min_fare: number;
  currency: string;
  night_fare_enabled: boolean;
  night_start_hour: number;
  night_end_hour: number;
  night_multiplier: number;
  peak_multiplier: number;
  dispatch_whatsapp: string;
  updated_at: string;
}

function mapSupabaseSettings(row: SupabaseSettingsRow): AppFareSettings {
  return {
    baseFare: Number(row.base_fare) || DEFAULT_FARE_SETTINGS.baseFare,
    perKm: Number(row.per_km) || DEFAULT_FARE_SETTINGS.perKm,
    perMin: Number(row.per_min) || DEFAULT_FARE_SETTINGS.perMin,
    minFare: Number(row.min_fare) || DEFAULT_FARE_SETTINGS.minFare,
    currency: row.currency || DEFAULT_FARE_SETTINGS.currency,
    nightFareEnabled: row.night_fare_enabled ?? DEFAULT_FARE_SETTINGS.nightFareEnabled,
    nightStartHour: typeof row.night_start_hour === 'number' ? row.night_start_hour : DEFAULT_FARE_SETTINGS.nightStartHour,
    nightEndHour: typeof row.night_end_hour === 'number' ? row.night_end_hour : DEFAULT_FARE_SETTINGS.nightEndHour,
    nightMultiplier: Number(row.night_multiplier) || DEFAULT_FARE_SETTINGS.nightMultiplier,
    peakMultiplier: Number(row.peak_multiplier) || DEFAULT_FARE_SETTINGS.peakMultiplier,
    dispatchWhatsApp: row.dispatch_whatsapp || DEFAULT_FARE_SETTINGS.dispatchWhatsApp,
    updatedAt: new Date(row.updated_at).getTime() || Date.now(),
  };
}

export function useDispatchSync() {
  const [state, setState] = useState<DispatchState>(() => loadLocalState());
  const [isConnected, setIsConnected] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    loadSavedNotifications()
  );
  const [toastNotification, setToastNotification] = useState<AppNotification | null>(null);

  const stateRef = useRef<DispatchState>(state);
  stateRef.current = state;

  const previousRidesRef = useRef<Map<string, RideStatus>>(new Map());
  const realtimeChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const triggerNotification = useCallback(
    (
      title: string,
      body: string,
      type: SoundType,
      role: 'passenger' | 'driver' | 'all'
    ) => {
      const item: AppNotification = {
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        type,
        role,
        timestamp: Date.now(),
        read: false,
      };

      setNotifications((prev) => {
        const next = [item, ...prev].slice(0, 50);
        try {
          localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });

      setToastNotification(item);
      sendSystemNotification(title, body, type);
    },
    []
  );

  const dismissToast = useCallback(() => {
    setToastNotification(null);
  }, []);

  const commitState = useCallback((next: DispatchState) => {
    stateRef.current = next;
    setState(next);
    saveLocalState(next);
  }, []);

  // Fetch state from Supabase (or fallback to local / Express server)
  const fetchState = useCallback(async () => {
    if (!isSupabaseConfigured) return;

    try {
      const [unitsRes, ridesRes, settingsRes] = await Promise.all([
        supabase.from('units').select('*').order('unit_number', { ascending: true }),
        supabase.from('rides').select('*').order('created_at', { ascending: false }).limit(60),
        supabase.from('app_settings').select('*').eq('id', 'default').maybeSingle(),
      ]);

      const currentSettings = stateRef.current.settings;
      let resolvedSettings = currentSettings;
      if (settingsRes && !settingsRes.error && settingsRes.data) {
        resolvedSettings = mapSupabaseSettings(settingsRes.data as SupabaseSettingsRow);
        try {
          localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(resolvedSettings));
        } catch {
          // ignore
        }
      }

      if (!unitsRes.error && unitsRes.data && unitsRes.data.length > 0) {
        const units = (unitsRes.data as SupabaseUnitRow[]).map(mapSupabaseUnit);
        const rides = (ridesRes.data as SupabaseRideRow[] || []).map(mapSupabaseRide);
        commitState({ units, rides, settings: resolvedSettings });
        setIsConnected(true);
        return;
      } else if (resolvedSettings !== currentSettings) {
        commitState({ ...stateRef.current, settings: resolvedSettings });
      }
    } catch (err) {
      console.warn('Supabase fetch failed, falling back to local sync:', err);
    }
  }, [commitState]);

  // Real-time listener via Supabase Realtime Channels
  useEffect(() => {
    void fetchState();

    if (!isSupabaseConfigured) return;

    const channel = supabase
      .channel('taxis-unidos-realtime-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'units' },
        (payload) => {
          if (!payload.new || typeof (payload.new as { unit_number?: unknown }).unit_number !== 'number') {
            return;
          }
          const updated = mapSupabaseUnit(payload.new as SupabaseUnitRow);
          const nextUnits = stateRef.current.units.map((u) =>
            u.unitNumber === updated.unitNumber ? updated : u
          );
          commitState({ ...stateRef.current, units: nextUnits });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_settings' },
        (payload) => {
          if (!payload.new) return;
          const updatedSettings = mapSupabaseSettings(payload.new as SupabaseSettingsRow);
          try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updatedSettings));
          } catch {
            // ignore
          }
          commitState({ ...stateRef.current, settings: updatedSettings });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rides' },
        (payload) => {
          if (!payload.new || typeof (payload.new as { id?: unknown }).id !== 'string') {
            return;
          }
          const updatedRide = mapSupabaseRide(payload.new as SupabaseRideRow);
          const prevStatus = previousRidesRef.current.get(updatedRide.id);
          previousRidesRef.current.set(updatedRide.id, updatedRide.status);

          // Trigger Sound Beep & Popup Notifications on State Changes!
          if (payload.eventType === 'INSERT' && updatedRide.status === 'searching') {
            triggerNotification(
              '¡Nueva Solicitud de Viaje!',
              `${updatedRide.passengerName} solicita taxi desde ${updatedRide.origin.address}. Tarifa: $${updatedRide.estimatedFare} MXN`,
              'new_request',
              'driver'
            );
          } else if (payload.eventType === 'UPDATE' && prevStatus !== updatedRide.status) {
            if (updatedRide.status === 'en_route') {
              triggerNotification(
                '¡Taxi Asignado en Camino!',
                `Unidad ${updatedRide.assignedUnitNumber} (${updatedRide.driverName}) va en camino por ti.`,
                'trip_accepted',
                'passenger'
              );
            } else if (updatedRide.status === 'arrived') {
              triggerNotification(
                '¡Tu taxi ha llegado!',
                `La Unidad ${updatedRide.assignedUnitNumber} está esperando afuera de tu domicilio.`,
                'driver_arrived',
                'passenger'
              );
            } else if (updatedRide.status === 'in_progress') {
              triggerNotification(
                'Viaje iniciado',
                `En camino a tu destino: ${updatedRide.destination.address}`,
                'trip_started',
                'passenger'
              );
            } else if (updatedRide.status === 'completed') {
              triggerNotification(
                'Viaje finalizado',
                `Llegaste a tu destino. Total en efectivo: $${updatedRide.estimatedFare} MXN. ¡Buen viaje!`,
                'trip_completed',
                'all'
              );
            } else if (updatedRide.status === 'cancelled') {
              triggerNotification(
                'Viaje cancelado',
                `El viaje con ${updatedRide.passengerName} fue cancelado.`,
                'trip_cancelled',
                'all'
              );
            }
          }

          const existingIndex = stateRef.current.rides.findIndex((r) => r.id === updatedRide.id);
          const nextRides =
            existingIndex >= 0
              ? stateRef.current.rides.map((r) => (r.id === updatedRide.id ? updatedRide : r))
              : [updatedRide, ...stateRef.current.rides].slice(0, 80);

          commitState({ ...stateRef.current, rides: nextRides });
        }
      )
      .on(
        'broadcast',
        { event: 'ride_payment_confirmed' },
        (payload) => {
          if (!payload.payload) return;
          const { passengerName, fare, unitNumber } = payload.payload as {
            passengerName: string;
            fare: number;
            unitNumber?: number | null;
          };
          triggerNotification(
            '💵 ¡Viaje Pagado en Efectivo!',
            `El cliente ${passengerName} confirmó el pago de $${fare} MXN en efectivo${
              unitNumber ? ` (Unidad ${unitNumber})` : ''
            }. ¡Cobro completado con éxito!`,
            'trip_completed',
            'driver'
          );
        }
      )
      .subscribe((status) => {
        setIsConnected(status === 'SUBSCRIBED');
      });

    realtimeChannelRef.current = channel;

    return () => {
      realtimeChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [fetchState, commitState, triggerNotification]);

  // Driver registers session (Unidades 1 a 10)
  const registerDriverSession = useCallback(
    async (
      unitNumber: number,
      driverName: string,
      driverPhone: string,
      status?: UnitStatus,
      plate?: string,
      photos?: {
        avatarUrl?: string;
        taxiPhotoUrl?: string;
        platePhotoUrl?: string;
      }
    ) => {
      const now = Date.now();
      const resolvedStatus: UnitStatus = status || 'available';

      // 1. Optimistic local state update
      const effectivePhone = driverPhone?.trim() || '5216567926915';
      const nextUnits = stateRef.current.units.map((u) => {
        if (u.unitNumber !== unitNumber) return u;
        return {
          ...u,
          driverName: driverName || u.driverName,
          driverPhone: effectivePhone,
          plate: plate || u.plate,
          avatarUrl: photos?.avatarUrl !== undefined ? photos.avatarUrl : u.avatarUrl,
          taxiPhotoUrl: photos?.taxiPhotoUrl !== undefined ? photos.taxiPhotoUrl : u.taxiPhotoUrl,
          platePhotoUrl: photos?.platePhotoUrl !== undefined ? photos.platePhotoUrl : u.platePhotoUrl,
          status: resolvedStatus,
          availableSince: resolvedStatus === 'available' ? (u.availableSince ?? now) : null,
          updatedAt: now,
        };
      });
      commitState({ ...stateRef.current, units: nextUnits });

      // 2. Persist to Supabase
      if (isSupabaseConfigured) {
        try {
          const unitPayload: Record<string, unknown> = {
            unit_number: unitNumber,
            driver_name: driverName,
            driver_phone: effectivePhone,
            status: resolvedStatus,
            plate: plate || (unitNumber === 7 ? 'TU-707' : `TU-${unitNumber}0${unitNumber}`),
            updated_at: new Date().toISOString(),
          };
          if (photos?.avatarUrl) unitPayload.avatar_url = photos.avatarUrl;
          if (photos?.taxiPhotoUrl) unitPayload.taxi_photo_url = photos.taxiPhotoUrl;
          if (photos?.platePhotoUrl) unitPayload.plate_photo_url = photos.platePhotoUrl;

          await supabase.from('units').upsert(unitPayload);
        } catch (err) {
          console.warn('Could not upsert unit to Supabase:', err);
        }
      }
    },
    [commitState]
  );

  // Driver updates profile (Name, WhatsApp Phone, Plate, Photos & Documents)
  const updateDriverProfile = useCallback(
    async (
      unitNumber: number,
      driverName: string,
      driverPhone: string,
      plate?: string,
      photos?: {
        avatarUrl?: string;
        taxiPhotoUrl?: string;
        platePhotoUrl?: string;
        inePhotoUrl?: string;
        licensePhotoUrl?: string;
      }
    ) => {
      const now = Date.now();
      const nextUnits = stateRef.current.units.map((u) => {
        if (u.unitNumber !== unitNumber) return u;
        return {
          ...u,
          driverName,
          driverPhone,
          plate: plate || u.plate,
          avatarUrl: photos?.avatarUrl !== undefined ? photos.avatarUrl : u.avatarUrl,
          taxiPhotoUrl: photos?.taxiPhotoUrl !== undefined ? photos.taxiPhotoUrl : u.taxiPhotoUrl,
          platePhotoUrl: photos?.platePhotoUrl !== undefined ? photos.platePhotoUrl : u.platePhotoUrl,
          updatedAt: now,
        };
      });
      commitState({ ...stateRef.current, units: nextUnits });

      if (isSupabaseConfigured) {
        try {
          const unitUpdates: Record<string, unknown> = {
            driver_name: driverName,
            driver_phone: driverPhone,
            updated_at: new Date().toISOString(),
          };
          if (plate) unitUpdates.plate = plate;
          if (photos?.avatarUrl !== undefined) unitUpdates.avatar_url = photos.avatarUrl;
          if (photos?.taxiPhotoUrl !== undefined) unitUpdates.taxi_photo_url = photos.taxiPhotoUrl;
          if (photos?.platePhotoUrl !== undefined) unitUpdates.plate_photo_url = photos.platePhotoUrl;

          const accountUpdates: Record<string, unknown> = {
            full_name: driverName,
            whatsapp_phone: driverPhone,
            updated_at: new Date().toISOString(),
          };
          if (plate) accountUpdates.plate = plate;
          if (photos?.avatarUrl !== undefined) accountUpdates.avatar_url = photos.avatarUrl;
          if (photos?.taxiPhotoUrl !== undefined) accountUpdates.taxi_photo_url = photos.taxiPhotoUrl;
          if (photos?.platePhotoUrl !== undefined) accountUpdates.plate_photo_url = photos.platePhotoUrl;
          if (photos?.inePhotoUrl !== undefined) accountUpdates.ine_photo_url = photos.inePhotoUrl;
          if (photos?.licensePhotoUrl !== undefined) accountUpdates.license_photo_url = photos.licensePhotoUrl;

          await Promise.all([
            supabase.from('units').update(unitUpdates).eq('unit_number', unitNumber),
            supabase.from('driver_accounts').update(accountUpdates).eq('unit_number', unitNumber),
          ]);
        } catch (err) {
          console.warn('Could not update driver profile in Supabase:', err);
        }
      }
    },
    [commitState]
  );


  // Driver toggles status (Disponible / Ocupado / Offline)
  const setUnitStatus = useCallback(
    async (unitNumber: number, status: UnitStatus): Promise<void> => {
      const now = Date.now();
      const nextUnits = stateRef.current.units.map((u) => {
        if (u.unitNumber !== unitNumber) return u;
        const availableSince =
          status === 'available'
            ? u.status === 'available'
              ? u.availableSince ?? now
              : now
            : null;
        return { ...u, status, availableSince, updatedAt: now };
      });
      commitState({ ...stateRef.current, units: nextUnits });

      if (isSupabaseConfigured) {
        try {
          await supabase.from('units').update({
            status,
            updated_at: new Date().toISOString(),
          }).eq('unit_number', unitNumber);
        } catch (err) {
          console.warn('Could not update status to Supabase:', err);
        }
      }
    },
    [commitState]
  );

  // Driver sends live GPS coordinates
  const sendDriverLocation = useCallback(
    async (
      unitNumber: number,
      lat: number,
      lng: number,
      heading?: number | null,
      accuracy?: number | null
    ) => {
      const loc = {
        lat,
        lng,
        heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : null,
        accuracy: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
        updatedAt: Date.now(),
      };

      const nextUnits = stateRef.current.units.map((u) =>
        u.unitNumber === unitNumber ? { ...u, location: loc, updatedAt: loc.updatedAt } : u
      );
      commitState({ ...stateRef.current, units: nextUnits });

      if (isSupabaseConfigured) {
        try {
          await supabase.from('units').update({
            lat,
            lng,
            heading: loc.heading,
            accuracy: loc.accuracy,
            updated_at: new Date().toISOString(),
          }).eq('unit_number', unitNumber);
        } catch {
          // ignore transient throttle
        }
      }
    },
    [commitState]
  );

  // Passenger creates ride request
  const createRide = useCallback(
    async (payload: {
      passengerId: string;
      passengerName: string;
      passengerPhone: string;
      origin: PlaceLocation;
      destination: PlaceLocation;
      distanceKm: number;
      durationMin: number;
      estimatedFare: number;
    }): Promise<Ride> => {
      const rideId = `ride_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const newRide: Ride = {
        id: rideId,
        passengerId: payload.passengerId,
        passengerName: payload.passengerName,
        passengerPhone: payload.passengerPhone,
        origin: payload.origin,
        destination: payload.destination,
        distanceKm: payload.distanceKm,
        durationMin: payload.durationMin,
        estimatedFare: payload.estimatedFare,
        status: 'searching',
        assignedUnitNumber: null,
        driverName: null,
        driverPhone: null,
        rejectedByUnits: [],
        createdAt: Date.now(),
        acceptedAt: null,
        arrivedAt: null,
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
      };

      // 1. Optimistic local state
      commitState({
        ...stateRef.current,
        rides: [newRide, ...stateRef.current.rides].slice(0, 80),
      });

      // 2. Insert into Supabase
      if (isSupabaseConfigured) {
        try {
          const { error } = await supabase.from('rides').insert({
            id: newRide.id,
            passenger_id: newRide.passengerId,
            passenger_name: newRide.passengerName,
            passenger_phone: newRide.passengerPhone,
            origin_address: newRide.origin.address,
            origin_lat: newRide.origin.lat,
            origin_lng: newRide.origin.lng,
            destination_address: newRide.destination.address,
            destination_lat: newRide.destination.lat,
            destination_lng: newRide.destination.lng,
            distance_km: newRide.distanceKm,
            duration_min: newRide.durationMin,
            estimated_fare: newRide.estimatedFare,
            status: 'searching',
            rejected_by_units: [],
            created_at: new Date().toISOString(),
          });

          if (error) {
            console.warn('Supabase ride insert note (verify table created via SQL editor):', error);
          }
        } catch (err) {
          console.warn('Could not insert ride to Supabase:', err);
        }
      }

      return newRide;
    },
    [commitState]
  );

  // Driver accepts searching ride
  const acceptRide = useCallback(
    async (rideId: string, unitNumber: number, driverName: string, driverPhone: string) => {
      const now = Date.now();
      const effectivePhone = driverPhone?.trim() || '5216567926915';
      const matchingUnit = stateRef.current.units.find((u) => u.unitNumber === unitNumber);
      const driverAvatarUrl = matchingUnit?.avatarUrl || null;
      const taxiPhotoUrl = matchingUnit?.taxiPhotoUrl || null;
      const platePhotoUrl = matchingUnit?.platePhotoUrl || null;

      let accepted: Ride | null = null;

      const nextRides = stateRef.current.rides.map((r) => {
        if (r.id !== rideId) return r;
        accepted = {
          ...r,
          status: 'en_route',
          assignedUnitNumber: unitNumber,
          driverName,
          driverPhone: effectivePhone,
          driverAvatarUrl,
          taxiPhotoUrl,
          platePhotoUrl,
          acceptedAt: now,
        };
        return accepted;
      });

      const nextUnits = stateRef.current.units.map((u) =>
        u.unitNumber === unitNumber
          ? {
              ...u,
              driverName,
              driverPhone: effectivePhone,
              status: 'busy' as UnitStatus,
              activeRideId: rideId,
              availableSince: null,
              updatedAt: now,
            }
          : u
      );

      commitState({ ...stateRef.current, units: nextUnits, rides: nextRides });

      if (isSupabaseConfigured) {
        try {
          await Promise.all([
            supabase.from('rides').update({
              status: 'en_route',
              assigned_unit_number: unitNumber,
              driver_name: driverName,
              driver_phone: effectivePhone,
              driver_avatar_url: driverAvatarUrl || '',
              taxi_photo_url: taxiPhotoUrl || '',
              plate_photo_url: platePhotoUrl || '',
              accepted_at: new Date().toISOString(),
            }).eq('id', rideId),
            supabase.from('units').update({
              status: 'busy',
              active_ride_id: rideId,
              driver_name: driverName,
              driver_phone: effectivePhone,
              updated_at: new Date().toISOString(),
            }).eq('unit_number', unitNumber),
          ]);
        } catch (err) {
          console.warn('Could not accept ride in Supabase:', err);
        }
      }

      if (!accepted) throw new Error('Viaje no encontrado');
      return accepted;
    },
    [commitState]
  );

  // Driver rejects ride
  const rejectRide = useCallback(
    async (rideId: string, unitNumber: number) => {
      const nextRides = stateRef.current.rides.map((r) =>
        r.id === rideId && !r.rejectedByUnits.includes(unitNumber)
          ? { ...r, rejectedByUnits: [...r.rejectedByUnits, unitNumber] }
          : r
      );
      commitState({ ...stateRef.current, rides: nextRides });

      if (isSupabaseConfigured) {
        try {
          const target = nextRides.find((r) => r.id === rideId);
          if (target) {
            await supabase
              .from('rides')
              .update({ rejected_by_units: target.rejectedByUnits })
              .eq('id', rideId);
          }
        } catch {
          // ignore
        }
      }
    },
    [commitState]
  );

  // Driver advances trip status (arrived -> in_progress -> completed)
  const updateRideStatus = useCallback(
    async (rideId: string, unitNumber: number, status: RideStatus) => {
      const now = Date.now();
      let updated: Ride | null = null;

      const nextRides = stateRef.current.rides.map((r) => {
        if (r.id !== rideId) return r;
        updated = {
          ...r,
          status,
          arrivedAt: status === 'arrived' ? now : r.arrivedAt,
          startedAt: status === 'in_progress' ? now : r.startedAt,
          completedAt: status === 'completed' ? now : r.completedAt,
        };
        return updated;
      });

      const nextUnits =
        status === 'completed'
          ? stateRef.current.units.map((u) =>
              u.unitNumber === unitNumber && u.activeRideId === rideId
                ? {
                    ...u,
                    activeRideId: null,
                    status: 'available' as UnitStatus,
                    availableSince: now,
                    updatedAt: now,
                  }
                : u
            )
          : stateRef.current.units;

      commitState({ ...stateRef.current, units: nextUnits, rides: nextRides });

      if (isSupabaseConfigured) {
        try {
          const updates: Record<string, unknown> = { status };
          if (status === 'arrived') updates.arrived_at = new Date().toISOString();
          if (status === 'in_progress') updates.started_at = new Date().toISOString();
          if (status === 'completed') updates.completed_at = new Date().toISOString();

          await supabase.from('rides').update(updates).eq('id', rideId);

          if (status === 'completed') {
            await supabase.from('units').update({
              active_ride_id: null,
              status: 'available',
              updated_at: new Date().toISOString(),
            }).eq('unit_number', unitNumber);
          }
        } catch (err) {
          console.warn('Could not update ride status in Supabase:', err);
        }
      }

      if (!updated) throw new Error('Viaje no encontrado');
      return updated;
    },
    [commitState]
  );

  // Passenger cancels ride
  const cancelRide = useCallback(
    async (rideId: string) => {
      const now = Date.now();
      let cancelled: Ride | null = null;

      const nextRides = stateRef.current.rides.map((r) => {
        if (r.id !== rideId) return r;
        cancelled = { ...r, status: 'cancelled', cancelledAt: now };
        return cancelled;
      });

      const assignedUnit = cancelled ? (cancelled as Ride).assignedUnitNumber : null;
      const nextUnits = assignedUnit
        ? stateRef.current.units.map((u) =>
            u.unitNumber === assignedUnit
              ? { ...u, activeRideId: null, status: 'available' as UnitStatus, updatedAt: now }
              : u
          )
        : stateRef.current.units;

      commitState({ ...stateRef.current, units: nextUnits, rides: nextRides });

      if (isSupabaseConfigured) {
        try {
          await supabase.from('rides').update({
            status: 'cancelled',
            cancelled_at: new Date().toISOString(),
          }).eq('id', rideId);

          if (assignedUnit) {
            await supabase.from('units').update({
              active_ride_id: null,
              status: 'available',
              updated_at: new Date().toISOString(),
            }).eq('unit_number', assignedUnit);
          }
        } catch (err) {
          console.warn('Could not cancel ride in Supabase:', err);
        }
      }

      if (!cancelled) throw new Error('Viaje no encontrado');
      return cancelled;
    },
    [commitState]
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      try {
        localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    try {
      localStorage.removeItem(NOTIFICATIONS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const updateAppSettings = useCallback(
    async (patch: Partial<AppFareSettings>): Promise<AppFareSettings> => {
      const updated: AppFareSettings = {
        ...stateRef.current.settings,
        ...patch,
        updatedAt: Date.now(),
      };

      // 1. Optimistic commit and local storage save
      commitState({ ...stateRef.current, settings: updated });
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }

      // 2. Supabase upsert
      if (isSupabaseConfigured) {
        try {
          const { error } = await supabase.from('app_settings').upsert({
            id: 'default',
            base_fare: updated.baseFare,
            per_km: updated.perKm,
            per_min: updated.perMin,
            min_fare: updated.minFare,
            currency: updated.currency,
            night_fare_enabled: updated.nightFareEnabled,
            night_start_hour: updated.nightStartHour,
            night_end_hour: updated.nightEndHour,
            night_multiplier: updated.nightMultiplier,
            peak_multiplier: updated.peakMultiplier,
            dispatch_whatsapp: updated.dispatchWhatsApp,
            updated_at: new Date().toISOString(),
          });
          if (error) {
            console.warn('Supabase app_settings upsert error:', error);
          }
        } catch (err) {
          console.warn('Supabase app_settings upsert exception:', err);
        }
      }

      return updated;
    },
    [commitState]
  );

  // Confirm ride payment (notifies both passenger and driver across devices)
  const confirmRidePayment = useCallback(
    (rideId: string, passengerName: string, fare: number, unitNumber?: number | null) => {
      // 1. Notify Passenger
      triggerNotification(
        '¡Gracias por su preferencia!',
        `Tu viaje con Grupo Taxis Unidos ha concluido. Has pagado $${fare} MXN en efectivo. ¡Fue un placer atenderte!`,
        'trip_completed',
        'passenger'
      );

      // 2. Notify Driver
      triggerNotification(
        '💵 ¡Viaje Pagado en Efectivo!',
        `El cliente ${passengerName} confirmó el pago de $${fare} MXN en efectivo${
          unitNumber ? ` (Unidad ${unitNumber})` : ''
        }. ¡Cobro completado con éxito!`,
        'trip_completed',
        'driver'
      );

      // 3. Broadcast to all other devices in real-time via Supabase channel
      if (isSupabaseConfigured && realtimeChannelRef.current) {
        void realtimeChannelRef.current.send({
          type: 'broadcast',
          event: 'ride_payment_confirmed',
          payload: {
            rideId,
            passengerName,
            fare,
            unitNumber,
          },
        });
      }

      // 4. Server-side API notification
      void fetch(`/api/rides/${rideId}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passengerName, fare, unitNumber }),
      }).catch(() => {});
    },
    [triggerNotification]
  );

  return {
    state,
    isConnected,
    notifications,
    unreadCount,
    toastNotification,
    dismissToast,
    markAllAsRead,
    clearNotifications,
    refresh: fetchState,
    registerDriverSession,
    updateDriverProfile,
    setUnitStatus,
    sendDriverLocation,
    createRide,
    acceptRide,
    rejectRide,
    updateRideStatus,
    cancelRide,
    updateAppSettings,
    confirmRidePayment,
    pushNotification: triggerNotification,
  };
}
