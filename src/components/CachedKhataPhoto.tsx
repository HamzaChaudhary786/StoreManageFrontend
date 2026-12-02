"use client";

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';

interface CachedKhataPhotoProps {
  photoId: string;
  fallbackDataUri?: string;
  alt: string;
  className?: string;
}

export function CachedKhataPhoto({ photoId, fallbackDataUri, alt, className }: CachedKhataPhotoProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  const { data: blob } = useQuery({
    queryKey: QUERY_KEYS.khataPhotoBlob(photoId),
    queryFn: async () => {
      const res = await api.get(`/customers/khata-photos/${photoId}/image`, {
        responseType: 'blob',
      });
      return res.data as Blob;
    },
    enabled: Boolean(photoId) && !fallbackDataUri,
    staleTime: Infinity,
    gcTime: 60 * 60 * 1000,
  });

  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  const src = fallbackDataUri || objectUrl;
  if (!src) {
    return <div className={`shimmer bg-muted/30 ${className || 'w-full h-44'}`} />;
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} />;
}
