import React, { useState } from 'react';
import { Download, Share, Smartphone, Monitor, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'compact';
  collapsed?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  collapsed = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-black hover:bg-neutral-100 transition-colors cursor-pointer"
          title="Instalar Taxis Unidos"
        >
          <Download className="w-5 h-5 text-[#EB2026] shrink-0" />
          {!collapsed && <span className="whitespace-nowrap truncate">Instalar App</span>}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#EB2026] hover:bg-[#C8191E] active:scale-[0.98] text-white px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
          title="Instalar Taxis Unidos"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Instalar</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl border border-neutral-200">
            <div className="flex items-center justify-between gap-4">
              <h3 id="pwa-install-title" className="text-lg font-bold text-black">
                Instalar Taxis Unidos
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm text-neutral-700">
              {isIOS ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <Share className="w-5 h-5 text-[#EB2026] shrink-0 mt-0.5" />
                    <p>
                      <strong className="text-black">1.</strong> Toca el botón{' '}
                      <strong className="text-black">Compartir</strong> en la barra inferior de
                      Safari.
                    </p>
                  </div>
                  <div className="flex items-start gap-3">
                    <Smartphone className="w-5 h-5 text-black shrink-0 mt-0.5" />
                    <p>
                      <strong className="text-black">2.</strong> Desliza y selecciona{' '}
                      <strong className="text-black">Agregar a inicio</strong>, luego pulsa{' '}
                      <strong className="text-black">Agregar</strong>.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <Smartphone className="w-5 h-5 text-[#EB2026] shrink-0 mt-0.5" />
                    <p>
                      <strong className="text-black">Android (Chrome):</strong> Abre el menú{' '}
                      <strong className="text-black">⋮</strong> y elige{' '}
                      <strong className="text-black">Instalar aplicación</strong> o{' '}
                      <strong className="text-black">Agregar a pantalla principal</strong>.
                    </p>
                  </div>
                  <div className="flex items-start gap-3">
                    <Share className="w-5 h-5 text-black shrink-0 mt-0.5" />
                    <p>
                      <strong className="text-black">iPhone / iPad (Safari):</strong> Toca{' '}
                      <strong className="text-black">Compartir</strong> y elige{' '}
                      <strong className="text-black">Agregar a inicio</strong>.
                    </p>
                  </div>
                  <div className="flex items-start gap-3">
                    <Monitor className="w-5 h-5 text-black shrink-0 mt-0.5" />
                    <p>
                      <strong className="text-black">Computadora (Chrome / Edge):</strong> Haz clic
                      en el ícono de instalación en la barra de direcciones.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[48px] rounded-xl bg-black text-white font-semibold text-sm hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
