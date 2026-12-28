import React, { useRef, useState } from 'react';
import { Camera, Check, Image as ImageIcon, Loader2, Lock, Trash2, Upload } from 'lucide-react';
import { compressImage } from '../lib/imageUtils';

interface PhotoUploadFieldProps {
  id: string;
  label: string;
  description: string;
  isConfidential?: boolean;
  value?: string;
  onChange: (dataUrl: string) => void;
  required?: boolean;
}

export const PhotoUploadField: React.FC<PhotoUploadFieldProps> = ({
  id,
  label,
  description,
  isConfidential = false,
  value,
  onChange,
  required = false,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError('');
    setLoading(true);

    try {
      const compressedDataUrl = await compressImage(file, 960, 960, 0.75);
      onChange(compressedDataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar la fotografía.');
    } finally {
      setLoading(false);
      // Reset input value so same file can be selected again if needed
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-1.5 rounded-2xl border border-neutral-200 bg-[#FBFBFC] p-3.5 transition-all">
      <div className="flex items-start justify-between gap-2">
        <div>
          <label htmlFor={id} className="block text-xs font-bold text-black uppercase tracking-wide">
            {label} {required && <span className="text-[#EB2026]">*</span>}
          </label>
          <p className="text-[11px] text-neutral-500 leading-tight mt-0.5">{description}</p>
        </div>
        {isConfidential ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold shrink-0">
            <Lock className="w-2.5 h-2.5" />
            Privado / Admin
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-[10px] font-bold shrink-0">
            Visible al Pasajero
          </span>
        )}
      </div>

      <input
        ref={fileInputRef}
        id={id}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {value ? (
        <div className="flex items-center gap-3 pt-1">
          <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-neutral-300 bg-neutral-100 shrink-0 shadow-xs">
            <img
              src={value}
              alt={label}
              className="w-full h-full object-cover"
            />
            <div className="absolute top-1 right-1 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
              <Check className="w-3 h-3 stroke-[3]" />
            </div>
          </div>
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1">
              <span>✓ Fotografía cargada</span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="px-2.5 py-1 rounded-lg bg-white border border-neutral-300 text-neutral-800 text-xs font-semibold hover:bg-neutral-50 transition-colors cursor-pointer"
              >
                Cambiar foto
              </button>
              <button
                type="button"
                onClick={() => onChange('')}
                disabled={loading}
                className="p-1.5 rounded-lg text-neutral-500 hover:text-[#EB2026] hover:bg-red-50 transition-colors cursor-pointer"
                title="Eliminar foto"
                aria-label="Eliminar foto"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
          className="w-full min-h-[58px] rounded-xl border border-dashed border-neutral-300 hover:border-black bg-white hover:bg-neutral-50 p-3 flex items-center justify-center gap-2 text-neutral-700 transition-colors cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#EB2026]" />
              <span className="text-xs font-semibold text-neutral-600">Optimizando imagen...</span>
            </>
          ) : (
            <>
              <div className="w-7 h-7 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-600">
                <Camera className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-neutral-800">
                Tomar foto o subir de galería
              </span>
            </>
          )}
        </button>
      )}

      {error && <p className="text-[11px] font-semibold text-[#EB2026]">{error}</p>}
    </div>
  );
};
