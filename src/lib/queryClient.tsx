"use client";

import React, { useEffect, useState } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider, Persister } from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';
import { WifiOff } from 'lucide-react';

export const QUERY_KEYS = {
  stats: ['admin', 'stats'] as const,
  inventoryValue: ['admin', 'inventory-value'] as const,
  notifications: ['admin', 'notifications'] as const,
  unreadNotifications: ['admin', 'notifications', 'unread-count'] as const,
  products: ['products'] as const,
  lowStockProducts: ['products', 'low-stock'] as const,
  outOfStockProducts: ['products', 'out-of-stock'] as const,
  stockLogs: ['products', 'stock-logs'] as const,
  categories: ['categories'] as const,
  customers: ['customers'] as const,
  customer: (id: string) => ['customer', id] as const,
  khataPhotos: (customerId: string) => ['khata-photos', customerId] as const,
  khataPhotoBlob: (photoId: string) => ['khata-photo-blob', photoId] as const,
};

function createIndexedDbPersister(): Persister {
  return {
    persistClient: async (client) => {
      try {
        await set('FRESHMART_WEB_QUERY_CACHE_V1', client);
      } catch {
        // ignore quota errors
      }
    },
    restoreClient: async () => {
      try {
        return await get('FRESHMART_WEB_QUERY_CACHE_V1');
      } catch {
        return undefined;
      }
    },
    removeClient: async () => {
      try {
        await del('FRESHMART_WEB_QUERY_CACHE_V1');
      } catch {
        // ignore
      }
    },
  };
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      gcTime: 24 * 60 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const persister = createIndexedDbPersister();

export function getSharedQueryClient() {
  return queryClient;
}

export function AppQueryProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: 24 * 60 * 60 * 1000,
        dehydrateOptions: {
          shouldDehydrateQuery: (q) =>
            q.state.status === 'success' && q.queryKey[0] !== 'khata-photo-blob',
        },
      }}
    >
      {!isOnline && (
        <div className="bg-amber-500/20 border-b border-amber-400/40 text-amber-200 px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 z-[200]">
          <WifiOff className="w-3.5 h-3.5" />
          Offline Mode — Showing cached store data until internet reconnects.
        </div>
      )}
      {children}
    </PersistQueryClientProvider>
  );
}
