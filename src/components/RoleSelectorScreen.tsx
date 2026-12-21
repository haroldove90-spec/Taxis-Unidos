import React, { useState } from 'react';
import { Car, Eye, EyeOff, User, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

import { verifyDriverCredentials } from '../lib/auth';
import type { DriverProfile, PassengerProfile, TaxiUnit } from '../types';

interface RoleSelectorScreenProps {
  units: TaxiUnit[];
  savedPassenger: PassengerProfile | null;
  savedDriver: DriverProfile | null;
  onEnterPassenger: (profile: PassengerProfile) => void;
  onEnterDriver: (profile: DriverProfile) => Promise<void>;
}

export const RoleSelectorScreen: React.FC<RoleSelectorScreenProps> = ({
  units,
  savedPassenger,
  savedDriver,
  onEnterPassenger,
  onEnterDriver,
}) => {
  const [modalRole, setModalRole] = useState<'passenger' | 'driver' | null>(null);

  // Passenger quick-access form state
  const [pName, setPName] = useState(savedPassenger?.name || '');
  const [pPhone, setPPhone] = useState(savedPassenger?.phone || '');
  const [pError, setPError] = useState('');

  // Driver credentials login form state (Only username & password, no unit or phone)
  const [dUsername, setDUsername] = useState(savedDriver?.username || '');
  const [dPassword, setDPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [dError, setDError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handlePassengerCardClick = () => {
    if (savedPassenger?.name && savedPassenger?.phone) {
      onEnterPassenger(savedPassenger);
      return;
    }
    setPError('');
    setModalRole('passenger');
  };

  const handleDriverCardClick = () => {
    setDError('');
    setDPassword('');
    setModalRole('driver');
  };

  const handlePassengerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = pName.trim();
    const cleanPhone = pPhone.trim();
    if (!cleanName) {
      setPError('Ingresa tu nombre para continuar.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 8) {
      setPError('Ingresa un número de WhatsApp / teléfono válido.');
      return;
    }
    const id =
      savedPassenger?.id || `pax_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    onEnterPassenger({ id, name: cleanName, phone: cleanPhone });
    setModalRole(null);
  };

  const handleDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDError('');
    setSubmitting(true);

    try {
      const res = await verifyDriverCredentials(dUsername, dPassword);
      if (!res.success || !res.unitNumber) {
        setDError(res.error || 'Credenciales no válidas.');
        setSubmitting(false);
        return;
      }

      // Check if driver had a previously saved custom name or phone
      let customName = res.defaultName || `Chofer Unidad ${res.unitNumber}`;
      let customPhone = res.phone || '5216567926915';
      let customPlate = res.plate || `TU-${res.unitNumber}0${res.unitNumber}`;

      try {
        const stored = localStorage.getItem(`taxis_unidos_driver_profile_${res.unitNumber}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed.name) customName = parsed.name;
          if (parsed.phone && parsed.phone.trim()) customPhone = parsed.phone.trim();
          if (parsed.plate) customPlate = parsed.plate;
        } else if (savedDriver && savedDriver.unitNumber === res.unitNumber) {
          customName = savedDriver.name || customName;
          customPhone = savedDriver.phone || customPhone;
          customPlate = savedDriver.plate || customPlate;
        }
      } catch {
        // ignore
      }

      const profile: DriverProfile = {
        unitNumber: res.unitNumber,
        username: dUsername.trim().toLowerCase(),
        name: customName,
        phone: customPhone || '5216567926915',
        plate: customPlate,
      };

      await onEnterDriver(profile);
      setModalRole(null);
    } catch (err) {
      setDError(err instanceof Error ? err.message : 'Error iniciando sesión.');
    } finally {
      setSubmitting(false);
    }
  };


  return (
    <main className="min-h-screen w-full bg-white flex flex-col items-center justify-center px-4 py-10 sm:px-8">
      {/* Unencapsulated Logo Only — No Header, No Descriptions */}
      <div className="mb-10 sm:mb-12 flex justify-center">
        <BrandLogo className="h-28 sm:h-36 w-auto object-contain" />
      </div>

      {/* Role Selector Grid: 2 Columns Mobile / 4 Columns Desktop */}
      <section
        aria-label="Acceso por roles"
        className="w-full max-w-5xl grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6"
      >
        <button
          type="button"
          onClick={handlePassengerCardClick}
          className="lg:col-start-2 group flex flex-col items-center justify-center gap-4 min-h-[168px] sm:min-h-[200px] rounded-2xl bg-white border border-neutral-200 hover:border-black hover:shadow-lg active:scale-[0.98] p-6 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EB2026]"
        >
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-black text-white flex items-center justify-center group-hover:bg-[#EB2026] transition-colors">
            <User className="w-7 h-7 sm:w-8 sm:h-8" />
          </div>
          <span className="font-display text-lg sm:text-xl font-bold text-black text-center">
            Soy Cliente
          </span>
        </button>

        <button
          type="button"
          onClick={handleDriverCardClick}
          className="lg:col-start-3 group flex flex-col items-center justify-center gap-4 min-h-[168px] sm:min-h-[200px] rounded-2xl bg-[#EB2026] hover:bg-[#C8191E] hover:shadow-lg active:scale-[0.98] p-6 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
        >
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-black/20 text-white flex items-center justify-center">
            <Car className="w-7 h-7 sm:w-8 sm:h-8" />
          </div>
          <span className="font-display text-lg sm:text-xl font-bold text-white text-center">
            Soy Chofer
          </span>
        </button>
      </section>

      {/* First-Time Passenger Quick Access Modal */}
      {modalRole === 'passenger' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="passenger-modal-title"
        >
          <form
            onSubmit={handlePassengerSubmit}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl border border-neutral-200 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 id="passenger-modal-title" className="text-xl font-bold text-black">
                Entrar como Cliente
              </h2>
              <button
                type="button"
                onClick={() => setModalRole(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-neutral-100 text-neutral-600 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="passenger-name"
                  className="block text-sm font-semibold text-black mb-1.5"
                >
                  Tu nombre
                </label>
                <input
                  id="passenger-name"
                  type="text"
                  autoComplete="name"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Ej. María López"
                  maxLength={80}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-black text-base focus:outline-none focus:border-black"
                  autoFocus
                />
              </div>

              <div>
                <label
                  htmlFor="passenger-phone"
                  className="block text-sm font-semibold text-black mb-1.5"
                >
                  Teléfono / WhatsApp
                </label>
                <input
                  id="passenger-phone"
                  type="tel"
                  autoComplete="tel"
                  value={pPhone}
                  onChange={(e) => setPPhone(e.target.value)}
                  placeholder="Ej. 55 1234 5678"
                  maxLength={25}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-black text-base font-mono focus:outline-none focus:border-black"
                />
              </div>

              {pError && (
                <p role="alert" className="text-sm font-medium text-[#EB2026]">
                  {pError}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full min-h-[52px] rounded-xl bg-black hover:bg-neutral-800 active:scale-[0.99] text-white font-semibold text-base transition-all cursor-pointer"
            >
              Entrar como Cliente
            </button>
          </form>
        </div>
      )}

      {/* Driver Credentials Login Modal (Usuario y Contraseña Únicamente) */}
      {modalRole === 'driver' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="driver-modal-title"
        >
          <form
            onSubmit={(e) => void handleDriverSubmit(e)}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl border border-neutral-200 space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 id="driver-modal-title" className="text-xl font-bold text-black">
                  Acceso Chofer
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Ingresa tu usuario y contraseña de chofer
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalRole(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-neutral-100 text-neutral-600 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="driver-username"
                  className="block text-sm font-semibold text-black mb-1.5"
                >
                  Usuario de Chofer
                </label>
                <div className="relative">
                  <input
                    id="driver-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    value={dUsername}
                    onChange={(e) => setDUsername(e.target.value)}
                    placeholder="Ej. taxi-1, taxi-2... o haroldo90"
                    maxLength={40}
                    className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-black text-base font-mono focus:outline-none focus:border-black"
                    autoFocus
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none">
                    <User className="w-4 h-4" />
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="driver-password"
                  className="block text-sm font-semibold text-black mb-1.5"
                >
                  Contraseña / Clave
                </label>
                <div className="relative">
                  <input
                    id="driver-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={dPassword}
                    onChange={(e) => setDPassword(e.target.value)}
                    placeholder="Ingresa tu clave"
                    maxLength={50}
                    className="w-full min-h-[48px] px-4 pr-11 rounded-xl border border-neutral-300 bg-white text-black text-base font-mono focus:outline-none focus:border-black"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-black cursor-pointer transition-colors"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-5 h-5 text-neutral-600" />
                    ) : (
                      <Eye className="w-5 h-5 text-neutral-500 hover:text-black" />
                    )}
                  </button>
                </div>
              </div>


              {dError && (
                <p role="alert" className="text-sm font-medium text-[#EB2026] bg-[#EB2026]/10 p-2.5 rounded-xl border border-[#EB2026]/20">
                  {dError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:opacity-60 active:scale-[0.99] text-white font-semibold text-base transition-all cursor-pointer shadow-sm"
            >
              {submitting ? 'Verificando credenciales...' : 'Iniciar Sesión Chofer'}
            </button>

            <p className="text-[11px] text-neutral-500 text-center">
              Usuarios autorizados: <span className="font-mono font-semibold text-black">taxi-1</span> a{' '}
              <span className="font-mono font-semibold text-black">taxi-6</span> y{' '}
              <span className="font-mono font-semibold text-black">haroldo90</span>
            </p>
          </form>
        </div>
      )}
    </main>
  );
};
