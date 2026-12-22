import { useState } from 'react';
import { isSafeUrl } from '../utils/commerce';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  loading?: 'lazy' | 'eager';
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  loading = 'lazy',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const valid = Boolean(src && isSafeUrl(src) && !failed);

  if (!valid) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-[#EEF0F3] text-[#17233C] p-6 text-center select-none ${className}`}
      >
        <svg
          width="32"
          height="32"
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
          className="mb-3 text-[#A9894C]"
        >
          <rect x="3" y="6" width="26" height="20" stroke="currentColor" strokeWidth="1.25" />
          <path d="M9 20L14 14L18 18L21 15L25 20" stroke="currentColor" strokeWidth="1.25" />
          <circle cx="11.5" cy="11.5" r="1.5" fill="currentColor" />
        </svg>
        <span className="font-display text-xs tracking-wide text-[#17233C]/75">
          {fallbackTitle || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
