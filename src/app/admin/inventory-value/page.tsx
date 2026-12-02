"use client";

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { rankSearchMatches } from '@/lib/searchRank';
import { Wallet, Package, Search, ArrowUpDown, Download, Info, Printer } from 'lucide-react';

export default function InventoryValuePage() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'value_desc' | 'name_asc' | 'stock_asc'>('value_desc');

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: QUERY_KEYS.inventoryValue,
    queryFn: async () => {
      const res = await api.get('/admin/inventory-value');
      return res.data;
    },
    staleTime: 60 * 1000,
  });

  const products = useMemo(() => (Array.isArray(data?.products) ? data.products : []), [data]);
  const categories = useMemo(
    () => Array.from(new Set(products.map((p: any) => p.category || 'General'))).sort() as string[],
    [products]
  );

  const filteredProducts = useMemo(() => {
    const byCat = categoryFilter === 'ALL' ? products : products.filter((p: any) => p.category === categoryFilter);
    const searched = rankSearchMatches(byCat, search, (p: any) => [p.name, p.category, p.sku]);
    if (!search) {
      return [...searched].sort((a: any, b: any) => {
        if (sortBy === 'value_desc') return (Number(b.value) || 0) - (Number(a.value) || 0);
        if (sortBy === 'stock_asc') return (Number(a.stock) || 0) - (Number(b.stock) || 0);
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    }
    return searched;
  }, [products, categoryFilter, search, sortBy]);

  const exportCsv = () => {
    const headers = ['Name', 'SKU', 'Category', 'Unit Cost', 'Stock', 'Unit', 'Total Value'];
    const rows = filteredProducts.map((p: any) => [
      `"${String(p.name || '').replace(/"/g, '""')}"`,
      `"${String(p.sku || '').replace(/"/g, '""')}"`,
      `"${String(p.category || 'General').replace(/"/g, '""')}"`,
      Number(p.costPerUnit || 0).toFixed(2),
      Number(p.stock || 0),
      p.unit || 'pcs',
      Number(p.value || 0).toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r: any[]) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Inventory_Valuation_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-black tracking-tight text-foreground">Inventory Valuation</h2>
          <p className="text-sm text-muted-foreground mt-1 font-medium">Detailed breakdown of your current stock assets.</p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <button
            type="button"
            onClick={exportCsv}
            className="flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-widest text-white gradient-primary glow-primary hover:opacity-90 transition-all"
          >
            <Download className="w-4 h-4" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-widest bg-card border border-border/50 hover:bg-muted transition-all"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
        </div>
      </div>

      {isError && !data && (
        <div className="bg-rose-500/15 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between">
          <p className="text-xs font-bold text-rose-300">Failed to load inventory valuation.</p>
          <button type="button" onClick={() => refetch()} className="text-xs font-black underline text-white">Retry</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 bg-card border border-border/50 rounded-3xl p-8 relative overflow-hidden">
          <div className="relative z-10">
            <div className="w-12 h-12 gradient-primary rounded-2xl flex items-center justify-center text-white shadow-lg mb-6">
              <Wallet className="w-6 h-6" />
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Total Inventory Value</p>
            <h3 className="text-4xl font-black text-foreground tracking-tight">
              Rs. {Number(data?.grandTotal || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 })}
            </h3>
            <div className="mt-6 flex items-center gap-2 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 w-fit px-3 py-1.5 rounded-full border border-emerald-500/20">
              <Info className="w-3 h-3" />
              Calculated on retail-unit Buy Cost
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-muted/20 border border-border/50 rounded-3xl p-8 flex items-center">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3">Valuation Method</p>
              <p className="text-sm font-medium text-foreground/80 leading-relaxed">
                Uses <span className="text-primary font-bold">Cost-Based Valuation</span>: multiplies each product&apos;s physical stock by cost per retail unit.
              </p>
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3">Cached + Real-Time Sync</p>
              <p className="text-sm font-medium text-foreground/80 leading-relaxed">
                Showing {products.length} tracked SKUs with instant local caching across refills and sales.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-card border border-border/50 rounded-3xl overflow-hidden shadow-xl shadow-black/20">
        <div className="p-6 border-b border-border/50 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-muted/10 no-print">
          <div className="relative w-full md:w-96">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by name, SKU or category..."
              className="w-full bg-background border border-border/50 rounded-2xl pl-11 pr-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-4 py-2.5 rounded-xl bg-background border border-border/50 text-xs font-bold outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="ALL">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-background border border-border/50">
              <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground" />
              <select
                aria-label="Sort inventory valuation"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-transparent text-xs font-bold outline-none"
              >
                <option value="value_desc">Highest Value</option>
                <option value="name_asc">Name (A-Z)</option>
                <option value="stock_asc">Lowest Stock</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-muted/30">
                <th className="px-6 py-5 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Product Details</th>
                <th className="px-6 py-5 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Category</th>
                <th className="px-6 py-5 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Unit Cost</th>
                <th className="px-6 py-5 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Stock</th>
                <th className="px-6 py-5 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {isLoading && products.length === 0 ? (
                [1, 2, 3, 4, 5].map((i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-6 py-5"><div className="h-4 w-40 bg-muted/50 rounded-lg" /></td>
                    <td className="px-6 py-5"><div className="h-4 w-24 bg-muted/50 rounded-lg" /></td>
                    <td className="px-6 py-5 text-right"><div className="h-4 w-20 bg-muted/50 rounded-lg ml-auto" /></td>
                    <td className="px-6 py-5 text-right"><div className="h-4 w-16 bg-muted/50 rounded-lg ml-auto" /></td>
                    <td className="px-6 py-5 text-right"><div className="h-4 w-24 bg-muted/50 rounded-lg ml-auto" /></td>
                  </tr>
                ))
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-20 text-center">
                    <Package className="w-12 h-12 text-muted-foreground/20 mx-auto mb-4" />
                    <p className="text-muted-foreground font-bold">No products found matching your filters.</p>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p: any) => (
                  <tr key={p.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 gradient-primary rounded-xl flex items-center justify-center text-white font-black text-xs">
                          {String(p.name || 'P').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">{p.name}</p>
                          <p className="text-[10px] font-bold text-muted-foreground uppercase">{p.sku || 'No SKU'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-3 py-1 rounded-full bg-muted text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                        {p.category || 'General'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right font-bold text-sm">Rs. {Number(p.costPerUnit || 0).toFixed(2)}</td>
                    <td className="px-6 py-4 text-right font-bold text-sm">
                      {p.stock} <span className="text-[10px] text-muted-foreground uppercase">{p.unit}</span>
                    </td>
                    <td className="px-6 py-4 text-right font-black text-sm text-primary">
                      Rs. {Number(p.value || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredProducts.length > 0 && (
              <tfoot>
                <tr className="bg-muted/10">
                  <td colSpan={4} className="px-6 py-5 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    Subtotal ({filteredProducts.length} items)
                  </td>
                  <td className="px-6 py-5 text-right text-lg font-black text-foreground">
                    Rs. {filteredProducts.reduce((sum: number, p: any) => sum + (Number(p.value) || 0), 0).toLocaleString('en-PK', { maximumFractionDigits: 0 })}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
