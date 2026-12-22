import React, { useEffect } from 'react';
import { Bell, CheckCircle2, Navigation, AlertTriangle, X, ChevronRight, DollarSign } from 'lucide-react';
import type { AppNotification } from '../lib/notifications';

interface NotificationToastProps {
  notification: AppNotification | null;
  onDismiss: () => void;
  onClick?: () => void;
}

export const NotificationToast: React.FC<NotificationToastProps> = ({
  notification,
  onDismiss,
  onClick,
}) => {
  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [notification, onDismiss]);

  if (!notification) return null;

  const isPayment =
    notification.title.toLowerCase().includes('pagado') ||
    notification.title.toLowerCase().includes('pago');

  const Icon = isPayment
    ? DollarSign
    : notification.type === 'new_request'
      ? Bell
      : notification.type === 'trip_completed'
        ? CheckCircle2
        : notification.type === 'trip_cancelled'
          ? AlertTriangle
          : Navigation;

  const handleCardClick = () => {
    if (onClick) {
      onClick();
    }
    onDismiss();
  };

  return (
    <div
      role="alert"
      className="fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-50 w-[94%] max-w-md animate-bounce-short cursor-pointer"
      onClick={handleCardClick}
    >
      <div className={`relative overflow-hidden rounded-2xl bg-black text-white shadow-2xl border-2 p-4 transition-transform active:scale-[0.99] ${
        isPayment ? 'border-emerald-500' : 'border-[#EB2026]'
      }`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 mt-0.5 shadow-md ${
              isPayment ? 'bg-emerald-600' : 'bg-[#EB2026]'
            }`}>
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-white truncate">{notification.title}</h4>
              <p className="text-xs text-neutral-300 line-clamp-2 mt-0.5 leading-relaxed">
                {notification.body}
              </p>
              <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-[#EB2026]">
                <span>Toca para ver en Notificaciones</span>
                <ChevronRight className="w-3 h-3" />
                <span className="text-neutral-500 font-normal ml-auto">5s</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-white cursor-pointer"
            aria-label="Cerrar notificación"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5-second countdown progress bar */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-neutral-800 overflow-hidden">
          <div
            className="h-full bg-[#EB2026] origin-left"
            style={{
              animation: 'shrinkWidth 5000ms linear forwards',
            }}
          />
        </div>
      </div>
      <style>{`
        @keyframes shrinkWidth {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  );
};
