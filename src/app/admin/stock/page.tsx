"use client";

import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { rankSearchMatches } from '@/lib/searchRank';
import {
  ArrowUp,
  ArrowDown,
  RefreshCcw,
  Search,
  AlertTriangle,
  TrendingUp,
  Plus,
  Minus,
  X,
  History,
} from 'lucide-react';

export default function StockPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'control' | 'logs'>('control');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [adjustModal, setAdjustModal] = useState<{ show: boolean; product?: any }>({ show: false });
  const [adjustQty, setAdjustQty] = useState('10');
  const [adjustDir, setAdjustDir] = useState<'add' | 'remove'>('add');
  const [adjustReason, setAdjustReason] = useState('REPLENISHMENT');

  const { data: products = [], isLoading, isError, refetch } = useQuery<any[]>({
    queryKey: QUERY_KEYS.products,
    queryFn: async () => {
      const res = await api.get('/products');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 60 * 1000,
  });

  const { data: stockLogs = [], isLoading: loadingLogs } = useQuery<any[]>({
    queryKey: QUERY_KEYS.stockLogs,
    queryFn: async () => {
      const res = await api.get('/products/stock-logs?limit=200');
      return Array.isArray(res.data) ? res.data : [];
    },
    enabled: tab === 'logs',
    staleTime: 30 * 1000,
  });

  const lowStockItems = products.filter((p) => p.stock > 0 && p.stock <= (p.minStockLevel || 5));
  const outOfStockItems = products.filter((p) => p.stock === 0);
  const healthyItems = products.filter((p) => p.stock > (p.minStockLevel || 5));

  const handleQuickUpdate = async (id: string, change: number, reason: string) => {
    if (updatingId === id) return;
    setUpdatingId(id);

    const prevProducts = queryClient.getQueryData<any[]>(QUERY_KEYS.products);
    if (prevProducts) {
      queryClient.setQueryData<any[]>(
        QUERY_KEYS.products,
        prevProducts.map((p) => (p.id === id ? { ...p, stock: Math.max(0, Number(p.stock) + change) } : p))
      );
    }

    try {
      await api.patch(`/products/${id}/stock`, { change, reason });
      toast.success('Stock updated successfully');
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.lowStockProducts });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.outOfStockProducts });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.stockLogs });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.stats });
    } catch (err: any) {
      if (prevProducts) queryClient.setQueryData(QUERY_KEYS.products, prevProducts);
      toast.error(err?.response?.data?.message || 'Failed to update stock');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(adjustQty);
    if (Number.isNaN(parsed) || parsed <= 0) {
      toast.error('Please enter a valid positive quantity');
      return;
    }
    const change = adjustDir === 'add' ? parsed : -parsed;
    await handleQuickUpdate(adjustModal.product.id, change, adjustReason || (adjustDir === 'add' ? 'REPLENISHMENT' : 'MANUAL_REMOVE'));
    setAdjustModal({ show: false });
    setAdjustQty('10');
  };

  const filtered = rankSearchMatches(products, search, (p) => [p.name, p.sku]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Stock & Movement Audit</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Adjust stock instantaneously or inspect audit history.</p>
        </div>
        <div className="flex bg-card border border-border/50 rounded-2xl p-1 w-fit">
          <button
            type="button"
            onClick={() => setTab('control')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${tab === 'control' ? 'bg-primary text-white shadow' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Stock Control
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all ${tab === 'logs' ? 'bg-primary text-white shadow' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <History className="w-3.5 h-3.5" /> Movement Logs
          </button>
        </div>
      </div>

      {isError && products.length === 0 && (
        <div className="bg-rose-500/15 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between">
          <p className="text-xs font-bold text-rose-300">Failed to load stock data.</p>
          <button type="button" onClick={() => refetch()} className="text-xs font-black underline text-white">Retry</button>
        </div>
      )}

      {tab === 'logs' ? (
        <div className="bg-card border border-border/50 rounded-3xl overflow-hidden">
          <div className="p-6 border-b border-border/50 flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-widest text-muted-foreground">Recent Stock Movements ({stockLogs.length})</h3>
          </div>
          {loadingLogs && stockLogs.length === 0 ? (
            <div>{[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-14 shimmer border-b border-border/30" />)}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/30 border-b border-border/40 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    <th className="px-6 py-4">Time</th>
                    <th className="px-6 py-4">Product</th>
                    <th className="px-6 py-4">Reason</th>
                    <th className="px-6 py-4 text-right">Change</th>
                    <th className="px-6 py-4 text-right">After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/20">
                  {stockLogs.length === 0 ? (
                    <tr><td colSpan={5} className="py-16 text-center text-muted-foreground">No stock movement logs yet.</td></tr>
                  ) : (
                    stockLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-muted/10">
                        <td className="px-6 py-3.5 text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleDateString('en-PK')} · {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-6 py-3.5 font-bold">{log.product?.name || 'Deleted Product'}</td>
                        <td className="px-6 py-3.5">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-muted text-muted-foreground">
                            {log.reason}
                          </span>
                        </td>
                        <td className={`px-6 py-3.5 text-right font-black ${log.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {log.change >= 0 ? `+${log.change}` : log.change} {log.product?.unit || ''}
                        </td>
                        <td className="px-6 py-3.5 text-right font-bold text-foreground">
                          {Number(log.current || 0).toFixed(2)} {log.product?.unit || ''}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="relative overflow-hidden rounded-3xl p-6 text-white glow-rose" style={{ background: 'linear-gradient(135deg, oklch(0.62 0.22 25), oklch(0.55 0.22 350))' }}>
              <div className="absolute -right-6 -bottom-6 opacity-15"><AlertTriangle className="w-32 h-32" /></div>
              <div className="relative z-10">
                <p className="text-4xl font-black mb-1">{outOfStockItems.length}</p>
                <p className="text-sm font-black uppercase tracking-widest opacity-80">Out of Stock</p>
              </div>
            </div>
            <div className="relative overflow-hidden rounded-3xl p-6 text-white" style={{ background: 'linear-gradient(135deg, oklch(0.75 0.18 70), oklch(0.65 0.20 45))' }}>
              <div className="absolute -right-6 -bottom-6 opacity-15"><RefreshCcw className="w-32 h-32" /></div>
              <div className="relative z-10">
                <p className="text-4xl font-black mb-1">{lowStockItems.length}</p>
                <p className="text-sm font-black uppercase tracking-widest opacity-80">Low Stock Alerts</p>
              </div>
            </div>
            <div className="relative overflow-hidden rounded-3xl p-6 text-white glow-emerald" style={{ background: 'linear-gradient(135deg, oklch(0.65 0.18 145), oklch(0.58 0.18 180))' }}>
              <div className="absolute -right-6 -bottom-6 opacity-15"><TrendingUp className="w-32 h-32" /></div>
              <div className="relative z-10">
                <p className="text-4xl font-black mb-1">{healthyItems.length}</p>
                <p className="text-sm font-black uppercase tracking-widest opacity-80">Healthy Levels</p>
              </div>
            </div>
          </div>

          {(outOfStockItems.length > 0 || lowStockItems.length > 0) && (
            <div className="bg-card border border-border/50 rounded-3xl p-6">
              <h3 className="text-sm font-black uppercase tracking-widest text-muted-foreground mb-5 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                Critical Replenishment Needed
              </h3>
              <div className="space-y-3">
                {[...outOfStockItems, ...lowStockItems].map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-4 rounded-2xl bg-background border border-border/50 hover:border-primary/30 transition-all">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-sm ${p.stock === 0 ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                        {Number(p.stock || 0).toFixed(1)}
                      </div>
                      <div>
                        <p className="font-bold text-sm">{p.name}</p>
                        <p className="text-[10px] text-muted-foreground font-medium">Min required: {Number(p.minStockLevel || 5).toFixed(2)} {p.unit}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={updatingId === p.id}
                      onClick={() => handleQuickUpdate(p.id, 10, 'REPLENISHMENT')}
                      className="flex items-center gap-1.5 px-4 py-2.5 gradient-primary text-white rounded-xl text-xs font-black uppercase tracking-wide hover:opacity-90 disabled:opacity-40 transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" /> +10 {p.unit}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-card border border-border/50 rounded-3xl overflow-hidden">
            <div className="p-6 border-b border-border/50 flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                <RefreshCcw className="w-4 h-4" />
                Inventory Stock Control ({filtered.length})
              </h3>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search name or SKU..."
                  className="w-full bg-background border border-border/50 rounded-2xl pl-10 pr-4 py-2.5 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            {isLoading && products.length === 0 ? (
              <div>{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-16 shimmer border-b border-border/30" />)}</div>
            ) : (
              <div className="divide-y divide-border/30">
                {filtered.map((p) => {
                  const pct = Math.min((p.stock / Math.max((p.minStockLevel || 5) * 3, 20)) * 100, 100);
                  const statusColor = p.stock === 0 ? 'bg-rose-500' : p.stock <= (p.minStockLevel || 5) ? 'bg-amber-500' : 'bg-emerald-500';
                  const textColor = p.stock === 0 ? 'text-rose-400' : p.stock <= (p.minStockLevel || 5) ? 'text-amber-400' : 'text-emerald-400';
                  return (
                    <div key={p.id} className="flex items-center gap-5 px-6 py-4 hover:bg-muted/10 transition-all group">
                      <div className="w-9 h-9 gradient-primary rounded-xl flex items-center justify-center text-white font-black text-sm flex-shrink-0">
                        {String(p.name || 'P').charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm truncate">{p.name}</p>
                        <div className="flex items-center gap-3 mt-1.5">
                          <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden max-w-[120px]">
                            <div className={`h-full rounded-full transition-all duration-500 ${statusColor}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[10px] text-muted-foreground font-medium whitespace-nowrap">Min: {Number(p.minStockLevel || 5).toFixed(2)} {p.unit}</span>
                        </div>
                      </div>
                      <div className="text-right mr-4">
                        <p className={`text-lg font-black ${textColor}`}>{Number(p.stock || 0).toFixed(2)}</p>
                        <p className="text-[10px] text-muted-foreground font-medium">{p.unit}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Increase stock of ${p.name} by 1`}
                          disabled={updatingId === p.id}
                          onClick={() => handleQuickUpdate(p.id, 1, 'MANUAL_ADD')}
                          className="p-2.5 hover:bg-emerald-500/10 text-emerald-400 rounded-xl disabled:opacity-40 transition-all"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Decrease stock of ${p.name} by 1`}
                          disabled={updatingId === p.id || p.stock <= 0}
                          onClick={() => handleQuickUpdate(p.id, -1, 'MANUAL_REMOVE')}
                          className="p-2.5 hover:bg-rose-500/10 text-rose-400 rounded-xl disabled:opacity-30 transition-all"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustModal({ show: true, product: p });
                            setAdjustQty('10');
                            setAdjustDir('add');
                            setAdjustReason('REPLENISHMENT');
                          }}
                          className="px-3 py-2 bg-muted hover:bg-primary/10 text-muted-foreground hover:text-primary rounded-xl text-[10px] font-black uppercase tracking-wide transition-all"
                        >
                          Adjust
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {adjustModal.show && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-sm shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-black tracking-tight">Adjust Stock</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{adjustModal.product?.name}</p>
              </div>
              <button
                type="button"
                aria-label="Close stock adjustment modal"
                onClick={() => setAdjustModal({ show: false })}
                className="p-2 hover:bg-muted rounded-xl text-muted-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdjust} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => { setAdjustDir('add'); setAdjustReason('REPLENISHMENT'); }}
                  className={`flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all ${adjustDir === 'add' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400' : 'border-border/50 text-muted-foreground hover:bg-muted/50'}`}
                >
                  <Plus className="w-5 h-5" />
                  <span className="text-xs font-black uppercase tracking-widest">Add Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setAdjustDir('remove'); setAdjustReason('MANUAL_REMOVE'); }}
                  className={`flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all ${adjustDir === 'remove' ? 'border-rose-500 bg-rose-500/10 text-rose-400' : 'border-border/50 text-muted-foreground hover:bg-muted/50'}`}
                >
                  <Minus className="w-5 h-5" />
                  <span className="text-xs font-black uppercase tracking-widest">Remove Stock</span>
                </button>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="adjust-qty" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  Quantity ({adjustModal.product?.unit})
                </label>
                <input
                  id="adjust-qty"
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="adjust-reason" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Reason</label>
                <select
                  id="adjust-reason"
                  className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                >
                  <option value="REPLENISHMENT">New Purchase / Restock</option>
                  <option value="AUDIT_CORRECTION">Audit / Count Correction</option>
                  <option value="DAMAGED_EXPIRED">Damaged / Expired</option>
                  <option value="MANUAL_REMOVE">Manual Adjustment</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-4 rounded-2xl font-black text-sm text-white uppercase tracking-widest hover:opacity-90 transition-all"
                style={{ background: adjustDir === 'add' ? 'linear-gradient(135deg, oklch(0.65 0.18 145), oklch(0.60 0.18 180))' : 'linear-gradient(135deg, oklch(0.62 0.22 25), oklch(0.60 0.22 350))' }}
              >
                {adjustDir === 'add' ? `Add ${adjustQty || 0} ${adjustModal.product?.unit}` : `Remove ${adjustQty || 0} ${adjustModal.product?.unit}`}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
