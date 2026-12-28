import { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { BrandLogo } from './components/BrandLogo';
import { DriverWorkspace } from './components/DriverWorkspace';
import { PassengerWorkspace } from './components/PassengerWorkspace';
import { RoleSelectorScreen } from './components/RoleSelectorScreen';
import { useDispatchSync } from './hooks/useDispatchSync';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type { DriverProfile, PassengerProfile, UserRole } from './types';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

const PASSENGER_STORAGE_KEY = 'taxis_unidos_passenger_profile';
const DRIVER_STORAGE_KEY = 'taxis_unidos_driver_profile';
const ACTIVE_ROLE_KEY = 'taxis_unidos_active_role';

function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [passengerProfile, setPassengerProfile] = useState<PassengerProfile | null>(() =>
    loadJson<PassengerProfile>(PASSENGER_STORAGE_KEY)
  );
  const [driverProfile, setDriverProfile] = useState<DriverProfile | null>(() => {
    const p = loadJson<DriverProfile>(DRIVER_STORAGE_KEY);
    if (p && (!p.phone || !p.phone.trim())) {
      return { ...p, phone: '5216567926915' };
    }
    return p;
  });
  const [activeRole, setActiveRole] = useState<UserRole | null>(() => {
    const saved = localStorage.getItem(ACTIVE_ROLE_KEY);
    if (saved === 'passenger' && loadJson<PassengerProfile>(PASSENGER_STORAGE_KEY)) {
      return 'passenger';
    }
    if (saved === 'driver' && loadJson<DriverProfile>(DRIVER_STORAGE_KEY)) {
      return 'driver';
    }
    return null;
  });

  const dispatch = useDispatchSync();

  // Splash screen settles cleanly in 900ms
  useEffect(() => {
    if (!showSplash) return;
    const timer = window.setTimeout(() => setShowSplash(false), 900);
    return () => window.clearTimeout(timer);
  }, [showSplash]);

  // Listen for Google Maps Platform Demo Key quota exceeded events (Tier 1 & Tier 2)
  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Re-register driver session on mount if restored from localStorage
  useEffect(() => {
    if (activeRole === 'driver' && driverProfile) {
      void dispatch
        .registerDriverSession(
          driverProfile.unitNumber,
          driverProfile.name,
          driverProfile.phone
        )
        .catch(() => {
          // ignore silent reconnect failure
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEnterPassenger = (profile: PassengerProfile) => {
    localStorage.setItem(PASSENGER_STORAGE_KEY, JSON.stringify(profile));
    localStorage.setItem(ACTIVE_ROLE_KEY, 'passenger');
    setPassengerProfile(profile);
    setActiveRole('passenger');
  };

  const handleUpdatePassenger = (profile: PassengerProfile) => {
    localStorage.setItem(PASSENGER_STORAGE_KEY, JSON.stringify(profile));
    setPassengerProfile(profile);
  };

  const handleEnterDriver = async (profile: DriverProfile) => {
    await dispatch.registerDriverSession(
      profile.unitNumber,
      profile.name,
      profile.phone,
      'available',
      profile.plate,
      {
        avatarUrl: profile.avatarUrl,
        taxiPhotoUrl: profile.taxiPhotoUrl,
        platePhotoUrl: profile.platePhotoUrl,
      }
    );
    localStorage.setItem(DRIVER_STORAGE_KEY, JSON.stringify(profile));
    localStorage.setItem(`taxis_unidos_driver_profile_${profile.unitNumber}`, JSON.stringify(profile));
    localStorage.setItem(ACTIVE_ROLE_KEY, 'driver');
    setDriverProfile(profile);
    setActiveRole('driver');
  };

  const handleUpdateDriver = async (profile: DriverProfile) => {
    await dispatch.updateDriverProfile(
      profile.unitNumber,
      profile.name,
      profile.phone,
      profile.plate,
      {
        avatarUrl: profile.avatarUrl,
        taxiPhotoUrl: profile.taxiPhotoUrl,
        platePhotoUrl: profile.platePhotoUrl,
        inePhotoUrl: profile.inePhotoUrl,
        licensePhotoUrl: profile.licensePhotoUrl,
      }
    );
    localStorage.setItem(DRIVER_STORAGE_KEY, JSON.stringify(profile));
    localStorage.setItem(`taxis_unidos_driver_profile_${profile.unitNumber}`, JSON.stringify(profile));
    setDriverProfile(profile);
  };


  const handleLogout = () => {
    if (activeRole === 'driver' && driverProfile) {
      const unit = dispatch.state.units.find((u) => u.unitNumber === driverProfile.unitNumber);
      if (unit && !unit.activeRideId) {
        void dispatch.setUnitStatus(driverProfile.unitNumber, 'offline').catch(() => {});
      }
    }
    localStorage.removeItem(ACTIVE_ROLE_KEY);
    setActiveRole(null);
  };

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      language="es"
      region="MX"
      libraries={['places', 'routes', 'marker']}
    >
      {/* Mandatory Demo Key Quota Banner */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-16 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-black px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          Sin conexión a internet — Mostrando datos en caché.
        </div>
      )}

      {/* Splash Screen with Unencapsulated Logo */}
      {showSplash && (
        <div
          onClick={() => setShowSplash(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-white cursor-pointer"
          role="presentation"
        >
          <div className="animate-splash px-8">
            <BrandLogo className="h-32 sm:h-40 w-auto object-contain" />
          </div>
        </div>
      )}

      {/* Role Views */}
      {activeRole === 'passenger' && passengerProfile ? (
        <PassengerWorkspace
          profile={passengerProfile}
          state={dispatch.state}
          notifications={dispatch.notifications}
          unreadNotificationsCount={dispatch.unreadCount}
          toastNotification={dispatch.toastNotification}
          onDismissToast={dispatch.dismissToast}
          onMarkAllNotificationsRead={dispatch.markAllAsRead}
          onClearNotifications={dispatch.clearNotifications}
          onUpdateProfile={handleUpdatePassenger}
          onCreateRide={dispatch.createRide}
          onCancelRide={dispatch.cancelRide}
          onPushNotification={dispatch.pushNotification}
          onConfirmPayment={dispatch.confirmRidePayment}
          onLogout={handleLogout}
        />
      ) : activeRole === 'driver' && driverProfile ? (
        <DriverWorkspace
          profile={driverProfile}
          state={dispatch.state}
          notifications={dispatch.notifications}
          unreadNotificationsCount={dispatch.unreadCount}
          toastNotification={dispatch.toastNotification}
          onDismissToast={dispatch.dismissToast}
          onMarkAllNotificationsRead={dispatch.markAllAsRead}
          onClearNotifications={dispatch.clearNotifications}
          onUpdateProfile={handleUpdateDriver}
          onUpdateAppSettings={dispatch.updateAppSettings}
          onSetUnitStatus={dispatch.setUnitStatus}
          onSendLocation={dispatch.sendDriverLocation}
          onAcceptRide={dispatch.acceptRide}
          onRejectRide={dispatch.rejectRide}
          onUpdateRideStatus={dispatch.updateRideStatus}
          onLogout={handleLogout}
        />
      ) : (
        <RoleSelectorScreen
          units={dispatch.state.units}
          savedPassenger={passengerProfile}
          savedDriver={driverProfile}
          onEnterPassenger={handleEnterPassenger}
          onEnterDriver={handleEnterDriver}
        />
      )}
    </APIProvider>
  );
}
