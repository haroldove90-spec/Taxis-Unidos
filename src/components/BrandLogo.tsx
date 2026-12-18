import React, { useState } from 'react';
import { BRAND_LOGO_URL } from '../types';

interface BrandLogoProps {
  className?: string;
  alt?: string;
}

/**
 * Unencapsulated institutional logo for Taxis Unidos.
 * Falls back smoothly to local /taxilogo.png if remote image is unreachable.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = 'h-10 w-auto object-contain',
  alt = 'Grupo Taxis Unidos',
}) => {
  const [src, setSrc] = useState(BRAND_LOGO_URL);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="font-display font-extrabold tracking-tight text-black text-xl whitespace-nowrap">
        Taxis <span className="text-[#EB2026]">Unidos</span>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (src !== '/taxilogo.png') {
          setSrc('/taxilogo.png');
        } else {
          setFailed(true);
        }
      }}
    />
  );
};
