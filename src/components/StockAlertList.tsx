"use client";

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { Package, AlertTriangle, XCircle, ChevronLeft, Plus, RefreshCw } from 'lucide-react';

interface StockAlertListProps {
  mode: 'low' | 'out';
}

export function StockAlertList({ mode }: StockAlertListProps) {
  const queryClient = useQueryClient();
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const queryKey = mode === 'low' ? QUERY_KEYS.lowStockProducts : QUERY_KEYS.outOfStockProducts;

  const { data: products = [], isLoading, isError, refetch } = useQuery<any[]>({
    queryKey,
    queryFn: async () => {
      const res = await api.get(`/products?stockStatus=${mode}`);
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 60 * 1000,
  });

  const handleQuickRestock = async (p: any) => {
    setRestockingId(p.id);
    try {
      await api.patch(`/products/${p.id}/stock`, { change: 10, reason: 'ALERT_QUICK_RESTOCK' });
      toast.success(`Added +10 ${p.unit} to ${p.name}`);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.lowStockProducts });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.outOfStockProducts });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.stats });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to restock');
    } finally {
      setRestockingId(null);
    }
  };

  const isLow = mode === 'low';

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/admin" aria-label="Back to dashboard" className="p-2 hover:bg-muted rounded-xl transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div>
            <h2 className="text-2xl font-black tracking-tight flex items-center gap-2">
              {isLow ? <AlertTriangle className="text-amber-400 w-6 h-6" /> : <XCircle className="text-rose-500 w-6 h-6" />}
              {isLow ? 'Low Stock Alert' : 'Out of Stock'}
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              {isLow ? 'Products reaching their minimum stock levels.' : 'Items that are currently unavailable.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="px-3.5 py-2 rounded-xl bg-card border border-border/50 text-xs font-bold flex items-center gap-1.5 hover:bg-muted"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {isError && (
        <div className="bg-rose-500/15 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between">
          <p className="text-xs font-bold text-rose-300">Failed to load stock alert items.</p>
          <button type="button" onClick={() => refetch()} className="text-xs font-black underline text-white">Retry</button>
        </div>
      )}

      <div className="bg-card border border-border/50 rounded-3xl overflow-hidden">
        {isLoading && products.length === 0 ? (
          <div>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-20 shimmer border-b border-border/30" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border/50 bg-muted/30">
                  <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Product</th>
                  <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    {isLow ? 'Current Stock' : 'SKU'}
                  </th>
                  <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    {isLow ? 'Min Level' : 'Last Known Price'}
                  </th>
                  <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {products.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-16 text-center">
                      <Package className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-20" />
                      <p className="text-sm text-muted-foreground font-medium">
                        {isLow ? 'All items are sufficiently stocked.' : 'No items are currently out of stock.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  products.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/10 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm ${isLow ? 'bg-amber-500/10 text-amber-500' : 'bg-rose-500/10 text-rose-500'}`}>
                            {String(p.name || 'P').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-sm">{p.name}</p>
                            <p className="text-[10px] text-muted-foreground">{p.category?.name || 'General'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {isLow ? (
                          <span className="text-sm font-black text-amber-500">{p.stock} {p.unit}</span>
                        ) : (
                          <span className="text-xs font-medium text-muted-foreground">{p.sku || 'N/A'}</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {isLow ? (
                          <span className="text-sm font-medium text-muted-foreground">{p.minStockLevel} {p.unit}</span>
                        ) : (
                          <span className="text-sm font-black">Rs. {p.salePrice}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={restockingId === p.id}
                            onClick={() => handleQuickRestock(p)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-black hover:bg-emerald-500/25 flex items-center gap-1 disabled:opacity-40"
                          >
                            <Plus className="w-3 h-3" /> +10 {p.unit}
                          </button>
                          <Link
                            href={`/admin/products?search=${encodeURIComponent(p.name || '')}`}
                            className="px-3 py-1.5 rounded-xl bg-primary/15 text-primary text-[11px] font-black uppercase tracking-wider hover:bg-primary/25"
                          >
                            Edit
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
