export type UserRole = 'passenger' | 'driver';

export type UnitStatus = 'offline' | 'available' | 'busy';

export type RideStatus =
  | 'searching'
  | 'en_route'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface PlaceLocation extends GeoPoint {
  address: string;
}

export interface DriverLocation extends GeoPoint {
  heading?: number | null;
  accuracy?: number | null;
  updatedAt: number;
}

export interface TaxiUnit {
  unitNumber: number; // 1 to 6
  driverName: string;
  driverPhone: string;
  plate: string;
  status: UnitStatus;
  location: DriverLocation | null;
  activeRideId: string | null;
  updatedAt: number;
}

export interface Ride {
  id: string;
  passengerId: string;
  passengerName: string;
  passengerPhone: string;
  origin: PlaceLocation;
  destination: PlaceLocation;
  distanceKm: number;
  durationMin: number;
  estimatedFare: number;
  status: RideStatus;
  assignedUnitNumber: number | null;
  driverName: string | null;
  driverPhone: string | null;
  rejectedByUnits: number[];
  createdAt: number;
  acceptedAt: number | null;
  arrivedAt: number | null;
  startedAt: number | null;
  completedAt: number | null;
  cancelledAt: number | null;
}

export interface DispatchState {
  units: TaxiUnit[];
  rides: Ride[];
}

export interface PassengerProfile {
  id: string;
  name: string;
  phone: string;
}

export interface DriverProfile {
  unitNumber: number;
  username: string;
  name: string;
  phone: string;
  plate?: string;
}

export const BRAND_LOGO_URL = 'https://appdesignproyectos.com/taxilogo.png';
export const BRAND_ICON_URL = 'https://appdesignproyectos.com/taxiicono.png';

export const FARE_CONFIG = {
  baseFare: 35,
  perKm: 12,
  perMin: 2.5,
  minFare: 45,
  currency: 'MXN',
} as const;

export function calculateFixedFare(distanceKm: number, durationMin: number): number {
  const raw =
    FARE_CONFIG.baseFare +
    Math.max(0, distanceKm) * FARE_CONFIG.perKm +
    Math.max(0, durationMin) * FARE_CONFIG.perMin;
  return Math.max(FARE_CONFIG.minFare, Math.round(raw));
}

export const RIDE_STEPS: { key: RideStatus; label: string }[] = [
  { key: 'searching', label: 'Buscando taxi' },
  { key: 'en_route', label: 'En camino' },
  { key: 'arrived', label: 'Llegó' },
  { key: 'in_progress', label: 'En viaje' },
  { key: 'completed', label: 'Finalizado' },
];

export const RIDE_STATUS_LABELS: Record<RideStatus, string> = {
  searching: 'Buscando taxi',
  en_route: 'En camino',
  arrived: 'Llegó',
  in_progress: 'En viaje',
  completed: 'Finalizado',
  cancelled: 'Cancelado',
};
