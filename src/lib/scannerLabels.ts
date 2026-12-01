export type ScannerLang = 'en' | 'roman' | 'urdu';

export const SCANNER_LABELS: Record<ScannerLang, {
  title: string;
  subtitle: string;
  uploadDrop: string;
  uploadSub: string;
  takePhoto: string;
  addMore: string;
  scanNow: string;
  scanning: string;
  targetCustomer: string;
  autoDetectAll: string;
  defaultDate: string;
  languageHint: string;
  deductStock: string;
  deductStockHint: string;
  dateLabel: string;
  customerLabel: string;
  takenByLabel: string;
  takenByPlaceholder: string;
  itemLabel: string;
  qtyLabel: string;
  priceLabel: string;
  priceMissingBadge: string;
  enterPricePlaceholder: string;
  saveToKhata: string;
  saving: string;
  newCustomer: string;
  crossedOut: string;
  possibleDuplicate: string;
  summaryExcluded: string;
  filterAll: string;
  filterMissingPrice: string;
  missingPriceInfo: string;
  useCatalogPrice: string;
  enterPriceLaterHint: string;
  apiKeyMissingTitle: string;
  apiKeyMissingDesc: string;
}> = {
  en: {
    title: 'AI Udhar Book Scanner',
    subtitle: 'Scan handwritten Urdu, Roman English & English Khata pages directly into client ledgers.',
    uploadDrop: 'Drop photos, click to upload, or Ctrl+V to paste',
    uploadSub: 'Supports up to 5 pages per scan (Urdu, Roman English, English)',
    takePhoto: 'Open Camera',
    addMore: 'Add Page',
    scanNow: 'Scan & Extract Entries',
    scanning: 'Reading handwriting...',
    targetCustomer: 'Customer Mode',
    autoDetectAll: 'Auto-Detect All Customers',
    defaultDate: 'Fallback Date (if missing on page)',
    languageHint: 'Book Language',
    deductStock: 'Deduct Inventory Stock',
    deductStockHint: 'Keep OFF for past manual book entries; turn ON only for live new sales.',
    dateLabel: 'Date',
    customerLabel: 'Customer Khata',
    takenByLabel: 'Taken By (Kis ne liya)',
    takenByPlaceholder: 'e.g. Beta Ali, Driver, Khud...',
    itemLabel: 'Item / Description',
    qtyLabel: 'Qty & Unit',
    priceLabel: 'Total Price (Rs.)',
    priceMissingBadge: 'PRICE MISSING',
    enterPricePlaceholder: 'Missing — fill or save highlighted',
    saveToKhata: 'Add Selected to Client Khata',
    saving: 'Saving to Khata...',
    newCustomer: 'New Customer',
    crossedOut: 'Crossed Out / Cancelled',
    possibleDuplicate: 'Possible Duplicate',
    summaryExcluded: 'Page Total / Previous Balance lines detected (excluded so balance is not doubled):',
    filterAll: 'All Entries',
    filterMissingPrice: 'Missing Prices Only',
    missingPriceInfo: 'Items without a price are highlighted in amber and will also stay highlighted in Client Khata.',
    useCatalogPrice: 'Use Catalog',
    enterPriceLaterHint: 'Can be filled later in Khata',
    apiKeyMissingTitle: 'Gemini API Key Required on Backend',
    apiKeyMissingDesc: 'Add GEMINI_API_KEY in backend/.env (or paste a key below for this session) to scan handwritten pages.',
  },
  roman: {
    title: 'AI Udhar Book Scanner',
    subtitle: 'Hath se likhi Urdu, Roman English aur English Udhar book ki pic scan karke seedha Khata mein add karein.',
    uploadDrop: 'Photo drop karein, upload karein, ya Ctrl+V se paste karein',
    uploadSub: 'Ek sath 5 pages scan kar sakte hain (Urdu, Roman English, English)',
    takePhoto: 'Camera Kholen',
    addMore: 'Aur Page Lagayen',
    scanNow: 'Scan Karein & Data Nikalein',
    scanning: 'Likhai parhi ja rahi hai...',
    targetCustomer: 'Customer Selection',
    autoDetectAll: 'Sab Customers Khud Pehchano',
    defaultDate: 'Default Tareekh (agar page par na ho)',
    languageHint: 'Book ki Zuban',
    deductStock: 'Stock Minus Karein?',
    deductStockHint: 'Purani udhar book ke liye OFF rakhein; sirf aaj ki nayi sale ke liye ON karein.',
    dateLabel: 'Tareekh (Date)',
    customerLabel: 'Client ka Khata',
    takenByLabel: 'Kiss ne liya',
    takenByPlaceholder: 'Maslan: Beta Ali, Driver, Khud...',
    itemLabel: 'Cheez ka Naam',
    qtyLabel: 'Miqdar',
    priceLabel: 'Kul Qeemat (Rs.)',
    priceMissingBadge: 'QEEMAT NAHI LIKHI',
    enterPricePlaceholder: 'Khali — baad mein bhi likh sakte hain',
    saveToKhata: 'Sab Khata Mein Save Karein',
    saving: 'Khata mein save ho raha hai...',
    newCustomer: 'Naya Customer',
    crossedOut: 'Kata Hua / Cancel',
    possibleDuplicate: 'Shayad Pehle Se Mojood Hai',
    summaryExcluded: 'Page ka Total / Pichla Baqaya mila (double count se bachane ke liye alag rakha hai):',
    filterAll: 'Sab Entries',
    filterMissingPrice: 'Bina Qeemat Wali',
    missingPriceInfo: 'Jin cheezon ki qeemat nahi likhi woh peele rang mein highlight hain aur Client Khata mein bhi highlight rahengi.',
    useCatalogPrice: 'Catalog Rate Lagayen',
    enterPriceLaterHint: 'Khata mein baad mein price daal sakte hain',
    apiKeyMissingTitle: 'Backend par Gemini API Key Zaroori Hai',
    apiKeyMissingDesc: 'backend/.env mein GEMINI_API_KEY lagayein (ya neeche temporary key daal kar abhi test karein).',
  },
  urdu: {
    title: 'AI ادھار بک سکینر',
    subtitle: 'ہاتھ سے لکھی اردو، رومن انگلش اور انگلش ادھار کاپی کی تصویر سکین کر کے سیدھا کلائنٹ کے کھاتہ میں شامل کریں۔',
    uploadDrop: 'تصویر یہاں ڈالیں، منتخب کریں، یا Ctrl+V سے پیسٹ کریں',
    uploadSub: 'ایک ساتھ 5 صفحات سکین کریں (اردو، رومن انگلش، انگلش)',
    takePhoto: 'کیمرہ کھولیں',
    addMore: 'مزید صفحہ',
    scanNow: 'سکین کریں',
    scanning: 'تحریر پڑھی جا رہی ہے...',
    targetCustomer: 'گاہک کا انتخاب',
    autoDetectAll: 'تمام گاہک خود پہچانیں',
    defaultDate: 'بنیادی تاریخ (اگر صفحے پر نہ ہو)',
    languageHint: 'کاپی کی زبان',
    deductStock: 'سٹاک کم کریں؟',
    deductStockHint: 'پرانے ادھار کھاتہ کے لیے بند رکھیں؛ صرف آج کی نئی سیل کے لیے آن کریں۔',
    dateLabel: 'تاریخ',
    customerLabel: 'کلائنٹ کھاتہ',
    takenByLabel: 'کس نے لیا',
    takenByPlaceholder: 'مثلاً: بیٹا علی، ڈرائیور، خود...',
    itemLabel: 'چیز / تفصیل',
    qtyLabel: 'مقدار',
    priceLabel: 'کل قیمت (روپے)',
    priceMissingBadge: 'قیمت درج نہیں',
    enterPricePlaceholder: 'خالی — بعد میں بھی لکھ سکتے ہیں',
    saveToKhata: 'کھاتہ میں محفوظ کریں',
    saving: 'محفوظ ہو رہا ہے...',
    newCustomer: 'نیا گاہک',
    crossedOut: 'کٹا ہوا / منسوخ',
    possibleDuplicate: 'ممکنہ ڈپلیکیٹ',
    summaryExcluded: 'صفحہ کا کل میزان / پچھلا بقایا (ڈبل اندراج سے بچنے کے لیے الگ رکھا گیا):',
    filterAll: 'تمام اندراجات',
    filterMissingPrice: 'بغیر قیمت والی',
    missingPriceInfo: 'جن چیزوں کی قیمت درج نہیں وہ پیلے رنگ میں نمایاں ہیں اور کھاتہ میں بھی نمایاں رہیں گی۔',
    useCatalogPrice: 'کیٹلاگ ریٹ لگائیں',
    enterPriceLaterHint: 'کھاتہ میں بعد میں قیمت لکھ سکتے ہیں',
    apiKeyMissingTitle: 'Gemini API Key درکار ہے',
    apiKeyMissingDesc: 'ہاتھ کی تحریر پڑھنے کے لیے backend/.env میں GEMINI_API_KEY شامل کریں یا نیچے درج کریں۔',
  },
};
