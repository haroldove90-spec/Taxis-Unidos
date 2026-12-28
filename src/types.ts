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
  availableSince: number | null;
  updatedAt: number;
  avatarUrl?: string | null;
  taxiPhotoUrl?: string | null;
  platePhotoUrl?: string | null;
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
  driverAvatarUrl?: string | null;
  taxiPhotoUrl?: string | null;
  platePhotoUrl?: string | null;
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
  settings: AppFareSettings;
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
  avatarUrl?: string;
  taxiPhotoUrl?: string;
  platePhotoUrl?: string;
  inePhotoUrl?: string;
  licensePhotoUrl?: string;
  status?: string;
}

export const BRAND_LOGO_URL = 'https://appdesignproyectos.com/taxilogo.png';
export const BRAND_ICON_URL = 'https://appdesignproyectos.com/taxiicono.png';

export interface AppFareSettings {
  baseFare: number;
  perKm: number;
  perMin: number;
  minFare: number;
  currency: string;
  nightFareEnabled: boolean;
  nightStartHour: number; // e.g. 22 (10:00 PM)
  nightEndHour: number; // e.g. 6 (06:00 AM)
  nightMultiplier: number; // e.g. 1.2 (+20%)
  peakMultiplier: number; // e.g. 1.0 (Normal)
  dispatchWhatsApp: string; // e.g. '5216567926915'
  updatedAt: number;
}

export const DEFAULT_FARE_SETTINGS: AppFareSettings = {
  baseFare: 35,
  perKm: 12,
  perMin: 2.5,
  minFare: 45,
  currency: 'MXN',
  nightFareEnabled: true,
  nightStartHour: 22,
  nightEndHour: 6,
  nightMultiplier: 1.2,
  peakMultiplier: 1.0,
  dispatchWhatsApp: '5216567926915',
  updatedAt: Date.now(),
};

export const FARE_CONFIG = {
  baseFare: 35,
  perKm: 12,
  perMin: 2.5,
  minFare: 45,
  currency: 'MXN',
} as const;

export interface FareCalculationResult {
  fare: number;
  isNightRate: boolean;
  isPeakRate: boolean;
  effectiveBase: number;
  effectivePerKm: number;
  effectivePerMin: number;
}

export function isNightTime(
  startHour: number = 22,
  endHour: number = 6,
  date: Date = new Date()
): boolean {
  const hour = date.getHours();
  if (startHour > endHour) {
    // Crosses midnight, e.g. 22:00 to 06:00
    return hour >= startHour || hour < endHour;
  }
  return hour >= startHour && hour < endHour;
}

export function calculateDynamicFare(
  distanceKm: number,
  durationMin: number,
  settings: AppFareSettings = DEFAULT_FARE_SETTINGS,
  date: Date = new Date()
): FareCalculationResult {
  const isNight =
    Boolean(settings.nightFareEnabled) &&
    isNightTime(settings.nightStartHour ?? 22, settings.nightEndHour ?? 6, date);
  const nightFactor = isNight ? Number(settings.nightMultiplier) || 1.2 : 1.0;
  const peakFactor =
    typeof settings.peakMultiplier === 'number' && settings.peakMultiplier > 0
      ? settings.peakMultiplier
      : 1.0;
  const totalMultiplier = nightFactor * peakFactor;

  const effectiveBase = Math.round(settings.baseFare * totalMultiplier * 10) / 10;
  const effectivePerKm = Math.round(settings.perKm * totalMultiplier * 10) / 10;
  const effectivePerMin = Math.round(settings.perMin * totalMultiplier * 10) / 10;

  const rawTotal =
    settings.baseFare * totalMultiplier +
    Math.max(0, distanceKm) * (settings.perKm * totalMultiplier) +
    Math.max(0, durationMin) * (settings.perMin * totalMultiplier);

  const effectiveMinFare = Math.round(settings.minFare * (isNight ? nightFactor : 1.0));
  const finalFare = Math.max(effectiveMinFare, Math.round(rawTotal));

  return {
    fare: finalFare,
    isNightRate: isNight,
    isPeakRate: peakFactor > 1.05,
    effectiveBase,
    effectivePerKm,
    effectivePerMin,
  };
}

export function calculateFixedFare(
  distanceKm: number,
  durationMin: number,
  settings: AppFareSettings = DEFAULT_FARE_SETTINGS
): number {
  return calculateDynamicFare(distanceKm, durationMin, settings).fare;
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
