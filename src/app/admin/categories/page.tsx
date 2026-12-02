"use client";

import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { rankSearchMatches } from '@/lib/searchRank';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Plus, Layers, Edit2, Trash2, X, Package, Search, ChevronRight } from 'lucide-react';

export default function CategoriesPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [search, setSearch] = useState('');
  const [formData, setFormData] = useState({ name: '', description: '' });
  const [submitting, setSubmitting] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<any>(null);
  const [categoryProducts, setCategoryProducts] = useState<any[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [draggedProductId, setDraggedProductId] = useState<string | null>(null);
  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data: categories = [], isLoading, isError, refetch } = useQuery<any[]>({
    queryKey: QUERY_KEYS.categories,
    queryFn: async () => {
      const res = await api.get('/categories');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 10 * 60 * 1000,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.products });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (isEditing && editingId) {
        await api.patch(`/categories/${editingId}`, formData);
        toast.success('Category updated successfully');
      } else {
        await api.post('/categories', formData);
        toast.success('Category created successfully');
      }
      setShowModal(false);
      setFormData({ name: '', description: '' });
      setIsEditing(false);
      setEditingId(null);
      invalidateAll();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save category');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (cat: any) => {
    setFormData({ name: cat.name, description: cat.description || '' });
    setEditingId(cat.id);
    setIsEditing(true);
    setShowModal(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/categories/${deleteTarget.id}`);
      toast.success('Category deleted successfully');
      setDeleteTarget(null);
      invalidateAll();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete category');
    } finally {
      setDeleting(false);
    }
  };

  const fetchCategoryProducts = async (cat: any) => {
    setSelectedCategory(cat);
    setLoadingProducts(true);
    try {
      const res = await api.get('/products', { params: { category: cat.id } });
      setCategoryProducts(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error('Failed to load category products');
    } finally {
      setLoadingProducts(false);
    }
  };

  const moveProductToCategory = async (productId: string, targetCategoryId: string) => {
    if (!productId || !targetCategoryId) return;
    try {
      await api.patch(`/products/${productId}/category`, { categoryId: targetCategoryId });
      toast.success('Product moved successfully');
      invalidateAll();
      if (selectedCategory) fetchCategoryProducts(selectedCategory);
    } catch {
      toast.error('Failed to move product');
    }
  };

  const handleDragStart = (e: React.DragEvent, productId: string) => {
    setDraggedProductId(productId);
    e.dataTransfer.setData('productId', productId);
    (e.currentTarget as HTMLElement).style.opacity = '0.4';
  };

  const handleDragEnd = (e: React.DragEvent) => {
    (e.currentTarget as HTMLElement).style.opacity = '1';
    setDraggedProductId(null);
  };

  const onDragOver = (e: React.DragEvent, catId: string) => {
    e.preventDefault();
    setDragOverCategoryId(catId);
  };

  const onDrop = async (e: React.DragEvent, targetCategoryId: string) => {
    e.preventDefault();
    const productId = e.dataTransfer.getData('productId') || draggedProductId;
    setDragOverCategoryId(null);
    if (productId) await moveProductToCategory(productId, targetCategoryId);
  };

  const filteredCategories = rankSearchMatches(categories, search, (c) => [c.name, c.description]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Category Management</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Organize your products into logical departments.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsEditing(false);
            setEditingId(null);
            setFormData({ name: '', description: '' });
            setShowModal(true);
          }}
          className="flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm text-white gradient-primary glow-primary hover:opacity-90 transition-all"
        >
          <Plus className="w-4 h-4" />
          New Category
        </button>
      </div>

      {isError && categories.length === 0 && (
        <div className="bg-rose-500/15 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-between">
          <p className="text-xs font-bold text-rose-300">Failed to load categories.</p>
          <button type="button" onClick={() => refetch()} className="text-xs font-black underline text-white">Retry</button>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search categories..."
          className="w-full bg-card border border-border/50 rounded-2xl pl-11 pr-4 py-3.5 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading && categories.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => <div key={i} className="h-48 shimmer rounded-3xl" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCategories.map((cat) => (
            <div
              key={cat.id}
              onDragOver={(e) => onDragOver(e, cat.id)}
              onDragLeave={() => setDragOverCategoryId(null)}
              onDrop={(e) => onDrop(e, cat.id)}
              className={`bg-card border rounded-3xl p-6 transition-all duration-300 group relative overflow-hidden ${
                dragOverCategoryId === cat.id
                  ? 'border-primary ring-4 ring-primary/10 scale-[1.02] bg-primary/5'
                  : 'border-border/50 hover:border-primary/30'
              }`}
            >
              <div className="absolute -right-8 -bottom-8 opacity-5 transform rotate-12 group-hover:scale-110 transition-transform duration-500 text-primary">
                <Layers className="w-32 h-32" />
              </div>

              <div className="relative z-10">
                <div className="flex justify-between items-start mb-5">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-lg ${
                    dragOverCategoryId === cat.id ? 'bg-primary' : 'gradient-primary'
                  }`}>
                    <Layers className="w-5 h-5" />
                  </div>
                  <div className="flex gap-1 opacity-100 lg:opacity-70 lg:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      aria-label={`Edit ${cat.name}`}
                      onClick={() => handleEdit(cat)}
                      className="p-2 hover:bg-muted rounded-xl text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${cat.name}`}
                      onClick={() => setDeleteTarget(cat)}
                      className="p-2 hover:bg-rose-500/10 rounded-xl text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3 className="text-lg font-black tracking-tight mb-2 text-foreground">{cat.name}</h3>
                <p className="text-xs text-muted-foreground line-clamp-2 mb-6 font-medium leading-relaxed">
                  {cat.description || 'No description provided for this department.'}
                </p>

                <div className="pt-5 border-t border-border/30 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Package className="w-3.5 h-3.5 text-primary" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                      {cat._count?.products || 0} Products
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchCategoryProducts(cat)}
                    className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-primary hover:text-primary/80 transition-colors"
                  >
                    View All <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
          {filteredCategories.length === 0 && (
            <div className="col-span-full text-center py-20">
              <Layers className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-20" />
              <p className="text-muted-foreground font-medium">No categories found.</p>
            </div>
          )}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-black tracking-tight">{isEditing ? 'Edit Category' : 'New Category'}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{isEditing ? 'Update department details.' : 'Create a new product department.'}</p>
              </div>
              <button
                type="button"
                aria-label="Close category modal"
                onClick={() => {
                  setShowModal(false);
                  setIsEditing(false);
                  setEditingId(null);
                }}
                className="p-2 hover:bg-muted rounded-xl text-muted-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="cat-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Category Name</label>
                <input
                  id="cat-name"
                  className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all"
                  placeholder="e.g. Dairy & Eggs"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="cat-desc" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">Description (Optional)</label>
                <textarea
                  id="cat-desc"
                  className="w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all min-h-[100px]"
                  placeholder="Describe this category..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full gradient-primary text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:opacity-90 disabled:opacity-50 transition-all glow-primary"
              >
                {submitting ? 'Saving...' : isEditing ? 'Update Category' : 'Create Category'}
              </button>
            </form>
          </div>
        </div>
      )}

      {selectedCategory && (
        <div className="fixed inset-0 z-[100] flex items-center justify-end p-0 bg-black/70 backdrop-blur-sm">
          <div className="bg-card border-l border-border/50 w-full max-w-xl h-full shadow-2xl overflow-hidden flex flex-col animate-in slide-in-from-right duration-300">
            <div className="p-6 sm:p-8 border-b border-border/50 flex justify-between items-center bg-muted/10">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 gradient-primary rounded-2xl flex items-center justify-center text-white shadow-lg">
                  <Package className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-2xl font-black tracking-tight">{selectedCategory.name}</h2>
                  <p className="text-[10px] font-black uppercase tracking-widest text-primary mt-1">Manage {categoryProducts.length} Products</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setSelectedCategory(null)}
                className="p-3 hover:bg-rose-500/10 rounded-2xl text-muted-foreground hover:text-rose-400 transition-all"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 sm:p-8 no-scrollbar">
              {loadingProducts ? (
                <div className="space-y-4">
                  {[1, 2, 3, 4].map((i) => <div key={i} className="h-20 shimmer rounded-2xl" />)}
                </div>
              ) : categoryProducts.length === 0 ? (
                <div className="text-center py-20">
                  <Package className="w-10 h-10 text-muted-foreground opacity-20 mx-auto mb-3" />
                  <p className="text-muted-foreground font-bold">No products in this category.</p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {categoryProducts.map((p) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, p.id)}
                      onDragEnd={handleDragEnd}
                      className="bg-muted/20 border border-border/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-primary/40 transition-all"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-background rounded-xl flex items-center justify-center text-primary border border-border/50 font-black">
                          {String(p.name || 'P').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">{p.name}</p>
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-tight">
                            Rs. {p.salePrice} · {p.stock} {p.unit} in stock
                          </p>
                        </div>
                      </div>
                      <select
                        aria-label={`Move ${p.name} to another category`}
                        className="bg-background border border-border/50 rounded-xl px-3 py-1.5 text-xs font-bold outline-none focus:ring-2 focus:ring-primary"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) moveProductToCategory(p.id, e.target.value);
                        }}
                      >
                        <option value="">Move to...</option>
                        {categories
                          .filter((c) => c.id !== selectedCategory.id)
                          .map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 border-t border-border/50 bg-muted/5">
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Drag & Drop Targets</p>
              <div className="flex flex-wrap gap-2">
                {categories
                  .filter((c) => c.id !== selectedCategory.id)
                  .map((cat) => (
                    <div
                      key={cat.id}
                      onDragOver={(e) => onDragOver(e, cat.id)}
                      onDragLeave={() => setDragOverCategoryId(null)}
                      onDrop={(e) => onDrop(e, cat.id)}
                      className={`px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${
                        dragOverCategoryId === cat.id
                          ? 'bg-primary border-primary text-white scale-105'
                          : 'bg-background border-border/50 text-muted-foreground'
                      }`}
                    >
                      {cat.name}
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Category?"
        description={`Delete "${deleteTarget?.name || ''}"? Categories with existing products cannot be deleted.`}
        confirmLabel="Delete Category"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
