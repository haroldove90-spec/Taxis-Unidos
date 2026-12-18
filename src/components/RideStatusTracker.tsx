import React from 'react';
import { Check } from 'lucide-react';
import { RIDE_STEPS, type RideStatus } from '../types';

interface RideStatusTrackerProps {
  status: RideStatus;
}

export const RideStatusTracker: React.FC<RideStatusTrackerProps> = ({ status }) => {
  if (status === 'cancelled') {
    return (
      <div className="rounded-xl bg-neutral-100 px-4 py-3 text-sm font-semibold text-neutral-700">
        Viaje cancelado
      </div>
    );
  }

  const currentIndex = RIDE_STEPS.findIndex((step) => step.key === status);

  return (
    <div aria-label="Estado del viaje" className="w-full">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-neutral-500">Estado del viaje</span>
        <span className="text-sm font-bold text-[#EB2026]">
          {RIDE_STEPS[currentIndex]?.label ?? 'En proceso'}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {RIDE_STEPS.map((step, index) => {
          const isCompleted = index < currentIndex || status === 'completed';
          const isCurrent = index === currentIndex && status !== 'completed';
          return (
            <div key={step.key} className="flex flex-col items-center text-center">
              <div className="w-full flex items-center justify-center mb-1.5">
                <div
                  className={`h-2 w-full rounded-full transition-colors ${
                    isCompleted
                      ? 'bg-black'
                      : isCurrent
                        ? 'bg-[#EB2026]'
                        : 'bg-neutral-200'
                  }`}
                />
              </div>
              <div className="flex items-center gap-0.5 justify-center">
                {isCompleted && <Check className="w-3 h-3 text-black shrink-0" />}
                <span
                  className={`text-[10px] sm:text-[11px] leading-tight ${
                    isCurrent
                      ? 'font-bold text-[#EB2026]'
                      : isCompleted
                        ? 'font-semibold text-black'
                        : 'font-medium text-neutral-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
