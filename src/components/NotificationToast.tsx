import React from 'react';
import { Bell, CheckCircle2, Navigation, AlertTriangle, X } from 'lucide-react';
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
  if (!notification) return null;

  const Icon =
    notification.type === 'new_request'
      ? Bell
      : notification.type === 'trip_completed'
        ? CheckCircle2
        : notification.type === 'trip_cancelled'
          ? AlertTriangle
          : Navigation;

  return (
    <div
      role="alert"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md animate-bounce-short"
    >
      <div
        onClick={onClick}
        className="flex items-start justify-between gap-3 p-4 rounded-2xl bg-black text-white shadow-2xl border-2 border-[#EB2026] cursor-pointer"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#EB2026] text-white flex items-center justify-center shrink-0 mt-0.5">
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-white truncate">{notification.title}</h4>
            <p className="text-xs text-neutral-300 line-clamp-2 mt-0.5 leading-relaxed">
              {notification.body}
            </p>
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
    </div>
  );
};
