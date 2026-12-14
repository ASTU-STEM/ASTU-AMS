import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { buildSafeUploadUrl, resolveBackendOrigin, toSafeAssetSrc } from '../utils/security';

interface AuthenticatedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  onErrorFallback?: () => void;
}

export const AuthenticatedImage: React.FC<AuthenticatedImageProps> = ({
  src,
  onErrorFallback,
  alt = 'Protected Document',
  ...imgProps
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    const load = async () => {
      if (!src) {
        if (active) setResolvedSrc('');
        return;
      }

      const origin = resolveBackendOrigin();
      const targetUrl = buildSafeUploadUrl(src);
      const isProtectedUpload =
        targetUrl.startsWith(origin) && targetUrl.includes('/uploads/');

      if (!isProtectedUpload) {
        const safe = toSafeAssetSrc(src);
        if (active) setResolvedSrc(safe || '');
        if (!safe) onErrorFallback?.();
        return;
      }

      try {
        const token = localStorage.getItem('authToken');
        const res = await axios.get<Blob>(targetUrl, {
          responseType: 'blob',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        objectUrl = URL.createObjectURL(res.data);
        if (active) setResolvedSrc(objectUrl);
      } catch {
        onErrorFallback?.();
      }
    };

    load();

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, onErrorFallback]);

  if (!resolvedSrc) return null;
  return <img src={resolvedSrc} alt={alt} {...imgProps} />;
};
