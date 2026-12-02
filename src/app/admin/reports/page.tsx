"use client";

import React, { useState, useMemo } from 'react';
import { toast } from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { rankSearchMatches } from '@/lib/searchRank';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  FileSpreadsheet,
  Calendar,
  Clock,
  BarChart3,
  TrendingUp,
  Search,
  FileText,
  Table as TableIcon,
  ChevronDown,
  ChevronUp,
  Printer,
} from 'lucide-react';

function formatLocalDate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function ReportsPage() {
  const queryClient = useQueryClient();
  const [downloading, setDownloading] = useState<string | null>(null);
  const [period, setPeriod] = useState('today');
  const [startDate, setStartDate] = useState(formatLocalDate(new Date()));
  const [endDate, setEndDate] = useState(formatLocalDate(new Date()));
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedSale, setExpandedSale] = useState<string | null>(null);
  const [returnTarget, setReturnTarget] = useState<any | null>(null);
  const [returning, setReturning] = useState(false);

  const bounds = useMemo(() => {
    const [sy, sm, sd] = startDate.split('-');
    const [ey, em, ed] = endDate.split('-');
    const localStart = new Date(Number(sy), Number(sm) - 1, Number(sd), 0, 0, 0, 0);
    const localEnd = new Date(Number(ey), Number(em) - 1, Number(ed), 23, 59, 59, 999);
    const safeEnd = localEnd >= localStart ? localEnd : new Date(localStart.getTime() + 86399999);
    return {
      startDate: localStart.toISOString(),
      endDate: safeEnd.toISOString(),
    };
  }, [startDate, endDate]);

  const { data: salesData = [], isLoading: fetching, isError, refetch } = useQuery<any[]>({
    queryKey: ['admin', 'sales-report', bounds.startDate, bounds.endDate],
    queryFn: async () => {
      const response = await api.get('/admin/sales-report-data', { params: bounds });
      return Array.isArray(response.data) ? response.data : [];
    },
    staleTime: 30 * 1000,
  });

  const setQuickPeriod = (p: string) => {
    setPeriod(p);
    const today = new Date();
    const start = new Date();
    if (p === 'week') start.setDate(today.getDate() - 7);
    else if (p === 'month') start.setMonth(today.getMonth() - 1);
    setStartDate(formatLocalDate(start));
    setEndDate(formatLocalDate(today));
  };

  const downloadReport = async (format: 'xlsx' | 'csv') => {
    setDownloading(format);
    try {
      const response = await api.get('/admin/export-sales', {
        params: { ...bounds, format },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Sales_Report_${startDate}_to_${endDate}.${format}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      toast.success('Report downloaded successfully');
    } catch {
      toast.error('Failed to download report');
    } finally {
      setDownloading(null);
    }
  };

  const confirmReturn = async () => {
    if (!returnTarget) return;
    setReturning(true);
    try {
      if (returnTarget.type === 'UDHAR') {
        await api.delete(`/customers/transaction/${returnTarget.id}`);
      } else {
        await api.delete(`/orders/${returnTarget.id}`);
      }
      toast.success('Sale returned successfully! Stock restored.');
      setReturnTarget(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'sales-report'] });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.customers });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.stats });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to return sale');
    } finally {
      setReturning(false);
    }
  };

  const filteredSales = useMemo(
    () => rankSearchMatches(salesData, searchTerm, (s) => [s.customer, s.items, s.type]),
    [salesData, searchTerm]
  );

  const totals = useMemo(() => {
    let revenue = 0;
    let profit = 0;
    let cash = 0;
    let udhar = 0;
    for (const s of filteredSales) {
      const t = Number(s.total || 0);
      revenue += t;
      profit += Number(s.profit || 0);
      if (s.type === 'CASH') cash += t;
      else udhar += t;
    }
    return { revenue, profit, cash, udhar };
  }, [filteredSales]);

  const productSummary = useMemo(() => {
    const map: Record<string, { name: string; quantity: number; unit: string; total: number }> = {};
    for (const sale of filteredSales) {
      for (const item of sale.itemDetails || []) {
        const key = `${item.name}-${item.unit}`;
        if (!map[key]) map[key] = { name: item.name, quantity: 0, unit: item.unit, total: 0 };
        map[key].quantity += Number(item.quantity || 0);
        map[key].total += Number(item.total || 0);
      }
    }
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [filteredSales]);

  const cashPct = totals.revenue > 0 ? Math.round((totals.cash / totals.revenue) * 100) : 0;

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-black tracking-tight">Sales Reports</h2>
          <p className="text-sm text-muted-foreground mt-1">Analyze performance, Cash vs Udhar split, and export records.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 no-print">
          <button
            type="button"
            onClick={() => downloadReport('csv')}
            disabled={downloading !== null}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 hover:bg-emerald-500 hover:text-white transition-all font-bold text-xs uppercase tracking-wider"
          >
            {downloading === 'csv' ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <FileText className="w-4 h-4" />}
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => downloadReport('xlsx')}
            disabled={downloading !== null}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 hover:bg-primary hover:text-white transition-all font-bold text-xs uppercase tracking-wider"
          >
            {downloading === 'xlsx' ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-card border border-border/50 text-xs font-bold uppercase tracking-wider hover:bg-muted"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {isError && (
        <div className="bg-rose-500/15 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between">
          <p className="text-xs font-bold text-rose-300">Failed to load report data.</p>
          <button type="button" onClick={() => refetch()} className="text-xs font-black underline text-white">Retry</button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <div className="bg-card border border-border/50 rounded-[2rem] p-6">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Total Revenue</p>
          <p className="text-2xl font-black text-foreground">Rs. {Math.round(totals.revenue).toLocaleString('en-PK')}</p>
        </div>
        <div className="bg-card border border-border/50 rounded-[2rem] p-6">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Net Profit</p>
          <p className="text-2xl font-black text-emerald-500">Rs. {Math.round(totals.profit).toLocaleString('en-PK')}</p>
        </div>
        <div className="bg-card border border-border/50 rounded-[2rem] p-6">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Transactions</p>
          <p className="text-2xl font-black text-primary">{filteredSales.length}</p>
        </div>
        <div className="bg-card border border-border/50 rounded-[2rem] p-6">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Cash vs Udhar</p>
          <div className="h-3 w-full rounded-full bg-rose-500/30 overflow-hidden mb-2">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${cashPct}%` }} />
          </div>
          <p className="text-[11px] font-bold text-muted-foreground">{cashPct}% Cash · {100 - cashPct}% Udhar</p>
        </div>
      </div>

      <div className="bg-card border border-border/50 rounded-[2rem] p-6 no-print">
        <div className="flex flex-col lg:flex-row items-start lg:items-center gap-6">
          <div className="flex items-center gap-2 bg-muted/50 p-1 rounded-2xl border border-border/50">
            {['today', 'week', 'month'].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setQuickPeriod(p)}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                  period === p ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 w-full lg:w-auto">
            <div className="relative flex-1 lg:flex-none">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => { setStartDate(e.target.value); setPeriod('custom'); }}
                className="pl-10 pr-4 py-2.5 rounded-xl bg-background border border-border/50 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 w-full"
              />
            </div>
            <span className="text-muted-foreground font-bold text-xs">to</span>
            <div className="relative flex-1 lg:flex-none">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => { setEndDate(e.target.value); setPeriod('custom'); }}
                className="pl-10 pr-4 py-2.5 rounded-xl bg-background border border-border/50 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 w-full"
              />
            </div>
          </div>

          <div className="relative flex-1 w-full lg:w-auto lg:ml-auto">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              placeholder="Search customer or items..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-muted/30 border border-border/50 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-card border border-border/50 rounded-[2.5rem] overflow-hidden self-start">
          <div className="p-6 border-b border-border/50 bg-muted/10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <TableIcon className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-black tracking-tight">Transactions</h3>
            </div>
            <button
              type="button"
              aria-label="Refresh transactions"
              onClick={() => refetch()}
              className="p-2.5 rounded-xl hover:bg-muted transition-colors text-muted-foreground"
            >
              <Clock className={`w-5 h-5 ${fetching ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-muted/30 border-y border-border/50">
                  <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Sale Details</th>
                  <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Type</th>
                  <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Profit</th>
                  <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {fetching && salesData.length === 0 ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={4} className="px-6 py-8"><div className="h-4 bg-muted rounded-full w-full opacity-20" /></td>
                    </tr>
                  ))
                ) : filteredSales.length > 0 ? (
                  filteredSales.map((sale) => {
                    const isOpen = expandedSale === sale.id;
                    return (
                      <React.Fragment key={sale.id}>
                        <tr className={`hover:bg-muted/20 transition-colors ${isOpen ? 'bg-primary/5' : ''}`}>
                          <td className="px-6 py-4">
                            <button
                              type="button"
                              onClick={() => setExpandedSale(isOpen ? null : sale.id)}
                              className="flex items-center gap-2 text-left w-full"
                            >
                              {isOpen ? <ChevronUp className="w-4 h-4 text-primary shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
                              <div className="flex flex-col">
                                <span className="text-sm font-bold text-foreground">{sale.customer}</span>
                                <span className="text-[10px] text-muted-foreground font-medium">
                                  {new Date(sale.date).toLocaleDateString()} {new Date(sale.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                            </button>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest ${
                              sale.type === 'CASH' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                            }`}>
                              {sale.type}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right text-sm font-bold text-emerald-500">
                            Rs. {Math.round(Number(sale.profit || 0)).toLocaleString('en-PK')}
                          </td>
                          <td className="px-6 py-4 text-right text-sm font-black text-primary">
                            Rs. {Math.round(Number(sale.total || 0)).toLocaleString('en-PK')}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-muted/10 border-l-2 border-primary">
                            <td colSpan={4} className="px-6 py-4">
                              <div className="space-y-3">
                                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Itemized Breakdown</p>
                                <div className="grid grid-cols-1 gap-2">
                                  {sale.itemDetails?.map((item: any, idx: number) => (
                                    <div key={idx} className="flex items-center justify-between bg-background p-3 rounded-xl border border-border/50">
                                      <div className="flex items-center gap-3">
                                        <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center font-bold text-xs text-primary">{idx + 1}</div>
                                        <div>
                                          <p className="text-sm font-bold">{item.name}</p>
                                          <p className="text-[10px] text-muted-foreground">{item.quantity} {item.unit} × Rs. {item.price}</p>
                                        </div>
                                      </div>
                                      <p className="text-sm font-black text-foreground">Rs. {Math.round(Number(item.total || 0)).toLocaleString('en-PK')}</p>
                                    </div>
                                  ))}
                                </div>
                                <div className="flex justify-end pt-2 no-print">
                                  <button
                                    type="button"
                                    onClick={() => setReturnTarget(sale)}
                                    className="text-[10px] font-black uppercase tracking-widest text-rose-500 hover:underline"
                                  >
                                    Return / Revert Transaction
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="px-6 py-20 text-center">
                      <p className="text-sm font-bold text-muted-foreground">No transactions found</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-card border border-border/50 rounded-[2.5rem] p-6 flex flex-col h-fit">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
              <BarChart3 className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-black tracking-tight">Top Items Sold</h3>
          </div>

          <div className="space-y-3">
            {productSummary.length > 0 ? (
              productSummary.slice(0, 12).map((item, idx) => (
                <div key={idx} className="flex items-center justify-between p-4 rounded-2xl bg-muted/20 border border-border/30">
                  <div>
                    <p className="text-sm font-bold text-foreground">{item.name}</p>
                    <p className="text-[10px] font-black text-emerald-500 uppercase tracking-widest mt-0.5">
                      Sold: {item.quantity} {item.unit}
                    </p>
                  </div>
                  <p className="text-sm font-black text-foreground">Rs. {Math.round(item.total).toLocaleString('en-PK')}</p>
                </div>
              ))
            ) : (
              <p className="text-center py-10 text-xs text-muted-foreground font-bold">No sales data available</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 no-print">
        <div className="bg-card border border-border/50 rounded-[2rem] p-6 flex items-center gap-5">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-400">
            <TrendingUp className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Automated Auditing</p>
            <p className="text-sm font-bold text-foreground mt-0.5">Real-time synchronization between POS sales and reports.</p>
          </div>
        </div>
        <div className="bg-card border border-border/50 rounded-[2rem] p-6 flex items-center gap-5">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-400">
            <FileSpreadsheet className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Universal Format</p>
            <p className="text-sm font-bold text-foreground mt-0.5">Compatible with Excel, Google Sheets, and accounting tools.</p>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(returnTarget)}
        title="Return & Revert Sale?"
        description={`Are you sure you want to return this ${returnTarget?.type || ''} sale? This will restore product stock and ${returnTarget?.type === 'UDHAR' ? 'deduct from customer balance' : 'delete the order record'}.`}
        confirmLabel="Return Sale"
        loading={returning}
        onCancel={() => setReturnTarget(null)}
        onConfirm={confirmReturn}
      />
    </div>
  );
}
