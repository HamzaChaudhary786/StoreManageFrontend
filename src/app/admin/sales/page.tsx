"use client";

import { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { rankSearchMatches } from '@/lib/searchRank';
import { formatRs, formatDatePK, buildWhatsAppUrl } from '@/lib/formatters';
import {
  Search,
  Trash2,
  ShoppingCart,
  Package,
  ChevronRight,
  CreditCard,
  Banknote,
  Minus,
  Plus,
  Scale,
  Milk,
  Box,
  Hash,
  ShoppingBag,
  Tag,
  X,
  PauseCircle,
  PlayCircle,
  Printer,
  MessageCircle,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Wallet
} from 'lucide-react';

interface Category {
  id: string;
  name: string;
}

interface Product {
  id: string;
  name: string;
  sku?: string;
  salePrice: number;
  stock: number;
  unit: string;
  categoryId?: string;
  category?: Category;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
  currentBalance: number;
}

interface CartItem extends Product {
  quantity: number;
  mode: 'qty' | 'price';
  rawQty?: string;
}

interface HeldBill {
  id: string;
  label: string;
  savedAt: string;
  cart: CartItem[];
  discount: number;
  isUdhar: boolean;
  selectedCustomerId: string;
  paidAmount: number;
}

interface ReceiptData {
  kind: 'cash' | 'udhar' | 'payment';
  createdAt: string;
  customerName?: string;
  customerPhone?: string;
  items: { name: string; unit: string; quantity: number; priceAtTime: number }[];
  subtotal: number;
  discount: number;
  total: number;
  paidNow?: number;
  note?: string;
}

const HELD_BILLS_STORAGE_KEY = 'pos_held_bills_v1';
const WEIGHT_UNITS = new Set(['kg', 'liter', 'gram', 'bottle', 'litre', 'ml']);

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pos_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function SalesPage() {
  const queryClient = useQueryClient();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const idempotencyKeyRef = useRef<string>(makeIdempotencyKey());

  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [saleMode, setSaleMode] = useState<'cash' | 'udhar' | 'payment'>('cash');
  const [loading, setLoading] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const isUdhar = saleMode === 'udhar';
  const isPaymentOnly = saleMode === 'payment';

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HELD_BILLS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHeldBills(parsed);
      }
    } catch {
      // ignore corrupted held bills storage
    }
  }, []);

  const persistHeldBills = (next: HeldBill[]) => {
    setHeldBills(next);
    try {
      localStorage.setItem(HELD_BILLS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  };

  const productsQuery = useQuery<Product[]>({
    queryKey: QUERY_KEYS.products,
    queryFn: async () => {
      const { data } = await api.get('/products');
      return Array.isArray(data) ? data : [];
    },
    staleTime: 60 * 1000,
  });

  const customersQuery = useQuery<Customer[]>({
    queryKey: QUERY_KEYS.customers,
    queryFn: async () => {
      const { data } = await api.get('/customers');
      return Array.isArray(data) ? data : [];
    },
    staleTime: 60 * 1000,
  });

  const categoriesQuery = useQuery<Category[]>({
    queryKey: QUERY_KEYS.categories,
    queryFn: async () => {
      const { data } = await api.get('/categories');
      return Array.isArray(data) ? data : [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data]);
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const refreshCatalog = () => {
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.products });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.customers });
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.stats });
  };

  const addToCart = (product: Product) => {
    if (product.stock <= 0) {
      toast.error(`${product.name} is out of stock`);
      return;
    }
    idempotencyKeyRef.current = makeIdempotencyKey();
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        const nextQty = Number((existing.quantity + 1).toFixed(3));
        if (nextQty > product.stock) {
          toast.error(`Only ${product.stock.toFixed(1)} ${product.unit} available in stock`);
          return prev;
        }
        return prev.map((item) =>
          item.id === product.id ? { ...item, quantity: nextQty, rawQty: undefined } : item
        );
      }
      return [...prev, { ...product, quantity: Math.min(1, product.stock), mode: 'qty', rawQty: undefined }];
    });
  };

  const removeFromCart = (id: string) => {
    idempotencyKeyRef.current = makeIdempotencyKey();
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const updateQuantity = (id: string, nextQuantity: number | null, raw?: string, maxStock?: number) => {
    idempotencyKeyRef.current = makeIdempotencyKey();
    if (nextQuantity !== null && nextQuantity <= 0 && raw === undefined) {
      removeFromCart(id);
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (nextQuantity === null) {
          return { ...item, rawQty: raw };
        }
        let clamped = nextQuantity;
        const limit = maxStock ?? item.stock;
        if (limit > 0 && clamped > limit) {
          clamped = limit;
          toast.error(`Max available stock: ${limit.toFixed(1)} ${item.unit}`);
        }
        return { ...item, quantity: Math.max(0.001, Number(clamped.toFixed(3))), rawQty: raw };
      })
    );
  };

  const commitRawInputOnBlur = (item: CartItem) => {
    if (item.rawQty === undefined) return;
    const trimmed = item.rawQty.trim();
    const parsed = parseFloat(trimmed);
    if (!trimmed || Number.isNaN(parsed) || parsed <= 0) {
      setCart((prev) => prev.map((c) => (c.id === item.id ? { ...c, rawQty: undefined } : c)));
    }
  };

  const toggleMode = (id: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              mode: item.mode === 'qty' ? 'price' : 'qty',
              rawQty: item.mode === 'qty' ? String(Math.round(item.quantity * item.salePrice)) : undefined,
            }
          : item
      )
    );
  };

  const subtotal = cart.reduce((acc, item) => acc + item.salePrice * item.quantity, 0);
  const safeDiscount = Math.min(Math.max(0, discount || 0), subtotal);
  const total = Math.max(0, subtotal - safeDiscount);
  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  const handleHoldBill = () => {
    if (cart.length === 0) return toast.error('Cart is empty');
    const bill: HeldBill = {
      id: makeIdempotencyKey(),
      label: selectedCustomer?.name || `Bill #${heldBills.length + 1}`,
      savedAt: new Date().toISOString(),
      cart,
      discount: safeDiscount,
      isUdhar,
      selectedCustomerId,
      paidAmount,
    };
    persistHeldBills([bill, ...heldBills].slice(0, 15));
    setCart([]);
    setDiscount(0);
    setPaidAmount(0);
    setSelectedCustomerId('');
    setSaleMode('cash');
    toast.success(`Bill held for ${bill.label}`);
  };

  const handleResumeHeldBill = (bill: HeldBill) => {
    if (cart.length > 0) {
      handleHoldBill();
    }
    setCart(bill.cart);
    setDiscount(bill.discount || 0);
    setSaleMode(bill.isUdhar ? 'udhar' : 'cash');
    setSelectedCustomerId(bill.selectedCustomerId || '');
    setPaidAmount(bill.paidAmount || 0);
    persistHeldBills(heldBills.filter((b) => b.id !== bill.id));
    setShowHeldModal(false);
    idempotencyKeyRef.current = makeIdempotencyKey();
    toast.success(`Resumed ${bill.label}`);
  };

  const handleDeleteHeldBill = (id: string) => {
    persistHeldBills(heldBills.filter((b) => b.id !== id));
  };

  const handleCheckout = async () => {
    if (loading) return;
    if (cart.length === 0) return toast.error('Cart is empty');
    if (isUdhar && !selectedCustomerId) return toast.error('Please select a customer for Udhar');

    setLoading(true);
    const idempotencyKey = idempotencyKeyRef.current;
    const receiptSnapshot: ReceiptData = {
      kind: isUdhar ? 'udhar' : 'cash',
      createdAt: new Date().toISOString(),
      customerName: selectedCustomer?.name,
      customerPhone: selectedCustomer?.phone,
      items: cart.map((i) => ({
        name: i.name,
        unit: i.unit,
        quantity: i.quantity,
        priceAtTime: i.salePrice,
      })),
      subtotal,
      discount: safeDiscount,
      total,
      paidNow: isUdhar ? Math.min(paidAmount || 0, total) : total,
    };

    try {
      if (isUdhar) {
        await api.post(
          '/customers/transaction',
          {
            customerId: selectedCustomerId,
            items: cart.map((item) => ({
              productId: item.id,
              quantity: item.quantity,
              priceAtTime: item.salePrice,
            })),
            description: `POS Udhar Sale: ${cart.map((i) => i.name).join(', ')}`,
            paidAmount: Math.max(0, paidAmount || 0),
            discount: safeDiscount,
          },
          { headers: { 'X-Idempotency-Key': idempotencyKey } }
        );
      } else {
        await api.post(
          '/orders',
          {
            items: cart.map((item) => ({
              productId: item.id,
              quantity: item.quantity,
              priceAtTime: item.salePrice,
            })),
            isUdhar: false,
            discount: safeDiscount,
          },
          { headers: { 'X-Idempotency-Key': idempotencyKey } }
        );
      }

      toast.success(isUdhar ? 'Udhar sale recorded!' : 'Cash sale recorded!');
      setReceipt(receiptSnapshot);
      setCart([]);
      setSelectedCustomerId('');
      setCustomerSearch('');
      setSaleMode('cash');
      setDiscount(0);
      setPaidAmount(0);
      idempotencyKeyRef.current = makeIdempotencyKey();
      refreshCatalog();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to record sale');
    } finally {
      setLoading(false);
    }
  };

  const handlePaymentOnly = async () => {
    if (loading) return;
    if (!selectedCustomerId) return toast.error('Please select a customer');
    const parsed = parseFloat(paymentAmount);
    if (Number.isNaN(parsed) || parsed <= 0) return toast.error('Please enter a valid payment amount');

    setLoading(true);
    const idempotencyKey = idempotencyKeyRef.current;
    try {
      await api.post(
        '/customers/pay',
        {
          customerId: selectedCustomerId,
          amount: parsed,
          note: paymentNote || 'Direct Udhar Payment',
        },
        { headers: { 'X-Idempotency-Key': idempotencyKey } }
      );
      toast.success('Payment recorded!');
      setReceipt({
        kind: 'payment',
        createdAt: new Date().toISOString(),
        customerName: selectedCustomer?.name,
        customerPhone: selectedCustomer?.phone,
        items: [],
        subtotal: parsed,
        discount: 0,
        total: parsed,
        paidNow: parsed,
        note: paymentNote || 'Direct Udhar Payment',
      });
      setPaymentAmount('');
      setPaymentNote('');
      setSelectedCustomerId('');
      setCustomerSearch('');
      idempotencyKeyRef.current = makeIdempotencyKey();
      refreshCatalog();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to record payment');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (isPaymentOnly) {
          handlePaymentOnly();
        } else if (cart.length > 0) {
          handleCheckout();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const filteredProducts = useMemo(() => {
    const byCategory =
      selectedCategoryId === 'ALL'
        ? products
        : products.filter(
            (p) => p.categoryId === selectedCategoryId || p.category?.id === selectedCategoryId
          );
    return rankSearchMatches(byCategory, search, (p) => [p.name, p.sku]);
  }, [products, selectedCategoryId, search]);

  const filteredCustomers = useMemo(
    () => rankSearchMatches(customers, customerSearch, (c) => [c.name, c.phone], 40),
    [customers, customerSearch]
  );

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      const q = search.trim().toLowerCase();
      const exactSku = products.find((p) => (p.sku || '').toLowerCase() === q);
      const target = exactSku || (filteredProducts.length === 1 ? filteredProducts[0] : null);
      if (target) {
        e.preventDefault();
        addToCart(target);
        setSearch('');
      }
    }
  };

  const whatsappReceiptLink = useMemo(() => {
    if (!receipt || !receipt.customerPhone) return '';
    const lines = [
      `Assalam-o-Alaikum ${receipt.customerName || ''},`,
      receipt.kind === 'payment'
        ? `Payment Received: ${formatRs(receipt.total)}`
        : `Bill Total: ${formatRs(receipt.total)}${receipt.discount > 0 ? ` (Discount: ${formatRs(receipt.discount)})` : ''}`,
      ...receipt.items.map(
        (i) => `- ${i.name} (${i.quantity} ${i.unit}) = ${formatRs(i.quantity * i.priceAtTime)}`
      ),
      receipt.kind === 'udhar' && receipt.paidNow !== undefined
        ? `Paid Now: ${formatRs(receipt.paidNow)} | Added to Udhar: ${formatRs(Math.max(0, receipt.total - receipt.paidNow))}`
        : null,
      receipt.note ? `Note: ${receipt.note}` : null,
      `Date: ${formatDatePK(receipt.createdAt)}`,
      `Thank you!`,
    ]
      .filter(Boolean)
      .join('\n');
    return buildWhatsAppUrl(receipt.customerPhone, lines);
  }, [receipt]);

  return (
    <div className="pos-root space-y-4">
      <div className="no-print grid grid-cols-1 lg:grid-cols-[1fr_410px] gap-5 min-h-[calc(100vh-8.5rem)]">
        {/* LEFT — Product Catalog */}
        <div className="flex flex-col gap-3 min-w-0">
          {/* Search + Held Bills Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-muted-foreground absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                aria-label="Search products by name or SKU"
                placeholder="Search products or scan barcode (Enter to add, F2 to focus)..."
                className="w-full bg-card/80 border border-border/60 rounded-2xl pl-11 pr-10 py-3 text-sm font-semibold text-foreground placeholder:text-muted-foreground/60 outline-none focus:ring-2 focus:ring-amber-500/40"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowHeldModal(true)}
              className="px-3.5 py-3 rounded-2xl bg-card border border-border/60 hover:border-amber-500/40 text-xs font-black uppercase tracking-wider flex items-center gap-2 text-foreground"
            >
              <PlayCircle className="w-4 h-4 text-amber-400" />
              Held ({heldBills.length})
            </button>

            <button
              type="button"
              onClick={refreshCatalog}
              aria-label="Refresh products and customers"
              className="p-3 rounded-2xl bg-card border border-border/60 hover:bg-muted text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className={`w-4 h-4 ${productsQuery.isFetching ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Category Filter Chips */}
          {categories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                  selectedCategoryId === 'ALL'
                    ? 'bg-amber-500 text-black border-amber-400'
                    : 'bg-card/70 text-muted-foreground border-border/50 hover:text-foreground'
                }`}
              >
                All ({products.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                    selectedCategoryId === cat.id
                      ? 'bg-amber-500 text-black border-amber-400'
                      : 'bg-card/70 text-muted-foreground border-border/50 hover:text-foreground'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {/* Error Retry */}
          {productsQuery.isError && (
            <div className="flex items-center justify-between p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-300">
                <AlertCircle className="w-4 h-4" />
                Failed to load products catalog.
              </div>
              <button
                type="button"
                onClick={() => productsQuery.refetch()}
                className="px-3 py-1.5 rounded-xl bg-rose-500 text-white text-xs font-black"
              >
                Retry
              </button>
            </div>
          )}

          {/* Product Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 overflow-y-auto pr-1 pb-4 flex-1 content-start max-h-[65vh] lg:max-h-[calc(100vh-14rem)]">
            {productsQuery.isLoading &&
              Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-52 rounded-2xl shimmer border border-border/30" />
              ))}

            {!productsQuery.isLoading &&
              filteredProducts.map((p) => {
                const cartItem = cart.find((item) => item.id === p.id);
                const inCart = !!cartItem;
                const isWeight = WEIGHT_UNITS.has(p.unit);
                const outOfStock = p.stock <= 0;

                return (
                  <div
                    key={p.id}
                    className={`relative rounded-2xl p-4 bg-card/80 border transition-all flex flex-col justify-between gap-3 ${
                      inCart
                        ? 'border-amber-500/50 bg-amber-500/5'
                        : 'border-border/50 hover:border-amber-500/30'
                    } ${outOfStock ? 'opacity-50' : ''}`}
                  >
                    {inCart && (
                      <div className="absolute top-0 right-0 px-2.5 py-0.5 rounded-bl-xl rounded-tr-2xl bg-amber-500 text-black text-[10px] font-black">
                        {cartItem.quantity} {p.unit}
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                        <Package className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-foreground line-clamp-2 leading-snug">{p.name}</p>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                            {p.category?.name || 'General'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between pt-2 border-t border-border/40">
                        <span className="text-base font-black text-amber-400">{formatRs(p.salePrice)}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            outOfStock
                              ? 'bg-rose-500/15 text-rose-400'
                              : p.stock <= 5
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {outOfStock ? 'Out' : `${p.stock.toFixed(1)} ${p.unit}`}
                        </span>
                      </div>

                      {!inCart ? (
                        <button
                          type="button"
                          onClick={() => addToCart(p)}
                          disabled={outOfStock}
                          className="w-full py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-black uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          {outOfStock ? 'Out of Stock' : '+ Add to Cart'}
                        </button>
                      ) : (
                        <div className="flex items-center gap-1 bg-background/60 border border-border/60 rounded-xl p-1">
                          <button
                            type="button"
                            onClick={() => updateQuantity(p.id, cartItem.quantity - (isWeight ? 0.25 : 1))}
                            aria-label={`Decrease quantity for ${p.name}`}
                            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-amber-400"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="flex-1 text-center text-xs font-black text-amber-400">
                            {cartItem.quantity} {p.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => addToCart(p)}
                            aria-label={`Increase quantity for ${p.name}`}
                            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-amber-400"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

            {!productsQuery.isLoading && filteredProducts.length === 0 && (
              <div className="col-span-full py-16 text-center space-y-2">
                <ShoppingBag className="w-10 h-10 mx-auto text-muted-foreground/30" />
                <p className="text-sm font-bold text-muted-foreground">No matching products found</p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT — Cart & Checkout */}
        <div className="bg-card/90 border border-border/60 rounded-3xl flex flex-col overflow-hidden max-h-[85vh] lg:max-h-[calc(100vh-8.5rem)]">
          {/* Header + Mode Switcher */}
          <div className="p-4 border-b border-border/50 space-y-3 bg-muted/20">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/20 text-amber-400 flex items-center justify-center">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-foreground">
                    {isPaymentOnly ? 'Collect Udhar' : 'Current Bill'}
                  </h2>
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {isPaymentOnly
                      ? 'Direct customer payment'
                      : `${cart.length} item${cart.length !== 1 ? 's' : ''} · ${formatRs(subtotal)}`}
                  </p>
                </div>
              </div>

              {!isPaymentOnly && cart.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleHoldBill}
                    title="Hold current bill"
                    className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/25 text-[11px] font-bold flex items-center gap-1 hover:bg-amber-500/25"
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    Hold
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setDiscount(0);
                    }}
                    title="Clear cart"
                    className="p-1.5 rounded-xl hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* 3-Way Segmented Toggle */}
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-background/60 rounded-2xl border border-border/50">
              <button
                type="button"
                onClick={() => setSaleMode('cash')}
                className={`py-2 px-2 rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5 transition-all ${
                  saleMode === 'cash'
                    ? 'bg-amber-500 text-black shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Banknote className="w-3.5 h-3.5" />
                Cash
              </button>
              <button
                type="button"
                onClick={() => setSaleMode('udhar')}
                className={`py-2 px-2 rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5 transition-all ${
                  saleMode === 'udhar'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                Udhar
              </button>
              <button
                type="button"
                onClick={() => setSaleMode('payment')}
                className={`py-2 px-2 rounded-xl text-[11px] font-black uppercase flex items-center justify-center gap-1.5 transition-all ${
                  saleMode === 'payment'
                    ? 'bg-emerald-500 text-black shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                Pay Udhar
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
            {isPaymentOnly ? (
              <div className="space-y-4 p-1">
                {/* Customer Picker for Direct Payment */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                    Customer
                  </label>
                  <CustomerSearchPicker
                    selectedCustomer={selectedCustomer}
                    customerSearch={customerSearch}
                    setCustomerSearch={setCustomerSearch}
                    setSelectedCustomerId={setSelectedCustomerId}
                    showDropdown={showCustomerDropdown}
                    setShowDropdown={setShowCustomerDropdown}
                    filteredCustomers={filteredCustomers}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                    Payment Amount (Rs.)
                  </label>
                  <input
                    type="number"
                    min="1"
                    className="w-full bg-background border border-border/60 rounded-2xl px-4 py-3 text-base font-black text-emerald-400 outline-none focus:ring-2 focus:ring-emerald-500/40"
                    placeholder="Enter received amount..."
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                    Note (Optional)
                  </label>
                  <textarea
                    className="w-full bg-background border border-border/60 rounded-2xl px-4 py-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none min-h-[84px]"
                    placeholder="Cash received by hand / bank transfer..."
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  onClick={handlePaymentOnly}
                  disabled={loading}
                  className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-sm uppercase tracking-wider disabled:opacity-50"
                >
                  {loading ? 'Processing...' : `Record Payment ${paymentAmount ? formatRs(parseFloat(paymentAmount) || 0) : ''}`}
                </button>
              </div>
            ) : cart.length === 0 ? (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center gap-2 py-8">
                <ShoppingCart className="w-10 h-10 text-muted-foreground/25" />
                <p className="text-sm font-bold text-muted-foreground">Cart is empty</p>
                <p className="text-xs text-muted-foreground/60">Tap any product or press F2 to search</p>
              </div>
            ) : (
              cart.map((item) => {
                const isWeight = WEIGHT_UNITS.has(item.unit);
                const UnitIcon =
                  item.unit === 'kg'
                    ? Scale
                    : item.unit === 'liter' || item.unit === 'litre'
                      ? Milk
                      : item.unit === 'packet'
                        ? Box
                        : Hash;

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl p-3 bg-background/60 border border-border/50 space-y-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                        <UnitIcon className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{item.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatRs(item.salePrice)} / {item.unit}
                        </p>
                      </div>
                      <p className="text-sm font-black text-amber-400 shrink-0">
                        {formatRs(item.salePrice * item.quantity)}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.id)}
                        aria-label={`Remove ${item.name}`}
                        className="p-1 text-muted-foreground hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Quick Presets */}
                    <div className="flex flex-wrap gap-1">
                      {(isWeight ? [0.25, 0.5, 1, 2, 5] : [1, 2, 5, 10, 12]).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => updateQuantity(item.id, v, undefined, item.stock)}
                          className="px-2 py-0.5 rounded-md bg-muted/70 hover:bg-amber-500/20 text-[10px] font-bold text-muted-foreground hover:text-amber-300"
                        >
                          {isWeight
                            ? item.unit === 'liter' || item.unit === 'litre' || item.unit === 'bottle'
                              ? `${v}L`
                              : v >= 1
                                ? `${v}kg`
                                : `${v * 1000}g`
                            : `${v}`}
                        </button>
                      ))}
                    </div>

                    {/* Qty / Price Stepper */}
                    <div className="flex items-center justify-between pt-2 border-t border-border/30 gap-2">
                      <div className="flex items-center gap-1 bg-card rounded-xl p-1 border border-border/50">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity - (isWeight ? 0.1 : 1))}
                          className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-amber-400"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <div className="flex items-center gap-1 px-1">
                          <button
                            type="button"
                            onClick={() => toggleMode(item.id)}
                            className="px-1.5 py-0.5 rounded bg-muted text-[9px] font-black uppercase text-amber-400"
                            title="Switch between Qty and Rs Price entry"
                          >
                            {item.mode === 'price' ? 'Rs' : item.unit}
                          </button>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="w-14 text-center bg-transparent text-xs font-black text-amber-300 outline-none"
                            value={item.rawQty !== undefined ? item.rawQty : String(item.quantity)}
                            onChange={(e) => {
                              const val = e.target.value;
                              const num = parseFloat(val);
                              if (val.trim() === '' || val.endsWith('.') || Number.isNaN(num) || num <= 0) {
                                updateQuantity(item.id, null, val, item.stock);
                              } else if (item.mode === 'price') {
                                updateQuantity(
                                  item.id,
                                  item.salePrice > 0 ? num / item.salePrice : item.quantity,
                                  val,
                                  item.stock
                                );
                              } else {
                                updateQuantity(item.id, num, val, item.stock);
                              }
                            }}
                            onBlur={() => commitRawInputOnBlur(item)}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => addToCart(item)}
                          className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-amber-400"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300">
                        {item.quantity.toFixed(isWeight ? 2 : 0)} {item.unit}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Checkout Footer */}
          {!isPaymentOnly && (
            <div className="p-4 border-t border-border/50 bg-muted/20 space-y-3">
              {isUdhar && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-wider text-rose-300">
                    Udhar Customer *
                  </label>
                  <CustomerSearchPicker
                    selectedCustomer={selectedCustomer}
                    customerSearch={customerSearch}
                    setCustomerSearch={setCustomerSearch}
                    setSelectedCustomerId={setSelectedCustomerId}
                    showDropdown={showCustomerDropdown}
                    setShowDropdown={setShowCustomerDropdown}
                    filteredCustomers={filteredCustomers}
                    dropUp
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-background/70 border border-border/50 px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-muted-foreground">
                    <Tag className="w-3 h-3" />
                    Discount (Rs)
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={subtotal}
                    step="1"
                    placeholder="0"
                    className="w-full bg-transparent text-base font-black text-amber-300 outline-none mt-0.5"
                    value={discount || ''}
                    onChange={(e) => setDiscount(Math.max(0, parseFloat(e.target.value) || 0))}
                  />
                </div>

                {isUdhar ? (
                  <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase text-rose-300">Paid Now (Rs)</p>
                    <input
                      type="number"
                      min="0"
                      max={total}
                      placeholder="0"
                      className="w-full bg-transparent text-base font-black text-foreground outline-none mt-0.5"
                      value={paidAmount || ''}
                      onChange={(e) => setPaidAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                    />
                  </div>
                ) : (
                  <div className="rounded-2xl bg-background/70 border border-border/50 px-3 py-2 flex flex-col justify-center items-end">
                    <span className="text-[10px] font-bold uppercase text-muted-foreground">Total Qty</span>
                    <span className="text-base font-black text-foreground">
                      {cart.reduce((acc, i) => acc + i.quantity, 0).toFixed(1)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-end justify-between px-1">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                    {isUdhar ? 'Remaining Udhar' : 'Total Payable'}
                  </p>
                  {safeDiscount > 0 && (
                    <p className="text-xs text-muted-foreground line-through">{formatRs(subtotal)}</p>
                  )}
                  <p className={`text-3xl font-black leading-none ${isUdhar ? 'text-rose-400' : 'text-amber-400'}`}>
                    {formatRs(isUdhar ? Math.max(0, total - (paidAmount || 0)) : total)}
                  </p>
                </div>
                {isUdhar && safeDiscount > 0 && (
                  <span className="text-xs font-bold text-amber-300">Bill: {formatRs(total)}</span>
                )}
              </div>

              <button
                type="button"
                disabled={loading || cart.length === 0}
                onClick={handleCheckout}
                className={`w-full py-3.5 rounded-2xl font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-all disabled:opacity-40 ${
                  isUdhar
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-black'
                }`}
              >
                {loading ? 'Processing...' : isUdhar ? 'Confirm Udhar (Ctrl+Enter)' : 'Complete Sale (Ctrl+Enter)'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Held Bills Modal */}
      {showHeldModal && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowHeldModal(false)}
        >
          <div
            className="w-full max-w-md bg-card border border-border rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black">Held Bills ({heldBills.length})</h3>
              <button type="button" onClick={() => setShowHeldModal(false)} className="p-2 rounded-xl hover:bg-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            {heldBills.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No bills are currently held.</p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {heldBills.map((bill) => {
                  const billSum = bill.cart.reduce((s, i) => s + i.salePrice * i.quantity, 0);
                  return (
                    <div
                      key={bill.id}
                      className="flex items-center justify-between p-3 rounded-2xl bg-background/70 border border-border/50"
                    >
                      <div>
                        <p className="text-sm font-bold">{bill.label}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {bill.cart.length} items · {formatRs(Math.max(0, billSum - bill.discount))}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleResumeHeldBill(bill)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black"
                        >
                          Resume
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHeldBill(bill.id)}
                          className="p-1.5 rounded-xl text-muted-foreground hover:text-rose-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Post-Sale Digital Receipt & Print Slip */}
      {receipt && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReceipt(null)}
        >
          <div
            className="w-full max-w-md bg-card border border-border rounded-3xl p-6 space-y-4 shadow-2xl print:shadow-none print:border-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <h3 className="text-base font-black">Receipt Ready</h3>
              </div>
              <button type="button" onClick={() => setReceipt(null)} className="p-2 rounded-xl hover:bg-muted">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-background p-4 border border-border/60 space-y-3 text-xs font-mono">
              <div className="text-center border-b border-dashed border-border pb-2">
                <p className="font-black text-sm">STORE MANAGEMENT RECEIPT</p>
                <p className="text-[11px] text-muted-foreground">{formatDatePK(receipt.createdAt)}</p>
                {receipt.customerName && <p className="font-bold mt-1">Customer: {receipt.customerName}</p>}
              </div>

              {receipt.items.length > 0 && (
                <div className="space-y-1.5 border-b border-dashed border-border pb-2">
                  {receipt.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span className="truncate">
                        {item.name} ({item.quantity} {item.unit})
                      </span>
                      <span className="font-bold shrink-0">{formatRs(item.quantity * item.priceAtTime)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1">
                {receipt.discount > 0 && (
                  <>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Subtotal</span>
                      <span>{formatRs(receipt.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-amber-400">
                      <span>Discount</span>
                      <span>-{formatRs(receipt.discount)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-sm font-black pt-1">
                  <span>{receipt.kind === 'payment' ? 'Payment Received' : 'Net Total'}</span>
                  <span>{formatRs(receipt.total)}</span>
                </div>
                {receipt.kind === 'udhar' && receipt.paidNow !== undefined && (
                  <div className="flex justify-between text-rose-400 font-bold">
                    <span>Added to Udhar</span>
                    <span>{formatRs(Math.max(0, receipt.total - receipt.paidNow))}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-black uppercase flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
              {whatsappReceiptLink && (
                <a
                  href={whatsappReceiptLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-black text-xs font-black uppercase flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="px-4 py-2.5 rounded-xl bg-muted text-foreground text-xs font-black uppercase"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface CustomerSearchPickerProps {
  selectedCustomer?: Customer;
  customerSearch: string;
  setCustomerSearch: (v: string) => void;
  setSelectedCustomerId: (id: string) => void;
  showDropdown: boolean;
  setShowDropdown: (v: boolean) => void;
  filteredCustomers: Customer[];
  dropUp?: boolean;
}

function CustomerSearchPicker({
  selectedCustomer,
  customerSearch,
  setCustomerSearch,
  setSelectedCustomerId,
  showDropdown,
  setShowDropdown,
  filteredCustomers,
  dropUp = false,
}: CustomerSearchPickerProps) {
  return (
    <div className="relative">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          className="w-full bg-background border border-border/60 rounded-2xl pl-9 pr-9 py-2.5 text-xs font-bold text-foreground outline-none focus:ring-2 focus:ring-rose-500/40"
          placeholder="Search customer by name or phone..."
          value={selectedCustomer ? selectedCustomer.name : customerSearch}
          onChange={(e) => {
            setCustomerSearch(e.target.value);
            setSelectedCustomerId('');
            setShowDropdown(true);
          }}
          onFocus={() => setShowDropdown(true)}
        />
        {selectedCustomer && (
          <button
            type="button"
            onClick={() => {
              setSelectedCustomerId('');
              setCustomerSearch('');
            }}
            aria-label="Clear selected customer"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {showDropdown && !selectedCustomer && (
        <div
          className={`absolute left-0 w-full bg-card border border-border rounded-2xl shadow-2xl z-40 max-h-56 overflow-y-auto ${
            dropUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {filteredCustomers.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedCustomerId(c.id);
                setCustomerSearch('');
                setShowDropdown(false);
              }}
              className="w-full text-left px-3.5 py-2.5 hover:bg-muted/60 border-b border-border/30 last:border-0 flex items-center justify-between"
            >
              <div>
                <p className="text-xs font-bold text-foreground">{c.name}</p>
                <p className="text-[10px] text-muted-foreground">{c.phone}</p>
              </div>
              <span className="text-xs font-black text-rose-400">{formatRs(c.currentBalance)}</span>
            </button>
          ))}
          {filteredCustomers.length === 0 && (
            <p className="p-4 text-center text-xs text-muted-foreground">No matching customers</p>
          )}
        </div>
      )}
    </div>
  );
}
