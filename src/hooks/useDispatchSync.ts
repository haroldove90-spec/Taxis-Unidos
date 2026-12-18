import { useCallback, useEffect, useRef, useState } from 'react';
import type { DispatchState, PlaceLocation, Ride, RideStatus, UnitStatus } from '../types';

const INITIAL_UNITS = [1, 2, 3, 4, 5, 6].map((unitNumber) => ({
  unitNumber,
  driverName: '',
  driverPhone: '',
  plate: `TU-${unitNumber}0${unitNumber}`,
  status: 'offline' as UnitStatus,
  location: null,
  activeRideId: null,
  updatedAt: 0,
}));

export function useDispatchSync() {
  const [state, setState] = useState<DispatchState>({
    units: INITIAL_UNITS,
    rides: [],
  });
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const data = (await res.json()) as DispatchState;
        setState(data);
      }
    } catch (err) {
      console.error('Error al sincronizar estado:', err);
    }
  }, []);

  useEffect(() => {
    void fetchState();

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
              setState(message.data);
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          setIsConnected(false);
          if (unmounted) return;
          const delay = Math.min(1000 * Math.pow(1.5, attempt), 8000);
          attempt += 1;
          reconnectTimerRef.current = window.setTimeout(() => {
            void fetchState();
            connect();
          }, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setIsConnected(false);
      }
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [fetchState]);

  const registerDriverSession = useCallback(
    async (
      unitNumber: number,
      driverName: string,
      driverPhone: string,
      status?: UnitStatus
    ) => {
      const res = await fetch(`/api/units/${unitNumber}/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ driverName, driverPhone, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo iniciar sesión en la unidad.');
      }
      return data;
    },
    []
  );

  const setUnitStatus = useCallback(async (unitNumber: number, status: UnitStatus) => {
    const res = await fetch(`/api/units/${unitNumber}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo actualizar el estado de la unidad.');
    }
    return data;
  }, []);

  const sendDriverLocation = useCallback(
    async (
      unitNumber: number,
      lat: number,
      lng: number,
      heading?: number | null,
      accuracy?: number | null
    ) => {
      try {
        await fetch(`/api/units/${unitNumber}/location`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat, lng, heading, accuracy }),
        });
      } catch (err) {
        console.error('Error enviando ubicación GPS:', err);
      }
    },
    []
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
      const res = await fetch('/api/rides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo solicitar el viaje.');
      }
      return data.ride as Ride;
    },
    []
  );

  const acceptRide = useCallback(
    async (rideId: string, unitNumber: number, driverName: string, driverPhone: string) => {
      const res = await fetch(`/api/rides/${rideId}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitNumber, driverName, driverPhone }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo aceptar el viaje.');
      }
      return data.ride as Ride;
    },
    []
  );

  const rejectRide = useCallback(async (rideId: string, unitNumber: number) => {
    const res = await fetch(`/api/rides/${rideId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitNumber }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'No se pudo rechazar la solicitud.');
    }
  }, []);

  const updateRideStatus = useCallback(
    async (rideId: string, unitNumber: number, status: RideStatus) => {
      const res = await fetch(`/api/rides/${rideId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitNumber, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo actualizar el estado del viaje.');
      }
      return data.ride as Ride;
    },
    []
  );

  const cancelRide = useCallback(async (rideId: string) => {
    const res = await fetch(`/api/rides/${rideId}/cancel`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'No se pudo cancelar el viaje.');
    }
    return data.ride as Ride;
  }, []);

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
