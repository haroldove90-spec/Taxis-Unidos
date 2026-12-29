import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Calculator,
  Car,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  Eye,
  FileText,
  Lock,
  Maximize2,
  MessageCircle,
  Moon,
  RefreshCw,
  Save,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  UserX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { AppFareSettings, TaxiUnit } from '../types';
import { calculateDynamicFare, DEFAULT_FARE_SETTINGS, isNightTime } from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { updateDriverAccountStatus } from '../lib/auth';

interface AdminFareSettingsViewProps {
  settings: AppFareSettings;
  units?: TaxiUnit[];
  onSave: (patch: Partial<AppFareSettings>) => Promise<void>;
}

export const AdminFareSettingsView: React.FC<AdminFareSettingsViewProps> = ({
  settings,
  units = [],
  onSave,
}) => {
  // Form state initialized from current settings
  const [dispatchWhatsApp, setDispatchWhatsApp] = useState(
    settings.dispatchWhatsApp || DEFAULT_FARE_SETTINGS.dispatchWhatsApp
  );
  const [baseFare, setBaseFare] = useState<number>(settings.baseFare ?? DEFAULT_FARE_SETTINGS.baseFare);
  const [perKm, setPerKm] = useState<number>(settings.perKm ?? DEFAULT_FARE_SETTINGS.perKm);
  const [perMin, setPerMin] = useState<number>(settings.perMin ?? DEFAULT_FARE_SETTINGS.perMin);
  const [minFare, setMinFare] = useState<number>(settings.minFare ?? DEFAULT_FARE_SETTINGS.minFare);

  const [nightFareEnabled, setNightFareEnabled] = useState<boolean>(
    settings.nightFareEnabled ?? DEFAULT_FARE_SETTINGS.nightFareEnabled
  );
  const [nightStartHour, setNightStartHour] = useState<number>(
    settings.nightStartHour ?? DEFAULT_FARE_SETTINGS.nightStartHour
  );
  const [nightEndHour, setNightEndHour] = useState<number>(
    settings.nightEndHour ?? DEFAULT_FARE_SETTINGS.nightEndHour
  );
  const [nightMultiplier, setNightMultiplier] = useState<number>(
    settings.nightMultiplier ?? DEFAULT_FARE_SETTINGS.nightMultiplier
  );

  const [peakMultiplier, setPeakMultiplier] = useState<number>(
    settings.peakMultiplier ?? DEFAULT_FARE_SETTINGS.peakMultiplier
  );

  // Live simulation test parameters
  const [simKm, setSimKm] = useState<number>(5.0);
  const [simMin, setSimMin] = useState<number>(14);

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Audit list of driver accounts with photos and confidential documents
  const [driverAccounts, setDriverAccounts] = useState<Array<{
    username: string;
    unit_number: number;
    full_name: string;
    whatsapp_phone: string;
    plate: string;
    avatar_url?: string;
    taxi_photo_url?: string;
    plate_photo_url?: string;
    ine_photo_url?: string;
    license_photo_url?: string;
    status?: string;
  }>>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountsFilter, setAccountsFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [statusActionLoading, setStatusActionLoading] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [docPreview, setDocPreview] = useState<{
    url: string;
    title: string;
    driver: string;
    username?: string;
    unitNumber?: number;
    plate?: string;
    status?: string;
  } | null>(null);

  const fetchAccounts = async () => {
    if (!isSupabaseConfigured) return;
    setLoadingAccounts(true);
    try {
      const { data, error } = await supabase
        .from('driver_accounts')
        .select('*')
        .order('unit_number', { ascending: true });
      if (!error && data) {
        setDriverAccounts(data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingAccounts(false);
    }
  };

  useEffect(() => {
    void fetchAccounts();
  }, []);

  useEffect(() => {
    if (!statusFeedback) return;
    const timer = setTimeout(() => {
      setStatusFeedback(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [statusFeedback]);

  const handleUpdateAccountStatus = async (
    username: string,
    newStatus: 'approved' | 'rejected' | 'suspended'
  ) => {
    setStatusActionLoading(username);
    setStatusFeedback(null);
    try {
      const res = await updateDriverAccountStatus(username, newStatus);
      if (res.success) {
        setDriverAccounts((prev) =>
          prev.map((acc) => (acc.username === username ? { ...acc, status: newStatus } : acc))
        );
        if (docPreview && docPreview.username === username) {
          setDocPreview((prev) => (prev ? { ...prev, status: newStatus } : null));
        }
        const label =
          newStatus === 'approved'
            ? 'Aprobada'
            : newStatus === 'rejected'
            ? 'Rechazada'
            : 'Suspendida';
        setStatusFeedback({
          type: 'success',
          message: `La cuenta de "${username}" ha sido ${label} exitosamente en Supabase.`,
        });
      } else {
        setStatusFeedback({
          type: 'error',
          message: res.error || 'No se pudo actualizar el estado de la cuenta.',
        });
      }
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error al conectar con la base de datos.',
      });
    } finally {
      setStatusActionLoading(null);
    }
  };

  const pendingCount = useMemo(
    () => driverAccounts.filter((a) => (a.status || 'pending') === 'pending').length,
    [driverAccounts]
  );
  const approvedCount = useMemo(
    () => driverAccounts.filter((a) => a.status === 'approved').length,
    [driverAccounts]
  );
  const rejectedCount = useMemo(
    () => driverAccounts.filter((a) => a.status === 'rejected' || a.status === 'suspended').length,
    [driverAccounts]
  );

  const filteredAccounts = useMemo(() => {
    if (accountsFilter === 'pending') {
      return driverAccounts.filter((a) => (a.status || 'pending') === 'pending');
    }
    if (accountsFilter === 'approved') {
      return driverAccounts.filter((a) => a.status === 'approved');
    }
    if (accountsFilter === 'rejected') {
      return driverAccounts.filter((a) => a.status === 'rejected' || a.status === 'suspended');
    }
    return driverAccounts;
  }, [driverAccounts, accountsFilter]);

  // Check if right now is night time according to currently edited values
  const now = new Date();
  const isNightRightNow = nightFareEnabled && isNightTime(nightStartHour, nightEndHour, now);

  // Clean WhatsApp phone number for link
  const cleanPhone = dispatchWhatsApp.replace(/[^\d]/g, '');

  // Live preview settings object
  const previewSettings: AppFareSettings = useMemo(
    () => ({
      baseFare,
      perKm,
      perMin,
      minFare,
      currency: 'MXN',
      nightFareEnabled,
      nightStartHour,
      nightEndHour,
      nightMultiplier,
      peakMultiplier,
      dispatchWhatsApp: cleanPhone,
      updatedAt: Date.now(),
    }),
    [
      baseFare,
      perKm,
      perMin,
      minFare,
      nightFareEnabled,
      nightStartHour,
      nightEndHour,
      nightMultiplier,
      peakMultiplier,
      cleanPhone,
    ]
  );

  // Live calculation for daytime vs night
  const daytimeSim = useMemo(() => {
    const dayDate = new Date();
    dayDate.setHours(14, 0, 0, 0); // 2:00 PM
    return calculateDynamicFare(simKm, simMin, previewSettings, dayDate);
  }, [simKm, simMin, previewSettings]);

  const nightSim = useMemo(() => {
    const nightDate = new Date();
    nightDate.setHours(23, 30, 0, 0); // 11:30 PM
    return calculateDynamicFare(simKm, simMin, previewSettings, nightDate);
  }, [simKm, simMin, previewSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSaving(true);
    setSaveSuccess(false);

    try {
      const sanitizedPhone = cleanPhone || DEFAULT_FARE_SETTINGS.dispatchWhatsApp;
      await onSave({
        baseFare: Number(baseFare) || 35,
        perKm: Number(perKm) || 12,
        perMin: Number(perMin) || 2.5,
        minFare: Number(minFare) || 45,
        currency: 'MXN',
        nightFareEnabled: Boolean(nightFareEnabled),
        nightStartHour: Number(nightStartHour),
        nightEndHour: Number(nightEndHour),
        nightMultiplier: Number(nightMultiplier) || 1.2,
        peakMultiplier: Number(peakMultiplier) || 1.0,
        dispatchWhatsApp: sanitizedPhone,
        updatedAt: Date.now(),
      });
      setSaveSuccess(true);
      window.setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Error al guardar los ajustes en el servidor.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = () => {
    if (
      !window.confirm(
        '¿Deseas restablecer las tarifas a los valores estándar oficiales de Grupo Taxis Unidos?'
      )
    ) {
      return;
    }
    setDispatchWhatsApp(DEFAULT_FARE_SETTINGS.dispatchWhatsApp);
    setBaseFare(DEFAULT_FARE_SETTINGS.baseFare);
    setPerKm(DEFAULT_FARE_SETTINGS.perKm);
    setPerMin(DEFAULT_FARE_SETTINGS.perMin);
    setMinFare(DEFAULT_FARE_SETTINGS.minFare);
    setNightFareEnabled(DEFAULT_FARE_SETTINGS.nightFareEnabled);
    setNightStartHour(DEFAULT_FARE_SETTINGS.nightStartHour);
    setNightEndHour(DEFAULT_FARE_SETTINGS.nightEndHour);
    setNightMultiplier(DEFAULT_FARE_SETTINGS.nightMultiplier);
    setPeakMultiplier(DEFAULT_FARE_SETTINGS.peakMultiplier);
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-black text-white p-6 shadow-md border-l-8 border-[#EB2026] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#EB2026]" />
            <h1 className="text-xl sm:text-2xl font-extrabold font-display">
              Ajustes de Tarifas y WhatsApp Central
            </h1>
          </div>
          <p className="text-sm text-neutral-300">
            Administración ejecutiva para <span className="text-white font-bold">Haroldo Anguiano (haroldo90)</span>.
            Todos los cambios se propagan en tiempo real a clientes y choferes vía Supabase.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-800 text-xs font-mono font-bold text-neutral-200">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Supabase Sync Activo
          </span>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. WhatsApp de Despacho */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-black">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold">Número de WhatsApp de la Central</h2>
              <p className="text-xs text-neutral-500">
                Número oficial al que se enlazan los pasajeros para solicitar taxis por WhatsApp
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div className="md:col-span-2 space-y-1.5">
              <label htmlFor="admin-wa-input" className="block text-xs font-bold uppercase tracking-wider text-neutral-700">
                Teléfono WhatsApp Oficial (con código de país)
              </label>
              <div className="relative">
                <input
                  id="admin-wa-input"
                  type="text"
                  value={dispatchWhatsApp}
                  onChange={(e) => setDispatchWhatsApp(e.target.value)}
                  placeholder="Ej. +52 1 656 792 6915"
                  className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 font-mono text-base font-semibold text-black focus:outline-none focus:border-black"
                />
              </div>
              <p className="text-xs text-neutral-500">
                Formato limpio detectado para API: <span className="font-mono font-bold text-black">{cleanPhone || 'No asignado'}</span>
              </p>
            </div>

            <div>
              <a
                href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent('Hola Central Taxis Unidos, prueba de conexión.')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                Probar en WhatsApp
              </a>
            </div>
          </div>
        </section>

        {/* 2. Tarifas Base y Costos por Distancia/Tiempo */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-black">
            <div className="w-9 h-9 rounded-xl bg-neutral-100 text-black flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-[#EB2026]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold">Tarifas Regulares Diurnas</h2>
              <p className="text-xs text-neutral-500">
                Tarifa fija de arranque (banderazo) y variables por recorrido
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-1.5">
              <label htmlFor="admin-base-fare" className="block text-xs font-bold text-neutral-600">
                Banderazo Base
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-neutral-500 font-bold">$</span>
                <input
                  id="admin-base-fare"
                  type="number"
                  step="1"
                  min="0"
                  value={baseFare}
                  onChange={(e) => setBaseFare(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-neutral-300 font-mono text-lg font-bold text-black focus:outline-none focus:border-black"
                />
                <span className="text-xs text-neutral-500 font-semibold">MXN</span>
              </div>
              <p className="text-[11px] text-neutral-500">Costo de arranque fijo</p>
            </div>

            <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-1.5">
              <label htmlFor="admin-per-km" className="block text-xs font-bold text-neutral-600">
                Precio por Kilómetro
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-neutral-500 font-bold">$</span>
                <input
                  id="admin-per-km"
                  type="number"
                  step="0.5"
                  min="0"
                  value={perKm}
                  onChange={(e) => setPerKm(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-neutral-300 font-mono text-lg font-bold text-black focus:outline-none focus:border-black"
                />
                <span className="text-xs text-neutral-500 font-semibold">/km</span>
              </div>
              <p className="text-[11px] text-neutral-500">Cálculo de recorrido</p>
            </div>

            <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-1.5">
              <label htmlFor="admin-per-min" className="block text-xs font-bold text-neutral-600">
                Precio por Minuto
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-neutral-500 font-bold">$</span>
                <input
                  id="admin-per-min"
                  type="number"
                  step="0.1"
                  min="0"
                  value={perMin}
                  onChange={(e) => setPerMin(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-neutral-300 font-mono text-lg font-bold text-black focus:outline-none focus:border-black"
                />
                <span className="text-xs text-neutral-500 font-semibold">/min</span>
              </div>
              <p className="text-[11px] text-neutral-500">Tiempo estimado en tráfico</p>
            </div>

            <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-1.5">
              <label htmlFor="admin-min-fare" className="block text-xs font-bold text-neutral-600">
                Tarifa Mínima
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-neutral-500 font-bold">$</span>
                <input
                  id="admin-min-fare"
                  type="number"
                  step="1"
                  min="0"
                  value={minFare}
                  onChange={(e) => setMinFare(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-neutral-300 font-mono text-lg font-bold text-black focus:outline-none focus:border-black"
                />
                <span className="text-xs text-neutral-500 font-semibold">MXN</span>
              </div>
              <p className="text-[11px] text-neutral-500">Mínimo para cualquier viaje</p>
            </div>
          </div>
        </section>

        {/* 3. Tarifa Nocturna Automática */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <Moon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-black">Tarifa Nocturna Automática</h2>
                <p className="text-xs text-neutral-500">
                  Aplica un recargo automático según la hora del reloj del sistema
                </p>
              </div>
            </div>

            {/* Toggle Switch */}
            <label className="inline-flex items-center gap-3 cursor-pointer select-none">
              <span className="text-xs font-bold text-neutral-700">
                {nightFareEnabled ? 'Tarifa Nocturna Activada' : 'Tarifa Nocturna Desactivada'}
              </span>
              <input
                type="checkbox"
                checked={nightFareEnabled}
                onChange={(e) => setNightFareEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="relative w-12 h-6 bg-neutral-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#EB2026]"></div>
            </label>
          </div>

          {/* Current Live Indicator */}
          <div
            className={`p-3 rounded-xl border flex items-center gap-3 text-xs sm:text-sm font-semibold ${
              isNightRightNow
                ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                : 'bg-neutral-50 border-neutral-200 text-neutral-700'
            }`}
          >
            {isNightRightNow ? (
              <>
                <Moon className="w-5 h-5 text-indigo-600 shrink-0" />
                <span>
                  🌙 <strong>EN VIVO:</strong> La tarifa nocturna está <strong>ACTIVA</strong> en este momento (+{Math.round((nightMultiplier - 1) * 100)}%).
                </span>
              </>
            ) : (
              <>
                <Sun className="w-5 h-5 text-amber-500 shrink-0" />
                <span>
                  ☀️ <strong>EN VIVO:</strong> Se está aplicando la tarifa diurna regular en este momento.
                </span>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-night-start" className="block text-xs font-bold text-neutral-700">
                Hora de Inicio (Noche)
              </label>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-neutral-400" />
                <select
                  id="admin-night-start"
                  value={nightStartHour}
                  disabled={!nightFareEnabled}
                  onChange={(e) => setNightStartHour(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-neutral-300 text-sm font-semibold text-black bg-white focus:outline-none focus:border-black disabled:bg-neutral-100"
                >
                  {Array.from({ length: 24 }).map((_, i) => (
                    <option key={`start-${i}`} value={i}>
                      {String(i).padStart(2, '0')}:00 hrs ({i >= 12 ? (i === 12 ? '12:00 PM' : `${i - 12}:00 PM`) : (i === 0 ? '12:00 AM' : `${i}:00 AM`)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-night-end" className="block text-xs font-bold text-neutral-700">
                Hora de Fin (Mañana)
              </label>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-neutral-400" />
                <select
                  id="admin-night-end"
                  value={nightEndHour}
                  disabled={!nightFareEnabled}
                  onChange={(e) => setNightEndHour(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-neutral-300 text-sm font-semibold text-black bg-white focus:outline-none focus:border-black disabled:bg-neutral-100"
                >
                  {Array.from({ length: 24 }).map((_, i) => (
                    <option key={`end-${i}`} value={i}>
                      {String(i).padStart(2, '0')}:00 hrs ({i >= 12 ? (i === 12 ? '12:00 PM' : `${i - 12}:00 PM`) : (i === 0 ? '12:00 AM' : `${i}:00 AM`)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-night-mult" className="block text-xs font-bold text-neutral-700">
                Multiplicador Nocturno
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="admin-night-mult"
                  type="number"
                  step="0.05"
                  min="1.0"
                  max="3.0"
                  value={nightMultiplier}
                  disabled={!nightFareEnabled}
                  onChange={(e) => setNightMultiplier(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-neutral-300 font-mono text-sm font-bold text-black focus:outline-none focus:border-black disabled:bg-neutral-100"
                />
                <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-2 rounded-lg shrink-0">
                  +{Math.round((nightMultiplier - 1) * 100)}%
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Multiplicador de Demanda / Horas Pico / Lluvia */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-black">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold">Multiplicador de Demanda / Clima / Horas Pico</h2>
              <p className="text-xs text-neutral-500">
                Ajuste variable para días de lluvia intensa, tráfico severo o eventos especiales
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {[
              { label: 'Normal (1.0x)', val: 1.0, desc: 'Sin recargo' },
              { label: 'Tráfico (+15%)', val: 1.15, desc: 'Demanda media' },
              { label: 'Lluvia (+25%)', val: 1.25, desc: 'Clima lluvioso' },
              { label: 'Pico Severo (+50%)', val: 1.5, desc: 'Tormenta / Feriados' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setPeakMultiplier(opt.val)}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer border ${
                  peakMultiplier === opt.val
                    ? 'bg-black text-white border-black shadow-sm'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <div className="flex items-center gap-2 ml-auto">
              <span className="text-xs text-neutral-500 font-semibold">Personalizado:</span>
              <input
                type="number"
                step="0.05"
                min="1.0"
                max="3.0"
                value={peakMultiplier}
                onChange={(e) => setPeakMultiplier(Number(e.target.value))}
                className="w-24 min-h-[38px] px-2 rounded-lg border border-neutral-300 font-mono text-sm font-bold text-center text-black focus:outline-none focus:border-black"
              />
              <span className="text-xs font-bold font-mono">x</span>
            </div>
          </div>
        </section>

        {/* 5. Simulador en Vivo para Comprobar Resultados */}
        <section className="rounded-2xl bg-neutral-900 text-white p-5 sm:p-6 shadow-md space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-[#EB2026]" />
              <h2 className="text-base sm:text-lg font-bold font-display">
                Simulador de Tarifas en Tiempo Real
              </h2>
            </div>
            <span className="text-xs text-neutral-400">Verifica cómo cobrará la app</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-neutral-400 uppercase mb-1">
                Distancia prueba (km)
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={simKm}
                onChange={(e) => setSimKm(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-lg bg-neutral-800 border border-neutral-700 font-mono text-sm font-bold text-white focus:outline-none focus:border-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-400 uppercase mb-1">
                Tiempo prueba (min)
              </label>
              <input
                type="number"
                step="1"
                min="1"
                value={simMin}
                onChange={(e) => setSimMin(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-lg bg-neutral-800 border border-neutral-700 font-mono text-sm font-bold text-white focus:outline-none focus:border-white"
              />
            </div>

            {/* Daytime outcome */}
            <div className="p-3 rounded-xl bg-neutral-800/80 border border-neutral-700">
              <span className="text-[11px] text-amber-400 block font-semibold">☀️ Tarifa Diurna</span>
              <span className="font-mono text-xl font-bold text-white">
                ${daytimeSim.fare} MXN
              </span>
              <span className="text-[10px] text-neutral-400 block">
                {peakMultiplier > 1 ? `x${peakMultiplier} pico` : 'Tarifa normal'}
              </span>
            </div>

            {/* Night outcome */}
            <div className="p-3 rounded-xl bg-neutral-800/80 border border-neutral-700">
              <span className="text-[11px] text-indigo-400 block font-semibold">🌙 Tarifa Nocturna</span>
              <span className="font-mono text-xl font-bold text-white">
                ${nightSim.fare} MXN
              </span>
              <span className="text-[10px] text-neutral-400 block">
                {nightFareEnabled ? `+${Math.round((nightMultiplier - 1) * 100)}% noche` : 'Misma diurna'}
              </span>
            </div>
          </div>
        </section>

        {/* 6. Auditoría y Expedientes de Choferes (Solo Administración Haroldo90) */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center shrink-0">
                <Users className="w-5 h-5 text-[#EB2026]" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-black flex items-center gap-2">
                  <span>Expedientes y Aprobación de Choferes</span>
                  {pendingCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                      {pendingCount} Pendiente{pendingCount > 1 ? 's' : ''}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-neutral-500">
                  Panel de validación exclusivo para Haroldo90. Revisa documentos oficiales (INE, Licencia, Taxi y Placas) en tamaño grande y aprueba o rechaza solicitudes de registro.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void fetchAccounts()}
                disabled={loadingAccounts}
                className="px-3 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                title="Volver a cargar solicitudes desde Supabase"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-neutral-500 ${loadingAccounts ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold shrink-0">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                Confidencial
              </span>
            </div>
          </div>

          {/* Status update feedback alert (auto-closes in 5s) */}
          {statusFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 animate-fade-in ${
                statusFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {statusFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{statusFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusFeedback(null)}
                className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Filter tabs */}
          <div className="flex flex-wrap gap-2 pt-1 border-b border-neutral-200 pb-3">
            <button
              type="button"
              onClick={() => setAccountsFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                accountsFilter === 'all'
                  ? 'bg-black text-white shadow-xs'
                  : 'bg-neutral-100 text-neutral-600 hover:text-black hover:bg-neutral-200'
              }`}
            >
              Todos ({driverAccounts.length})
            </button>
            <button
              type="button"
              onClick={() => setAccountsFilter('pending')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                accountsFilter === 'pending'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
              }`}
            >
              {pendingCount > 0 && <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />}
              <span>Pendientes ({pendingCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setAccountsFilter('approved')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                accountsFilter === 'approved'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
              }`}
            >
              Aprobados ({approvedCount})
            </button>
            <button
              type="button"
              onClick={() => setAccountsFilter('rejected')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                accountsFilter === 'rejected'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200'
              }`}
            >
              Rechazados / Pausados ({rejectedCount})
            </button>
          </div>

          {loadingAccounts ? (
            <div className="py-8 text-center text-xs text-neutral-500 space-y-2">
              <RefreshCw className="w-5 h-5 mx-auto animate-spin text-neutral-400" />
              <p>Cargando expedientes de choferes...</p>
            </div>
          ) : filteredAccounts.length === 0 ? (
            <div className="p-6 rounded-xl bg-neutral-50 border border-neutral-200 text-center text-xs text-neutral-600 space-y-1">
              <p className="font-bold text-neutral-800">
                {accountsFilter === 'pending'
                  ? 'No hay solicitudes de choferes pendientes de revisión.'
                  : accountsFilter === 'rejected'
                  ? 'No hay choferes en lista de rechazados o suspendidos.'
                  : 'No se encontraron choferes registrados en esta categoría.'}
              </p>
              <p className="text-neutral-500">
                Cuando un nuevo taxista se registre con sus fotografías oficiales, aparecerá aquí para tu validación.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAccounts.map((account) => {
                const isPending = (account.status || 'pending') === 'pending';
                const isApproved = account.status === 'approved';
                const isRejected = account.status === 'rejected';
                const isSuspended = account.status === 'suspended';

                return (
                  <div
                    key={account.username}
                    className={`rounded-2xl border p-4.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                      isPending
                        ? 'border-amber-300 bg-amber-50/30'
                        : isRejected
                        ? 'border-rose-200 bg-rose-50/20'
                        : 'border-neutral-200 bg-[#FBFBFC]'
                    }`}
                  >
                    {/* Chofer info & clickable avatar */}
                    <div className="flex items-center gap-3.5 min-w-0">
                      {account.avatar_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDocPreview({
                              url: account.avatar_url!,
                              title: 'Fotografía de Perfil del Chofer',
                              driver: account.full_name || account.username,
                              username: account.username,
                              unitNumber: account.unit_number,
                              plate: account.plate,
                              status: account.status || 'pending',
                            })
                          }
                          className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-neutral-300 hover:border-[#EB2026] group bg-neutral-200 shrink-0 cursor-pointer shadow-xs transition-all"
                          title="Clic para ver foto de perfil en tamaño grande"
                        >
                          <img
                            src={account.avatar_url}
                            alt={account.full_name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white">
                            <Maximize2 className="w-4 h-4" />
                          </div>
                          <span className="absolute bottom-0 right-0 bg-[#EB2026] text-white text-[9px] font-mono font-bold px-1 rounded-tl-sm">
                            U{account.unit_number}
                          </span>
                        </button>
                      ) : (
                        <div className="w-14 h-14 rounded-2xl bg-[#EB2026] text-white flex flex-col items-center justify-center font-mono font-bold shrink-0 shadow-xs">
                          <span className="text-[9px] leading-none">UNIDAD</span>
                          <span className="text-lg leading-tight">{account.unit_number}</span>
                        </div>
                      )}

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-black truncate">
                            {account.full_name || `Chofer Unidad ${account.unit_number}`}
                          </p>
                          {isPending && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                              <Clock className="w-3 h-3 text-amber-600" />
                              Pendiente de Revisión
                            </span>
                          )}
                          {isApproved && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Aprobado y Activo
                            </span>
                          )}
                          {isRejected && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-[11px] font-bold">
                              <XCircle className="w-3 h-3 text-rose-600" />
                              Rechazado
                            </span>
                          )}
                          {isSuspended && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-neutral-200 text-neutral-800 border border-neutral-300 text-[11px] font-bold">
                              <Ban className="w-3 h-3 text-neutral-600" />
                              Pausado / Suspendido
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-neutral-500 font-mono">
                          Usuario: <span className="text-black font-semibold">{account.username}</span> · Unidad:{' '}
                          <span className="text-black font-semibold">#{account.unit_number}</span> · Placas:{' '}
                          <span className="text-black font-semibold">{account.plate || `TU-${account.unit_number}`}</span>
                        </p>
                        <p className="text-xs text-neutral-600 font-mono">
                          WhatsApp:{' '}
                          <a
                            href={`https://wa.me/${account.whatsapp_phone.replace(/[^\d]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-emerald-700 hover:underline"
                          >
                            {account.whatsapp_phone}
                          </a>
                        </p>
                      </div>
                    </div>

                    {/* Botones de documentos (Clic para ver en grande) y acciones de aprobación */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                      {/* Document photo triggers */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {account.avatar_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: account.avatar_url!,
                                title: 'Fotografía de Perfil del Chofer',
                                driver: account.full_name || account.username,
                                username: account.username,
                                unitNumber: account.unit_number,
                                plate: account.plate,
                                status: account.status || 'pending',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 flex items-center gap-1 cursor-pointer shadow-2xs"
                            title="Ver fotografía de perfil en grande"
                          >
                            <Eye className="w-3.5 h-3.5 text-neutral-500" />
                            <span>Perfil</span>
                          </button>
                        )}

                        {account.taxi_photo_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: account.taxi_photo_url!,
                                title: 'Fotografía del Taxi / Vehículo',
                                driver: account.full_name || account.username,
                                username: account.username,
                                unitNumber: account.unit_number,
                                plate: account.plate,
                                status: account.status || 'pending',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 flex items-center gap-1 cursor-pointer shadow-2xs"
                            title="Ver vehículo en grande"
                          >
                            <Car className="w-3.5 h-3.5 text-neutral-500" />
                            <span>Taxi</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-neutral-400 px-1.5">Sin foto taxi</span>
                        )}

                        {account.plate_photo_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: account.plate_photo_url!,
                                title: 'Fotografía Oficial de Placas',
                                driver: account.full_name || account.username,
                                username: account.username,
                                unitNumber: account.unit_number,
                                plate: account.plate,
                                status: account.status || 'pending',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 flex items-center gap-1 cursor-pointer shadow-2xs"
                            title="Ver placas en grande"
                          >
                            <Eye className="w-3.5 h-3.5 text-neutral-500" />
                            <span>Placas</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-neutral-400 px-1.5">Sin foto placas</span>
                        )}

                        {account.ine_photo_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: account.ine_photo_url!,
                                title: 'Identificación Oficial (INE)',
                                driver: account.full_name || account.username,
                                username: account.username,
                                unitNumber: account.unit_number,
                                plate: account.plate,
                                status: account.status || 'pending',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-xs font-bold text-amber-900 flex items-center gap-1 cursor-pointer shadow-2xs"
                            title="Ver documento oficial INE en grande"
                          >
                            <FileText className="w-3.5 h-3.5 text-amber-700" />
                            <span>INE</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-neutral-400 px-1.5">Sin INE</span>
                        )}

                        {account.license_photo_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                url: account.license_photo_url!,
                                title: 'Licencia de Conducir Oficial',
                                driver: account.full_name || account.username,
                                username: account.username,
                                unitNumber: account.unit_number,
                                plate: account.plate,
                                status: account.status || 'pending',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-xs font-bold text-indigo-900 flex items-center gap-1 cursor-pointer shadow-2xs"
                            title="Ver licencia de conducir en grande"
                          >
                            <FileText className="w-3.5 h-3.5 text-indigo-700" />
                            <span>Licencia</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-neutral-400 px-1.5">Sin Licencia</span>
                        )}
                      </div>

                      {/* Decision buttons (Aprobar / Rechazar) */}
                      <div className="flex items-center gap-2 pt-2 sm:pt-0 sm:border-l sm:border-neutral-200 sm:pl-3">
                        {!isApproved && (
                          <button
                            type="button"
                            disabled={statusActionLoading === account.username}
                            onClick={() => void handleUpdateAccountStatus(account.username, 'approved')}
                            className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all active:scale-[0.98]"
                            title="Aprobar registro de chofer para que pueda iniciar turno"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>
                              {statusActionLoading === account.username ? 'Aprobando...' : 'Aprobar Chofer'}
                            </span>
                          </button>
                        )}

                        {!isRejected && (
                          <button
                            type="button"
                            disabled={statusActionLoading === account.username}
                            onClick={() => void handleUpdateAccountStatus(account.username, 'rejected')}
                            className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all active:scale-[0.98]"
                            title="Rechazar solicitud de chofer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>
                              {statusActionLoading === account.username ? 'Rechazando...' : 'Rechazar'}
                            </span>
                          </button>
                        )}

                        {isApproved && account.username !== 'haroldo90' && (
                          <button
                            type="button"
                            disabled={statusActionLoading === account.username}
                            onClick={() => void handleUpdateAccountStatus(account.username, 'suspended')}
                            className="px-2.5 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 disabled:opacity-50 text-neutral-700 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-all"
                            title="Suspender temporalmente al chofer"
                          >
                            <Ban className="w-3.5 h-3.5 text-neutral-500" />
                            <span>Pausar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Feedback banners */}
        {saveSuccess && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="text-sm">
              <p className="font-bold">¡Ajustes guardados exitosamente en Supabase!</p>
              <p className="text-xs text-emerald-700">
                El número de WhatsApp ({cleanPhone}) y las tarifas configuradas ya están activos para todos los usuarios.
              </p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-300 text-red-900 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
            <div className="text-sm">
              <p className="font-bold">Error al actualizar tarifas</p>
              <p className="text-xs text-red-700">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Actions bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="w-full sm:w-auto min-h-[48px] px-5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-800 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-4 h-4 text-neutral-500" />
            Restablecer valores predeterminados
          </button>

          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto min-h-[50px] px-8 rounded-xl bg-[#EB2026] hover:bg-[#C8191E] disabled:bg-neutral-400 text-white font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-md hover:shadow-lg cursor-pointer transition-all"
          >
            <Save className="w-5 h-5" />
            {saving ? 'Guardando en Supabase...' : 'Guardar y Aplicar Cambios'}
          </button>
        </div>
      </form>

      {/* Lightbox para Inspeccionar Documentos Oficiales de Choferes */}
      {docPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-3 sm:p-6 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => setDocPreview(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-neutral-900 rounded-3xl overflow-hidden border border-neutral-700 shadow-2xl p-4 sm:p-6 space-y-4 max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header with driver info and document title */}
            <div className="flex items-start justify-between text-white border-b border-neutral-800 pb-3 shrink-0">
              <div className="space-y-1 min-w-0 pr-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono font-bold text-amber-400 uppercase tracking-widest block">
                    Expediente Oficial · {docPreview.driver}
                  </span>
                  {docPreview.unitNumber && (
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#EB2026] text-white">
                      Unidad #{docPreview.unitNumber}
                    </span>
                  )}
                  {docPreview.plate && (
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300">
                      Placa: {docPreview.plate}
                    </span>
                  )}
                  {docPreview.status === 'pending' && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Pendiente
                    </span>
                  )}
                  {docPreview.status === 'approved' && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      Aprobado
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#EB2026] shrink-0" />
                  <span className="truncate">{docPreview.title}</span>
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setDocPreview(null)}
                className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white cursor-pointer transition-colors shrink-0"
                aria-label="Cerrar vista grande"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* High-Resolution Document / Photo Viewer */}
            <div className="rounded-2xl overflow-hidden bg-black flex-1 min-h-[300px] max-h-[64vh] flex items-center justify-center p-2 relative">
              <img
                src={docPreview.url}
                alt={docPreview.title}
                className="max-h-[60vh] w-auto max-w-full object-contain select-none"
              />
            </div>

            {/* Bottom Bar: Action buttons directly within modal */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-400 pt-1 shrink-0">
              <span className="hidden sm:inline">Expediente archivado en Supabase · Grupo Taxis Unidos Camargo</span>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                {docPreview.username && docPreview.status !== 'approved' && (
                  <button
                    type="button"
                    disabled={statusActionLoading === docPreview.username}
                    onClick={() => {
                      void handleUpdateAccountStatus(docPreview.username!, 'approved');
                    }}
                    className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-md transition-all active:scale-[0.98]"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Aprobar Solicitud Ahora</span>
                  </button>
                )}

                {docPreview.username && docPreview.status !== 'rejected' && (
                  <button
                    type="button"
                    disabled={statusActionLoading === docPreview.username}
                    onClick={() => {
                      void handleUpdateAccountStatus(docPreview.username!, 'rejected');
                    }}
                    className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-md transition-all active:scale-[0.98]"
                  >
                    <UserX className="w-4 h-4" />
                    <span>Rechazar</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setDocPreview(null)}
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-semibold cursor-pointer transition-colors"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
