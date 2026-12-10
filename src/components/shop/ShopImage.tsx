import React, { useEffect, useState } from 'react';

interface ShopImageProps {
  src?: string | null;
  alt?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fallback: React.ReactNode;
}

/**
 * Renders a storefront product/category image with `no-referrer` policy
 * (prevents CDN hotlink blocks) and graceful fallback if the image fails to load.
 */
export const ShopImage: React.FC<ShopImageProps> = ({
  src,
  alt = '',
  className = 'w-full h-full object-contain',
  loading = 'lazy',
  fallback,
}) => {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  if (!src || broken) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={className}
    />
  );
};
