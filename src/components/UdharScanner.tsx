"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { api } from '@/lib/api';
import { QUERY_KEYS } from '@/lib/queryClient';
import { compressFileToJpeg, CompressedJpegResult } from '@/lib/imageUtils';
import { SCANNER_LABELS, ScannerLang } from '@/lib/scannerLabels';
import {
  Camera,
  Upload,
  ScanLine,
  RotateCw,
  Trash2,
  Plus,
  X,
  AlertTriangle,
  CheckCircle2,
  UserCheck,
  UserPlus,
  Calendar,
  Package,
  Sparkles,
  FileWarning,
  Banknote,
  KeyRound,
  Info,
  Loader2,
  User,
  Image as ImageIcon,
} from 'lucide-react';

export interface ScannerCustomer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  currentBalance?: number;
}

export interface ScannerProduct {
  id: string;
  name: string;
  sku?: string;
  salePrice: number;
  unit: string;
  stock?: number;
}

type CapturedImage = CompressedJpegResult;

interface ScanItem {
  tempId: string;
  itemName: string;
  itemNameEnglish: string;
  matchedProductId: string | null;
  matchedProductName: string | null;
  matchedProductUnit: string | null;
  matchedProductSalePrice: number | null;
  suggestedPrice: number | null;
  quantity: number;
  unit: string;
  totalPrice: number;
  isPriceMissing: boolean;
  isBundledInGroup: boolean;
  takenBy: string;
  confidence: 'high' | 'medium' | 'low';
  rawText: string;
}

interface ScanEntry {
  tempId: string;
  included: boolean;
  imageIndex: number;
  entryType: 'UDHAR' | 'PAYMENT';
  date: string;
  rawDateText: string;
  dateInferred: boolean;
  customerName: string;
  customerNameRoman: string;
  customerPhone: string;
  matchedCustomerId: string | null;
  matchedCustomerName: string | null;
  customerMatchReason: string;
  createNewCustomer: boolean;
  takenBy: string;
  paymentAmount: number;
  paymentNote: string;
  bundleTotalPrice: number | null;
  isStruckThrough: boolean;
  possibleDuplicate: boolean;
  duplicateReason: string | null;
  confidence: 'high' | 'medium' | 'low';
  rawLineText: string;
  items: ScanItem[];
}

interface SummaryLine {
  label: string;
  amount: number | null;
  rawText: string;
  imageIndex: number;
}

interface UdharScannerProps {
  customers?: ScannerCustomer[];
  products?: ScannerProduct[];
  initialCustomerId?: string;
  onSaved?: (result: any) => void;
  onClose?: () => void;
  isModal?: boolean;
}

async function rotateBase64Image90(imgObj: CapturedImage): Promise<CapturedImage> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = imgObj.previewUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.height;
  canvas.height = img.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return imgObj;

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);

  const newUrl = canvas.toDataURL('image/jpeg', 0.85);
  return {
    ...imgObj,
    previewUrl: newUrl,
    base64: newUrl.replace(/^data:image\/jpeg;base64,/, ''),
  };
}

