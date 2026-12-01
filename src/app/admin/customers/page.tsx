"use client";

import { useState, useEffect, useRef } from 'react';
import { toast } from 'react-hot-toast';
import { api } from '@/lib/api';
import { compressFileToJpeg } from '@/lib/imageUtils';
import UdharScanner from '@/components/UdharScanner';
import { 
  Plus, 
  Search, 
  UserPlus, 
  Phone, 
  MapPin, 
  ArrowUpRight, 
  ArrowDownLeft,
  X,
  Calendar,
  MessageCircle,
  DollarSign,
  TrendingDown,
  Users,
  AlertCircle,
  CheckCircle2,
  Package,
  Trash2,
  Edit2,
  ScanLine,
  AlertTriangle,
  User,
  Check,
  Image as ImageIcon,
  Upload,
  Loader2
} from 'lucide-react';

interface Customer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  currentBalance: number;
  missingPriceCount?: number;
  updatedAt: string;
  createdAt: string;
}

interface Product {
  id: string;
  name: string;
  sku?: string;
  salePrice: number;
  unit: string;
}

interface UdharItem {
  productId: string;
  name: string;
  quantity: number;
  rawQty?: string;
  priceAtTime: number;
  unit: string;
  mode: 'qty' | 'price'; // Explicit mode selection
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showUdharModal, setShowUdharModal] = useState<{show: boolean, customer?: Customer}>({show: false});
  const [showPayModal, setShowPayModal] = useState<{show: boolean, customer?: Customer}>({show: false});
  const [search, setSearch] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [showHistoryModal, setShowHistoryModal] = useState<{show: boolean, customer?: Customer}>({show: false});
  const [customerHistory, setCustomerHistory] = useState<any>(null);
  const [productSearch, setProductSearch] = useState('');
  const [activePickingIdx, setActivePickingIdx] = useState<number | null>(null);

  const getUnitDisplay = (unit: string, name: string = '') => {
    const u = unit?.toLowerCase() || '';
    const n = name?.toLowerCase() || '';
    if (['kg', 'g', 'gram'].some(k => u.includes(k)) || n.includes('rice')) return 'kg';
    if (['ltr', 'litre', 'ml', 'bottle'].some(k => u.includes(k)) || n.includes('oil') || n.includes('milk')) return 'ltr';
    return 'pcs';
  };
  const [showDeleteModal, setShowDeleteModal] = useState<{show: boolean, customer?: Customer}>({show: false});
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showScannerModal, setShowScannerModal] = useState<{show: boolean, customerId?: string}>({show: false});
  const [customerFilter, setCustomerFilter] = useState<'all' | 'debtors' | 'missing_price'>('all');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'missing_price' | 'photos'>('all');
  const [inlinePrices, setInlinePrices] = useState<Record<string, string>>({});
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);
  const [khataPhotos, setKhataPhotos] = useState<any[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState<any | null>(null);

  const [customerForm, setCustomerForm] = useState({ name: '', phone: '', address: '' });
  const [udharForm, setUdharForm] = useState({ 
    items: [{ productId: '', name: '', quantity: 1, rawQty: '1', priceAtTime: 0, unit: 'pcs', mode: 'qty' }] as UdharItem[],
    description: '',
    takenBy: '',
    transactionDate: new Date().toISOString().slice(0, 10),
    paidAmount: 0
  });

  const parseSmartQuantity = (input: string, unitPrice: number): number | null => {
    const str = input.toLowerCase().trim();
    if (!str) return null;

    // 1. Price Based (e.g., "200 rs", "rs 200", "200 rupees")
    const priceMatch = str.match(/^(\d+(\.\d+)?)\s*(rs|rupees|rp|rupaye)$/) || str.match(/^(rs|rupees)\s*(\d+(\.\d+)?)$/);
    if (priceMatch) {
      const amount = parseFloat(priceMatch[1] || priceMatch[2]);
      return unitPrice > 0 ? amount / unitPrice : 0;
    }

    // 2. Local Fraction Names
    if (str === 'half kg' || str === 'half kilo' || str === 'aadha kilo' || str === 'aadha' || str === 'half') return 0.5;
    if (str === 'quarter' || str === 'quarter kg' || str === 'pao' || str === 'paa') return 0.25;
    if (str === 'three quarter' || str === 'pauna' || str === 'pona') return 0.75;
    if (str === 'sawa kg' || str === 'sawa') return 1.25;
    if (str === 'dedh kg' || str === 'dedh') return 1.5;
    if (str === 'dhayi kg' || str === 'dhayi' || str === 'adhai') return 2.5;

    // 3. Weight Units (Metric)
    const gramMatch = str.match(/^(\d+(\.\d+)?)\s*(g|gram|grams)$/);
    if (gramMatch) return parseFloat(gramMatch[1]) / 1000;

    const kgMatch = str.match(/^(\d+(\.\d+)?)\s*(kg|kilo|kilos|kgm)$/);
    if (kgMatch) return parseFloat(kgMatch[1]);

    const num = parseFloat(str);
    return isNaN(num) ? null : num;
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [custRes, prodRes] = await Promise.all([api.get('/customers'), api.get('/products')]);
      setCustomers(Array.isArray(custRes.data) ? custRes.data : []);
      setProducts(Array.isArray(prodRes.data) ? prodRes.data : []);
    } catch (err: any) {
      console.error("Failed to fetch data", err);
      toast.error(err?.response?.data?.message || "Failed to load customers");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const promise = editingId 
      ? api.patch(`/customers/${editingId}`, customerForm)
      : api.post('/customers', customerForm);

    toast.promise(promise, {
      loading: editingId ? 'Updating customer...' : 'Creating customer...',
      success: () => {
        setShowCustomerModal(false); 
        setEditingId(null);
        setCustomerForm({ name: '', phone: '', address: '' });
        fetchData();
        return editingId ? "Customer updated successfully" : "Customer created successfully";
      },
      error: (err) => err.response?.data?.message || "Failed to process request"
    });
  };

  const loadCustomerHistory = async (customer: any) => {
    try {
      setHistoryFilter('all');
      setKhataPhotos([]);
      setLoadingPhotos(true);
      const [res, photosRes] = await Promise.all([
        api.get(`/customers/${customer.id}`),
        api.get(`/customers/${customer.id}/khata-photos`).catch(() => ({ data: [] })),
      ]);
      setCustomerHistory(res.data);
      setKhataPhotos(Array.isArray(photosRes.data) ? photosRes.data : []);
      setShowHistoryModal({ show: true, customer });
    } catch { 
      toast.error("Failed to load payment history"); 
    } finally {
      setLoadingPhotos(false);
    }
  };

  const handleDeleteKhataPhoto = async (photoId: string) => {
    if (!confirm('Delete this saved Khata photo? (Transactions will remain intact.)')) return;
    try {
      await api.delete(`/customers/khata-photos/${photoId}`);
      setKhataPhotos((prev) => prev.filter((p) => p.id !== photoId));
      if (zoomPhoto?.id === photoId) setZoomPhoto(null);
      toast.success('Photo deleted');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete photo');
    }
  };

  const photoUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const handleDirectKhataPhotoUpload = async (fileList: FileList | null) => {
    const custId = showHistoryModal.customer?.id;
    if (!custId || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/')).slice(0, 5);
    if (files.length === 0) {
      toast.error('Please select image files only.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const processed = await Promise.all(files.map((f, i) => compressFileToJpeg(f, f.name || `page-${i + 1}.jpg`)));
      const res = await api.post(`/customers/${custId}/khata-photos`, {
        images: processed.map((p, idx) => ({
          base64: p.base64,
          mimeType: p.mimeType,
          pageLabel: `Khata Page ${khataPhotos.length + idx + 1}`,
        })),
      });
      const photosRes = await api.get(`/customers/${custId}/khata-photos`);
      setKhataPhotos(Array.isArray(photosRes.data) ? photosRes.data : []);
      if (Number(res.data?.savedPhotosCount || 0) > 0) {
        toast.success(res.data.message || 'Khata photo(s) saved!');
      } else {
        toast('Photo already saved in Khata (duplicate skipped).', { icon: '⚠️' });
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to upload photo');
    } finally {
      setUploadingPhoto(false);
      if (photoUploadInputRef.current) photoUploadInputRef.current.value = '';
    }
  };

  const handleSaveMissingPrice = async (item: any, overrideAmount?: number) => {
    const raw = overrideAmount !== undefined ? String(overrideAmount) : (inlinePrices[item.id] || '');
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed) || parsed <= 0) {
      toast.error('Please enter a valid price');
      return;
    }

    setSavingPriceId(item.id);
    try {
      await api.patch(`/customers/transaction-item/${item.id}/price`, {
        totalPrice: parsed,
      });
      toast.success(`Price Rs. ${parsed} saved & balance updated!`);
      setInlinePrices((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      if (showHistoryModal.customer?.id) {
        const res = await api.get(`/customers/${showHistoryModal.customer.id}`);
        setCustomerHistory(res.data);
      }
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update price');
    } finally {
      setSavingPriceId(null);
    }
  };

  const handleAddUdhar = async (e: React.FormEvent) => {
    e.preventDefault();
    const promise = api.post('/customers/transaction', {
      customerId: showUdharModal.customer?.id,
      items: udharForm.items.filter(i => i.productId),
      description: udharForm.description,
      takenBy: udharForm.takenBy || undefined,
      transactionDate: udharForm.transactionDate || undefined,
      paidAmount: udharForm.paidAmount
    });
    
    toast.promise(promise, {
      loading: 'Adding udhar entry...',
      success: () => {
        setShowUdharModal({show: false}); 
        fetchData();
        setUdharForm({
          items: [{ productId: '', name: '', quantity: 1, rawQty: '1', priceAtTime: 0, unit: 'pcs', mode: 'qty' }],
          description: '',
          takenBy: '',
          transactionDate: new Date().toISOString().slice(0, 10),
          paidAmount: 0
        });
        return "Udhar entry added successfully";
      },
      error: (err) => err.response?.data?.message || "Failed to add udhar entry"
    });
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    const promise = api.post('/customers/pay', {
      customerId: showPayModal.customer?.id,
      amount: parseFloat(payAmount),
      note: payNote
    });

    toast.promise(promise, {
      loading: 'Recording payment...',
      success: () => {
        setShowPayModal({show: false}); 
        setPayAmount(''); 
        setPayNote(''); 
        fetchData();
        return "Payment recorded successfully";
      },
      error: (err) => err.response?.data?.message || "Failed to record payment"
    });
  };

  const handlePaySpecificTransaction = async (tx: any) => {
    const promise = api.post(`/customers/pay-transaction/${tx.id}`);

    toast.promise(promise, {
      loading: 'Processing payment...',
      success: () => {
        // Refresh customer history
        if (showHistoryModal.customer?.id) {
          api.get(`/customers/${showHistoryModal.customer.id}`).then(res => setCustomerHistory(res.data));
        }
        fetchData(); // Refresh main list balance
        return "Transaction marked as paid!";
      },
      error: (err) => err.response?.data?.message || "Failed to process payment"
    });
  };

  const handleRevertTransaction = async (tx: any) => {
    if (!confirm(`Are you sure you want to revert this transaction? Stock will be restored and balance will be reduced by Rs. ${tx.totalAmount}.`)) return;
    
    const promise = api.delete(`/customers/transaction/${tx.id}`);
    toast.promise(promise, {
      loading: 'Reverting transaction...',
      success: () => {
        // Refresh customer history
        if (showHistoryModal.customer?.id) {
          api.get(`/customers/${showHistoryModal.customer.id}`).then(res => setCustomerHistory(res.data));
        }
        fetchData();
        return "Transaction reverted successfully!";
      },
      error: (err: any) => err.response?.data?.message || "Failed to revert transaction"
    });
  };

  const handleDeleteCustomer = async () => {
    if (deleteConfirmName !== showDeleteModal.customer?.name) {
      return toast.error("Customer name does not match!");
    }

    const promise = api.delete(`/customers/${showDeleteModal.customer?.id}`);
    toast.promise(promise, {
      loading: 'Deleting customer...',
      success: () => {
        setShowDeleteModal({show: false});
        setDeleteConfirmName('');
        fetchData();
        return "Customer deleted successfully";
      },
      error: (err: any) => err.response?.data?.message || "Failed to delete customer"
    });
  };

  const filteredCustomers = customers
    .filter(c => {
      if (customerFilter === 'debtors' && (c.currentBalance || 0) <= 0) return false;
      if (customerFilter === 'missing_price' && (c.missingPriceCount || 0) <= 0) return false;
      if (!search) return true;
      const searchLower = search.toLowerCase();
      const nameLower = (c.name || '').toLowerCase();
      const phoneLower = (c.phone || '').toLowerCase();
      
      const words = searchLower.split(/\s+/).filter(w => w.length > 0);
      return words.every(word => nameLower.includes(word) || phoneLower.includes(word));
    })
    .sort((a, b) => {
      if (!search) return 0;
      const searchLower = search.toLowerCase();
      const aName = (a.name || '').toLowerCase();
      const bName = (b.name || '').toLowerCase();
      
      const aExact = aName === searchLower || (a.phone || '') === searchLower;
      const bExact = bName === searchLower || (b.phone || '') === searchLower;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      
      const aStarts = aName.startsWith(searchLower) || (a.phone || '').startsWith(searchLower);
      const bStarts = bName.startsWith(searchLower) || (b.phone || '').startsWith(searchLower);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;
      
      return aName.localeCompare(bName);
    });

  const totalOutstanding = customers.reduce((acc, c) => acc + (c.currentBalance || 0), 0);
  const totalMissingPriceItems = customers.reduce((acc, c) => acc + (c.missingPriceCount || 0), 0);

  const inputCls = "w-full bg-background border border-border/50 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all";
  const labelCls = "text-[10px] font-black uppercase tracking-widest text-muted-foreground";

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Udhar Management</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Track customer credit, transactions, and scanned Udhar books.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button 
            onClick={() => setShowScannerModal({ show: true })}
            className="flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm text-white gradient-amber hover:opacity-90 transition-all shadow-lg"
          >
            <ScanLine className="w-4 h-4" />
            Scan Udhar Book
          </button>
          <button 
            onClick={() => setShowCustomerModal(true)}
            className="flex items-center gap-2 px-5 py-3 rounded-2xl font-bold text-sm text-white gradient-primary glow-primary hover:opacity-90 transition-all"
          >
            <UserPlus className="w-4 h-4" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border/50 rounded-2xl p-5">
          <Users className="w-5 h-5 text-primary mb-2" />
          <p className="text-2xl font-black">{customers.length}</p>
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Total Customers</p>
        </div>
        <div className="bg-card border border-border/50 rounded-2xl p-5">
          <TrendingDown className="w-5 h-5 text-rose-400 mb-2" />
          <p className="text-2xl font-black text-rose-400">Rs. {totalOutstanding.toFixed(0)}</p>
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Total Outstanding</p>
        </div>
        <div className="bg-card border border-border/50 rounded-2xl p-5">
          <AlertCircle className="w-5 h-5 text-amber-400 mb-2" />
          <p className="text-2xl font-black text-amber-400">{customers.filter(c => c.currentBalance > 0).length}</p>
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Active Debtors</p>
        </div>
        <button
          type="button"
          onClick={() => setCustomerFilter(customerFilter === 'missing_price' ? 'all' : 'missing_price')}
          className={`text-left border rounded-2xl p-5 transition-all ${
            totalMissingPriceItems > 0
              ? 'bg-amber-500/10 border-amber-400/50 hover:bg-amber-500/15'
              : 'bg-card border-border/50'
          }`}
        >
          <AlertTriangle className="w-5 h-5 text-amber-400 mb-2" />
          <p className="text-2xl font-black text-amber-300">{totalMissingPriceItems}</p>
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300/80">Missing Prices (Click Filter)</p>
        </button>
      </div>

      {/* Search & Filter Pills */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input 
            type="text" placeholder="Search by name or phone..."
            className="w-full bg-card border border-border/50 rounded-2xl pl-11 pr-4 py-3.5 outline-none focus:ring-2 focus:ring-primary text-sm font-medium transition-all"
            value={search} onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-2 bg-card border border-border/50 rounded-2xl p-1.5">
          {[
            { id: 'all', label: `All (${customers.length})` },
            { id: 'debtors', label: `Debtors (${customers.filter(c => c.currentBalance > 0).length})` },
            { id: 'missing_price', label: `⚠ Missing Price (${customers.filter(c => (c.missingPriceCount || 0) > 0).length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCustomerFilter(tab.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                customerFilter === tab.id
                  ? tab.id === 'missing_price'
                    ? 'bg-amber-500 text-black'
                    : 'bg-primary text-white'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Cards */}
      {loading ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="h-48 shimmer rounded-3xl" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredCustomers.map(customer => (
            <div key={customer.id} className="bg-card border border-border/50 rounded-3xl p-6 hover:border-primary/30 transition-all duration-300 group">
              {/* Customer Header */}
              <div className="flex items-start gap-4 mb-5">
                <div className="w-12 h-12 gradient-primary rounded-2xl flex items-center justify-center text-white font-black text-lg shadow-lg flex-shrink-0 group-hover:scale-105 transition-transform">
                  {customer.name.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-black text-base tracking-tight">{customer.name}</h3>
                    {(customer.missingPriceCount || 0) > 0 && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/40 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {customer.missingPriceCount} Price Missing
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3 mt-1">
                    <span className="text-xs text-muted-foreground flex items-center gap-1 font-medium">
                      <Phone className="w-3 h-3" />{customer.phone}
                    </span>
                    {customer.address && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1 font-medium">
                        <MapPin className="w-3 h-3" />{customer.address}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center">
                  <span className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-xl bg-muted text-muted-foreground flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {new Date(customer.updatedAt).toLocaleDateString('en-PK')}
                  </span>
                  <div className="flex items-center ml-2">
                    <button 
                      onClick={() => {
                        setEditingId(customer.id);
                        setCustomerForm({ name: customer.name, phone: customer.phone, address: customer.address || '' });
                        setShowCustomerModal(true);
                      }}
                      className="p-2 hover:bg-primary/10 text-muted-foreground hover:text-primary transition-all rounded-xl"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setShowDeleteModal({show: true, customer})}
                      className="p-2 hover:bg-rose-500/10 text-muted-foreground hover:text-rose-400 transition-all rounded-xl"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Balance */}
              <div className={`rounded-2xl p-4 mb-5 ${customer.currentBalance > 0 ? 'bg-rose-500/10 border border-rose-500/20' : 'bg-emerald-500/10 border border-emerald-500/20'}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-0.5">Outstanding Balance</p>
                    <p className={`text-2xl font-black ${(customer.currentBalance || 0) > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      Rs. {(customer.currentBalance || 0).toFixed(0)}
                    </p>
                  </div>
                  {customer.currentBalance === 0 ? (
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 opacity-50" />
                  ) : (
                    <DollarSign className="w-8 h-8 text-rose-400 opacity-30" />
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <button 
                  onClick={() => setShowUdharModal({show: true, customer})}
                  className="flex-1 flex items-center justify-center gap-1.5 py-3 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-2xl text-xs font-black uppercase tracking-wide hover:bg-rose-500/20 transition-all"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Add Udhar
                </button>
                <button 
                  onClick={() => setShowPayModal({show: true, customer})}
                  className="flex-1 flex items-center justify-center gap-1.5 py-3 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-2xl text-xs font-black uppercase tracking-wide hover:bg-emerald-500/20 transition-all"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  Mark Paid
                </button>
                <button 
                  onClick={() => loadCustomerHistory(customer)}
                  className="p-3 bg-primary/10 rounded-2xl hover:bg-primary/20 transition-all text-primary"
                  title="Khata & Payment History"
                >
                  <MessageCircle className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => setShowScannerModal({ show: true, customerId: customer.id })}
                  className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl hover:bg-amber-500/20 transition-all text-amber-400"
                  title={`Scan Udhar Book for ${customer.name}`}
                >
                  <ScanLine className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          {filteredCustomers.length === 0 && !loading && (
            <div className="col-span-2 text-center py-20">
              <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-20" />
              <p className="text-muted-foreground font-medium">No customers found.</p>
            </div>
          )}
        </div>
      )}

      {/* Add Customer Modal */}
      {showCustomerModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center bg-primary/5">
              <div>
                <h2 className="text-xl font-black tracking-tight">{editingId ? 'Edit Customer' : 'New Customer'}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {editingId ? 'Update customer details.' : 'Add a new Udhar customer.'}
                </p>
              </div>
              <button onClick={() => { setShowCustomerModal(false); setEditingId(null); setCustomerForm({ name: '', phone: '', address: '' }); }} className="p-2 hover:bg-muted rounded-xl text-muted-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomer} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className={labelCls}>Customer Name</label>
                <input className={inputCls} placeholder="e.g. Ahmed Khan" value={customerForm.name}
                  onChange={e => setCustomerForm({...customerForm, name: e.target.value})} required />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>Phone (WhatsApp)</label>
                <input className={inputCls} placeholder="+92 300 1234567" value={customerForm.phone}
                  onChange={e => setCustomerForm({...customerForm, phone: e.target.value})} required />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>Address (Optional)</label>
                <textarea className={inputCls} placeholder="Customer address..." rows={2} value={customerForm.address}
                  onChange={e => setCustomerForm({...customerForm, address: e.target.value})} />
              </div>
              <button className="w-full gradient-primary text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:opacity-90 transition-all glow-primary">
                {editingId ? 'Update Customer' : 'Create Customer'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Mark Paid Modal */}
      {showPayModal.show && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-black tracking-tight">Record Payment</h2>
                <p className="text-xs text-muted-foreground mt-0.5">For: {showPayModal.customer?.name}</p>
              </div>
              <button onClick={() => setShowPayModal({show: false})} className="p-2 hover:bg-muted rounded-xl text-muted-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleMarkPaid} className="p-6 space-y-4">
              <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl">
                <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">Outstanding</p>
                <p className="text-2xl font-black text-rose-400">Rs. {showPayModal.customer?.currentBalance?.toFixed(0)}</p>
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>Payment Amount (Rs.)</label>
                <input type="number" step="0.01" className={inputCls} placeholder="Enter amount paid"
                  value={payAmount} onChange={e => setPayAmount(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <label className={labelCls}>Payment Note (Optional)</label>
                <input type="text" className={inputCls} placeholder="e.g. Cash in hand, partial payment..."
                  value={payNote} onChange={e => setPayNote(e.target.value)} />
              </div>
              <button className="w-full py-4 rounded-2xl font-black text-sm uppercase tracking-widest text-white transition-all hover:opacity-90" style={{background: 'linear-gradient(135deg, oklch(0.65 0.18 145), oklch(0.60 0.18 180))'}}>
                <span className="flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> Confirm Payment
                </span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Udhar Modal */}
      {showUdharModal.show && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-black tracking-tight">Add Udhar Entry</h2>
                <p className="text-xs text-muted-foreground mt-0.5">For: <span className="text-foreground font-bold">{showUdharModal.customer?.name}</span></p>
              </div>
              <button onClick={() => { setShowUdharModal({show: false}); setProductSearch(''); setActivePickingIdx(null); }} className="p-2 hover:bg-muted rounded-xl text-muted-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddUdhar} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {udharForm.items.map((item, idx) => (
                <div key={idx} className="p-4 bg-background border border-border/50 rounded-2xl space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Item {idx + 1}</p>
                  <div className="grid grid-cols-5 gap-3">
                    <div className="col-span-3 space-y-1.5">
                      <label className={labelCls}>Product</label>
                      <div className="relative group">
                        <div className="relative">
                          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                          <input 
                            type="text" 
                            placeholder="Search & select product..." 
                            className={`${inputCls} pl-11 focus:ring-primary/50`}
                            value={item.productId ? products.find(p => p.id === item.productId)?.name || '' : (activePickingIdx === idx ? productSearch : '')}
                            onChange={(e) => {
                              setProductSearch(e.target.value);
                              const newItems = [...udharForm.items];
                              newItems[idx].productId = ''; // Reset ID on type
                              setUdharForm({...udharForm, items: newItems});
                              setActivePickingIdx(idx);
                            }}
                            onFocus={() => setActivePickingIdx(idx)}
                          />
                          {item.productId && (
                            <button 
                              type="button"
                              onClick={() => {
                                const newItems = [...udharForm.items];
                                newItems[idx].productId = '';
                                newItems[idx].name = '';
                                setUdharForm({...udharForm, items: newItems});
                                setProductSearch('');
                              }}
                              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-muted rounded-lg text-muted-foreground"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {activePickingIdx === idx && !item.productId && productSearch.length > 0 && (
                          <div className="absolute top-full left-0 w-full mt-2 bg-card border border-border/50 rounded-2xl shadow-2xl z-[110] max-h-[250px] overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-200">
                            {products
                              .filter(p => {
                                if (!productSearch) return true;
                                const searchLower = productSearch.toLowerCase();
                                const nameLower = p.name.toLowerCase();
                                const skuLower = (p.sku || '').toLowerCase();
                                
                                const words = searchLower.split(/\s+/).filter(w => w.length > 0);
                                return words.every(word => nameLower.includes(word) || skuLower.includes(word));
                              })
                              .sort((a, b) => {
                                if (!productSearch) return 0;
                                const searchLower = productSearch.toLowerCase();
                                const aName = a.name.toLowerCase();
                                const bName = b.name.toLowerCase();
                                const aSku = (a.sku || '').toLowerCase();
                                const bSku = (b.sku || '').toLowerCase();

                                const aExact = aName === searchLower || aSku === searchLower;
                                const bExact = bName === searchLower || bSku === searchLower;
                                if (aExact && !bExact) return -1;
                                if (!aExact && bExact) return 1;

                                const aStarts = aName.startsWith(searchLower) || aSku.startsWith(searchLower);
                                const bStarts = bName.startsWith(searchLower) || bSku.startsWith(searchLower);
                                if (aStarts && !bStarts) return -1;
                                if (!aStarts && bStarts) return 1;

                                return aName.localeCompare(bName);
                              })
                              .map(p => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    const newItems = [...udharForm.items];
                                    newItems[idx] = { 
                                      ...newItems[idx], 
                                      productId: p.id, 
                                      priceAtTime: p.salePrice || 0,
                                      unit: p.unit || 'pcs',
                                      name: p.name,
                                      rawQty: '1',
                                      quantity: 1,
                                      mode: 'qty'
                                    };
                                    setUdharForm({...udharForm, items: newItems});
                                    setProductSearch('');
                                    setActivePickingIdx(null);
                                  }}
                                  className="w-full text-left p-4 hover:bg-primary/5 flex justify-between items-center border-b border-border/10 last:border-0"
                                >
                                  <div>
                                    <p className="text-sm font-bold text-foreground">{p.name}</p>
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-widest">{p.sku || 'No SKU'}</p>
                                  </div>
                                  <div className="text-right">
                                    <p className="text-sm font-black text-primary">Rs. {p.salePrice}</p>
                                    <p className="text-[10px] text-muted-foreground uppercase">{p.unit}</p>
                                  </div>
                                </button>
                              ))
                            }
                            {products.filter(p => p.name.toLowerCase().includes(productSearch.toLowerCase())).length === 0 && (
                              <div className="p-8 text-center text-muted-foreground">
                                <Package className="w-8 h-8 mx-auto mb-2 opacity-20" />
                                <p className="text-xs font-bold">No products found</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="col-span-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className={labelCls}>{item.mode === 'price' ? 'Total Price (Rs)' : `Qty (${getUnitDisplay(item.unit, item.name)})`}</label>
                        <div className="flex bg-muted rounded-lg p-0.5 scale-90 origin-right">
                          <button type="button" 
                            onClick={() => {
                              const newItems = [...udharForm.items];
                              newItems[idx].mode = 'qty';
                              setUdharForm({...udharForm, items: newItems});
                            }}
                            className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase transition-all ${item.mode === 'qty' ? 'bg-background shadow-sm text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                          >Qty</button>
                          <button type="button" 
                            onClick={() => {
                              const newItems = [...udharForm.items];
                              newItems[idx].mode = 'price';
                              setUdharForm({...udharForm, items: newItems});
                            }}
                            className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase transition-all ${item.mode === 'price' ? 'bg-background shadow-sm text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                          >Price</button>
                        </div>
                      </div>
                      <input 
                        type="text" 
                        className={inputCls} 
                        value={item.rawQty || item.quantity.toString()}
                        placeholder={item.mode === 'price' ? "e.g. 100" : "e.g. 1.5"}
                        onChange={e => {
                          const val = e.target.value;
                          const numVal = parseFloat(val);
                          const newItems = [...udharForm.items];
                          newItems[idx].rawQty = val;
                          
                          if (!isNaN(numVal)) {
                            if (item.mode === 'price') {
                              newItems[idx].quantity = item.priceAtTime > 0 ? numVal / item.priceAtTime : 0;
                            } else {
                              const smart = parseSmartQuantity(val, item.priceAtTime);
                              if (smart !== null) newItems[idx].quantity = smart;
                            }
                          }
                          setUdharForm({...udharForm, items: newItems});
                        }} 
                        required 
                      />
                      {item.mode === 'price' && (
                        <p className="text-[9px] font-bold text-primary mt-1 px-1">
                          Calculated: {item.quantity.toFixed(3)} {getUnitDisplay(item.unit, item.name)}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <label className={labelCls}>Subtotal</label>
                      <div className="py-3 px-4 bg-primary/10 border border-primary/20 rounded-2xl text-sm font-black text-primary text-center">
                        {(item.quantity * item.priceAtTime).toFixed(0)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              
              <button type="button"
                onClick={() => setUdharForm({...udharForm, items: [...udharForm.items, { productId: '', name: '', quantity: 1, rawQty: '1', priceAtTime: 0, unit: 'pcs', mode: 'qty' }]})}
                className="w-full py-3 border border-dashed border-primary/30 rounded-2xl text-xs font-black uppercase tracking-widest text-primary hover:bg-primary/5 transition-all"
              >
                + Add Another Item
              </button>

              <div className="grid grid-cols-2 gap-4 mt-6 p-4 bg-muted/30 rounded-2xl border border-white/5">
                <div className="space-y-1.5">
                  <label className={labelCls}>Amount Paid Now (Rs)</label>
                  <input 
                    type="number" 
                    className={inputCls}
                    value={udharForm.paidAmount}
                    onChange={e => setUdharForm({...udharForm, paidAmount: parseFloat(e.target.value) || 0})}
                    placeholder="0"
                  />
                  <p className="text-[10px] text-muted-foreground px-1">Any upfront payment</p>
                </div>
                <div className="flex flex-col justify-center items-end pr-2">
                  <span className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Remaining Udhar</span>
                  <span className="text-xl font-black text-primary">
                    ₨{(udharForm.items.reduce((acc, i) => acc + (i.quantity * i.priceAtTime), 0) - udharForm.paidAmount).toFixed(0)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mt-4">
                <div className="space-y-1.5">
                  <label className={labelCls}>Date</label>
                  <input
                    type="date"
                    className={inputCls}
                    value={udharForm.transactionDate}
                    onChange={e => setUdharForm({...udharForm, transactionDate: e.target.value})}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={labelCls}>Taken By (Kis ne liya)</label>
                  <input
                    type="text"
                    className={inputCls}
                    placeholder="e.g. Beta Ali, Khud..."
                    value={udharForm.takenBy}
                    onChange={e => setUdharForm({...udharForm, takenBy: e.target.value})}
                  />
                </div>
              </div>

              <div className="space-y-1.5 mt-4">
                <label className={labelCls}>Note (Optional)</label>
                <textarea className={inputCls} placeholder="Description..." rows={2}
                  value={udharForm.description} onChange={e => setUdharForm({...udharForm, description: e.target.value})} />
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-border/50">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Grand Total</p>
                  <p className="text-3xl font-black text-rose-400">
                    Rs. {udharForm.items.reduce((acc, i) => acc + (i.quantity * i.priceAtTime), 0).toFixed(0)}
                  </p>
                </div>
                <button className="px-8 py-4 rounded-2xl font-black text-sm text-white uppercase tracking-widest hover:opacity-90 transition-all glow-rose"
                  style={{background: 'linear-gradient(135deg, oklch(0.62 0.22 25), oklch(0.60 0.22 350))'}}>
                  Confirm Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Payment History / Khata Modal */}
      {showHistoryModal.show && customerHistory && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="bg-card border border-border/50 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex flex-wrap justify-between items-center gap-3">
              <div>
                <h2 className="text-xl font-black tracking-tight">{showHistoryModal.customer?.name} — Khata & History</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {customerHistory.udharTransactions?.length || 0} entries · {customerHistory.paymentLogs?.length || 0} payments recorded
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const custId = showHistoryModal.customer?.id;
                    setShowHistoryModal({ show: false });
                    setShowScannerModal({ show: true, customerId: custId });
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 text-xs font-black hover:bg-amber-500/25 transition-all"
                >
                  <ScanLine className="w-3.5 h-3.5" />
                  Scan Page
                </button>
                <button onClick={() => setShowHistoryModal({show: false})} className="p-2 hover:bg-muted rounded-xl text-muted-foreground">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Filter Bar inside Khata */}
            <div className="px-6 py-3 bg-muted/20 border-b border-border/40 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setHistoryFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all ${
                    historyFilter === 'all' ? 'bg-primary text-white' : 'bg-background text-muted-foreground'
                  }`}
                >
                  All Entries ({customerHistory.udharTransactions?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter('missing_price')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all flex items-center gap-1 ${
                    historyFilter === 'missing_price' ? 'bg-amber-500 text-black' : 'bg-amber-500/10 text-amber-300 border border-amber-400/30'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" />
                  Missing Prices ({customerHistory.udharTransactions?.filter((tx: any) => tx.hasMissingPrice).length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter('photos')}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all flex items-center gap-1 ${
                    historyFilter === 'photos' ? 'bg-sky-500 text-white' : 'bg-sky-500/10 text-sky-300 border border-sky-400/30'
                  }`}
                >
                  <ImageIcon className="w-3 h-3" />
                  Khata Photos ({khataPhotos.length})
                </button>
              </div>
              <span className="text-xs font-black text-rose-400">
                Balance: Rs. {(customerHistory.currentBalance || 0).toFixed(0)}
              </span>
            </div>

            <div className="max-h-[60vh] overflow-y-auto divide-y divide-border/30">
              {historyFilter === 'photos' ? (
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                      Saved Khata Book Photos ({khataPhotos.length})
                    </p>
                    <div>
                      <input
                        ref={photoUploadInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => handleDirectKhataPhotoUpload(e.target.files)}
                      />
                      <button
                        type="button"
                        disabled={uploadingPhoto}
                        onClick={() => photoUploadInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 text-[11px] font-black flex items-center gap-1.5 disabled:opacity-40"
                      >
                        {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        {uploadingPhoto ? 'Saving...' : 'Upload Page Photo(s)'}
                      </button>
                    </div>
                  </div>
                  {loadingPhotos ? (
                    <div className="h-32 shimmer rounded-2xl" />
                  ) : khataPhotos.length === 0 ? (
                    <div className="text-center py-10 text-muted-foreground text-xs">
                      <ImageIcon className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      No scanned Khata photos saved for this customer yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {khataPhotos.map((photo: any) => (
                        <div key={photo.id} className="bg-background border border-border/50 rounded-2xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setZoomPhoto(photo)}
                            className="w-full block relative group"
                          >
                            <img
                              src={photo.imageData}
                              alt={photo.pageLabel || 'Khata Photo'}
                              className="w-full h-44 object-cover group-hover:scale-[1.02] transition-transform"
                            />
                            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-black/75 text-[10px] font-bold text-white">
                              Click to Zoom
                            </span>
                          </button>
                          <div className="p-3 flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-black">{photo.pageLabel || 'Khata Page'}</p>
                              <p className="text-[10px] text-muted-foreground">
                                {new Date(photo.createdAt).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' })}
                                {' · '}{photo._count?.transactions || 0} entries
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteKhataPhoto(photo.id)}
                              className="p-2 rounded-xl hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400"
                              title="Delete photo"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
              <>
              {/* Transactions Section */}
              <div className="bg-muted/5 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-4">Udhar Transactions (Date First)</p>
                {customerHistory.udharTransactions?.length === 0 && (
                  <p className="text-center py-4 text-xs text-muted-foreground">No transactions found.</p>
                )}
                {customerHistory.udharTransactions
                  ?.filter((tx: any) => historyFilter === 'all' || tx.hasMissingPrice)
                  ?.map((tx: any) => (
                  <div
                    key={tx.id}
                    className={`mb-4 last:mb-0 p-4 bg-background border rounded-2xl ${
                      tx.hasMissingPrice
                        ? 'border-amber-400/70 shadow-md shadow-amber-500/5'
                        : tx.isPaid
                        ? 'border-emerald-500/20'
                        : 'border-border/50'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-3 mb-2">
                      <div className="flex-1 space-y-1.5">
                        {/* 1. DATE FIRST + Taken By + Source + Status */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-black text-primary bg-primary/10 px-2.5 py-0.5 rounded-lg flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(tx.transactionDate || tx.createdAt).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' })}
                          </span>
                          {tx.takenBy && (
                            <span className="text-[10px] font-black text-sky-300 bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 rounded-lg flex items-center gap-1">
                              <User className="w-3 h-3" />
                              Taken by: {tx.takenBy}
                            </span>
                          )}
                          {tx.source === 'SCANNER' && (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-300">
                              Scanned
                            </span>
                          )}
                          {tx.photoId && (
                            <button
                              type="button"
                              onClick={() => {
                                const found = khataPhotos.find((p) => p.id === tx.photoId);
                                if (found) setZoomPhoto(found);
                                else setHistoryFilter('photos');
                              }}
                              className="text-[9px] font-black uppercase px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-400/30 hover:bg-sky-500/25 flex items-center gap-1"
                            >
                              <ImageIcon className="w-2.5 h-2.5" />
                              View Photo
                            </button>
                          )}
                          {tx.hasMissingPrice && (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-lg bg-amber-400 text-black flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Price Missing
                            </span>
                          )}
                          <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${tx.isPaid ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                            {tx.isPaid ? 'Paid' : 'Unpaid'}
                          </span>
                        </div>

                        <p className="font-bold text-sm text-foreground">
                          {tx.items?.map((i: any) => i.product?.name || i.itemName || 'Manual Item').join(', ') || tx.description || 'Udhar Purchase'}
                        </p>
                      </div>
                      <div className="text-right flex flex-col items-end gap-1">
                        <p className={`font-black text-sm ${tx.isPaid ? 'text-emerald-400' : tx.hasMissingPrice ? 'text-amber-300' : 'text-rose-400'}`}>
                          Rs. {tx.totalAmount.toFixed(0)}{tx.hasMissingPrice ? '+' : ''}
                        </p>
                        <div className="flex items-center gap-3">
                          {!tx.isPaid && !tx.hasMissingPrice && (
                            <button 
                              onClick={() => handlePaySpecificTransaction(tx)}
                              className="text-[10px] font-black uppercase tracking-widest text-emerald-400 hover:text-emerald-300 transition-colors"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button 
                            onClick={() => handleRevertTransaction(tx)}
                            className="text-[10px] font-black uppercase tracking-widest text-rose-400 hover:text-rose-300 transition-colors"
                          >
                            Revert / Return
                          </button>
                        </div>
                      </div>
                    </div>
                    {tx.items?.length > 0 && (
                      <div className="space-y-2 pt-3 border-t border-border/20 mt-3">
                        {tx.items.map((i: any, idx: number) => {
                          const itemLabel = i.product?.name || i.itemName || 'Manual Item';
                          const itemUnit = i.product?.unit || i.unit || 'pcs';
                          const lineTotal = i.totalPrice ?? (i.quantity * i.priceAtTime);
                          const catalogSuggested = i.product?.salePrice ? Number((i.quantity * i.product.salePrice).toFixed(0)) : null;

                          return (
                            <div
                              key={i.id || idx}
                              className={`text-[11px] p-2.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                i.isPriceMissing
                                  ? 'bg-amber-500/20 border-2 border-amber-400 text-amber-100'
                                  : 'bg-muted/5 text-muted-foreground'
                              }`}
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <Package className={`w-3.5 h-3.5 ${i.isPriceMissing ? 'text-amber-300' : 'text-primary/50'}`} />
                                <span className={`font-bold ${i.isPriceMissing ? 'text-white' : 'text-foreground/80'}`}>
                                  {itemLabel}
                                </span>
                                <span className="text-[10px] opacity-75">
                                  ({i.quantity} {itemUnit})
                                </span>
                                {i.takenBy && i.takenBy !== tx.takenBy && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                                    👤 {i.takenBy}
                                  </span>
                                )}
                              </div>

                              {i.isPriceMissing ? (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[9px] font-black uppercase px-2 py-1 rounded-lg bg-amber-400 text-black">
                                    Price Missing
                                  </span>
                                  {catalogSuggested !== null && catalogSuggested > 0 && (
                                    <button
                                      type="button"
                                      disabled={savingPriceId === i.id}
                                      onClick={() => handleSaveMissingPrice(i, catalogSuggested)}
                                      className="text-[10px] font-black px-2 py-1 rounded-lg bg-background/80 text-amber-300 border border-amber-400/50 hover:bg-amber-400 hover:text-black transition-all"
                                    >
                                      Use Rs. {catalogSuggested}
                                    </button>
                                  )}
                                  <input
                                    type="number"
                                    placeholder="Rs."
                                    className="w-20 bg-background border border-amber-300 rounded-lg px-2 py-1 text-xs font-black text-white outline-none"
                                    value={inlinePrices[i.id] ?? ''}
                                    onChange={(e) => setInlinePrices({ ...inlinePrices, [i.id]: e.target.value })}
                                  />
                                  <button
                                    type="button"
                                    disabled={savingPriceId === i.id}
                                    onClick={() => handleSaveMissingPrice(i)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-[10px] font-black flex items-center gap-1 hover:opacity-90 disabled:opacity-50"
                                  >
                                    <Check className="w-3 h-3" />
                                    Save
                                  </button>
                                </div>
                              ) : (
                                <span>
                                  {i.totalPrice === null && !i.isPriceMissing ? (
                                    <span className="text-[10px] font-bold text-primary">Included in bill total</span>
                                  ) : (
                                    <>
                                      {i.quantity} {itemUnit} × Rs. {Number(i.priceAtTime).toFixed(0)} ={' '}
                                      <span className="font-bold text-foreground/80">Rs. {Number(lineTotal).toFixed(0)}</span>
                                    </>
                                  )}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {tx.description && <p className="text-[11px] text-muted-foreground italic mt-2 border-t border-border/20 pt-2">Note: {tx.description}</p>}
                  </div>
                ))}
              </div>

              {/* Payments Section */}
              <div className="p-4 border-t border-border/50">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-4">Payment Logs</p>
                {customerHistory.paymentLogs?.length === 0 && (
                  <p className="text-center py-4 text-xs text-muted-foreground">No payments recorded yet.</p>
                )}
                {customerHistory.paymentLogs?.map((log: any) => (
                  <div key={log.id} className="flex items-center justify-between p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl mb-3 last:mb-0">
                    <div>
                      <p className="font-bold text-sm text-emerald-400">+Rs. {log.amount.toFixed(0)}</p>
                      <p className="text-[10px] text-muted-foreground font-medium mt-0.5">
                        {new Date(log.createdAt).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' })}
                        {' · '}{new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                      {log.note && <p className="text-[11px] text-muted-foreground italic mt-1">&quot;{log.note}&quot;</p>}
                    </div>
                    <div className="w-8 h-8 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-center">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    </div>
                  </div>
                ))}
              </div>
              </>
              )}
            </div>
            <div className="p-4 border-t border-border/50 bg-muted/10">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Total Paid</p>
              <p className="text-lg font-black text-emerald-400">
                Rs. {(customerHistory.paymentLogs?.reduce((s: number, l: any) => s + l.amount, 0) || 0).toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      )}
      {/* Delete Confirmation Modal */}
      {showDeleteModal.show && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-card border border-rose-500/30 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-border/50 flex justify-between items-center bg-rose-500/5">
              <div>
                <h2 className="text-xl font-black tracking-tight text-rose-400">Delete Customer?</h2>
                <p className="text-xs text-muted-foreground mt-0.5">This action is irreversible and will delete all their history.</p>
              </div>
              <button onClick={() => { setShowDeleteModal({show: false}); setDeleteConfirmName(''); }} className="p-2 hover:bg-muted rounded-xl text-muted-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl">
                <p className="text-xs font-bold text-rose-300">To confirm, please type the customer name: <span className="text-white font-black">{showDeleteModal.customer?.name}</span></p>
              </div>
              <input 
                type="text" 
                className={inputCls} 
                placeholder="Enter customer name..." 
                value={deleteConfirmName} 
                onChange={e => setDeleteConfirmName(e.target.value)} 
              />
              <button 
                onClick={handleDeleteCustomer}
                disabled={deleteConfirmName !== showDeleteModal.customer?.name}
                className="w-full py-4 rounded-2xl font-black text-sm text-white uppercase tracking-widest transition-all glow-rose disabled:opacity-50 disabled:grayscale"
                style={{background: 'linear-gradient(135deg, oklch(0.62 0.22 25), oklch(0.60 0.22 350))'}}
              >
                Permanently Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Udhar Book Scanner Modal */}
      {showScannerModal.show && (
        <div className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-md overflow-y-auto p-4 sm:p-6">
          <div className="max-w-5xl mx-auto my-4">
            <UdharScanner
              isModal
              customers={customers}
              products={products}
              initialCustomerId={showScannerModal.customerId || ''}
              onClose={() => setShowScannerModal({ show: false })}
              onSaved={() => {
                fetchData();
              }}
            />
          </div>
        </div>
      )}

      {/* Khata Photo Lightbox */}
      {zoomPhoto && (
        <div
          className="fixed inset-0 z-[125] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="bg-card border border-border/50 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border/40 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm">{zoomPhoto.pageLabel || 'Saved Khata Photo'}</h3>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(zoomPhoto.createdAt).toLocaleString('en-PK')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="p-2 rounded-xl hover:bg-muted text-muted-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-black flex items-center justify-center">
              <img
                src={zoomPhoto.imageData}
                alt={zoomPhoto.pageLabel || 'Khata Page'}
                className="max-w-full max-h-[75vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
