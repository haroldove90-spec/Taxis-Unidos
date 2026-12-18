import React from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  Navigation,
  AlertTriangle,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  playAlertSound,
  requestNotificationPermission,
  type AppNotification,
} from '../lib/notifications';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkAllAsRead: () => void;
  onClearAll: () => void;
  userRole: 'passenger' | 'driver';
}

function formatNotificationTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onMarkAllAsRead,
  onClearAll,
  userRole,
}) => {
  const filtered = notifications.filter(
    (n) => n.role === userRole || n.role === 'all'
  );

  const handleTestSound = () => {
    playAlertSound(userRole === 'driver' ? 'new_request' : 'trip_accepted');
  };

  const handleEnablePermissions = async () => {
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      playAlertSound('trip_completed');
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-black">Centro de Notificaciones</h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Avisos en tiempo real con alertas sonoras, vibración y popups de viaje
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTestSound}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-black text-xs font-semibold cursor-pointer"
            title="Probar sonido de notificación"
          >
            <Volume2 className="w-4 h-4 text-[#EB2026]" />
            <span>Probar Beep</span>
          </button>

          {typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission !== 'granted' && (
              <button
                type="button"
                onClick={() => void handleEnablePermissions()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-black text-white hover:bg-neutral-800 text-xs font-semibold cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                <span>Activar avisos del celular</span>
              </button>
            )}
        </div>
      </div>

      {filtered.length > 0 && (
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={onMarkAllAsRead}
            className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600 hover:text-black cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Marcar todas como leídas</span>
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#EB2026] hover:underline cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Limpiar historial</span>
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-neutral-100 text-neutral-400 flex items-center justify-center mx-auto">
            <Bell className="w-6 h-6" />
          </div>
          <p className="text-base font-bold text-black">No tienes notificaciones pendientes</p>
          <p className="text-xs text-neutral-500 max-w-sm mx-auto">
            {userRole === 'driver'
              ? 'Cuando un pasajero pida un taxi, sonará un beep sonoro y recibirás la solicitud aquí y en pantalla.'
              : 'Cuando un taxi acepte tu viaje, llegue o finalice, recibirás el aviso sonoro y en pantalla al instante.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const Icon =
              item.type === 'new_request'
                ? Bell
                : item.type === 'trip_completed'
                  ? CheckCircle2
                  : item.type === 'trip_cancelled'
                    ? AlertTriangle
                    : Navigation;
            return (
              <article
                key={item.id}
                className={`rounded-2xl p-4 sm:p-5 flex items-start gap-4 border transition-all ${
                  item.read
                    ? 'bg-white border-neutral-200 text-neutral-800'
                    : 'bg-white border-l-4 border-l-[#EB2026] border-neutral-200 shadow-xs'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    item.type === 'new_request'
                      ? 'bg-[#EB2026] text-white'
                      : 'bg-black text-white'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-black truncate">{item.title}</h3>
                    <span className="font-mono text-xs text-neutral-400 tabular-nums shrink-0">
                      {formatNotificationTime(item.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
                    {item.body}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
