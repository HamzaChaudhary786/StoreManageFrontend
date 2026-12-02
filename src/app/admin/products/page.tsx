"use client";

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { rankSearchMatches } from '@/lib/searchRank';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Package,
  X,
  BarChart2,
  Tag,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Upload,
  Download,
  FileSpreadsheet,
} from 'lucide-react';

const PAGE_SIZE = 50;

function ProductsPageContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();

  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [showBulkModal, setShowBulkModal] = useState(() => searchParams.get('bulk') === 'true');
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [priceEntryMode, setPriceEntryMode] = useState<'single' | 'box'>('single');
  const [stockEntry, setStockEntry] = useState({ boxes: 0, pieces: 0 });
  const [formData, setFormData] = useState({
    name: '',
    sku: '',
    description: '',
    buyPrice: 0,
    salePrice: 0,
    stock: 0,
    minStockLevel: 5,
    categoryId: '',
    unit: 'pcs',
    piecesPerUnit: 1,
  });

  useEffect(() => {
    if (searchParams.get('bulk') === 'true') setShowBulkModal(true);
    const q = searchParams.get('search');
    if (q) setSearch(q);
  }, [searchParams]);

  const { data: products = [], isLoading: loadingProducts, isError, refetch } = useQuery<any[]>({
    queryKey: QUERY_KEYS.products,
    queryFn: async () => {
      const res = await api.get('/products');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 60 * 1000,
  });

  const { data: categories = [] } = useQuery<any[]>({
    queryKey: QUERY_KEYS.categories,
    queryFn: async () => {
      const res = await api.get('/categories');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 10 * 60 * 1000,
  });

  const invalidateInventory = () => {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.products });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.lowStockProducts });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.outOfStockProducts });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.inventoryValue });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.stats });
  };

  const handlePriceModeChange = (mode: 'single' | 'box') => {
    setPriceEntryMode(mode);
    if (mode === 'single') {
      setFormData((prev) => ({ ...prev, piecesPerUnit: 1 }));
      setStockEntry((prev) => ({ ...prev, boxes: 0 }));
    } else if (formData.piecesPerUnit <= 1) {
      setFormData((prev) => ({ ...prev, piecesPerUnit: 12 }));
    }
  };

  const openAddModal = () => {
    setIsEditing(false);
    setEditId(null);
    setPriceEntryMode('single');
    setFormData({
      name: '',
      sku: '',
      description: '',
      buyPrice: 0,
      salePrice: 0,
      stock: 0,
      minStockLevel: 5,
      categoryId: categories[0]?.id || '',
      unit: 'pcs',
      piecesPerUnit: 1,
    });
    setStockEntry({ boxes: 0, pieces: 0 });
    setShowModal(true);
  };

  const openEditModal = (product: any) => {
    const ppu = Math.max(1, Number(product.piecesPerUnit) || 1);
    const isWeight = ['kg', 'liter', 'gram'].includes(product.unit || 'pcs');
    const isBox = !isWeight && ppu > 1;
    setIsEditing(true);
    setEditId(product.id);
    setPriceEntryMode(isBox ? 'box' : 'single');
    setFormData({
      name: product.name,
      sku: product.sku || '',
      description: product.description || '',
      buyPrice: Number(product.buyPrice) || 0,
      salePrice: Number(product.salePrice) || 0,
      stock: Number(product.stock) || 0,
      minStockLevel: Number(product.minStockLevel) || 5,
      categoryId: product.categoryId,
      unit: product.unit || 'pcs',
      piecesPerUnit: ppu,
    });
    if (isBox) {
      setStockEntry({
        boxes: Math.floor((Number(product.stock) || 0) / ppu),
        pieces: Number(((Number(product.stock) || 0) % ppu).toFixed(2)),
      });
    } else {
      setStockEntry({ boxes: 0, pieces: Number(product.stock) || 0 });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const ppu = priceEntryMode === 'box' && !['kg', 'liter', 'gram'].includes(formData.unit)
        ? Math.max(1, Number(formData.piecesPerUnit) || 1)
        : 1;
      const finalData = {
        ...formData,
        piecesPerUnit: ppu,
        stock: priceEntryMode === 'box' ? stockEntry.boxes * ppu + stockEntry.pieces : stockEntry.pieces,
      };
      if (isEditing && editId) {
        await api.put(`/products/${editId}`, finalData);
        toast.success('Product updated successfully');
      } else {
        await api.post('/products', finalData);
        toast.success('Product added to inventory');
      }
      setShowModal(false);
      invalidateInventory();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/products/${deleteTarget.id}`);
      toast.success('Product deleted successfully');
      setDeleteTarget(null);
      invalidateInventory();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete product');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    const byCat = categoryFilter === '' ? products : products.filter((p) => p.categoryId === categoryFilter);
    return rankSearchMatches(byCat, search, (p) => [p.name, p.sku]);
  }, [products, categoryFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const previewCostPerUnit =
    priceEntryMode === 'box' && formData.piecesPerUnit > 0
      ? formData.buyPrice / formData.piecesPerUnit
      : formData.buyPrice;
  const previewMargin = previewCostPerUnit > 0
    ? ((formData.salePrice - previewCostPerUnit) / previewCostPerUnit) * 100
    : 0;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Inventory Management</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Manage products, box/unit pricing, and profit margins.</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowBulkModal(true)}
            className="flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm text-muted-foreground bg-card border border-border/50 hover:bg-muted transition-all"
          >
            <Upload className="w-4 h-4" />
            Bulk Import
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm text-white gradient-primary glow-primary hover:opacity-90 transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {isError && products.length === 0 && (
        <div className="bg-rose-500/15 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between">
          <p className="text-xs font-bold text-rose-300">Failed to load products catalog.</p>
          <button type="button" onClick={() => refetch()} className="text-xs font-black underline text-white">Retry</button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by name or SKU..."
            className="w-full bg-card border border-border/50 rounded-2xl pl-11 pr-4 py-3.5 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
        <div className="relative">
          <select
            aria-label="Filter products by category"
            className="appearance-none bg-card border border-border/50 rounded-2xl px-4 py-3.5 pr-10 outline-none focus:ring-2 focus:ring-primary text-sm font-medium min-w-[180px] transition-all"
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
          >
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Products', val: products.length, color: 'text-primary' },
          { label: 'Out of Stock', val: products.filter((p) => p.stock === 0).length, color: 'text-rose-400' },
          { label: 'Low Stock', val: products.filter((p) => p.stock > 0 && p.stock <= (p.minStockLevel || 5)).length, color: 'text-amber-400' },
          { label: 'Categories', val: categories.length, color: 'text-emerald-400' },
        ].map((s, i) => (
          <div key={i} className="bg-card border border-border/50 rounded-2xl p-4">
            <p className={`text-xl font-black ${s.color}`}>{s.val}</p>
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="bg-card border border-border/50 rounded-3xl overflow-hidden">
        {loadingProducts && products.length === 0 ? (
          <div>{[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-20 shimmer border-b border-border/30" />)}</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/30">
                    <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Product Details</th>
                    <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Purchase &amp; Sale (Rs.)</th>
                    <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Net Profit</th>
                    <th className="px-6 py-4 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Inventory Level</th>
                    <th className="px-6 py-4 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {paginated.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-16 text-center">
                        <Package className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-20" />
                        <p className="text-sm text-muted-foreground font-medium">No products found.</p>
                      </td>
                    </tr>
                  ) : (
                    paginated.map((p) => {
                      const costPrice = p.piecesPerUnit > 1 ? p.buyPrice / p.piecesPerUnit : p.buyPrice;
                      const profit = p.salePrice - costPrice;
                      const margin = costPrice > 0 ? (profit / costPrice) * 100 : 0;

                      return (
                        <tr key={p.id} className="hover:bg-muted/10 transition-colors group">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 gradient-primary rounded-xl flex items-center justify-center text-white font-black text-sm shadow-sm">
                                {String(p.name || 'P').charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <p className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">{p.name}</p>
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className="text-[9px] font-black uppercase tracking-tight text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                    {p.category?.name || 'Uncategorized'}
                                  </span>
                                  {p.sku && <span className="text-[9px] font-medium text-muted-foreground/60">#{p.sku}</span>}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-muted-foreground uppercase">Purchase:</span>
                                <span className="text-xs font-black">Rs. {costPrice.toFixed(2)}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-emerald-500 uppercase">Sale:</span>
                                <span className="text-sm font-black text-emerald-400">Rs. {Number(p.salePrice || 0).toFixed(2)}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-xl p-2 w-fit">
                              <p className="text-xs font-black text-emerald-400">Rs. {profit.toFixed(2)}</p>
                              <p className="text-[9px] font-bold text-emerald-500/60 uppercase">{margin.toFixed(1)}% Profit</p>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                <Package className={`w-3.5 h-3.5 ${p.stock <= (p.minStockLevel || 5) ? 'text-rose-400' : 'text-primary'}`} />
                                <span className={`text-sm font-black ${p.stock <= (p.minStockLevel || 5) ? 'text-rose-400' : 'text-foreground'}`}>
                                  {Number(p.stock || 0).toFixed(p.unit === 'kg' || p.unit === 'liter' ? 2 : 0)} {p.unit}
                                </span>
                              </div>
                              {p.piecesPerUnit > 1 && (
                                <p className="text-[10px] font-bold text-muted-foreground/70 pl-5">
                                  ≈ {(p.stock / p.piecesPerUnit).toFixed(1)} Boxes
                                </p>
                              )}
                              {p.stock <= (p.minStockLevel || 5) && (
                                <span className="flex items-center gap-1 text-[9px] font-black text-rose-400 uppercase bg-rose-400/10 px-2 py-0.5 rounded-full w-fit ml-5">
                                  <span className="w-1 h-1 rounded-full bg-rose-400 animate-pulse" />
                                  {p.stock === 0 ? 'Out of Stock' : 'Low Stock'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                aria-label={`Edit ${p.name}`}
                                onClick={() => openEditModal(p)}
                                className="p-2.5 hover:bg-primary/10 text-primary rounded-xl transition-all"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${p.name}`}
                                onClick={() => setDeleteTarget(p)}
                                className="p-2.5 hover:bg-rose-500/10 text-rose-400 rounded-xl transition-all"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-6 py-4 border-t border-border/30 flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground">
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-2 rounded-xl border border-border/50 hover:bg-muted disabled:opacity-40"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span>Page {safePage} / {totalPages}</span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-2 rounded-xl border border-border/50 hover:bg-muted disabled:opacity-40"
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center bg-muted/10">
              <div>
                <h2 className="text-xl font-black tracking-tight">{isEditing ? 'Edit Product' : 'Add New Product'}</h2>
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mt-1">{isEditing ? 'Modify details' : 'Stock your shelves'}</p>
              </div>
              <button
                type="button"
                aria-label="Close product modal"
                onClick={() => setShowModal(false)}
                className="p-2 hover:bg-rose-500/10 hover:text-rose-400 rounded-xl transition-all text-muted-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto no-scrollbar max-h-[75vh] space-y-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-primary border-b border-border/30 pb-2">
                  <Package className="w-4 h-4" />
                  <span className="text-[10px] font-black uppercase tracking-widest">Basic Information</span>
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-1.5 col-span-2 md:col-span-1">
                    <label htmlFor="prod-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Product Name</label>
                    <input
                      id="prod-name"
                      type="text"
                      placeholder="e.g. Tibet Soap"
                      className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-1.5 col-span-2 md:col-span-1">
                    <label htmlFor="prod-unit" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Unit Type</label>
                    <select
                      id="prod-unit"
                      className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                      value={formData.unit}
                      onChange={(e) => {
                        const unit = e.target.value;
                        const weight = ['kg', 'liter', 'gram'].includes(unit);
                        if (weight) setPriceEntryMode('single');
                        setFormData({ ...formData, unit, piecesPerUnit: weight ? 1 : formData.piecesPerUnit });
                      }}
                      required
                    >
                      <option value="pcs">Pieces (pcs)</option>
                      <option value="kg">Kilograms (kg)</option>
                      <option value="liter">Liters (ltr)</option>
                      <option value="packet">Packets (pkt)</option>
                      <option value="dozen">Dozen</option>
                      <option value="gram">Grams (g)</option>
                      <option value="box">Box</option>
                      <option value="crate">Crate</option>
                    </select>
                  </div>
                  <div className="space-y-1.5 col-span-2 md:col-span-1">
                    <label htmlFor="prod-sku" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">SKU / Barcode</label>
                    <input
                      id="prod-sku"
                      type="text"
                      placeholder="e.g. TBT-001"
                      className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                      value={formData.sku}
                      onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5 col-span-2 md:col-span-1">
                    <label htmlFor="prod-cat" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Category</label>
                    <select
                      id="prod-cat"
                      className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                      value={formData.categoryId}
                      onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                      required
                    >
                      <option value="">Select Category</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2 text-amber-400 border-b border-border/30 pb-2">
                  <Tag className="w-4 h-4" />
                  <span className="text-[10px] font-black uppercase tracking-widest">Pricing &amp; Cost</span>
                </div>

                {!['kg', 'liter', 'gram'].includes(formData.unit) ? (
                  <>
                    <div className="grid md:grid-cols-2 gap-4 bg-muted/20 p-5 rounded-[2rem] border border-border/50">
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block">How do you buy this?</span>
                        <div className="flex bg-background border border-border/50 rounded-2xl p-1">
                          <button
                            type="button"
                            onClick={() => handlePriceModeChange('single')}
                            className={`flex-1 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${priceEntryMode === 'single' ? 'bg-primary text-white shadow-lg' : 'text-muted-foreground hover:bg-muted'}`}
                          >
                            By Piece
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePriceModeChange('box')}
                            className={`flex-1 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${priceEntryMode === 'box' ? 'bg-primary text-white shadow-lg' : 'text-muted-foreground hover:bg-muted'}`}
                          >
                            By Box
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="prod-buy" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          {priceEntryMode === 'box' ? 'Purchase Price (Full Box)' : 'Purchase Price (Single Piece)'}
                        </label>
                        <input
                          id="prod-buy"
                          type="number"
                          step="0.01"
                          min="0"
                          className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                          value={formData.buyPrice}
                          onChange={(e) => setFormData({ ...formData, buyPrice: parseFloat(e.target.value) || 0 })}
                          required
                        />
                      </div>
                    </div>
                    <div className="grid md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="prod-sale" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Sale Price (per piece)</label>
                        <input
                          id="prod-sale"
                          type="number"
                          step="0.01"
                          min="0"
                          className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                          value={formData.salePrice}
                          onChange={(e) => setFormData({ ...formData, salePrice: parseFloat(e.target.value) || 0 })}
                          required
                        />
                      </div>
                      {priceEntryMode === 'box' && (
                        <div className="space-y-1.5">
                          <label htmlFor="prod-ppu" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Items in 1 Box</label>
                          <input
                            id="prod-ppu"
                            type="number"
                            min="1"
                            className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                            value={formData.piecesPerUnit}
                            onChange={(e) => setFormData({ ...formData, piecesPerUnit: Math.max(1, parseInt(e.target.value) || 1) })}
                            required
                          />
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="prod-w-buy" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cost Price (Rs. per {formData.unit})</label>
                      <input
                        id="prod-w-buy"
                        type="number"
                        step="0.01"
                        min="0"
                        className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                        value={formData.buyPrice}
                        onChange={(e) => setFormData({ ...formData, buyPrice: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="prod-w-sale" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Sale Price (Rs. per {formData.unit})</label>
                      <input
                        id="prod-w-sale"
                        type="number"
                        step="0.01"
                        min="0"
                        className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                        value={formData.salePrice}
                        onChange={(e) => setFormData({ ...formData, salePrice: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2 text-emerald-400 border-b border-border/30 pb-2">
                  <BarChart2 className="w-4 h-4" />
                  <span className="text-[10px] font-black uppercase tracking-widest">Inventory Setup</span>
                </div>
                <div className="bg-muted/20 p-5 rounded-[2rem] border border-border/50 space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    {!['kg', 'liter', 'gram'].includes(formData.unit) ? (
                      <>
                        {priceEntryMode === 'box' && (
                          <div className="space-y-1.5">
                            <label htmlFor="stock-boxes" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Full Boxes</label>
                            <input
                              id="stock-boxes"
                              type="number"
                              min="0"
                              className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                              value={stockEntry.boxes}
                              onChange={(e) => setStockEntry({ ...stockEntry, boxes: parseFloat(e.target.value) || 0 })}
                            />
                          </div>
                        )}
                        <div className={`space-y-1.5 ${priceEntryMode === 'single' ? 'col-span-2' : ''}`}>
                          <label htmlFor="stock-pieces" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                            {priceEntryMode === 'box' ? 'Loose Pieces' : isEditing ? 'Current Stock Count' : 'Initial Piece Count'}
                          </label>
                          <input
                            id="stock-pieces"
                            type="number"
                            min="0"
                            step="0.01"
                            className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                            value={stockEntry.pieces}
                            onChange={(e) => setStockEntry({ ...stockEntry, pieces: parseFloat(e.target.value) || 0 })}
                          />
                        </div>
                      </>
                    ) : (
                      <div className="space-y-1.5 col-span-2">
                        <label htmlFor="stock-weight" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{isEditing ? 'Current Weight' : 'Initial Weight'} ({formData.unit})</label>
                        <input
                          id="stock-weight"
                          type="number"
                          step="0.01"
                          min="0"
                          className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                          value={stockEntry.pieces}
                          onChange={(e) => setStockEntry({ ...stockEntry, pieces: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                    )}
                  </div>
                  {priceEntryMode === 'box' && !['kg', 'liter', 'gram'].includes(formData.unit) && (
                    <div className="pt-2 border-t border-border/30 flex items-center justify-between">
                      <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Total Stock:</span>
                      <span className="text-sm font-black text-primary">{(stockEntry.boxes * formData.piecesPerUnit + stockEntry.pieces).toFixed(0)} total pieces</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="prod-min" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Low Stock Warning Level</label>
                  <input
                    id="prod-min"
                    type="number"
                    step="0.01"
                    min="0"
                    className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
                    value={formData.minStockLevel}
                    onChange={(e) => setFormData({ ...formData, minStockLevel: parseFloat(e.target.value) || 0 })}
                    required
                  />
                </div>
              </div>

              {formData.buyPrice > 0 && formData.salePrice > 0 && (
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">Profit Calculation</span>
                    <p className="text-[10px] text-emerald-400/75 font-bold uppercase mt-0.5">
                      {priceEntryMode === 'box'
                        ? `Box: Rs. ${formData.buyPrice} | Per piece: Rs. ${previewCostPerUnit.toFixed(2)}`
                        : `Cost per ${formData.unit}: Rs. ${previewCostPerUnit.toFixed(2)}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black text-emerald-400">+Rs. {(formData.salePrice - previewCostPerUnit).toFixed(2)}</p>
                    <p className="text-[10px] text-emerald-400/80">{previewMargin.toFixed(1)}% margin</p>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full gradient-primary text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:opacity-90 disabled:opacity-50 transition-all glow-primary"
              >
                {saving ? 'Saving...' : isEditing ? 'Update Product' : 'Add to Inventory'}
              </button>
            </form>
          </div>
        </div>
      )}

      {showBulkModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center bg-muted/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-black tracking-tight">Bulk Import</h2>
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mt-1">Upload CSV file</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close bulk import modal"
                onClick={() => setShowBulkModal(false)}
                className="p-2 hover:bg-rose-500/10 hover:text-rose-400 rounded-xl text-muted-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="bg-muted/20 border border-dashed border-border rounded-2xl p-8 flex flex-col items-center justify-center text-center gap-4">
                <div className="w-12 h-12 rounded-full bg-background border border-border flex items-center justify-center">
                  <Upload className="w-6 h-6 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-bold">{bulkFile ? bulkFile.name : 'Select your CSV file'}</p>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-widest">Max size 5MB</p>
                </div>
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  id="csv-upload"
                  onChange={(e) => setBulkFile(e.target.files?.[0] || null)}
                />
                <label htmlFor="csv-upload" className="px-4 py-2 bg-background border border-border rounded-xl text-xs font-bold cursor-pointer hover:bg-muted">
                  {bulkFile ? 'Change File' : 'Choose File'}
                </label>
              </div>

              <div className="bg-primary/5 border border-primary/10 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-black uppercase tracking-widest text-primary">CSV Format Guide</p>
                  <button
                    type="button"
                    onClick={() => {
                      const csvContent = 'Name,SKU,Description,BuyPrice,SalePrice,Stock,Category,Unit,MinStock\nSample Product,SKU123,Product Description,100,150,50,General,pcs,10';
                      const blob = new Blob([csvContent], { type: 'text/csv' });
                      const url = window.URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'sample_products.csv';
                      a.click();
                      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
                    }}
                    className="flex items-center gap-1.5 text-[9px] font-bold text-primary hover:underline"
                  >
                    <Download className="w-3 h-3" />
                    Download Sample
                  </button>
                </div>
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Required: <span className="text-foreground font-medium">Name, BuyPrice, SalePrice</span>. Optional: SKU, Description, Stock, Category, Unit, MinStock.
                </p>
              </div>

              <button
                type="button"
                disabled={!bulkFile || isUploading}
                onClick={async () => {
                  if (!bulkFile) return;
                  setIsUploading(true);
                  const fd = new FormData();
                  fd.append('file', bulkFile);
                  try {
                    await api.post('/products/bulk-csv-upload', fd, {
                      headers: { 'Content-Type': 'multipart/form-data' },
                    });
                    toast.success('Products imported successfully!');
                    setShowBulkModal(false);
                    setBulkFile(null);
                    invalidateInventory();
                  } catch (err: any) {
                    toast.error(err.response?.data?.message || 'Import failed');
                  } finally {
                    setIsUploading(false);
                  }
                }}
                className="w-full gradient-primary text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:opacity-90 disabled:opacity-50 glow-primary"
              >
                {isUploading ? 'Importing...' : 'Start Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product?"
        description={`Are you sure you want to delete "${deleteTarget?.name || ''}" from inventory?`}
        confirmLabel="Delete Product"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 shimmer rounded-3xl" />
          ))}
        </div>
      }
    >
      <ProductsPageContent />
    </Suspense>
  );
}
