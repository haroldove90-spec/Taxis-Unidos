import React, { useState } from 'react';
import { Car, User, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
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

  // Driver quick-access form state
  const [selectedUnit, setSelectedUnit] = useState<number>(savedDriver?.unitNumber || 1);
  const [dName, setDName] = useState(savedDriver?.name || '');
  const [dPhone, setDPhone] = useState(savedDriver?.phone || '');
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
      setPError('Ingresa un número de teléfono válido.');
      return;
    }
    const id =
      savedPassenger?.id || `pax_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    onEnterPassenger({ id, name: cleanName, phone: cleanPhone });
    setModalRole(null);
  };

  const handleDriverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = dName.trim();
    const cleanPhone = dPhone.trim();
    if (!cleanName) {
      setDError('Ingresa el nombre del chofer.');
      return;
    }
    setSubmitting(true);
    setDError('');
    try {
      await onEnterDriver({
        unitNumber: selectedUnit,
        name: cleanName,
        phone: cleanPhone,
      });
      setModalRole(null);
    } catch (err) {
      setDError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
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

      {/* Driver Unit 1-6 & Name Quick Access Modal */}
      {modalRole === 'driver' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="driver-modal-title"
        >
          <form
            onSubmit={(e) => void handleDriverSubmit(e)}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl border border-neutral-200 space-y-5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 id="driver-modal-title" className="text-xl font-bold text-black">
                Acceso Chofer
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

            <div>
              <span className="block text-sm font-semibold text-black mb-2">
                Selecciona tu Unidad (1 a 6)
              </span>
              <div className="grid grid-cols-3 gap-2.5">
                {units.map((unit) => {
                  const isSelected = selectedUnit === unit.unitNumber;
                  const statusLabel =
                    unit.status === 'available'
                      ? 'Disponible'
                      : unit.status === 'busy'
                        ? 'En servicio'
                        : 'Libre';
                  return (
                    <button
                      key={unit.unitNumber}
                      type="button"
                      onClick={() => {
                        setSelectedUnit(unit.unitNumber);
                        if (!dName && unit.driverName) {
                          setDName(unit.driverName);
                        }
                      }}
                      className={`min-h-[68px] rounded-xl border p-2.5 flex flex-col items-center justify-center transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#EB2026] border-[#EB2026] text-white'
                          : 'bg-white border-neutral-200 text-black hover:border-black'
                      }`}
                    >
                      <span className="font-mono font-bold text-base tabular-nums">
                        Unidad {unit.unitNumber}
                      </span>
                      <span
                        className={`text-[11px] mt-0.5 ${
                          isSelected ? 'text-white/90' : 'text-neutral-500'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="driver-name"
                  className="block text-sm font-semibold text-black mb-1.5"
                >
                  Nombre del chofer
                </label>
                <input
                  id="driver-name"
                  type="text"
                  autoComplete="name"
                  value={dName}
                  onChange={(e) => setDName(e.target.value)}
                  placeholder="Ej. Carlos Mendoza"
                  maxLength={80}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-black text-base focus:outline-none focus:border-black"
                />
              </div>

              <div>
                <label
                  htmlFor="driver-phone"
                  className="block text-sm font-semibold text-black mb-1.5"
                >
                  Teléfono de contacto (opcional)
                </label>
                <input
                  id="driver-phone"
                  type="tel"
                  autoComplete="tel"
                  value={dPhone}
                  onChange={(e) => setDPhone(e.target.value)}
                  placeholder="Ej. 55 9876 5432"
                  maxLength={25}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-black text-base font-mono focus:outline-none focus:border-black"
                />
              </div>

              {dError && (
                <p role="alert" className="text-sm font-medium text-[#EB2026]">
                  {dError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:opacity-60 active:scale-[0.99] text-white font-semibold text-base transition-all cursor-pointer"
            >
              {submitting ? 'Conectando unidad...' : `Entrar en Unidad ${selectedUnit}`}
            </button>
          </form>
        </div>
      )}
    </main>
  );
};
