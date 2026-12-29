import React, { useState } from 'react';
import { Camera, Car, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, User, UserPlus, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PhotoUploadField } from './PhotoUploadField';

import { registerDriverAccount, verifyDriverCredentials } from '../lib/auth';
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

  // Driver credentials login & registration tab
  const [driverMode, setDriverMode] = useState<'login' | 'register'>('login');

  // Driver login state
  const [dUsername, setDUsername] = useState(savedDriver?.username || '');
  const [dPassword, setDPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [dError, setDError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Driver registration state
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regUnitNumber, setRegUnitNumber] = useState<number>(1);
  const [regPlate, setRegPlate] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regAvatar, setRegAvatar] = useState('');
  const [regTaxiPhoto, setRegTaxiPhoto] = useState('');
  const [regPlatePhoto, setRegPlatePhoto] = useState('');
  const [regInePhoto, setRegInePhoto] = useState('');
  const [regLicensePhoto, setRegLicensePhoto] = useState('');
  const [regError, setRegError] = useState('');
  const [regSubmitted, setRegSubmitted] = useState(false);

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
    setRegError('');
    setRegSubmitted(false);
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

      // Check if driver had a previously saved custom name, phone or photos
      let customName = res.defaultName || `Chofer Unidad ${res.unitNumber}`;
      let customPhone = res.phone || '5216567926915';
      let customPlate = res.plate || `TU-${res.unitNumber}0${res.unitNumber}`;
      let avatarUrl = res.avatarUrl;
      let taxiPhotoUrl = res.taxiPhotoUrl;
      let platePhotoUrl = res.platePhotoUrl;
      let inePhotoUrl = res.inePhotoUrl;
      let licensePhotoUrl = res.licensePhotoUrl;

      try {
        const stored = localStorage.getItem(`taxis_unidos_driver_profile_${res.unitNumber}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed.name) customName = parsed.name;
          if (parsed.phone && parsed.phone.trim()) customPhone = parsed.phone.trim();
          if (parsed.plate) customPlate = parsed.plate;
          if (parsed.avatarUrl) avatarUrl = parsed.avatarUrl;
          if (parsed.taxiPhotoUrl) taxiPhotoUrl = parsed.taxiPhotoUrl;
          if (parsed.platePhotoUrl) platePhotoUrl = parsed.platePhotoUrl;
          if (parsed.inePhotoUrl) inePhotoUrl = parsed.inePhotoUrl;
          if (parsed.licensePhotoUrl) licensePhotoUrl = parsed.licensePhotoUrl;
        } else if (savedDriver && savedDriver.unitNumber === res.unitNumber) {
          customName = savedDriver.name || customName;
          customPhone = savedDriver.phone || customPhone;
          customPlate = savedDriver.plate || customPlate;
          avatarUrl = savedDriver.avatarUrl || avatarUrl;
          taxiPhotoUrl = savedDriver.taxiPhotoUrl || taxiPhotoUrl;
          platePhotoUrl = savedDriver.platePhotoUrl || platePhotoUrl;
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
        avatarUrl,
        taxiPhotoUrl,
        platePhotoUrl,
        inePhotoUrl,
        licensePhotoUrl,
      };

      await onEnterDriver(profile);
      setModalRole(null);
    } catch (err) {
      setDError(err instanceof Error ? err.message : 'Error iniciando sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDriverRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');
    setSubmitting(true);

    try {
      const res = await registerDriverAccount({
        username: regUsername,
        password: regPassword,
        unitNumber: Number(regUnitNumber),
        fullName: regFullName,
        phone: regPhone,
        plate: regPlate,
        avatarUrl: regAvatar,
        taxiPhotoUrl: regTaxiPhoto,
        platePhotoUrl: regPlatePhoto,
        inePhotoUrl: regInePhoto,
        licensePhotoUrl: regLicensePhoto,
      });

      if (!res.success) {
        setRegError(res.error || 'No se pudo completar el registro.');
        setSubmitting(false);
        return;
      }

      setRegSubmitted(true);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Error registrando chofer.');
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

      {/* Driver Credentials Login & Registration Modal */}
      {modalRole === 'driver' && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="driver-modal-title"
        >
          <div className="w-full sm:max-w-lg max-h-[92vh] sm:max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-neutral-200 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div>
                <h2 id="driver-modal-title" className="text-xl font-bold text-black">
                  {driverMode === 'login' ? 'Acceso Chofer' : 'Registro de Nuevo Chofer'}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {driverMode === 'login'
                    ? 'Ingresa tu usuario y contraseña asignados'
                    : 'Registra tus datos, fotos de unidad y documentos oficiales'}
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

            {regSubmitted ? (
              <div className="py-6 px-2 text-center space-y-5">
                <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-xs">
                  <CheckCircle2 className="w-9 h-9" />
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xl font-bold text-black">
                    ¡Solicitud de Registro Enviada!
                  </h3>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Estado: Pendiente de Aprobación Oficial
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-200 text-left text-xs text-neutral-700 space-y-2">
                  <p>
                    <span className="font-bold text-black">Chofer:</span> {regFullName}
                  </p>
                  <p>
                    <span className="font-bold text-black">Unidad:</span> #{regUnitNumber} · <span className="font-bold text-black">Placas:</span> {regPlate}
                  </p>
                  <p>
                    <span className="font-bold text-black">Usuario asignado:</span>{' '}
                    <span className="font-mono font-bold text-black">{regUsername}</span>
                  </p>
                  <div className="pt-2 border-t border-neutral-200 text-neutral-600 text-[11px] leading-relaxed">
                    Tus documentos oficiales (INE, Licencia, fotos de taxi y placas) fueron enviados al Administrador <strong>Haroldo Anguiano (haroldo90)</strong>. Por seguridad de los usuarios, tu cuenta será activada una vez que tus documentos sean verificados.
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDUsername(regUsername);
                    setDPassword('');
                    setDriverMode('login');
                    setRegSubmitted(false);
                  }}
                  className="w-full min-h-[50px] rounded-xl bg-black hover:bg-neutral-800 text-white font-bold text-sm transition-all cursor-pointer shadow-md"
                >
                  Entendido / Volver al Acceso Chofer
                </button>
              </div>
            ) : (
              <>
                {/* Selector de modo: Iniciar Sesión vs Registro */}
                <div className="grid grid-cols-2 p-1 bg-neutral-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setDriverMode('login');
                      setDError('');
                    }}
                    className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      driverMode === 'login'
                        ? 'bg-white text-black shadow-xs'
                        : 'text-neutral-600 hover:text-black'
                    }`}
                  >
                    Iniciar Sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDriverMode('register');
                      setRegError('');
                    }}
                    className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      driverMode === 'register'
                        ? 'bg-white text-black shadow-xs'
                        : 'text-neutral-600 hover:text-black'
                    }`}
                  >
                    Nuevo Chofer (Registro)
                  </button>
                </div>

                {/* Formulario 1: Inicio de Sesión */}
                {driverMode === 'login' && (
              <form onSubmit={(e) => void handleDriverSubmit(e)} className="space-y-4 pt-1">
                <div className="space-y-3.5">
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
                        placeholder="Ej. taxi-1, taxi-2... o tu usuario registrado"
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
                  className="w-full min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:opacity-60 active:scale-[0.99] text-white font-bold text-base transition-all cursor-pointer shadow-sm"
                >
                  {submitting ? 'Verificando credenciales...' : 'Iniciar Sesión Chofer'}
                </button>

                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDriverMode('register');
                      setRegError('');
                    }}
                    className="text-xs font-semibold text-neutral-700 hover:text-black underline cursor-pointer"
                  >
                    ¿Eres nuevo chofer? Regístrate aquí con tus fotos y placas
                  </button>
                </div>
              </form>
            )}

            {/* Formulario 2: Registro de Nuevo Chofer con Fotos */}
            {driverMode === 'register' && (
              <form onSubmit={(e) => void handleDriverRegister(e)} className="space-y-4 pt-1">
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-name" className="block text-xs font-bold text-black mb-1 uppercase">
                        Nombre Completo *
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        required
                        value={regFullName}
                        onChange={(e) => setRegFullName(e.target.value)}
                        placeholder="Ej. Juan Pérez"
                        maxLength={80}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-300 text-sm text-black focus:outline-none focus:border-black"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-phone" className="block text-xs font-bold text-black mb-1 uppercase">
                        WhatsApp / Celular *
                      </label>
                      <input
                        id="reg-phone"
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="Ej. 656 123 4567"
                        maxLength={25}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-300 text-sm font-mono text-black focus:outline-none focus:border-black"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-unit" className="block text-xs font-bold text-black mb-1 uppercase">
                        Número de Unidad *
                      </label>
                      <input
                        id="reg-unit"
                        type="number"
                        min="1"
                        max="25"
                        required
                        value={regUnitNumber}
                        onChange={(e) => setRegUnitNumber(Math.max(1, Number(e.target.value)))}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-300 text-sm font-mono font-bold text-black focus:outline-none focus:border-black"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-plate" className="block text-xs font-bold text-black mb-1 uppercase">
                        Placa del Taxi *
                      </label>
                      <input
                        id="reg-plate"
                        type="text"
                        required
                        value={regPlate}
                        onChange={(e) => setRegPlate(e.target.value.toUpperCase())}
                        placeholder="Ej. TU-101"
                        maxLength={15}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-300 text-sm font-mono uppercase text-black focus:outline-none focus:border-black"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-username" className="block text-xs font-bold text-black mb-1 uppercase">
                        Usuario Deseado *
                      </label>
                      <input
                        id="reg-username"
                        type="text"
                        required
                        autoCapitalize="none"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value.toLowerCase())}
                        placeholder="Ej. chofer-juan"
                        maxLength={30}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-300 text-sm font-mono text-black focus:outline-none focus:border-black"
                      />
                    </div>

                    <div>
                      <label htmlFor="reg-password" className="block text-xs font-bold text-black mb-1 uppercase">
                        Contraseña *
                      </label>
                      <input
                        id="reg-password"
                        type="password"
                        required
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Mínimo 4 caracteres"
                        maxLength={50}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-300 text-sm font-mono text-black focus:outline-none focus:border-black"
                      />
                    </div>
                  </div>

                  {/* Sección de las 5 fotografías */}
                  <div className="border-t border-neutral-200 pt-3 space-y-3">
                    <div>
                      <span className="block text-xs font-extrabold uppercase text-neutral-800 tracking-wider">
                        Fotografías del Chofer y Taxi (5 fotos)
                      </span>
                      <p className="text-[11px] text-neutral-500">
                        Las fotos públicas las verá el pasajero para seguridad. Las fotos oficiales son confidenciales.
                      </p>
                    </div>

                    {/* Foto 1: Perfil (Pública para pasajero) */}
                    <PhotoUploadField
                      id="photo-avatar"
                      label="1. Foto de Perfil (Rostro)"
                      description="Foto clara de frente del chofer para que el cliente te identifique."
                      isConfidential={false}
                      value={regAvatar}
                      onChange={setRegAvatar}
                    />

                    {/* Foto 2: Taxi (Pública para pasajero) */}
                    <PhotoUploadField
                      id="photo-taxi"
                      label="2. Foto del Taxi (Vehículo)"
                      description="Foto exterior del automóvil (color, modelo y rotulado visible)."
                      isConfidential={false}
                      value={regTaxiPhoto}
                      onChange={setRegTaxiPhoto}
                    />

                    {/* Foto 3: Placas (Pública para pasajero) */}
                    <PhotoUploadField
                      id="photo-plate"
                      label="3. Foto de las Placas"
                      description="Foto cercana y legible de la placa del vehículo."
                      isConfidential={false}
                      value={regPlatePhoto}
                      onChange={setRegPlatePhoto}
                    />

                    {/* Foto 4: INE (Confidencial - Solo empresa) */}
                    <PhotoUploadField
                      id="photo-ine"
                      label="4. Identificación Oficial (INE / Pasaporte)"
                      description="Documento oficial. Privado: NO se muestra a los pasajeros."
                      isConfidential={true}
                      value={regInePhoto}
                      onChange={setRegInePhoto}
                    />

                    {/* Foto 5: Licencia (Confidencial - Solo empresa) */}
                    <PhotoUploadField
                      id="photo-license"
                      label="5. Licencia de Conducir Vigente"
                      description="Licencia de chofer. Privada: NO se muestra a los pasajeros."
                      isConfidential={true}
                      value={regLicensePhoto}
                      onChange={setRegLicensePhoto}
                    />
                  </div>

                  {regError && (
                    <p role="alert" className="text-sm font-medium text-[#EB2026] bg-[#EB2026]/10 p-3 rounded-xl border border-[#EB2026]/20">
                      {regError}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[52px] rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:opacity-60 active:scale-[0.99] text-white font-bold text-base transition-all cursor-pointer shadow-md"
                >
                  {submitting ? 'Enviando solicitud y documentos...' : 'Enviar Solicitud de Registro (Para Aprobación)'}
                </button>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDriverMode('login');
                      setDError('');
                    }}
                    className="text-xs font-semibold text-neutral-600 hover:text-black underline cursor-pointer"
                  >
                    ¿Ya tienes cuenta? Inicia sesión aquí
                  </button>
                </div>
              </form>
            )}
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
};
