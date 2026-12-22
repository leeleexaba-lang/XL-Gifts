import { useEffect, useState } from 'react';
import { isSafeUrl } from '../utils/commerce';

interface StoreLogoProps {
  /** Uploaded logo URL from Store Settings. Missing/invalid falls back to text. */
  src?: string;
  alt: string;
  /** Existing wordmark shown when no logo is configured (or fails to load). */
  fallbackText: string;
  /** Applied to the <img> element. */
  imgClassName?: string;
  /** Applied to the wordmark fallback element. */
  textClassName?: string;
  /** Use eager loading for the header mark. */
  loading?: 'lazy' | 'eager';
}

/**
 * Official store logo with a graceful wordmark fallback. Never invents or
 * substitutes a generic mark — if the owner has not uploaded a logo yet the
 * existing typographic XL MEDIA wordmark is shown.
 */
export function StoreLogo({
  src,
  alt,
  fallbackText,
  imgClassName = '',
  textClassName = '',
  loading = 'lazy',
}: StoreLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  const valid = Boolean(src && isSafeUrl(src) && failedSrc !== src);

  if (!valid) {
    return <span className={textClassName}>{fallbackText || 'XL MEDIA'}</span>;
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src ?? null)}
      className={imgClassName}
    />
  );
}
