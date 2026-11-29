import React, { useState } from 'react';
import logoSrc from '../assets/logo.jpg';

export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | number | string;

export interface AppLogoProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: LogoSize;
  variant?: 'circular' | 'rounded' | 'square' | 'plain';
  glow?: boolean;
  showText?: boolean;
  subtitle?: string;
  imgClassName?: string;
  alt?: string;
}

const PRESET_SIZES: Record<string, { container: string; img: string; px: number }> = {
  xs: { container: 'w-6 h-6', img: 'w-6 h-6', px: 24 },
  sm: { container: 'w-8 h-8', img: 'w-8 h-8', px: 32 },
  md: { container: 'w-12 h-12', img: 'w-12 h-12', px: 48 },
  lg: { container: 'w-16 h-16', img: 'w-16 h-16', px: 64 },
  xl: { container: 'w-20 h-20', img: 'w-20 h-20', px: 80 },
  '2xl': { container: 'w-24 h-24', img: 'w-24 h-24', px: 96 },
  '3xl': { container: 'w-32 h-32', img: 'w-32 h-32', px: 128 },
};

export function AppLogo({
  size = 'md',
  variant = 'rounded',
  glow = false,
  showText = false,
  subtitle,
  className = '',
  imgClassName = '',
  alt = 'Sultanat e Italia Medica Logo',
  ...rest
}: AppLogoProps) {
  const [hasError, setHasError] = useState(false);

  // Compute dimensions
  let customStyle: React.CSSProperties = {};
  let sizeClass = '';

  if (typeof size === 'number') {
    customStyle = { width: `${size}px`, height: `${size}px` };
  } else if (typeof size === 'string' && PRESET_SIZES[size]) {
    sizeClass = PRESET_SIZES[size].container;
  } else if (typeof size === 'string') {
    customStyle = { width: size, height: size };
  }

  // Variant classes
  let variantClass = '';
  if (variant === 'circular') {
    variantClass = 'rounded-full overflow-hidden border border-amber-300/30 bg-white shadow-xs';
  } else if (variant === 'rounded') {
    variantClass = 'rounded-2xl overflow-hidden border border-amber-300/20 bg-white shadow-xs';
  } else if (variant === 'square') {
    variantClass = 'rounded-none overflow-hidden bg-white';
  } else if (variant === 'plain') {
    variantClass = 'bg-transparent';
  }

  const glowClass = glow ? 'shadow-lg shadow-amber-500/25 ring-2 ring-amber-400/40' : '';

  const logoImage = (
    <div
      className={`inline-flex items-center justify-center shrink-0 transition-transform duration-200 select-none ${variantClass} ${glowClass} ${sizeClass} ${className}`}
      style={customStyle}
      {...rest}
    >
      {!hasError ? (
        <img
          src={logoSrc}
          alt={alt}
          onError={() => setHasError(true)}
          className={`w-full h-full object-contain ${imgClassName}`}
          loading="eager"
        />
      ) : (
        /* Fallback icon if image fails to render */
        <div className="w-full h-full flex items-center justify-center bg-amber-50 text-amber-600 font-bold">
          <i className="fas fa-staff-snake text-lg" />
        </div>
      )}
    </div>
  );

  if (!showText) {
    return logoImage;
  }

  return (
    <div className="inline-flex items-center gap-2.5">
      {logoImage}
      <div className="flex flex-col text-left">
        <span className="font-extrabold text-sm tracking-tight text-gray-900 leading-tight">
          Sultanat e Italia Medica
        </span>
        {subtitle && (
          <span className="text-[10px] text-gray-500 leading-tight mt-0.5">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}

export default AppLogo;
