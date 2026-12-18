import React, { useCallback, useState } from 'react';
import { Crosshair, Loader2, MapPin, X } from 'lucide-react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { GeoPoint, PlaceLocation } from '../types';

interface PlaceSearchInputProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  onSelectPlace: (place: PlaceLocation) => void;
  onUseCurrentLocation?: () => void;
  locating?: boolean;
  onPickOnMap?: () => void;
  isPickingOnMap?: boolean;
  biasCenter?: GeoPoint;
  dotColor: 'black' | 'red';
  disabled?: boolean;
}

export const PlaceSearchInput: React.FC<PlaceSearchInputProps> = ({
  id,
  label,
  placeholder,
  value,
  onChangeText,
  onSelectPlace,
  onUseCurrentLocation,
  locating = false,
  onPickOnMap,
  isPickingOnMap = false,
  biasCenter,
  dotColor,
  disabled = false,
}) => {
  const placesLib = useMapsLibrary('places');
  const [focused, setFocused] = useState(false);
  const [selecting, setSelecting] = useState(false);

  const { suggestions, isLoading, error, retry, resetSession } = useAutocompleteSuggestions(
    focused ? value : '',
    biasCenter?.lat,
    biasCenter?.lng
  );

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;

      const place = suggestion.placePrediction.toPlace();
      setSelecting(true);
      try {
        await place.fetchFields({
          fields: ['location', 'displayName', 'formattedAddress'],
        });

        const loc = place.location;
        if (loc) {
          const address =
            place.formattedAddress ||
            place.displayName ||
            suggestion.placePrediction.text.text;
          onChangeText(address);
          onSelectPlace({
            address,
            lat: loc.lat(),
            lng: loc.lng(),
          });
        }
        resetSession();
        setFocused(false);
      } catch (err: unknown) {
        const msg = String(err ?? '');
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Error fetching place details:', err);
      } finally {
        setSelecting(false);
      }
    },
    [placesLib, onChangeText, onSelectPlace, resetSession]
  );

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1.5">
        <label htmlFor={id} className="text-xs font-semibold text-neutral-700">
          {label}
        </label>
        <div className="flex items-center gap-3">
          {onUseCurrentLocation && (
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={locating || disabled}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#EB2026] hover:text-[#C8191E] disabled:opacity-50 py-1 cursor-pointer whitespace-nowrap"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Crosshair className="w-3.5 h-3.5" />
              )}
              <span>Usar mi ubicación actual</span>
            </button>
          )}
          {onPickOnMap && (
            <button
              type="button"
              onClick={onPickOnMap}
              disabled={disabled}
              className={`inline-flex items-center gap-1 text-xs font-semibold py-1 cursor-pointer whitespace-nowrap ${
                isPickingOnMap ? 'text-[#EB2026] underline' : 'text-neutral-600 hover:text-black'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{isPickingOnMap ? 'Toca el mapa' : 'En mapa'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className={`absolute left-3.5 w-2.5 h-2.5 shrink-0 ${
            dotColor === 'red' ? 'bg-[#EB2026] rounded-xs' : 'bg-black rounded-full'
          }`}
        />
        <input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            window.setTimeout(() => setFocused(false), 180);
          }}
          onChange={(e) => {
            onChangeText(e.target.value);
            if (!focused) setFocused(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && suggestions.length > 0 && suggestions[0]?.placePrediction) {
              e.preventDefault();
              void handleSelectSuggestion(suggestions[0]);
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full min-h-[48px] pl-9 pr-10 rounded-xl bg-neutral-100 border border-transparent focus:bg-white focus:border-black text-sm sm:text-base text-black placeholder:text-neutral-500 transition-colors focus:outline-none disabled:opacity-60"
        />

        {value && !disabled && (
          <button
            type="button"
            onClick={() => {
              onChangeText('');
              resetSession();
            }}
            className="absolute right-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-black cursor-pointer"
            aria-label="Limpiar dirección"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Suggestions Dropdown */}
      {focused && (isLoading || selecting || suggestions.length > 0 || error) && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl bg-white border border-neutral-200 shadow-xl overflow-hidden">
          {(isLoading || selecting) && (
            <div className="flex items-center gap-2 px-4 py-3 text-xs text-neutral-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#EB2026]" />
              <span>{selecting ? 'Obteniendo ubicación...' : 'Buscando direcciones...'}</span>
            </div>
          )}

          {error && !isLoading && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-neutral-600">
              <span>No se pudieron cargar sugerencias. Puedes marcar el punto en el mapa.</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={retry}
                className="font-semibold text-[#EB2026] hover:underline whitespace-nowrap cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          )}

          {suggestions.length > 0 && (
            <ul className="divide-y divide-neutral-100 max-h-60 overflow-y-auto">
              {suggestions.map((suggestion) => {
                const pred = suggestion.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void handleSelectSuggestion(suggestion)}
                      className="w-full text-left px-4 py-3 min-h-[48px] flex items-start gap-3 hover:bg-neutral-50 transition-colors cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
                      <span className="text-sm text-black leading-snug">{pred.text.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
