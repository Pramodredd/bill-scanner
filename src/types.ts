export const CATEGORIES = [
  'Groceries',
  'Dining',
  'Household',
  'Pharmacy',
  'Electronics',
  'Clothing',
  'Transport',
  'Utilities',
  'Entertainment',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const COMMON_CURRENCIES = [
  'EUR',
  'USD',
  'GBP',
  'INR',
  'CHF',
  'CAD',
  'AUD',
  'JPY',
  'SEK',
  'PLN',
] as const;

export const PAYMENT_METHODS = [
  'Card',
  'Cash',
  'Apple Pay',
  'Google Pay',
  'Online',
  'Bank Transfer',
  'Unknown',
] as const;

export interface ReceiptItem {
  receiptId?: string;
  date?: string;
  store?: string;
  rawName: string;
  normalizedName: string;
  category: string;
  qty: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  currency?: string;
}

export interface Receipt {
  id: string;
  date: string;
  store: string;
  category: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  currency: string;
  paymentMethod: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
  items: ReceiptItem[];
}

export interface AppSettings {
  scriptUrl: string;
  passcode: string;
  defaultCurrency: string;
}

export interface StagedFile {
  id: string;
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string | null;
  sizeKb: number;
  isPdf: boolean;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  spreadsheetName: string;
  spreadsheetUrl: string;
  exportXlsxUrl: string;
}

export interface PingResponse extends SpreadsheetMeta {
  ok: true;
  hasGeminiKey: boolean;
  geminiModel: string;
  totalReceipts: number;
  totalItems: number;
}

export interface ListDataResponse extends SpreadsheetMeta {
  ok: true;
  receipts: Omit<Receipt, 'items'>[];
  items: Required<ReceiptItem>[];
}

export interface ScanSavedResult extends Partial<SpreadsheetMeta> {
  ok: true;
  status: 'saved';
  receipt: Receipt;
  itemsSum: number;
  mathMismatch: boolean;
}

export interface ScanDuplicateResult {
  ok: true;
  status: 'duplicate_detected';
  parsed: Receipt;
  duplicateOf: Omit<Receipt, 'items'>;
  itemsSum: number;
  mathMismatch: boolean;
}

export type ScanOrSaveResponse = ScanSavedResult | ScanDuplicateResult;

export interface PriceObservation {
  receiptId: string;
  date: string;
  store: string;
  rawName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

export interface PriceGroup {
  key: string;
  normalizedName: string;
  currency: string;
  category: string;
  count: number;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  latestPrice: number;
  previousPrice: number | null;
  latestDate: string;
  latestStore: string;
  lowestStore: string;
  unit: string;
  observations: PriceObservation[];
}

export type ActiveTab = 'scan' | 'history' | 'prices' | 'settings';
