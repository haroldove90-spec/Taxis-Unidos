import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DispatchState,
  PlaceLocation,
  Ride,
  RideStatus,
  TaxiUnit,
  UnitStatus,
} from '../types';

const LOCAL_STATE_KEY = 'taxis_unidos_local_dispatch_state';
const SYNC_CHANNEL_NAME = 'taxis_unidos_realtime_channel';

function createInitialUnits(): TaxiUnit[] {
  const now = Date.now();
  return [1, 2, 3, 4, 5, 6].map((unitNumber) => ({
    unitNumber,
    driverName: '',
    driverPhone: '',
    plate: `TU-${unitNumber}0${unitNumber}`,
    status: 'offline' as UnitStatus,
    location: null,
    activeRideId: null,
    updatedAt: now,
  }));
}

function loadLocalState(): DispatchState {
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DispatchState>;
      if (Array.isArray(parsed.units) && parsed.units.length === 6 && Array.isArray(parsed.rides)) {
        return { units: parsed.units, rides: parsed.rides };
      }
    }
  } catch {
    // ignore corrupted local cache
  }
  return { units: createInitialUnits(), rides: [] };
}

function saveLocalState(next: DispatchState) {
  try {
    localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

async function safeParseJson(res: Response): Promise<{ ok: boolean; isJson: boolean; data: Record<string, unknown> | null }> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  const trimmed = text.trim();
  if (!contentType.includes('application/json') && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return { ok: false, isJson: false, data: null };
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    return { ok: res.ok, isJson: true, data: parsed };
  } catch {
    return { ok: false, isJson: false, data: null };
  }
}

export function useDispatchSync() {
  const [state, setState] = useState<DispatchState>(() => loadLocalState());
  const [isConnected, setIsConnected] = useState(false);

  const stateRef = useRef<DispatchState>(state);
  stateRef.current = state;

  const wsRef = useRef<WebSocket | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const commitState = useCallback((next: DispatchState, broadcastLocally = false) => {
    stateRef.current = next;
    setState(next);
    saveLocalState(next);
    if (broadcastLocally) {
      try {
        channelRef.current?.postMessage({ type: 'state:sync', data: next });
      } catch {
        // ignore closed channel
      }
    }
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      const parsed = await safeParseJson(res);
      if (parsed.ok && parsed.isJson && parsed.data) {
        const data = parsed.data as unknown as DispatchState;
        if (Array.isArray(data.units) && data.units.length === 6) {
          commitState(data, false);
        }
      }
    } catch {
      // Keep local state if server is temporarily unreachable
    }
  }, [commitState]);

  useEffect(() => {
    void fetchState();

    // Multi-tab fallback sync via BroadcastChannel + storage event
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channelRef.current = ch;
      ch.onmessage = (event) => {
        const msg = event.data as { type?: string; data?: DispatchState };
        if (msg?.type === 'state:sync' && msg.data) {
          stateRef.current = msg.data;
          setState(msg.data);
          saveLocalState(msg.data);
        }
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_STATE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as DispatchState;
          if (Array.isArray(parsed.units) && parsed.units.length === 6) {
            stateRef.current = parsed;
            setState(parsed);
          }
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);

    // Primary real-time WebSocket connection to server.ts
    let unmounted = false;
    let attempt = 0;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setIsConnected(true);
        };

        ws.onmessage = (event) => {
          try {
            const message = JSON.parse(String(event.data)) as {
              type?: string;
              data?: DispatchState;
            };
            if (message.type === 'state:sync' && message.data) {
              commitState(message.data, false);
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          setIsConnected(false);
          if (unmounted) return;
          const delay = Math.min(1500 * Math.pow(1.6, attempt), 12000);
          attempt += 1;
          reconnectTimerRef.current = window.setTimeout(() => {
            void fetchState();
            connect();
          }, delay);
        };

        ws.onerror = () => {
          // Browser will automatically emit onclose after onerror
        };
      } catch {
        setIsConnected(false);
      }
    };

    connect();

    return () => {
      unmounted = true;
      window.removeEventListener('storage', onStorage);
      channelRef.current?.close();
      channelRef.current = null;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [fetchState, commitState]);

  const registerDriverSession = useCallback(
    async (
      unitNumber: number,
      driverName: string,
      driverPhone: string,
      status?: UnitStatus
    ) => {
      try {
        const res = await fetch(`/api/units/${unitNumber}/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ driverName, driverPhone, status }),
        });
        const parsed = await safeParseJson(res);
        if (parsed.isJson) {
          if (!parsed.ok) {
            throw new Error(String(parsed.data?.error || 'No se pudo iniciar sesión en la unidad.'));
          }
          if (parsed.data?.state) {
            commitState(parsed.data.state as DispatchState, true);
          }
          return parsed.data;
        }
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('No se pudo')) {
          throw err;
        }
        // Fallback below if /api is unavailable (e.g., static preview or offline PWA)
      }

      const now = Date.now();
      const nextUnits = stateRef.current.units.map((u) => {
        if (u.unitNumber !== unitNumber) return u;
        const resolvedStatus: UnitStatus = u.activeRideId
          ? 'busy'
          : status || (u.status === 'offline' ? 'available' : u.status);
        return {
          ...u,
          driverName,
          driverPhone,
          status: resolvedStatus,
          updatedAt: now,
        };
      });
      const nextState: DispatchState = { ...stateRef.current, units: nextUnits };
      commitState(nextState, true);
      return { unit: nextUnits.find((u) => u.unitNumber === unitNumber), state: nextState };
    },
    [commitState]
  );

  const setUnitStatus = useCallback(
    async (unitNumber: number, status: UnitStatus): Promise<void> => {
      try {
        const res = await fetch(`/api/units/${unitNumber}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        });
        const parsed = await safeParseJson(res);
        if (parsed.isJson) {
          if (!parsed.ok) {
            throw new Error(String(parsed.data?.error || 'No se pudo actualizar el estado de la unidad.'));
          }
          const updatedUnit = parsed.data?.unit as TaxiUnit | undefined;
          if (updatedUnit) {
            const nextUnits = stateRef.current.units.map((u) =>
              u.unitNumber === unitNumber ? updatedUnit : u
            );
            commitState({ ...stateRef.current, units: nextUnits }, true);
          }
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('Finaliza tu viaje')) {
          throw err;
        }
      }

      const nextUnits = stateRef.current.units.map((u) =>
        u.unitNumber === unitNumber ? { ...u, status, updatedAt: Date.now() } : u
      );
      commitState({ ...stateRef.current, units: nextUnits }, true);
    },
    [commitState]
  );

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

      // Optimistically update local state so driver sees unit pin immediately
      const nextUnits = stateRef.current.units.map((u) =>
        u.unitNumber === unitNumber ? { ...u, location: loc, updatedAt: loc.updatedAt } : u
      );
      commitState({ ...stateRef.current, units: nextUnits }, true);

      try {
        await fetch(`/api/units/${unitNumber}/location`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat, lng, heading: loc.heading, accuracy: loc.accuracy }),
        });
      } catch {
        // Optimistic local broadcast already applied
      }
    },
    [commitState]
  );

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
      try {
        const res = await fetch('/api/rides', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const parsed = await safeParseJson(res);
        if (parsed.isJson) {
          if (!parsed.ok) {
            throw new Error(String(parsed.data?.error || 'No se pudo solicitar el viaje.'));
          }
          const created = parsed.data?.ride as Ride;
          const exists = stateRef.current.rides.some((r) => r.id === created.id);
          if (!exists) {
            commitState(
              { ...stateRef.current, rides: [created, ...stateRef.current.rides].slice(0, 120) },
              true
            );
          }
          return created;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('viaje activo')) {
          throw err;
        }
      }

      const fallbackRide: Ride = {
        id: `ride_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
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
      commitState(
        { ...stateRef.current, rides: [fallbackRide, ...stateRef.current.rides].slice(0, 120) },
        true
      );
      return fallbackRide;
    },
    [commitState]
  );

  const acceptRide = useCallback(
    async (rideId: string, unitNumber: number, driverName: string, driverPhone: string) => {
      try {
        const res = await fetch(`/api/rides/${rideId}/accept`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ unitNumber, driverName, driverPhone }),
        });
        const parsed = await safeParseJson(res);
        if (parsed.isJson) {
          if (!parsed.ok) {
            throw new Error(String(parsed.data?.error || 'No se pudo aceptar el viaje.'));
          }
          const updatedRide = parsed.data?.ride as Ride;
          const updatedUnit = parsed.data?.unit as TaxiUnit | undefined;
          commitState(
            {
              units: updatedUnit
                ? stateRef.current.units.map((u) =>
                    u.unitNumber === unitNumber ? updatedUnit : u
                  )
                : stateRef.current.units,
              rides: stateRef.current.rides.map((r) => (r.id === rideId ? updatedRide : r)),
            },
            true
          );
          return updatedRide;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('ya fue tomado')) {
          throw err;
        }
      }

      const now = Date.now();
      let acceptedRide: Ride | null = null;
      const nextRides = stateRef.current.rides.map((r) => {
        if (r.id !== rideId) return r;
        acceptedRide = {
          ...r,
          status: 'en_route',
          assignedUnitNumber: unitNumber,
          driverName,
          driverPhone,
          acceptedAt: now,
        };
        return acceptedRide;
      });
      const nextUnits = stateRef.current.units.map((u) =>
        u.unitNumber === unitNumber
          ? { ...u, driverName, driverPhone, status: 'busy' as UnitStatus, activeRideId: rideId, updatedAt: now }
          : u
      );
      commitState({ units: nextUnits, rides: nextRides }, true);
      if (!acceptedRide) throw new Error('Viaje no encontrado.');
      return acceptedRide;
    },
    [commitState]
  );

  const rejectRide = useCallback(
    async (rideId: string, unitNumber: number) => {
      try {
        const res = await fetch(`/api/rides/${rideId}/reject`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ unitNumber }),
        });
        const parsed = await safeParseJson(res);
        if (parsed.isJson && parsed.ok && parsed.data?.ride) {
          const updated = parsed.data.ride as Ride;
          commitState(
            {
              ...stateRef.current,
              rides: stateRef.current.rides.map((r) => (r.id === rideId ? updated : r)),
            },
            true
          );
          return;
        }
      } catch {
        // fallback locally
      }

      const nextRides = stateRef.current.rides.map((r) =>
        r.id === rideId && !r.rejectedByUnits.includes(unitNumber)
          ? { ...r, rejectedByUnits: [...r.rejectedByUnits, unitNumber] }
          : r
      );
      commitState({ ...stateRef.current, rides: nextRides }, true);
    },
    [commitState]
  );

  const updateRideStatus = useCallback(
    async (rideId: string, unitNumber: number, status: RideStatus) => {
      try {
        const res = await fetch(`/api/rides/${rideId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ unitNumber, status }),
        });
        const parsed = await safeParseJson(res);
        if (parsed.isJson) {
          if (!parsed.ok) {
            throw new Error(String(parsed.data?.error || 'No se pudo actualizar el estado del viaje.'));
          }
          const updatedRide = parsed.data?.ride as Ride;
          const nextUnits =
            status === 'completed'
              ? stateRef.current.units.map((u) =>
                  u.unitNumber === unitNumber && u.activeRideId === rideId
                    ? { ...u, activeRideId: null, status: 'available' as UnitStatus, updatedAt: Date.now() }
                    : u
                )
              : stateRef.current.units;
          commitState(
            {
              units: nextUnits,
              rides: stateRef.current.rides.map((r) => (r.id === rideId ? updatedRide : r)),
            },
            true
          );
          return updatedRide;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('Transición')) {
          throw err;
        }
      }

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
                ? { ...u, activeRideId: null, status: 'available' as UnitStatus, updatedAt: now }
                : u
            )
          : stateRef.current.units;
      commitState({ units: nextUnits, rides: nextRides }, true);
      if (!updated) throw new Error('Viaje no encontrado.');
      return updated;
    },
    [commitState]
  );

  const cancelRide = useCallback(
    async (rideId: string) => {
      try {
        const res = await fetch(`/api/rides/${rideId}/cancel`, {
          method: 'POST',
        });
        const parsed = await safeParseJson(res);
        if (parsed.isJson) {
          if (!parsed.ok) {
            throw new Error(String(parsed.data?.error || 'No se pudo cancelar el viaje.'));
          }
          const cancelledRide = parsed.data?.ride as Ride;
          const nextUnits = stateRef.current.units.map((u) =>
            u.activeRideId === rideId
              ? { ...u, activeRideId: null, status: 'available' as UnitStatus, updatedAt: Date.now() }
              : u
          );
          commitState(
            {
              units: nextUnits,
              rides: stateRef.current.rides.map((r) => (r.id === rideId ? cancelledRide : r)),
            },
            true
          );
          return cancelledRide;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('No es posible cancelar')) {
          throw err;
        }
      }

      const now = Date.now();
      let cancelled: Ride | null = null;
      const nextRides = stateRef.current.rides.map((r) => {
        if (r.id !== rideId) return r;
        cancelled = { ...r, status: 'cancelled', cancelledAt: now };
        return cancelled;
      });
      const nextUnits = stateRef.current.units.map((u) =>
        u.activeRideId === rideId
          ? { ...u, activeRideId: null, status: 'available' as UnitStatus, updatedAt: now }
          : u
      );
      commitState({ units: nextUnits, rides: nextRides }, true);
      if (!cancelled) throw new Error('Viaje no encontrado.');
      return cancelled;
    },
    [commitState]
  );

  return {
    state,
    isConnected,
    refresh: fetchState,
    registerDriverSession,
    setUnitStatus,
    sendDriverLocation,
    createRide,
    acceptRide,
    rejectRide,
    updateRideStatus,
    cancelRide,
  };
}