export default function UdharScanner({
  customers: propCustomers,
  products: propProducts,
  initialCustomerId = '',
  onSaved,
  onClose,
  isModal = false,
}: UdharScannerProps) {
  const queryClient = useQueryClient();
  const [lang, setLang] = useState<ScannerLang>('roman');
  const t = SCANNER_LABELS[lang];

  const [customers, setCustomers] = useState<ScannerCustomer[]>(propCustomers || []);
  const [products, setProducts] = useState<ScannerProduct[]>(propProducts || []);
  const [serverConfigured, setServerConfigured] = useState<boolean>(true);
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [keySource, setKeySource] = useState<'env' | 'database' | null>(null);
  const [customApiKey, setCustomApiKey] = useState<string>('');
  const [savingKey, setSavingKey] = useState<boolean>(false);
  const [showApiKeyBox, setShowApiKeyBox] = useState<boolean>(false);

  const [images, setImages] = useState<CapturedImage[]>([]);
  const [targetCustomerId, setTargetCustomerId] = useState<string>(initialCustomerId);
  const [defaultDate, setDefaultDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [languageHint, setLanguageHint] = useState<'auto' | 'urdu' | 'roman' | 'english'>('auto');
  const [deductStock, setDeductStock] = useState<boolean>(false);

  const [scanning, setScanning] = useState(false);
  const [savingPhotosOnly, setSavingPhotosOnly] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [summaryLines, setSummaryLines] = useState<SummaryLine[]>([]);
  const [imageAnalyses, setImageAnalyses] = useState<any[]>([]);
  const [aiSnapshot, setAiSnapshot] = useState<any>(null);
  const [previewRefImage, setPreviewRefImage] = useState<CapturedImage | null>(null);
  const [detectedLanguages, setDetectedLanguages] = useState<string[]>([]);
  const [hasScanned, setHasScanned] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'missing' | 'new_cust' | 'warnings'>('all');
  const [commitResult, setCommitResult] = useState<any>(null);
  const [scanFallbackNotice, setScanFallbackNotice] = useState<{
    type: 'saved' | 'duplicate' | 'needs_customer';
    message: string;
    scanError?: string;
  } | null>(null);

  // Live Camera state
  const [showWebcam, setShowWebcam] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCamInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (propCustomers) setCustomers(propCustomers);
  }, [propCustomers]);

  useEffect(() => {
    if (propProducts) setProducts(propProducts);
  }, [propProducts]);

  useEffect(() => {
    setTargetCustomerId(initialCustomerId);
  }, [initialCustomerId]);

  const refreshScannerStatus = useCallback(async () => {
    try {
      const statusRes = await api.get('/customers/scanner/status');
      const configured = Boolean(statusRes.data?.configured);
      setServerConfigured(configured);
      setMaskedKey(statusRes.data?.maskedKey || null);
      setKeySource(statusRes.data?.source || null);
      if (configured) {
        setShowApiKeyBox(false);
        setCustomApiKey('');
        try {
          localStorage.removeItem('freshmart_gemini_key');
        } catch {
          // ignore
        }
      } else {
        setShowApiKeyBox(true);
        try {
          const savedKey = localStorage.getItem('freshmart_gemini_key');
          if (savedKey) setCustomApiKey(savedKey);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      await refreshScannerStatus();

      if (!propCustomers || !propProducts) {
        try {
          const [cRes, pRes] = await Promise.all([
            propCustomers ? Promise.resolve({ data: propCustomers }) : api.get('/customers'),
            propProducts ? Promise.resolve({ data: propProducts }) : api.get('/products'),
          ]);
          if (!propCustomers) setCustomers(cRes.data);
          if (!propProducts) setProducts(pRes.data);
        } catch {
          console.error('Failed to load customers/products for scanner');
        }
      }
    };
    init();
  }, [propCustomers, propProducts, refreshScannerStatus]);

  const handleSaveApiKey = async () => {
    const key = customApiKey.trim();
    if (!key) {
      toast.error('Please enter your Gemini API key first.');
      return;
    }
    setSavingKey(true);
    try {
      const res = await api.post('/customers/scanner/config', { apiKey: key });
      setServerConfigured(Boolean(res.data?.configured ?? true));
      setMaskedKey(res.data?.maskedKey || null);
      setKeySource(res.data?.source || 'database');
      setShowApiKeyBox(false);
      setCustomApiKey('');
      try {
        localStorage.removeItem('freshmart_gemini_key');
      } catch {
        // ignore
      }
      toast.success('Gemini API Key permanently saved! Ab Web aur Mobile pe dobara nahi lagani paregi.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save Gemini API Key');
    } finally {
      setSavingKey(false);
    }
  };

  const handleRemoveSavedKey = async () => {
    setSavingKey(true);
    try {
      const res = await api.delete('/customers/scanner/config');
      const configured = Boolean(res.data?.configured);
      setServerConfigured(configured);
      setMaskedKey(res.data?.maskedKey || null);
      setKeySource(res.data?.source || null);
      setShowApiKeyBox(!configured);
      toast.success('Database key removed.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to remove key');
    } finally {
      setSavingKey(false);
    }
  };

  const handleFilesAdded = useCallback(async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) {
      toast.error('Please select image files only.');
      return;
    }

    const availableSlots = 5 - images.length;
    if (availableSlots <= 0) {
      toast.error('Maximum 5 pages allowed per scan.');
      return;
    }

    const slice = incoming.slice(0, availableSlots);
    try {
      const processed = await Promise.all(
        slice.map((f, idx) => compressFileToJpeg(f, (f as File).name || `page-${idx + 1}.jpg`))
      );
      setImages((prev) => [...prev, ...processed]);
      setCommitResult(null);
    } catch {
      toast.error('Failed to process image');
    }
  }, [images.length]);

  // Clipboard Ctrl+V image paste
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) files.push(blob);
        }
      }
      if (files.length > 0) {
        handleFilesAdded(files);
        toast.success(`${files.length} image pasted!`);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFilesAdded]);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setShowWebcam(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startWebcam = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      mobileCamInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setShowWebcam(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);
    } catch {
      // Fallback to native file camera capture on mobile browsers or permission denied
      mobileCamInputRef.current?.click();
    }
  };

  const captureWebcamSnapshot = async () => {
    if (!videoRef.current) return;
    if (images.length >= 5) {
      toast.error('Maximum 5 images per scan.');
      return;
    }
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (blob) {
      const compressed = await compressFileToJpeg(blob, `camera-${Date.now()}.jpg`);
      setImages((prev) => [...prev, compressed]);
      toast.success('Photo captured!');
    }
  };

  const handleRotateImage = async (id: string) => {
    const target = images.find((i) => i.id === id);
    if (!target) return;
    const rotated = await rotateBase64Image90(target);
    setImages((prev) => prev.map((i) => (i.id === id ? rotated : i)));
  };

  const handleRemoveImage = (imgId: string) => {
    const removedIdx = images.findIndex((x) => x.id === imgId);
    if (removedIdx === -1) return;
    setImages((prev) => prev.filter((x) => x.id !== imgId));
    setEntries((prev) =>
      prev.map((entry) => {
        if (entry.imageIndex === removedIdx) return { ...entry, imageIndex: 0 };
        if (entry.imageIndex > removedIdx) return { ...entry, imageIndex: entry.imageIndex - 1 };
        return entry;
      })
    );
  };

  const savePhotosOnlyToCustomer = async (
    custId: string,
    note?: string
  ): Promise<{ savedPhotosCount: number; reusedExistingPhotosCount: number } | null> => {
    if (!custId || images.length === 0) return null;
    try {
      const res = await api.post(`/customers/${custId}/khata-photos`, {
        images: images.map((img, idx) => ({
          base64: img.base64,
          mimeType: img.mimeType,
          pageLabel: `Khata Page ${idx + 1}`,
          note,
        })),
      });
      if (onSaved) onSaved(res.data);
      return {
        savedPhotosCount: Number(res.data?.savedPhotosCount || 0),
        reusedExistingPhotosCount: Number(res.data?.reusedExistingPhotosCount || 0),
      };
    } catch {
      return null;
    }
  };

  const handleSavePhotosOnlyClick = async () => {
    if (images.length === 0) {
      toast.error('Please upload or capture at least one photo first.');
      return;
    }
    if (!targetCustomerId) {
      toast.error('Pehle Customer Mode mein customer select karein, phir Photo Save dabayein.');
      return;
    }
    const custName = customers.find((c) => c.id === targetCustomerId)?.name || 'Customer';
    setSavingPhotosOnly(true);
    try {
      const res = await savePhotosOnlyToCustomer(targetCustomerId, 'Saved directly without AI scan');
      if (!res) {
        toast.error('Failed to save Khata photo(s)');
        return;
      }
      if (res.savedPhotosCount > 0) {
        setScanFallbackNotice({
          type: 'saved',
          message: `${res.savedPhotosCount} Khata page photo(s) ${custName} ke Khata mein save ho gayi hain!`,
        });
        toast.success(`${res.savedPhotosCount} photo(s) saved to ${custName}'s Khata!`);
      } else {
        setScanFallbackNotice({
          type: 'duplicate',
          message: `Yeh photo pehle se ${custName} ke Khata mein mojood hai (duplicate skip kiya gaya).`,
        });
        toast('Photo already saved in Khata (duplicate skipped).', { icon: '⚠️' });
      }
    } finally {
      setSavingPhotosOnly(false);
    }
  };

  const handleAnalyze = async () => {
    if (images.length === 0) {
      toast.error('Please upload or capture at least one photo.');
      return;
    }

    setScanFallbackNotice(null);
    setScanning(true);
    setCommitResult(null);

    if (!serverConfigured && !customApiKey.trim()) {
      setShowApiKeyBox(true);
      if (targetCustomerId) {
        const custName = customers.find((c) => c.id === targetCustomerId)?.name || 'Customer';
        const saved = await savePhotosOnlyToCustomer(targetCustomerId, 'Saved automatically (Gemini API key not configured)');
        if (saved) {
          setScanFallbackNotice({
            type: saved.savedPhotosCount > 0 ? 'saved' : 'duplicate',
            scanError: 'Gemini API key required to extract text.',
            message:
              saved.savedPhotosCount > 0
                ? `AI scan nahi chal saka, lekin ${saved.savedPhotosCount} page pic ${custName} ke Khata mein safely save ho gayi hai!`
                : `AI scan nahi chal saka, aur yeh page pic pehle se ${custName} ke Khata mein save hai.`,
          });
          toast.success(`Page pic saved to ${custName}'s Khata!`);
          setScanning(false);
          return;
        }
      }
      setScanning(false);
      toast.error('Gemini API key required.');
      return;
    }

    try {
      const res = await api.post('/customers/scanner/analyze', {
        images: images.map((i) => ({ base64: i.base64, mimeType: i.mimeType })),
        targetCustomerId: targetCustomerId || undefined,
        defaultDate,
        languageHint,
        apiKey: customApiKey.trim() || undefined,
      });

      setEntries(res.data.entries || []);
      setSummaryLines(res.data.summaryLines || []);
      setImageAnalyses(res.data.imageAnalyses || []);
      setDetectedLanguages(res.data.detectedLanguages || []);
      setAiSnapshot(res.data.aiSnapshot || null);
      setHasScanned(true);
      setReviewFilter('all');

      if (res.data.savedToServer) {
        await refreshScannerStatus();
      }

      const dupPhotos = (res.data.imageAnalyses || []).filter(
        (a: any) => a.isExactDuplicatePhoto || a.isContentDuplicatePhoto || a.isDuplicateInBatch
      );
      const count = res.data.entries?.length || 0;
      if (dupPhotos.length > 0 && count === 0) {
        toast('Duplicate photo detected — already saved in Khata!', { icon: '⚠️' });
      } else if (count === 0) {
        const fallbackCustId = targetCustomerId || res.data.pageHeaderCustomer?.matchedCustomerId || '';
        const custName =
          customers.find((c) => c.id === fallbackCustId)?.name ||
          res.data.pageHeaderCustomer?.customerName ||
          'Customer';
        if (fallbackCustId) {
          const saved = await savePhotosOnlyToCustomer(fallbackCustId, 'Saved automatically (0 entries detected by scan)');
          if (saved && saved.savedPhotosCount > 0) {
            setScanFallbackNotice({
              type: 'saved',
              message: `Scan se entries nahi niklein, lekin page pic ${custName} ke Khata mein save ho gayi hai!`,
            });
            toast.success(`No entries found, lekin page pic ${custName} ke Khata mein save ho gayi!`);
          } else if (saved && saved.reusedExistingPhotosCount > 0) {
            setScanFallbackNotice({
              type: 'duplicate',
              message: `Entries nahi niklein — aur yeh page pic pehle se ${custName} ke Khata mein save hai.`,
            });
            toast('No entries found; photo already exists in Khata.', { icon: 'ℹ️' });
          }
        } else {
          setScanFallbackNotice({
            type: 'needs_customer',
            message: 'Koi entry detect nahi hui — agar page pic save karni hai toh Customer Mode mein customer chunein aur "Save Photo(s) Only" dabayein.',
          });
          toast('No Udhar entries found. Select a customer to save the photo or add a line manually.', { icon: 'ℹ️' });
        }
      } else if (dupPhotos.length > 0) {
        toast(`Extracted ${count} entries (duplicate photo/entries flagged & skipped automatically)`, { icon: '⚠️' });
      } else {
        toast.success(`Extracted ${count} entries!`);
      }
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const errMsg = String(err?.response?.data?.message || 'Failed to scan image');
      if (code === 'GEMINI_API_KEY_MISSING' || errMsg.toLowerCase().includes('invalid gemini api key')) {
        setServerConfigured(false);
        setShowApiKeyBox(true);
      }

      if (targetCustomerId) {
        const custName = customers.find((c) => c.id === targetCustomerId)?.name || 'Customer';
        const saved = await savePhotosOnlyToCustomer(targetCustomerId, `Saved after scan failure: ${errMsg.slice(0, 120)}`);
        if (saved) {
          setScanFallbackNotice({
            type: saved.savedPhotosCount > 0 ? 'saved' : 'duplicate',
            scanError: errMsg,
            message:
              saved.savedPhotosCount > 0
                ? `Scan nahi ho saka, lekin ${saved.savedPhotosCount} page pic ${custName} ke Khata mein save ho gayi hai!`
                : `Scan nahi ho saka — yeh page pic pehle se ${custName} ke Khata mein mojood hai.`,
          });
          toast.success(`Scan failed, lekin photo ${custName} ke Khata mein save ho gayi!`);
          return;
        }
      } else {
        setScanFallbackNotice({
          type: 'needs_customer',
          scanError: errMsg,
          message: 'Scan nahi ho saka — Customer Mode mein customer select karke "Save Photo(s) Only" dabayein taake page pic save ho jaye.',
        });
      }

      toast.error(errMsg);
    } finally {
      setScanning(false);
    }
  };

  const updateEntry = (tempId: string, patch: Partial<ScanEntry>) => {
    setEntries((prev) => prev.map((e) => (e.tempId === tempId ? { ...e, ...patch } : e)));
  };

  const updateItem = (entryId: string, itemId: string, patch: Partial<ScanItem>) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.tempId !== entryId) return e;
        return {
          ...e,
          items: e.items.map((it) => (it.tempId === itemId ? { ...it, ...patch } : it)),
        };
      })
    );
  };

  const addItemToEntry = (entryId: string) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.tempId !== entryId) return e;
        return {
          ...e,
          items: [
            ...e.items,
            {
              tempId: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              itemName: '',
              itemNameEnglish: '',
              matchedProductId: null,
              matchedProductName: null,
              matchedProductUnit: null,
              matchedProductSalePrice: null,
              suggestedPrice: null,
              quantity: 1,
              unit: 'pcs',
              totalPrice: 0,
              isPriceMissing: true,
              isBundledInGroup: false,
              takenBy: '',
              confidence: 'high',
              rawText: '',
            },
          ],
        };
      })
    );
  };

  const removeItemFromEntry = (entryId: string, itemId: string) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.tempId !== entryId) return e;
        return { ...e, items: e.items.filter((it) => it.tempId !== itemId) };
      })
    );
  };

  const addManualEntry = () => {
    const selectedCust = customers.find((c) => c.id === targetCustomerId) || null;
    const newEntry: ScanEntry = {
      tempId: `manual-entry-${Date.now()}`,
      included: true,
      imageIndex: 0,
      entryType: 'UDHAR',
      date: defaultDate,
      rawDateText: '',
      dateInferred: false,
      customerName: selectedCust?.name || '',
      customerNameRoman: selectedCust?.name || '',
      customerPhone: selectedCust?.phone || '',
      matchedCustomerId: selectedCust?.id || null,
      matchedCustomerName: selectedCust?.name || null,
      customerMatchReason: selectedCust ? 'Selected Customer' : 'New Customer',
      createNewCustomer: !selectedCust,
      takenBy: '',
      paymentAmount: 0,
      paymentNote: '',
      bundleTotalPrice: null,
      isStruckThrough: false,
      possibleDuplicate: false,
      duplicateReason: null,
      confidence: 'high',
      rawLineText: 'Added manually in review',
      items: [
        {
          tempId: `manual-item-${Date.now()}`,
          itemName: '',
          itemNameEnglish: '',
          matchedProductId: null,
          matchedProductName: null,
          matchedProductUnit: null,
          matchedProductSalePrice: null,
          suggestedPrice: null,
          quantity: 1,
          unit: 'pcs',
          totalPrice: 0,
          isPriceMissing: true,
          isBundledInGroup: false,
          takenBy: '',
          confidence: 'high',
          rawText: '',
        },
      ],
    };
    setEntries((prev) => [newEntry, ...prev]);
    setHasScanned(true);
  };

  const handleCommit = async () => {
    const selected = entries.filter((e) => e.included);
    if (selected.length === 0) {
      toast.error('Please select at least one entry to save.');
      return;
    }

    // Validate customer names for new customers
    for (const e of selected) {
      if (!e.matchedCustomerId && !e.customerName.trim()) {
        toast.error('Every new customer entry needs a customer name.');
        return;
      }
      if (e.entryType === 'UDHAR' && e.items.some((i) => !i.itemName.trim())) {
        toast.error('Please fill item name for all selected rows.');
        return;
      }
      if (e.entryType === 'PAYMENT' && !(Number(e.paymentAmount) > 0)) {
        toast.error(`Payment entry for ${e.customerName || 'customer'} needs an amount > 0.`);
        return;
      }
    }

    setCommitting(true);
    try {
      const idemKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `scan_${Date.now()}`;
      const res = await api.post(
        '/customers/scanner/commit',
        {
          entries: selected,
          deductStock,
          aiSnapshot: aiSnapshot || undefined,
          scannedImages: images.map((img, idx) => ({
            imageIndex: idx,
            base64: img.base64,
            mimeType: img.mimeType,
          })),
        },
        { headers: { 'X-Idempotency-Key': idemKey } }
      );
      setCommitResult(res.data);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.customers });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.products });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.stats });
      toast.success(
        `Saved ${res.data.createdTransactions} Udhar entries, ${res.data.createdPayments} payments & ${res.data.savedPhotosCount || 0} Khata photo(s)!`
      );
      if (onSaved) onSaved(res.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save scanned entries');
    } finally {
      setCommitting(false);
    }
  };

  const selectedEntries = entries.filter((e) => e.included);
  const missingPriceCount = selectedEntries.reduce(
    (s, e) => s + e.items.filter((i) => i.isPriceMissing).length,
    0
  );
  const totalSelectedUdhar = selectedEntries
    .filter((e) => e.entryType === 'UDHAR')
    .reduce(
      (s, e) =>
        s +
        (e.bundleTotalPrice !== null
          ? e.bundleTotalPrice
          : e.items.reduce((acc, i) => acc + (i.isPriceMissing ? 0 : Number(i.totalPrice) || 0), 0)),
      0
    );
  const totalSelectedPayments = selectedEntries
    .filter((e) => e.entryType === 'PAYMENT')
    .reduce((s, e) => s + (Number(e.paymentAmount) || 0), 0);

  const filteredEntries = entries.filter((e) => {
    if (reviewFilter === 'missing') return e.items.some((i) => i.isPriceMissing);
    if (reviewFilter === 'new_cust') return !e.matchedCustomerId;
    if (reviewFilter === 'warnings') return e.isStruckThrough || e.possibleDuplicate || e.confidence === 'low';
    return true;
  });

  const inputCls =
    'w-full bg-background border border-border/60 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-primary text-xs font-semibold transition-all';

  return (
    <div className="space-y-6" dir={lang === 'urdu' ? 'rtl' : 'ltr'}>
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-card border border-border/50 rounded-3xl p-5">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl gradient-amber flex items-center justify-center text-white shadow-lg flex-shrink-0">
            <ScanLine className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-black tracking-tight">{t.title}</h2>
              <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">
                Urdu · Roman · English
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">{t.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* 3-Language UI Toggle */}
          <div className="flex bg-background border border-border/50 rounded-xl p-1">
            {([
              { id: 'en', label: 'English' },
              { id: 'roman', label: 'Roman' },
              { id: 'urdu', label: 'اردو' },
            ] as const).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLang(l.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                  lang === l.id
                    ? 'bg-primary text-white shadow'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowApiKeyBox(!showApiKeyBox)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border ${
              serverConfigured
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {serverConfigured ? 'API Key ✓' : 'Setup API Key'}
          </button>

          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-muted text-muted-foreground"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Persistent Gemini Key Setup Banner */}
      {(!serverConfigured || showApiKeyBox) && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-5 h-5 text-amber-400 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-black text-amber-300">
                  {serverConfigured ? 'Gemini API Key Connected ✓' : t.apiKeyMissingTitle}
                </p>
                <p className="text-xs text-amber-200/80 mt-0.5">
                  {serverConfigured
                    ? `Active key (${maskedKey || 'configured'}) from ${keySource === 'env' ? 'server env' : 'database'}. Paste a new key below only if you want to replace it.`
                    : t.apiKeyMissingDesc}
                </p>
              </div>
            </div>
            {serverConfigured && (
              <button
                type="button"
                onClick={() => setShowApiKeyBox(false)}
                className="text-xs text-amber-300 hover:underline"
              >
                Hide
              </button>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              dir="ltr"
              className={`${inputCls} flex-1`}
              placeholder={serverConfigured ? 'Paste new Gemini API key to replace...' : 'AQ... or AIzaSy... (Paste once & save)'}
              value={customApiKey}
              onChange={(e) => {
                setCustomApiKey(e.target.value);
                try {
                  if (e.target.value.trim()) localStorage.setItem('freshmart_gemini_key', e.target.value.trim());
                  else localStorage.removeItem('freshmart_gemini_key');
                } catch {
                  // ignore
                }
              }}
            />
            <button
              type="button"
              disabled={savingKey || !customApiKey.trim()}
              onClick={handleSaveApiKey}
              className="px-4 py-2.5 rounded-xl bg-amber-400 text-black text-xs font-black uppercase tracking-wider hover:bg-amber-300 disabled:opacity-40 whitespace-nowrap"
            >
              {savingKey ? t.savingKeyBtn : t.saveKeyBtn}
            </button>
            {serverConfigured && keySource === 'database' && (
              <button
                type="button"
                disabled={savingKey}
                onClick={handleRemoveSavedKey}
                className="px-3 py-2.5 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold hover:bg-rose-500/30 disabled:opacity-40 whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Commit Success Banner */}
      {commitResult && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-3xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-black text-base text-emerald-300">Khata Updated Successfully!</h3>
              <p className="text-xs text-emerald-200/80 mt-1">
                Added <strong>{commitResult.createdTransactions}</strong> Udhar entries,{' '}
                <strong>{commitResult.createdPayments}</strong> payments,{' '}
                <strong>{commitResult.createdCustomersCount}</strong> new customers,{' '}
                <strong>{commitResult.savedPhotosCount || 0}</strong> Khata photo(s) saved.
                {(commitResult.reusedExistingPhotosCount || 0) > 0 && (
                  <span className="ml-1 text-sky-300 font-bold">
                    ({commitResult.reusedExistingPhotosCount} duplicate photo skipped)
                  </span>
                )}
                {(commitResult.skippedDuplicateEntriesCount || 0) > 0 && (
                  <span className="ml-1 text-sky-300 font-bold">
                    ({commitResult.skippedDuplicateEntriesCount} duplicate entries skipped)
                  </span>
                )}
                {commitResult.missingPriceItemsCount > 0 && (
                  <span className="ml-1 text-amber-300 font-bold">
                    ({commitResult.missingPriceItemsCount} missing-price items are highlighted in Khata!)
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setImages([]);
                setEntries([]);
                setSummaryLines([]);
                setImageAnalyses([]);
                setAiSnapshot(null);
                setScanFallbackNotice(null);
                setHasScanned(false);
                setCommitResult(null);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-black uppercase tracking-wider hover:opacity-90"
            >
              Scan Next Page
            </button>
            {isModal && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-background border border-border text-xs font-black"
              >
                Close
              </button>
            )}
          </div>
        </div>
      )}

      {/* Upload & Options Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Dropzone / Camera */}
        <div className="lg:col-span-7 bg-card border border-border/50 rounded-3xl p-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.dataTransfer.files?.length) handleFilesAdded(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-primary/30 hover:border-primary/60 bg-primary/5 rounded-2xl p-6 text-center cursor-pointer transition-all"
          >
            <Upload className="w-8 h-8 text-primary mx-auto mb-2.5" />
            <p className="text-sm font-black">{t.uploadDrop}</p>
            <p className="text-xs text-muted-foreground mt-1">{t.uploadSub}</p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleFilesAdded(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={mobileCamInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleFilesAdded(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={startWebcam}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 text-xs font-black hover:bg-amber-500/25 transition-all"
            >
              <Camera className="w-4 h-4" />
              {t.takePhoto}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary/10 text-primary border border-primary/25 text-xs font-black hover:bg-primary/20 transition-all"
            >
              <Plus className="w-4 h-4" />
              {t.addMore} ({images.length}/5)
            </button>
          </div>

          {/* Live Webcam Box */}
          {showWebcam && (
            <div className="relative rounded-2xl overflow-hidden border border-amber-500/40 bg-black">
              <video ref={videoRef} playsInline muted className="w-full max-h-72 object-contain" />
              <div className="p-3 bg-black/80 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={stopWebcam}
                  className="px-3 py-2 rounded-xl bg-white/10 text-white text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={captureWebcamSnapshot}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-amber text-white text-xs font-black shadow-lg"
                >
                  <Camera className="w-4 h-4" />
                  Capture Snapshot ({images.length}/5)
                </button>
              </div>
            </div>
          )}

          {/* Thumbnail Strip */}
          {images.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {images.map((img, idx) => (
                <div
                  key={img.id}
                  className="relative group rounded-2xl overflow-hidden border border-border/60 bg-background"
                >
                  <img
                    src={img.previewUrl}
                    alt={img.name}
                    className="w-full h-36 object-cover"
                  />
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/70 text-[10px] font-black text-white">
                    Page {idx + 1}
                  </div>
                  <div className="absolute top-2 right-2 flex gap-1">
                    <button
                      type="button"
                      onClick={() => handleRotateImage(img.id)}
                      title="Rotate 90°"
                      className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-primary transition-colors"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(img.id)}
                      title="Remove"
                      className="p-1.5 rounded-lg bg-black/70 text-rose-400 hover:bg-rose-500 hover:text-white transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Scan Settings & Scan Trigger */}
        <div className="lg:col-span-5 bg-card border border-border/50 rounded-3xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {t.targetCustomer}
              </label>
              <select
                className={inputCls}
                value={targetCustomerId}
                onChange={(e) => setTargetCustomerId(e.target.value)}
              >
                <option value="">{t.autoDetectAll}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  {t.defaultDate}
                </label>
                <input
                  type="date"
                  dir="ltr"
                  className={inputCls}
                  value={defaultDate}
                  onChange={(e) => setDefaultDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  {t.languageHint}
                </label>
                <select
                  className={inputCls}
                  value={languageHint}
                  onChange={(e) => setLanguageHint(e.target.value as any)}
                >
                  <option value="auto">Auto (Urdu + Roman + EN)</option>
                  <option value="urdu">Mostly Urdu (اردو)</option>
                  <option value="roman">Mostly Roman English</option>
                  <option value="english">Mostly English</option>
                </select>
              </div>
            </div>

            {/* Deduct Stock Toggle */}
            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-background border border-border/50 cursor-pointer hover:border-primary/40 transition-all">
              <input
                type="checkbox"
                checked={deductStock}
                onChange={(e) => setDeductStock(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-primary"
              />
              <div>
                <span className="text-xs font-black block">{t.deductStock}</span>
                <span className="text-[11px] text-muted-foreground block mt-0.5">{t.deductStockHint}</span>
              </div>
            </label>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={scanning || savingPhotosOnly || images.length === 0}
              onClick={handleAnalyze}
              className="w-full py-4 rounded-2xl gradient-primary glow-primary text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-40 transition-all"
            >
              {scanning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t.scanning}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {t.scanNow}
                </>
              )}
            </button>

            <button
              type="button"
              disabled={scanning || savingPhotosOnly || images.length === 0}
              onClick={handleSavePhotosOnlyClick}
              className="w-full py-2.5 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-40 transition-all"
            >
              {savingPhotosOnly ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving Photo(s)...
                </>
              ) : (
                <>
                  <ImageIcon className="w-3.5 h-3.5" />
                  {targetCustomerId
                    ? `Save Photo(s) Only to ${customers.find((c) => c.id === targetCustomerId)?.name || 'Customer'}'s Khata`
                    : 'Save Photo(s) Only (Select Customer Above)'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Fallback Photo-Saved Notice when Scan Fails or Finds 0 Entries */}
      {scanFallbackNotice && (
        <div
          className={`rounded-3xl p-4 border flex items-start gap-3 ${
            scanFallbackNotice.type === 'saved'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
              : scanFallbackNotice.type === 'duplicate'
              ? 'bg-sky-500/10 border-sky-400/40 text-sky-200'
              : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
          }`}
        >
          <ImageIcon className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <div className="space-y-1 text-xs">
            <p className="font-black text-sm">{scanFallbackNotice.message}</p>
            {scanFallbackNotice.scanError && (
              <p className="opacity-80">Scan detail: {scanFallbackNotice.scanError}</p>
            )}
          </div>
        </div>
      )}

      {/* Review Workspace */}
      {hasScanned && (
        <div className="space-y-4">
          {/* Duplicate Photo Alert Banner */}
          {imageAnalyses.some((a) => a.isExactDuplicatePhoto || a.isContentDuplicatePhoto || a.isDuplicateInBatch) && (
            <div className="bg-amber-500/15 border border-amber-400/50 rounded-3xl p-4 space-y-1.5">
              <p className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                <FileWarning className="w-4 h-4" />
                Intelligent Duplicate Photo Protection Active
              </p>
              {imageAnalyses
                .filter((a) => a.isExactDuplicatePhoto || a.isContentDuplicatePhoto || a.isDuplicateInBatch)
                .map((a) => (
                  <p key={a.imageIndex} className="text-xs text-amber-100/90">
                    • <strong>Page {a.imageIndex + 1}:</strong> {a.duplicateReason}
                  </p>
                ))}
            </div>
          )}

          {/* Stats & Filter Header */}
          <div className="bg-card border border-border/50 rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black flex items-center gap-2">
                  Extracted Khata Entries ({entries.length})
                  {detectedLanguages.length > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      Detected: {detectedLanguages.join(', ')}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-amber-300/90 mt-0.5 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  {t.missingPriceInfo}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {entries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allSelected = entries.every((e) => e.included);
                      setEntries((prev) => prev.map((e) => ({ ...e, included: !allSelected })));
                    }}
                    className="px-3 py-2 rounded-xl bg-background border border-border/50 hover:bg-muted text-xs font-black"
                  >
                    {entries.every((e) => e.included) ? t.deselectAllBtn : t.selectAllBtn}
                  </button>
                )}
                <button
                  type="button"
                  onClick={addManualEntry}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-muted hover:bg-muted/80 text-xs font-black"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.addMissedLine}
                </button>
              </div>
            </div>

            {images.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground shrink-0">
                  Page Reference:
                </span>
                {images.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setPreviewRefImage(img)}
                    className="relative flex-shrink-0 w-16 h-12 rounded-xl overflow-hidden border border-border/60 hover:border-primary transition-all"
                    title={`Open Page ${i + 1}`}
                  >
                    <img src={img.previewUrl} alt={img.name} className="w-full h-full object-cover" />
                    <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] font-black text-white text-center">
                      P{i + 1}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-background border border-border/40">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Selected Entries</p>
                <p className="text-xl font-black mt-0.5">{selectedEntries.length} / {entries.length}</p>
              </div>
              <div className={`p-3.5 rounded-2xl border ${missingPriceCount > 0 ? 'bg-amber-500/15 border-amber-400/50' : 'bg-background border-border/40'}`}>
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">Missing Prices</p>
                <p className="text-xl font-black text-amber-400 mt-0.5">{missingPriceCount}</p>
              </div>
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20">
                <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Known Udhar</p>
                <p className="text-xl font-black text-rose-400 mt-0.5">Rs. {totalSelectedUdhar.toFixed(0)}</p>
              </div>
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">Jama / Payments</p>
                <p className="text-xl font-black text-emerald-400 mt-0.5">Rs. {totalSelectedPayments.toFixed(0)}</p>
              </div>
            </div>

            {/* Summary / Baqaya Excluded Info */}
            {summaryLines.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/25 text-xs space-y-1">
                <p className="font-black text-sky-300 flex items-center gap-1.5">
                  <Info className="w-4 h-4" />
                  {t.summaryExcluded}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {summaryLines.map((s, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-background/70 border border-sky-500/20 text-[11px] font-semibold"
                    >
                      {s.label}: {s.amount !== null ? `Rs. ${s.amount}` : s.rawText}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Review Filter Tabs */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `${t.filterAll} (${entries.length})` },
                { id: 'missing', label: `⚠ ${t.filterMissingPrice} (${entries.filter((e) => e.items.some((i) => i.isPriceMissing)).length})` },
                { id: 'new_cust', label: `${t.newCustomer} (${entries.filter((e) => !e.matchedCustomerId).length})` },
                { id: 'warnings', label: `Warnings / Cancelled (${entries.filter((e) => e.isStruckThrough || e.possibleDuplicate || e.confidence === 'low').length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReviewFilter(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                    reviewFilter === tab.id
                      ? 'bg-primary text-white'
                      : 'bg-background border border-border/50 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Entry Cards */}
          <div className="space-y-4">
            {filteredEntries.map((entry) => {
              const entryHasMissing = entry.items.some((i) => i.isPriceMissing);
              return (
                <div
                  key={entry.tempId}
                  className={`rounded-3xl p-5 border transition-all ${
                    !entry.included
                      ? 'bg-card/40 border-border/30 opacity-60'
                      : entryHasMissing
                      ? 'bg-card border-amber-400/60 shadow-lg shadow-amber-500/5'
                      : 'bg-card border-border/60'
                  }`}
                >
                  {/* Card Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/40 mb-4">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <input
                        type="checkbox"
                        checked={entry.included}
                        onChange={(e) => updateEntry(entry.tempId, { included: e.target.checked })}
                        className="w-4 h-4 accent-primary cursor-pointer"
                      />

                      <select
                        value={entry.entryType}
                        onChange={(e) =>
                          updateEntry(entry.tempId, { entryType: e.target.value as 'UDHAR' | 'PAYMENT' })
                        }
                        className={`text-[11px] font-black uppercase px-2.5 py-1 rounded-lg border outline-none ${
                          entry.entryType === 'PAYMENT'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        <option value="UDHAR">UDHAR</option>
                        <option value="PAYMENT">PAYMENT (JAMA)</option>
                      </select>

                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-muted text-muted-foreground">
                        Page {entry.imageIndex + 1}
                      </span>

                      {entry.isStruckThrough && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-300">
                          {t.crossedOut}
                        </span>
                      )}

                      {entry.possibleDuplicate && (
                        <span
                          title={entry.duplicateReason || ''}
                          className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 flex items-center gap-1"
                        >
                          <FileWarning className="w-3 h-3" />
                          {t.possibleDuplicate}: {entry.duplicateReason}
                        </span>
                      )}

                      {entry.confidence === 'low' && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300">
                          Low Confidence — Verify Handwriting
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setEntries((prev) => prev.filter((x) => x.tempId !== entry.tempId))}
                      className="text-muted-foreground hover:text-rose-400 p-1"
                      title="Delete entry"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Step 1: Date FIRST + Customer + Taken By */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 mb-4">
                    {/* DATE FIRST */}
                    <div className="md:col-span-3 space-y-1">
                      <label className="text-[10px] font-black uppercase tracking-widest text-primary flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {t.dateLabel}
                        {entry.dateInferred && (
                          <span className="text-[9px] text-amber-400 font-bold">(Inferred)</span>
                        )}
                      </label>
                      <input
                        type="date"
                        dir="ltr"
                        className={inputCls}
                        value={entry.date}
                        onChange={(e) => updateEntry(entry.tempId, { date: e.target.value, dateInferred: false })}
                      />
                      {entry.rawDateText && (
                        <p className="text-[10px] text-muted-foreground">Book: &quot;{entry.rawDateText}&quot;</p>
                      )}
                    </div>

                    {/* CUSTOMER */}
                    <div className="md:col-span-5 space-y-1">
                      <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          {entry.matchedCustomerId ? (
                            <UserCheck className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <UserPlus className="w-3 h-3 text-amber-400" />
                          )}
                          {t.customerLabel}
                        </span>
                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${entry.matchedCustomerId ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/20 text-amber-300'}`}>
                          {entry.customerMatchReason}
                        </span>
                      </label>

                      <select
                        className={inputCls}
                        value={entry.matchedCustomerId || '__NEW__'}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__NEW__') {
                            updateEntry(entry.tempId, {
                              matchedCustomerId: null,
                              matchedCustomerName: null,
                              createNewCustomer: true,
                              customerMatchReason: 'New Customer',
                            });
                          } else {
                            const found = customers.find((c) => c.id === val);
                            updateEntry(entry.tempId, {
                              matchedCustomerId: val,
                              matchedCustomerName: found?.name || '',
                              createNewCustomer: false,
                              customerMatchReason: 'Selected',
                            });
                          }
                        }}
                      >
                        <option value="__NEW__">+ {t.newCustomer}: &quot;{entry.customerName || 'Enter Name'}&quot;</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.phone})
                          </option>
                        ))}
                      </select>

                      {!entry.matchedCustomerId && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <input
                            type="text"
                            className={inputCls}
                            placeholder="New customer name..."
                            value={entry.customerName}
                            onChange={(e) => updateEntry(entry.tempId, { customerName: e.target.value })}
                          />
                          <input
                            type="text"
                            dir="ltr"
                            className={inputCls}
                            placeholder="Phone (optional)"
                            value={entry.customerPhone}
                            onChange={(e) => updateEntry(entry.tempId, { customerPhone: e.target.value })}
                          />
                        </div>
                      )}
                    </div>

                    {/* TAKEN BY (KISS NE LIYA) */}
                    <div className="md:col-span-4 space-y-1">
                      <label className="text-[10px] font-black uppercase tracking-widest text-sky-400 flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {t.takenByLabel}
                      </label>
                      <input
                        type="text"
                        className={`${inputCls} ${entry.takenBy ? 'border-sky-500/50 bg-sky-500/10' : ''}`}
                        placeholder={t.takenByPlaceholder}
                        value={entry.takenBy}
                        onChange={(e) => updateEntry(entry.tempId, { takenBy: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Raw Line Transcript */}
                  {entry.rawLineText && (
                    <div className="mb-3 px-3 py-1.5 rounded-xl bg-background/60 border border-border/30 text-[11px] text-muted-foreground">
                      <span className="font-bold text-foreground/60">Handwritten text:</span> {entry.rawLineText}
                    </div>
                  )}

                  {/* Entry Body: PAYMENT vs UDHAR ITEMS */}
                  {entry.entryType === 'PAYMENT' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-emerald-300 flex items-center gap-1">
                          <Banknote className="w-3 h-3" /> {t.paymentReceivedLabel}
                        </label>
                        <input
                          type="number"
                          dir="ltr"
                          className={inputCls}
                          value={entry.paymentAmount}
                          onChange={(e) =>
                            updateEntry(entry.tempId, { paymentAmount: parseFloat(e.target.value) || 0 })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-emerald-300">{t.noteLabel}</label>
                        <input
                          type="text"
                          className={inputCls}
                          value={entry.paymentNote}
                          onChange={(e) => updateEntry(entry.tempId, { paymentNote: e.target.value })}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {entry.items.map((item) => (
                        <div
                          key={item.tempId}
                          className={`grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 rounded-2xl border transition-all ${
                            item.isPriceMissing
                              ? 'bg-amber-500/15 border-amber-400 shadow-md shadow-amber-500/10'
                              : 'bg-background/80 border-border/40'
                          }`}
                        >
                          {/* Item Name + Product Link */}
                          <div className="md:col-span-5 space-y-1">
                            <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                              {t.itemLabel}
                            </label>
                            <input
                              type="text"
                              className={inputCls}
                              value={item.itemName}
                              placeholder="Item name..."
                              onChange={(e) =>
                                updateItem(entry.tempId, item.tempId, { itemName: e.target.value })
                              }
                            />
                            <div className="flex items-center gap-2 flex-wrap pt-0.5">
                              <select
                                className="bg-muted/60 border border-border/40 rounded-lg px-2 py-1 text-[10px] font-bold text-muted-foreground outline-none max-w-[200px]"
                                value={item.matchedProductId || ''}
                                onChange={(e) => {
                                  const pid = e.target.value || null;
                                  const prod = products.find((p) => p.id === pid);
                                  updateItem(entry.tempId, item.tempId, {
                                    matchedProductId: pid,
                                    matchedProductName: prod?.name || null,
                                    matchedProductSalePrice: prod?.salePrice ?? null,
                                    suggestedPrice: prod
                                      ? Number((item.quantity * prod.salePrice).toFixed(2))
                                      : null,
                                  });
                                }}
                              >
                                <option value="">Custom Item (No stock link)</option>
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    📦 {p.name} (Rs. {p.salePrice}/{p.unit})
                                  </option>
                                ))}
                              </select>
                              {item.rawText && item.rawText !== item.itemName && (
                                <span className="text-[10px] text-muted-foreground italic">
                                  &quot;{item.rawText}&quot;
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Qty & Unit */}
                          <div className="md:col-span-3 grid grid-cols-2 gap-1.5">
                            <div className="space-y-1">
                              <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                                {t.qtyLabel}
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                dir="ltr"
                                className={inputCls}
                                value={item.quantity}
                                onChange={(e) => {
                                  const nextQty = parseFloat(e.target.value) || 0;
                                  updateItem(entry.tempId, item.tempId, {
                                    quantity: nextQty,
                                    suggestedPrice: item.matchedProductSalePrice
                                      ? Number((nextQty * item.matchedProductSalePrice).toFixed(2))
                                      : item.suggestedPrice,
                                  });
                                }}
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                                {t.unitLabel}
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                className={inputCls}
                                value={item.unit}
                                onChange={(e) =>
                                  updateItem(entry.tempId, item.tempId, { unit: e.target.value })
                                }
                              />
                            </div>
                          </div>

                          {/* Price Cell (HIGHLIGHTED when Missing!) */}
                          <div className="md:col-span-3 space-y-1">
                            <div className="flex items-center justify-between">
                              <label
                                className={`text-[9px] font-black uppercase tracking-widest ${
                                  item.isPriceMissing ? 'text-amber-300' : 'text-muted-foreground'
                                }`}
                              >
                                {t.priceLabel}
                              </label>
                              {item.isPriceMissing && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-400 text-black animate-pulse">
                                  {t.priceMissingBadge}
                                </span>
                              )}
                            </div>

                            {item.isBundledInGroup && entry.bundleTotalPrice !== null ? (
                              <div className="px-3 py-2 rounded-xl bg-primary/10 border border-primary/20 text-[11px] font-bold text-primary">
                                In Group Bill (Rs. {entry.bundleTotalPrice})
                              </div>
                            ) : (
                              <>
                                <input
                                  type="number"
                                  step="0.01"
                                  dir="ltr"
                                  placeholder={t.enterPricePlaceholder}
                                  className={`${inputCls} ${
                                    item.isPriceMissing
                                      ? 'border-amber-400 bg-amber-500/20 text-amber-200 placeholder:text-amber-200/70 ring-2 ring-amber-400/40 font-black'
                                      : ''
                                  }`}
                                  value={item.isPriceMissing && item.totalPrice === 0 ? '' : item.totalPrice}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const val = parseFloat(raw);
                                    const missing = raw === '' || Number.isNaN(val) || val <= 0;
                                    updateItem(entry.tempId, item.tempId, {
                                      totalPrice: missing ? 0 : val,
                                      isPriceMissing: missing,
                                    });
                                  }}
                                />
                                {item.isPriceMissing && item.suggestedPrice && item.suggestedPrice > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateItem(entry.tempId, item.tempId, {
                                        totalPrice: item.suggestedPrice!,
                                        isPriceMissing: false,
                                      })
                                    }
                                    className="text-[10px] font-black text-amber-300 hover:underline flex items-center gap-1"
                                  >
                                    <Package className="w-3 h-3" />
                                    {t.useCatalogPrice}: Rs. {item.suggestedPrice}
                                  </button>
                                )}
                              </>
                            )}
                          </div>

                          {/* Delete Item */}
                          <div className="md:col-span-1 flex items-center justify-end">
                            {entry.items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeItemFromEntry(entry.tempId, item.tempId)}
                                className="p-2 rounded-xl hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => addItemToEntry(entry.tempId)}
                          className="text-xs font-black text-primary hover:underline flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Another Item
                        </button>

                        {entry.bundleTotalPrice !== null && (
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-black text-primary">{t.groupTotalLabel}</span>
                            <input
                              type="number"
                              dir="ltr"
                              className="w-28 bg-background border border-primary/40 rounded-xl px-2.5 py-1 text-xs font-black"
                              value={entry.bundleTotalPrice}
                              onChange={(e) =>
                                updateEntry(entry.tempId, {
                                  bundleTotalPrice: parseFloat(e.target.value) || 0,
                                })
                              }
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sticky Bottom Save Bar */}
          {entries.length > 0 && (
            <div className="sticky bottom-4 z-30 bg-card/95 backdrop-blur-md border border-primary/30 rounded-3xl p-4 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-black">
                  Selected: <span className="text-primary">{selectedEntries.length}</span>
                </span>
                {missingPriceCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 font-black">
                    ⚠ {missingPriceCount} Missing Prices (Highlighted in Khata)
                  </span>
                )}
                <span className="font-black text-rose-400">
                  Udhar: Rs. {totalSelectedUdhar.toFixed(0)}
                </span>
                {totalSelectedPayments > 0 && (
                  <span className="font-black text-emerald-400">
                    Paid: Rs. {totalSelectedPayments.toFixed(0)}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={committing || selectedEntries.length === 0}
                onClick={handleCommit}
                className="w-full sm:w-auto px-7 py-3.5 rounded-2xl gradient-emerald glow-emerald text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-40 transition-all"
              >
                {committing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t.saving}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {t.saveToKhata}
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {previewRefImage && (
        <div
          className="fixed inset-0 z-[130] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewRefImage(null)}
        >
          <div
            className="bg-card border border-border rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border/50 flex items-center justify-between">
              <span className="text-sm font-black">{previewRefImage.name}</span>
              <button
                type="button"
                onClick={() => setPreviewRefImage(null)}
                className="p-2 rounded-xl hover:bg-muted text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-black p-4 flex items-center justify-center">
              <img
                src={previewRefImage.previewUrl}
                alt={previewRefImage.name}
                className="max-w-full max-h-[75vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
